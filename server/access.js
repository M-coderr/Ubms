'use strict';
// Who may read / write which records, and the per-record sync used by the
// existing screens. The browser sends only the fields it changed; the server
// merges them into the latest stored version, so simultaneous edits by
// different people to different fields both survive.

const db = require('./db');
const { can } = require('./roles');
const { httpError } = require('./auth');

// ---------------------------------------------------------------------------
// Read / write policy per collection (staff). Customers are handled separately.
// ---------------------------------------------------------------------------
const ANY_STAFF = '*';
const POLICY = {
  orders:            { read: ['orders.view', 'production.view', 'dispatch.manage', 'billing.view', 'handwork.view'],
                       write: ['orders.create', 'orders.edit', 'orders.approve', 'production.plan', 'dispatch.manage', 'billing.manage'] },
  production:        { read: ['production.view', 'production.costing', 'handwork.view', 'dispatch.manage'],
                       write: ['production.plan', 'production.update', 'handwork.update', 'dispatch.manage'] },
  invoices:          { read: ['billing.view', 'accounting.view'], write: ['billing.manage'] },
  payments:          { read: ['billing.view', 'accounting.view'], write: ['billing.manage'] },
  estimates:         { read: ['orders.view'], write: ['orders.create', 'orders.edit'] },
  messages:          { read: ['orders.view'], write: ['orders.view'] },
  products:          { read: ANY_STAFF, write: ['inventory.manage', 'settings.manage'] },
  label_types:       { read: ANY_STAFF, write: ['inventory.manage', 'settings.manage'] },
  catalogs:          { read: ANY_STAFF, write: ['inventory.manage', 'settings.manage'] },
  production_cycles: { read: ANY_STAFF, write: ['production.plan', 'settings.manage'] },
  inventory:         { read: ['inventory.view', 'production.update', 'production.plan'],
                       write: ['inventory.manage', 'production.update', 'production.plan'] },
  'users.team':      { read: ANY_STAFF, write: ['users.manage', 'payroll.manage'] },
  'users.customers': { read: ['orders.view', 'billing.view', 'accounting.view', 'users.manage', 'orders.create'],
                       write: ['users.manage', 'orders.create', 'orders.edit', 'billing.manage'] },
  'payroll.shifts':          { read: ['payroll.view'], write: ['payroll.manage'] },
  'payroll.staffSummary':    { read: ['payroll.view'], write: ['payroll.manage'] },
  'payroll.dailyAttendance': { read: ['payroll.view'], write: ['payroll.manage'] },
  'payroll.pieceRateLedger': { read: ['payroll.view'], write: ['payroll.manage'] },
  'payroll.loans':           { read: ['payroll.view'], write: ['payroll.manage'] },
  // New modules: readable here, written only through their own APIs.
  production_logs:   { read: ['production.view', 'production.costing'], write: [] },
  handwork:          { read: ['handwork.view', 'handwork.costing', 'production.view', 'dispatch.manage'], write: [] },
  handwork_logs:     { read: ['handwork.view', 'handwork.costing'], write: [] },
  dispatches:        { read: ['dispatch.manage', 'orders.view', 'billing.view'], write: [] },
  punches:           { read: ['payroll.view'], write: [] },
  vendors:           { read: ['accounting.view'], write: [] },
  expenses:          { read: ['accounting.view'], write: [] },
  purchases:         { read: ['accounting.view'], write: [] },
  cash_book:         { read: ['accounting.view'], write: [] },
  settings:          { read: ANY_STAFF, write: [] },
  payroll_runs:      { read: ['payroll.view'], write: [] },
  advances:          { read: ['payroll.view'], write: [] },
  faces:             { read: [], write: [] },        // only through /api/face/*
  punch_photos:      { read: [], write: [] },
  leave_requests:    { read: ['payroll.view'], write: [] },
  attendance_requests: { read: ['payroll.view'], write: [] },
  settlements:       { read: ['payroll.view'], write: [] },
};

function staffCan(ctx, list) {
  if (list === ANY_STAFF) return !ctx.isCustomer;
  return !ctx.isCustomer && can(ctx, ...list);
}

// Fields a customer may change on their own order while it awaits approval.
const CUSTOMER_ORDER_FIELDS = new Set([
  'items', 'customerNotes', 'subtotal', 'tax', 'shipping', 'total', 'timeline', 'tracking', 'expectedDelivery', 'status', 'cancelReason',
]);
// Set by the factory only; a customer's copy of an item never changes them.
const FACTORY_ITEM_FIELDS = ['dispatched', 'dispatchedQty', 'dispatchId', 'dispatchedAt', 'producedQuantity', 'productionLimit', 'producedOverLimit', 'doriRate', 'plasticRate', 'lastRate', 'internalRateNote'];
function cleanCustomerItems(items, before) {
  const old = new Map(((before && before.items) || []).map(it => [it.id, it]));
  return (Array.isArray(items) ? items : []).map(it => {
    const c = { ...it };
    const was = old.get(it.id) || {};
    for (const f of FACTORY_ITEM_FIELDS) { if (f in was) c[f] = was[f]; else delete c[f]; }
    c.total = Math.round((Number(c.quantity) || 0) * (Number(c.unitPrice) || 0) * 100) / 100;
    return c;
  });
}
// Totals of a customer's edit are worked out here; charges stay as the factory set them.
function customerEditTotals(before, after) {
  const r2 = (n) => Math.round(n * 100) / 100;
  const next = { ...after };
  for (const k of ['discount', 'shipping', 'tax', 'taxRate', 'subtotal', 'total']) { if (k in before) next[k] = before[k]; else delete next[k]; }
  if (JSON.stringify(after.items) === JSON.stringify(before.items)) return next;
  next.items = cleanCustomerItems(after.items, before);
  const was = (Number(before.subtotal) || 0) - (Number(before.discount) || 0);
  const rate = before.taxRate !== undefined && before.taxRate !== null ? Number(before.taxRate) || 0 : was > 0 ? (Number(before.tax) || 0) / was * 100 : 0;
  next.subtotal = r2(next.items.reduce((a, it) => a + it.total, 0));
  const taxable = Math.max(0, next.subtotal - (Number(before.discount) || 0));
  next.tax = r2(taxable * rate / 100);
  next.total = r2(taxable + next.tax + (Number(before.shipping) || 0));
  return next;
}
const INTERNAL_ORDER_FIELDS = ['internalNotes', 'assignedTo', 'adminReview', 'costing'];

// What a customer is allowed to see of an order.
function customerOrderView(order) {
  const o = { ...order };
  for (const f of INTERNAL_ORDER_FIELDS) delete o[f];
  if (Array.isArray(o.timeline)) o.timeline = o.timeline.filter(t => !t.internal);
  if (Array.isArray(o.items)) {
    o.items = o.items.map(it => {
      const c = { ...it };
      delete c.internalRateNote;
      return c;
    });
  }
  return o;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------
function readCollection(ctx, coll) {
  if (ctx.isCustomer) return readForCustomer(ctx, coll);
  const pol = POLICY[coll];
  if (!pol || !staffCan(ctx, pol.read)) return null;
  let rows = db.list(coll);
  return rows;
}

function readForCustomer(ctx, coll) {
  const me = ctx.profileId;
  switch (coll) {
    case 'orders': return db.list('orders').filter(o => o.customerId === me).map(customerOrderView);
    case 'invoices': return db.list('invoices').filter(i => i.customerId === me && i.status !== 'draft');
    case 'payments': return db.list('payments').filter(p => p.customerId === me);
    case 'estimates': return db.list('estimates').filter(e => e.customerId === me);
    case 'messages': return db.list('messages').filter(m => m.threadId === me);
    case 'products': case 'label_types': case 'catalogs': case 'production_cycles':
      return db.list(coll);
    case 'users.customers': return db.list('users.customers').filter(c => c.id === me);
    case 'users.team':
      // account manager names only
      return db.list('users.team').map(t => ({ id: t.id, name: t.name, roleLabel: t.roleLabel, avatar: t.avatar }));
    default: return null;
  }
}

// Legacy GET /api/{name}: object collections are reassembled.
function readLegacy(ctx, name) {
  if (db.OBJECT_COLLECTIONS[name]) {
    const out = {};
    let any = false;
    for (const part of db.OBJECT_COLLECTIONS[name]) {
      const rows = readCollection(ctx, `${name}.${part}`);
      out[part] = rows || [];
      if (rows) any = true;
    }
    return any ? out : null;
  }
  if (!db.COLLECTIONS[name]) return undefined;
  return readCollection(ctx, name);
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------
const STATUS_PERMS = {
  pending: ['orders.edit', 'orders.create', 'orders.approve'],
  placed: ['orders.edit', 'orders.create', 'orders.approve'],
  approved: ['orders.approve'], confirmed: ['orders.approve'],
  rejected: ['orders.approve'], cancelled: ['orders.approve'],
  in_production: ['production.plan', 'orders.approve'],
  ready_dispatch: ['production.update', 'production.plan', 'handwork.update', 'dispatch.manage'],
  shipped: ['dispatch.manage'], delivered: ['dispatch.manage'],
};

const DISPATCH_ONLY_STATUSES = ['shipped', 'delivered'];
const UNPRICED_BLOCKED = ['approved', 'confirmed', 'in_production'];

function changedKeys(before, after) {
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  return [...keys].filter(k => JSON.stringify((before || {})[k]) !== JSON.stringify((after || {})[k]));
}

// Quantities, rates and totals of an order (what the bill is made from).
const moneyOf = (o) => JSON.stringify([
  ...['subtotal', 'discount', 'tax', 'shipping', 'total', 'taxRate'].map(k => Number((o || {})[k]) || 0),
  ((o || {}).items || []).map(it => [Number(it.quantity) || 0, Number(it.unitPrice) || 0]),
]);

// Throws an httpError if ctx may not turn `before` into `after`.
function guard(ctx, coll, before, after, isDelete = false) {
  if (ctx.isCustomer) return guardCustomer(ctx, coll, before, after, isDelete);
  const pol = POLICY[coll];
  if (!pol || !staffCan(ctx, pol.write)) throw httpError(403, `Your role cannot change ${coll}`);
  if (coll === 'payroll.dailyAttendance') {
    const date = String((after || before || {}).date || '');
    if (date && require('./payrollEngine').isLocked(date.slice(0, 7))) throw httpError(409, `Payroll for ${date.slice(0, 7)} is approved; attendance is locked`);
  }
  if (coll === 'orders' && !isDelete) {
    const from = before ? before.status : null;
    const to = after.status;
    // Dispatched / delivered come only from the dispatch screen (which writes the
    // dispatch record and the auto bill) and "Mark delivered".
    if (to !== from && DISPATCH_ONLY_STATUSES.includes(to)) {
      throw httpError(409, `Orders move to "${to}" through Dispatch, not by editing the status`);
    }
    if (to !== from && to && STATUS_PERMS[to] && !can(ctx, ...STATUS_PERMS[to])) {
      throw httpError(403, `Your role cannot move an order to "${to}"`);
    }
    // After approval the quantities and rates are agreed with the customer.
    if (before && !['pending', 'placed'].includes(from) && !can(ctx, 'orders.approve', 'billing.manage') && moneyOf(before) !== moneyOf(after)) {
      throw httpError(403, 'This order is approved. Only someone who can approve orders may change its quantity or rate');
    }
    // The rate is entered by whoever approves: no approval while an item has none.
    if (to !== from && UNPRICED_BLOCKED.includes(to) && (!from || ['pending', 'placed'].includes(from))) {
      const missing = (after.items || []).filter(it => !(Number(it.unitPrice) > 0));
      if (missing.length) {
        throw httpError(409, `Enter the rate for ${missing.map(it => it.name || it.itemCode || 'an item').join(', ')} before approving order ${after.customerOrderId || after.id}`);
      }
    }
  }
  if (isDelete && ['orders', 'invoices', 'payments'].includes(coll) && ctx.role !== 'owner') {
    throw httpError(403, 'Only the owner can delete orders, invoices or payments');
  }
}

function guardCustomer(ctx, coll, before, after, isDelete) {
  const me = ctx.profileId;
  if (isDelete) throw httpError(403, 'Customers cannot delete records');
  switch (coll) {
    case 'orders': {
      if (!before) throw httpError(403, 'Place new orders through the order form');
      if (before.customerId !== me || after.customerId !== me) throw httpError(403, 'Not your order');
      if (!['pending', 'placed'].includes(before.status)) throw httpError(403, 'This order is already approved and can no longer be changed');
      const bad = changedKeys(before, after).filter(k => !CUSTOMER_ORDER_FIELDS.has(k));
      if (bad.length) throw httpError(403, `Customers cannot change: ${bad.join(', ')}`);
      if (after.status !== before.status && after.status !== 'cancelled') throw httpError(403, 'Customers can only cancel a pending order');
      // rates are set by the factory: a customer edit keeps them as they are
      const oldRate = new Map((before.items || []).map(it => [it.id, Number(it.unitPrice) || 0]));
      if ((after.items || []).some(it => (Number(it.unitPrice) || 0) !== (oldRate.get(it.id) || 0))) {
        throw httpError(403, 'The rate is set by the factory when the order is approved');
      }
      if (!Array.isArray(after.items) || !after.items.length) throw httpError(400, 'An order needs at least one item');
      return;
    }
    case 'messages':
      if ((after.threadId) !== me) throw httpError(403, 'Not your conversation');
      return;
    case 'estimates':
      if (after.customerId !== me || (before && before.customerId !== me)) throw httpError(403, 'Not your estimate');
      return;
    case 'users.customers': {
      if (!before || before.id !== me) throw httpError(403, 'Not your profile');
      const bad = changedKeys(before, after).filter(k => !['brands', 'phone', 'address', 'savedBrands'].includes(k));
      if (bad.length) throw httpError(403, `Customers cannot change: ${bad.join(', ')}`);
      return;
    }
    default:
      throw httpError(403, `Customers cannot change ${coll}`);
  }
}

function merge(current, set = {}, unset = []) {
  const next = { ...(current || {}), ...set };
  for (const k of unset) delete next[k];
  return next;
}

// Apply a batch of changes from a browser. Each record is checked and saved on
// its own; a refused record does not block the others.
//   changes: [{ coll, upserts: [{ id, set, unset }], deletes: [id] }]
function applySync(ctx, changes, afterWrite) {
  const rejected = [];
  const touched = [];
  db.tx(() => {
    for (const ch of changes || []) {
      const coll = ch.coll;
      if (!db.COLLECTIONS[coll]) { rejected.push({ coll, reason: 'Unknown collection' }); continue; }
      for (const up of ch.upserts || []) {
        try {
          const id = String(up.id);
          const before = db.get(coll, id);
          if (up.isNew && before && JSON.stringify(before) !== JSON.stringify({ ...before, ...(up.set || {}) })) {
            // someone else already created a record with this number
            throw httpError(409, `${id} already exists (created by someone else). Refresh and try again.`);
          }
          const set = { ...(up.set || {}) };
          let after = merge(before, set, up.unset);
          if (ctx.isCustomer && coll === 'orders' && before) {
            after = keepInternalTimeline(before, after);
            after = customerEditTotals(before, after);
          }
          if (db.keyOf(coll, after) !== id) throw httpError(400, 'Record id cannot be changed');
          if (before && JSON.stringify(before) === JSON.stringify(after)) continue;
          guard(ctx, coll, before, after);
          db.put(coll, after, ctx.username);
          if (coll.startsWith('payroll.')) {
            const sid = after.staffId || (String(id).includes('|') ? String(id).split('|')[1] : null);
            db.audit(ctx.username, 'sync', coll, id, { staffId: sid, by: ctx.name, changed: changedKeys(before, after).slice(0, 12) });
          }
          touched.push({ coll, id, before, after });
        } catch (e) {
          rejected.push({ coll, id: up.id, status: e.status || 500, reason: e.message });
        }
      }
      for (const id of ch.deletes || []) {
        try {
          const before = db.get(coll, id);
          if (!before) continue;
          guard(ctx, coll, before, null, true);
          db.remove(coll, id, ctx.username);
          touched.push({ coll, id, before, after: null });
        } catch (e) {
          rejected.push({ coll, id, status: e.status || 500, reason: e.message });
        }
      }
    }
    if (afterWrite && touched.length) afterWrite(ctx, touched);
  });
  return { rev: db.currentRev(), rejected, saved: touched.length };
}

// Customers never receive internal timeline entries, so when a customer saves
// a timeline the hidden entries must be carried over.
function keepInternalTimeline(before, after) {
  if (!Array.isArray(after.timeline) || !Array.isArray(before.timeline)) return after;
  const hidden = before.timeline.filter(t => t.internal);
  if (!hidden.length) return after;
  return { ...after, timeline: [...hidden, ...after.timeline.filter(t => !t.internal)] };
}

module.exports = { POLICY, readCollection, readLegacy, applySync, guard, customerOrderView, cleanCustomerItems, customerEditTotals, changedKeys, merge };
