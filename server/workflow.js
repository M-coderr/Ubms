'use strict';
// Automatic order flow. Runs on the server after every change, so an order
// moves on by itself no matter which screen recorded the work:
//
//   pending ─approve─▶ approved ─job cards─▶ cutting ▶ printing ▶ punching
//     ▶ handwork (only items with dori / plastic) ▶ ready_dispatch
//     ▶ dispatched (dispatch entry) ▶ draft invoice created automatically

const crypto = require('node:crypto');
const db = require('./db');

// ---------------------------------------------------------------------------
// Settings with defaults
// ---------------------------------------------------------------------------
const DEFAULT_SETTINGS = {
  company: {
    id: 'company', name: 'uBMS Tags & Labels', address: '', gstin: '', phone: '', email: '',
    defaultTaxRate: 0, paymentTermsDays: 10, autoInvoiceOnDispatch: true,
  },
  production_steps: {
    id: 'production_steps',
    steps: [
      { key: 'cutting', label: 'Paper Cutting', minStaff: 1 },
      { key: 'printing', label: 'Printing', minStaff: 3 },
      { key: 'punching', label: 'Punching', minStaff: 2 },
    ],
  },
  handwork_rates: {
    // labour paid to karigar per finished piece (not the customer price)
    id: 'handwork_rates', doriPerPiece: 0.20, plasticPerPiece: 0.10,
  },
  punch: {
    id: 'punch', requireGps: true, minMinutesBetweenPunches: 2,
    sites: [{ id: 'FACTORY1', name: 'Factory Gate', lat: null, lng: null, radiusM: 200, allowStatic: true, secret: null }],
  },
  payroll_rules: {
    id: 'payroll_rules',
    salaryBasis: 'calendar',     // 'calendar' = salary ÷ days in month, Sundays & holidays paid; 'fixed26'; 'fixed30'
    weeklyOffDays: [0],          // 0 = Sunday (a shift can override with weeklyOff)
    standardHours: 8,
    defaultGraceMinutes: 10,
    halfDayMinHours: 4.5,
    lateRule: 'minutes',         // 'minutes' = cut exact minutes late; 'none'
    earlyLeaveRule: 'minutes',   // 'minutes' = cut minutes left before shift end; 'none'
    otAfterMinutes: 30,          // overtime only counts after this much extra
    otStepMinutes: 30,           // counted in steps of
    otMultiplier: 1,             // × hourly rate
    otNeedsApproval: true,
    missedPunch: 'hr_fix',       // month cannot be approved until fixed
    emiMaxPercent: 50,           // loan EMI never more than this share of pay
    dailyPaidHolidays: false,    // daily-wage staff paid for holidays?
    sandwichRule: false,         // weekly off unpaid when absent on the working days both sides
    sandwichHolidays: true,      // apply the sandwich rule to holidays too
  },
  holidays: {
    id: 'holidays', list: [],    // [{ date: 'YYYY-MM-DD', name: 'Diwali' }]
  },
  leave_policy: {
    id: 'leave_policy',
    yearStartMonth: 4,           // leave year: 4 = April–March, 1 = January–December
    types: [
      { key: 'PL', name: 'Paid leave', paid: true, perYear: 12, encash: true },
      { key: 'SL', name: 'Sick leave', paid: true, perYear: 6, encash: false },
      { key: 'LWP', name: 'Leave without pay', paid: false, perYear: null, encash: false },
    ],
  },
  face: {
    id: 'face', enabled: true,
    matchThreshold: 0.45,        // lower = stricter (face distance)
    minMargin: 0.06,             // best match must beat the next person by this much
    framesNeeded: 3,             // same person in this many frames in a row
    requireBlink: true,
    saveSnapshot: true,
  },
};

function getSetting(id) {
  const saved = db.get('settings', id);
  const def = DEFAULT_SETTINGS[id] || { id };
  return { ...def, ...(saved || {}) };
}

function ensureSettings() {
  for (const [id, def] of Object.entries(DEFAULT_SETTINGS)) {
    const saved = db.get('settings', id);
    if (saved) {
      // add settings introduced in newer versions without touching saved values
      const missing = Object.keys(def).filter(k => !(k in saved));
      if (missing.length) db.put('settings', { ...Object.fromEntries(missing.map(k => [k, def[k]])), ...saved }, 'system');
    }
    if (!saved) {
      const rec = JSON.parse(JSON.stringify(def));
      if (id === 'punch') rec.sites = rec.sites.map(s => ({ ...s, secret: crypto.randomBytes(16).toString('hex') }));
      db.put('settings', rec, 'system');
    }
  }
}

// ---------------------------------------------------------------------------
// Stage model
// ---------------------------------------------------------------------------
const PROD_STEPS = ['cutting', 'printing', 'punching'];

const STAGES = [
  { key: 'pending', label: 'Awaiting Approval' },
  { key: 'approved', label: 'Approved' },
  { key: 'cutting', label: 'Paper Cutting' },
  { key: 'printing', label: 'Printing' },
  { key: 'punching', label: 'Punching' },
  { key: 'handwork', label: 'Handwork' },
  { key: 'ready_dispatch', label: 'Ready to Dispatch' },
  { key: 'dispatched', label: 'Dispatched' },
  { key: 'delivered', label: 'Delivered' },
];
const STAGE_LABEL = Object.fromEntries(STAGES.map(s => [s.key, s.label]));
STAGE_LABEL.rejected = 'Rejected';
STAGE_LABEL.cancelled = 'Cancelled';
const RANK = { cutting: 0, printing: 1, punching: 2, handwork: 3, ready_dispatch: 4 };

function nowLabel() {
  return new Date().toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
}

function jobSteps(job) {
  const raw = Array.isArray(job.cycleSteps) ? job.cycleSteps.map(s => (typeof s === 'string' ? s : s.key)) : [];
  const steps = raw.filter(k => PROD_STEPS.includes(k));
  return steps.length ? steps : PROD_STEPS;
}

// First production step of a job card that is not finished, or 'done'.
function jobStage(job) {
  for (const s of jobSteps(job)) {
    if (!job[s] || job[s].status !== 'completed') return s;
  }
  return 'done';
}

function itemNeedsHandwork(item) {
  const yes = (v) => v && !/^\s*(none|no|-|n\/a)\s*$/i.test(String(v));
  return yes(item.dori) || yes(item.plastic) || Number(item.doriRate) > 0 || Number(item.plasticRate) > 0;
}

function jobsForItem(order, jobs, idx) {
  const item = order.items[idx];
  const byIndex = jobs.filter(j => j.itemIndex === idx);
  if (byIndex.length) return byIndex;
  const byName = jobs.filter(j => j.itemIndex === undefined && (j.itemName === item.name || j.itemName === item.itemCode));
  if (byName.length) return byName;
  return jobs; // older job cards without an item link: use all of the order's cards
}

// Customer-facing tracker: which stages apply and where the order is.
function progressFor(order) {
  const stage = order.stage || legacyStage(order);
  const needsHandwork = (order.items || []).some(itemNeedsHandwork);
  const keys = ['pending', 'approved', 'cutting', 'printing', 'punching', ...(needsHandwork ? ['handwork'] : []), 'ready_dispatch', 'dispatched', 'delivered'];
  const at = keys.indexOf(stage);
  return {
    stage,
    label: STAGE_LABEL[stage] || stage,
    steps: keys.map((k, i) => ({ key: k, label: STAGE_LABEL[k], state: at < 0 ? 'todo' : i < at ? 'done' : i === at ? 'current' : 'todo' })),
    closed: ['rejected', 'cancelled'].includes(stage),
  };
}

function legacyStage(order) {
  switch (order.status) {
    case 'placed': case 'pending': return 'pending';
    case 'approved': case 'confirmed': return 'approved';
    case 'in_production': return 'cutting';
    case 'ready_dispatch': return 'ready_dispatch';
    case 'shipped': return 'dispatched';
    case 'delivered': return 'delivered';
    default: return order.status || 'pending';
  }
}

// ---------------------------------------------------------------------------
// Handwork batches (one per order item that needs dori / plastic)
// ---------------------------------------------------------------------------
function handworkRateFor(item) {
  const r = getSetting('handwork_rates');
  const yes = (v) => v && !/^\s*(none|no|-|n\/a)\s*$/i.test(String(v));
  return Math.round(((yes(item.dori) ? Number(r.doriPerPiece) || 0 : 0) + (yes(item.plastic) ? Number(r.plasticPerPiece) || 0 : 0)) * 100) / 100;
}

function ensureHandworkBatch(order, idx) {
  const id = `HW-${order.id}-${idx + 1}`;
  const existing = db.get('handwork', id);
  if (existing) return existing;
  const item = order.items[idx];
  const batch = {
    id,
    orderId: order.id,
    customerOrderId: order.customerOrderId || null,
    customerId: order.customerId,
    customerCompany: order.customerCompany,
    itemIndex: idx,
    itemName: item.name || item.itemCode || `Item ${idx + 1}`,
    itemCode: item.itemCode || null,
    brandName: item.brandName || null,
    image: item.image || null,
    dori: item.dori || null,
    plastic: item.plastic || null,
    requiredQty: Number(item.quantity) || 0,
    labourRatePerPiece: handworkRateFor(item),
    completedQty: 0,
    labourCost: 0,
    materials: [],
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  db.put('handwork', batch, 'workflow');
  return batch;
}

// ---------------------------------------------------------------------------
// Reconcile one order: work out its stage from job cards and handwork.
// ---------------------------------------------------------------------------
const LIVE_STATUSES = ['approved', 'confirmed', 'in_production', 'ready_dispatch'];

function reconcileOrder(orderId) {
  const order = db.get('orders', orderId);
  if (!order) return null;

  let stage = order.stage;
  let status = order.status;

  if (!LIVE_STATUSES.includes(order.status)) {
    stage = legacyStage(order);
  } else {
    const jobs = db.find('production', j => j.orderId === orderId);
    if (!jobs.length) {
      stage = 'approved';
      status = order.status === 'in_production' ? 'in_production' : order.status;
      if (status === 'ready_dispatch') stage = 'ready_dispatch';
    } else {
      let worst = 'ready_dispatch';
      (order.items || []).forEach((item, idx) => {
        const js = jobsForItem(order, jobs, idx);
        let s = js.map(jobStage).reduce((a, b) => (b !== 'done' && (a === 'done' || RANK[b] < RANK[a]) ? b : a), 'done');
        if (s === 'done') {
          if (itemNeedsHandwork(item)) {
            const batch = ensureHandworkBatch(order, idx);
            s = batch.status === 'completed' ? 'ready_dispatch' : 'handwork';
          } else s = 'ready_dispatch';
        }
        if (RANK[s] < RANK[worst]) worst = s;
      });
      stage = worst;
      status = stage === 'ready_dispatch' ? 'ready_dispatch' : 'in_production';
    }
  }

  if (stage === order.stage && status === order.status) return order;

  const updated = { ...order, stage, status };
  // Log stage moves on the customer timeline (not on first-time initialisation,
  // and not for approval/dispatch which their own actions already log).
  const silent = ['pending', 'approved', 'rejected', 'cancelled', 'dispatched', 'delivered'];
  if (order.stage !== undefined && stage !== order.stage && !silent.includes(stage)) {
    const label = STAGE_LABEL[stage] || stage;
    updated.timeline = [...(order.timeline || []), {
      stage: status,
      title: stage === 'ready_dispatch' ? 'Production complete - ready to dispatch' : `${label} in progress`,
      description: stage === 'ready_dispatch' ? 'All items are finished and packed for dispatch.' : `Your order is now at the ${label} stage.`,
      timestamp: nowLabel(),
      author: 'System',
      auto: true,
    }];
  }
  updated.tracking = { ...(order.tracking || {}), status: STAGE_LABEL[stage] || stage, lastUpdate: nowLabel() };
  db.put('orders', updated, 'workflow');
  return updated;
}

// Called after any batch of writes.
function afterWrite(ctx, touched) {
  const orderIds = new Set();
  for (const t of touched) {
    const rec = t.after || t.before;
    if (!rec) continue;
    if (t.coll === 'orders') orderIds.add(t.id);
    if (['production', 'handwork', 'dispatches'].includes(t.coll) && rec.orderId) orderIds.add(rec.orderId);
  }
  for (const id of orderIds) reconcileOrder(id);
}

// ---------------------------------------------------------------------------
// Dispatch → automatic draft invoice
// ---------------------------------------------------------------------------
function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }

function dispatchOrder(ctx, { orderId, carrier, trackingNumber, packages, vehicleNo, notes, items }) {
  return db.tx(() => {
    const order = db.get('orders', orderId);
    if (!order) throw Object.assign(new Error('Order not found'), { status: 404 });
    if (order.status !== 'ready_dispatch') {
      throw Object.assign(new Error(`Order is at "${STAGE_LABEL[order.stage] || order.status}", not ready to dispatch`), { status: 409 });
    }
    const lines = (order.items || []).map((it, idx) => {
      const given = (items || []).find(x => Number(x.itemIndex) === idx);
      const qty = given && Number(given.qty) >= 0 ? Number(given.qty) : Number(it.quantity) || 0;
      return { itemIndex: idx, name: it.name, qty };
    });
    const dsp = {
      id: db.nextNumber('dispatch', `DSP-${new Date().getFullYear()}-`),
      orderId, customerOrderId: order.customerOrderId || null,
      customerId: order.customerId, customerCompany: order.customerCompany,
      date: new Date().toISOString(),
      carrier: carrier || 'Self / Hand Delivery', trackingNumber: trackingNumber || '',
      packages: Number(packages) || 1, vehicleNo: vehicleNo || '', notes: notes || '',
      items: lines, by: ctx.name,
    };
    db.put('dispatches', dsp, ctx.username);

    const updated = {
      ...order, status: 'shipped', stage: 'dispatched',
      tracking: { carrier: dsp.carrier, trackingNumber: dsp.trackingNumber || dsp.id, status: 'Dispatched', lastUpdate: nowLabel() },
      timeline: [...(order.timeline || []), {
        stage: 'shipped', title: 'Order Dispatched',
        description: `Sent via ${dsp.carrier}${dsp.trackingNumber ? ` (${dsp.trackingNumber})` : ''}, ${dsp.packages} package(s).`,
        timestamp: nowLabel(), author: ctx.name,
      }],
    };
    db.put('orders', updated, ctx.username);

    let invoice = null;
    if (getSetting('company').autoInvoiceOnDispatch !== false) invoice = createDraftInvoice(order, dsp, ctx);
    return { dispatch: dsp, order: updated, invoice };
  });
}

function nextInvoiceNumber() {
  const year = new Date().getFullYear();
  // continue after the highest number already used (including legacy ones)
  let max = db.getMeta('counter:invoice', 0);
  for (const inv of db.list('invoices')) {
    const m = String(inv.id).match(new RegExp(`^INV-${year}-(\\d+)$`));
    if (m) max = Math.max(max, Number(m[1]));
  }
  let n = max + 1;
  while (db.get('invoices', `INV-${year}-${String(n).padStart(3, '0')}`)) n++;
  db.setMeta('counter:invoice', n);
  return `INV-${year}-${String(n).padStart(3, '0')}`;
}

function createDraftInvoice(order, dsp, ctx) {
  const company = getSetting('company');
  const items = dsp.items.filter(l => l.qty > 0).map(l => {
    const it = order.items[l.itemIndex] || {};
    const unitPrice = Number(it.unitPrice) || 0;
    return {
      id: it.id || `${order.id}-${l.itemIndex}`,
      itemCode: it.itemCode, name: it.name, brandName: it.brandName, type: it.type, material: it.material,
      dori: it.dori, plastic: it.plastic, image: it.image,
      quantity: l.qty, finalMadeQty: l.qty, orderedQty: Number(it.quantity) || l.qty,
      unitPrice, total: round2(l.qty * unitPrice),
      hsn: it.hsn || '4821',
      sourceOrderId: order.id, sourceCustomerOrderId: order.customerOrderId,
    };
  });
  const subtotal = round2(items.reduce((a, i) => a + i.total, 0));
  const taxRate = Number(order.taxRate ?? company.defaultTaxRate) || 0;
  const tax = round2(subtotal * taxRate / 100);
  const total = round2(subtotal + tax);
  const inv = {
    id: nextInvoiceNumber(),
    status: 'draft',
    autoGenerated: true,
    orderId: order.customerOrderId || order.id,
    orderIds: [order.customerOrderId || order.id],
    adminOrderIds: [order.id],
    dispatchId: dsp.id,
    customerId: order.customerId, customerName: order.customerName, customerCompany: order.customerCompany,
    customerPhone: order.customerPhone, customerEmail: order.customerEmail,
    issueDate: new Date().toISOString(),
    dueDate: new Date(Date.now() + (Number(company.paymentTermsDays) || 10) * 86400000).toISOString(),
    items, subtotal, taxRate, tax, shipping: 0, total, paidAmount: 0, balanceDue: total,
    notes: `Auto-generated on dispatch ${dsp.id}. Review and finalize.`,
  };
  db.put('invoices', inv, ctx ? ctx.username : 'workflow');
  return inv;
}

function finalizeInvoice(ctx, id, changes = {}) {
  return db.tx(() => {
    const inv = db.get('invoices', id);
    if (!inv) throw Object.assign(new Error('Invoice not found'), { status: 404 });
    if (inv.status !== 'draft') throw Object.assign(new Error('Invoice is already final'), { status: 409 });
    const next = { ...inv };
    if (Array.isArray(changes.items)) {
      next.items = changes.items.map(i => ({ ...i, quantity: Number(i.quantity) || 0, unitPrice: Number(i.unitPrice) || 0, total: round2((Number(i.quantity) || 0) * (Number(i.unitPrice) || 0)) }));
    }
    if (changes.taxRate !== undefined) next.taxRate = Number(changes.taxRate) || 0;
    if (changes.shipping !== undefined) next.shipping = Number(changes.shipping) || 0;
    if (changes.notes !== undefined) next.notes = changes.notes;
    next.subtotal = round2(next.items.reduce((a, i) => a + (Number(i.total) || 0), 0));
    next.tax = round2(next.subtotal * next.taxRate / 100);
    next.total = round2(next.subtotal + next.tax + (Number(next.shipping) || 0));
    next.paidAmount = 0;
    next.balanceDue = next.total;
    next.status = 'unpaid';
    next.issueDate = new Date().toISOString();
    next.finalizedBy = ctx.name;
    db.put('invoices', next, ctx.username);
    return next;
  });
}

module.exports = {
  DEFAULT_SETTINGS, STAGES, STAGE_LABEL, PROD_STEPS,
  getSetting, ensureSettings, jobStage, jobSteps, itemNeedsHandwork, progressFor,
  reconcileOrder, afterWrite, dispatchOrder, createDraftInvoice, finalizeInvoice, nextInvoiceNumber, round2, nowLabel,
};
