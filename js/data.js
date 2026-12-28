// uBMS Core Data & State Management Layer (Comprehensive ERP & OMS Architecture)
window.uBMS = window.uBMS || {};

const STAGES = [
  { key: 'pending', label: 'Awaiting Approval', color: 'amber', icon: 'clock' },
  { key: 'approved', label: 'Approved', color: 'emerald', icon: 'check-circle' },
  { key: 'rejected', label: 'Rejected', color: 'rose', icon: 'x-circle' },
  { key: 'in_production', label: 'In Production', color: 'sky', icon: 'cog' },
  { key: 'ready_dispatch', label: 'Ready to Dispatch', color: 'purple', icon: 'package' },
  { key: 'shipped', label: 'Dispatched', color: 'orange', icon: 'truck' },
  { key: 'delivered', label: 'Delivered', color: 'emerald', icon: 'check' },
  { key: 'cancelled', label: 'Cancelled', color: 'rose', icon: 'x-circle' },
  { key: 'placed', label: 'Awaiting Approval', color: 'amber', icon: 'clock' },
  { key: 'confirmed', label: 'Approved', color: 'emerald', icon: 'check-circle' }
];

// ---------------------------------------------------------------------------
// One set of status names for every screen. An order's saved `status` is broad
// (in_production); its `stage` says where it really is (printing, punching ...).
// Screens show orderStageLabel() and never the raw status. Labels match
// STAGES in server/workflow.js.
// ---------------------------------------------------------------------------
const STAGE_LABELS = {
  pending: 'Awaiting Approval', approved: 'Approved', cutting: 'Paper Cutting', printing: 'Printing', punching: 'Punching',
  handwork: 'Handwork', ready_dispatch: 'Ready to Dispatch', dispatched: 'Dispatched', delivered: 'Delivered',
  rejected: 'Rejected', cancelled: 'Cancelled'
};
const STAGE_FROM_STATUS = { placed: 'pending', pending: 'pending', approved: 'approved', confirmed: 'approved', in_production: 'cutting', ready_dispatch: 'ready_dispatch', shipped: 'dispatched', delivered: 'delivered', rejected: 'rejected', cancelled: 'cancelled' };
const FLOOR_STAGES = ['cutting', 'printing', 'punching', 'handwork'];

// The status decides, so a change shows at once; `stage` (worked out on the
// server) only adds the detail while the order is in production. An order put
// in production without job cards is still at "approved".
function orderStage(order) {
  const o = order || {};
  if (o.status === 'in_production' && (o.stage === 'approved' || FLOOR_STAGES.includes(o.stage))) return o.stage;
  return STAGE_FROM_STATUS[o.status] || o.stage || 'pending';
}
const orderStageLabel = (order) => STAGE_LABELS[orderStage(order)] || orderStage(order);

// Broad group used by filters and counts: pending, approved, in_production,
// ready_dispatch, shipped, delivered, rejected, cancelled
function orderGroup(order) {
  const s = orderStage(order);
  if (FLOOR_STAGES.includes(s)) return 'in_production';
  return s === 'dispatched' ? 'shipped' : s;
}

// Meaning of the colours: see js/theme.js
const STAGE_TONES = {
  pending: 'bg-amber-50 text-amber-800 border border-amber-200',
  approved: 'bg-brand-50 text-brand-700 border border-brand-200',
  in_production: 'bg-brand-50 text-brand-700 border border-brand-200',
  ready_dispatch: 'bg-brand-50 text-brand-700 border border-brand-200',
  shipped: 'bg-brand-50 text-brand-700 border border-brand-200',
  delivered: 'bg-emerald-100 text-emerald-800 border border-emerald-300',
  rejected: 'bg-rose-50 text-rose-700 border border-rose-200',
  cancelled: 'bg-slate-100 text-slate-600 border border-slate-200'
};
const orderStageTone = (order) => STAGE_TONES[orderGroup(order)] || STAGE_TONES.cancelled;

const INVOICE_LABELS = { paid: 'Paid', partial: 'Partly Paid', unpaid: 'Unpaid', draft: 'Draft' };
const invoiceStatusLabel = (inv) => INVOICE_LABELS[inv && inv.status] || (inv && STAGE_LABELS[inv.status]) || 'Unpaid';

const ROLES = {
  admin: {
    name: 'Super Admin / Owner',
    badge: 'bg-brand-100 text-brand-800 border-brand-200',
    description: 'Full access to all orders, invoices, financial ledgers, staff payroll, and system settings.',
    permissions: ['all']
  },
  manager: {
    name: 'Operations Manager',
    badge: 'bg-brand-100 text-brand-800 border-brand-200',
    description: 'Manage all orders, create invoices, assign staff, production flow, and handle chat.',
    permissions: ['orders_all', 'invoices_manage', 'production_manage', 'chat_manage', 'assign_staff']
  },
  fulfillment: {
    name: 'Production & Dispatch Lead',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    description: 'Manage job cards, workstation status, production line progress, and dispatch packing.',
    permissions: ['production_manage', 'orders_assigned', 'status_update']
  },
  support: {
    name: 'Customer Support Rep',
    badge: 'bg-amber-100 text-amber-800 border-amber-200',
    description: 'Account management, order lookups, customer chat, and client inquiries.',
    permissions: ['orders_view', 'chat_manage', 'customers_view']
  },
  printing: {
    name: 'Printing Press Operator',
    badge: 'bg-brand-100 text-brand-800 border-brand-200',
    description: 'Mobile operator view: Start printing, record printed sheets & wastage.',
    permissions: ['printing_operator']
  },
  punching: {
    name: 'Punching & Packing Operator',
    badge: 'bg-teal-100 text-teal-800 border-teal-200',
    description: 'Mobile operator view: Start die-punching & packing, log punched count.',
    permissions: ['punching_operator']
  },
  labourer: {
    name: 'Handwork Artisan (Dori & Plastic)',
    badge: 'bg-yellow-100 text-yellow-800 border-yellow-200',
    description: 'Mobile handwork view: View assigned batches, start & complete dori/plastic assembly.',
    permissions: ['handwork_worker']
  }
};

const HANDWORK_DEFAULTS = {
  doriRate: 0.20,
  plasticRate: 0.10,
  bufferSheetsPerProcess: 20,
  allowedDeficitMax: 40 // for 1000 order, 960 is minimum allowed (1000 - 40)
};

// ---------------------------------------------------------------------------
// Server connection. Every request carries the login cookie; the server checks
// the user's role. Saves send only the records and fields that changed, so two
// people working at the same time do not overwrite each other.
// ---------------------------------------------------------------------------
const API_HEADERS = { 'Content-Type': 'application/json', 'X-Ubms': '1' };

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: API_HEADERS,
    credentials: 'same-origin',
    cache: 'no-store',
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  let data = null;
  try { data = await res.json(); } catch (e) {}
  if (res.status === 401 && !url.startsWith('/api/auth/')) {
    window.dispatchEvent(new CustomEvent('ubms:signed-out'));
  }
  if (!res.ok) {
    const err = new Error((data && data.error) || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}
window.uBMS.api = api;

// Which field identifies a record in each collection (must match server/db.js)
const COLLECTION_KEYS = {
  orders: 'id', production: 'jobId', invoices: 'id', payments: 'id', estimates: 'id',
  messages: 'threadId', products: 'id', label_types: 'id', catalogs: 'id',
  production_cycles: 'id', inventory: 'id',
  'users.team': 'id', 'users.customers': 'id',
  'payroll.shifts': 'shiftId', 'payroll.staffSummary': 'staffId',
  'payroll.dailyAttendance': '_id', 'payroll.pieceRateLedger': 'id', 'payroll.loans': 'loanId'
};
const OBJECT_PARTS = {
  users: ['team', 'customers'],
  payroll: ['shifts', 'staffSummary', 'dailyAttendance', 'pieceRateLedger', 'loans']
};

// Last version received from / sent to the server, per collection and record.
const snapshots = {};

function recordKey(coll, rec) {
  const f = COLLECTION_KEYS[coll];
  let k = f ? rec[f] : undefined;
  if (k === undefined || k === null || k === '') k = rec._id;
  if ((k === undefined || k === null || k === '') && coll === 'payroll.dailyAttendance' && rec.date && rec.staffId) {
    k = `${rec.date}|${rec.staffId}`;
    rec._id = k;
  }
  if (k === undefined || k === null || k === '') {
    k = `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    rec._id = k;
  }
  return String(k);
}

function remember(coll, list) {
  const map = new Map();
  (list || []).forEach(rec => { if (rec && typeof rec === 'object') map.set(recordKey(coll, rec), JSON.stringify(rec)); });
  snapshots[coll] = map;
}

function rememberEntity(endpoint, data) {
  if (OBJECT_PARTS[endpoint]) {
    OBJECT_PARTS[endpoint].forEach(part => remember(`${endpoint}.${part}`, (data || {})[part]));
  } else {
    remember(endpoint, data);
  }
}

function diffCollection(coll, list) {
  const before = snapshots[coll] || new Map();
  const seen = new Set();
  const upserts = [];
  (list || []).forEach(rec => {
    if (!rec || typeof rec !== 'object') return;
    const id = recordKey(coll, rec);
    seen.add(id);
    const json = JSON.stringify(rec);
    const prevJson = before.get(id);
    if (prevJson === json) return;
    if (!prevJson) { upserts.push({ id, set: rec, isNew: true }); return; }
    const prev = JSON.parse(prevJson);
    const set = {};
    const unset = [];
    Object.keys(rec).forEach(k => { if (JSON.stringify(rec[k]) !== JSON.stringify(prev[k])) set[k] = rec[k]; });
    Object.keys(prev).forEach(k => { if (!(k in rec)) unset.push(k); });
    if (Object.keys(set).length || unset.length) upserts.push({ id, set, unset });
  });
  const deletes = [...before.keys()].filter(id => !seen.has(id));
  return { coll, upserts, deletes };
}

// Mirrors server/access.js so the browser does not ask for data the role
// cannot see (the server refuses it anyway).
const READ_PERMS = {
  orders: ['orders.view', 'production.view', 'dispatch.manage', 'billing.view', 'handwork.view'],
  production: ['production.view', 'production.costing', 'handwork.view', 'dispatch.manage'],
  invoices: ['billing.view', 'accounting.view'],
  payments: ['billing.view', 'accounting.view'],
  estimates: ['orders.view'],
  messages: ['orders.view'],
  inventory: ['inventory.view', 'production.update', 'production.plan'],
  payroll: ['payroll.view']
};
const CUSTOMER_READS = ['orders', 'invoices', 'payments', 'estimates', 'messages', 'products', 'label_types', 'catalogs', 'production_cycles', 'users'];

function canRead(endpoint) {
  const me = window.uBMS.me;
  if (!me) return true;
  if (me.kind === 'customer') return CUSTOMER_READS.includes(endpoint);
  const need = READ_PERMS[endpoint];
  return !need || need.some(p => me.permissions.includes(p));
}

async function fetchEntity(endpoint, defaultData) {
  if (!canRead(endpoint)) {
    rememberEntity(endpoint, defaultData);
    return defaultData;
  }
  try {
    const data = await api('GET', `/api/${endpoint}`);
    rememberEntity(endpoint, data);
    return data;
  } catch (e) {
    if (e.status === 403) {
      // this role is not allowed to see this collection
      rememberEntity(endpoint, defaultData);
      return defaultData;
    }
    throw e;
  }
}

async function saveEntity(endpoint, data) {
  const changes = OBJECT_PARTS[endpoint]
    ? OBJECT_PARTS[endpoint].map(part => diffCollection(`${endpoint}.${part}`, (data || {})[part]))
    : [diffCollection(endpoint, data)];
  const real = changes.filter(c => c.upserts.length || c.deletes.length);
  if (!real.length) return { saved: 0, rejected: [] };
  // optimistic: what we sent becomes the new baseline
  rememberEntity(endpoint, data);
  try {
    const result = await api('POST', '/api/sync', { changes: real });
    if (result.rejected && result.rejected.length) {
      const msg = result.rejected.map(r => r.reason).filter((v, i, a) => a.indexOf(v) === i).join('; ');
      window.dispatchEvent(new CustomEvent('ubms:save-rejected', { detail: { endpoint, message: msg, rejected: result.rejected } }));
    }
    window.dispatchEvent(new CustomEvent('ubms:saved', { detail: { endpoint, rev: result.rev } }));
    return result;
  } catch (e) {
    window.dispatchEvent(new CustomEvent('ubms:save-rejected', { detail: { endpoint, message: e.message } }));
    throw e;
  }
}

async function createOrderOnServer(order) {
  const { order: saved } = await api('POST', '/api/orders/create', { order });
  // the order now exists on the server: include it in the baseline so the
  // following saveOrders() does not send it again as new
  const snap = snapshots.orders || new Map();
  snap.set(saved.id, JSON.stringify(saved));
  snapshots.orders = snap;
  return saved;
}

const DataService = {
  createOrder: (order) => createOrderOnServer(order),
  fetchCollection: (name, def) => fetchEntity(name, def),
  fetchOrders: () => fetchEntity('orders', []),
  saveOrders: (data) => saveEntity('orders', data),

  fetchUsers: () => fetchEntity('users', { team: [], customers: [] }),
  saveUsers: (data) => saveEntity('users', data),

  fetchProducts: () => fetchEntity('products', []),
  saveProducts: (data) => saveEntity('products', data),

  fetchEstimates: () => fetchEntity('estimates', []),
  saveEstimates: (data) => saveEntity('estimates', data),

  fetchInvoices: () => fetchEntity('invoices', []),
  saveInvoices: (data) => saveEntity('invoices', data),

  fetchPayments: () => fetchEntity('payments', []),
  savePayments: (data) => saveEntity('payments', data),

  fetchProduction: () => fetchEntity('production', []),
  saveProduction: (data) => saveEntity('production', data),

  fetchPayroll: () => fetchEntity('payroll', { shifts: [], staffSummary: [], dailyAttendance: [], pieceRateLedger: [] }),
  savePayroll: (data) => saveEntity('payroll', data),

  fetchMessages: () => fetchEntity('messages', []),
  saveMessages: (data) => saveEntity('messages', data),

  fetchLabelTypes: () => fetchEntity('label_types', [
    { id: 'TYPE-TAG', name: 'Tag', materials: ['100 GSM', '200 GSM', '300 GSM'], defaultRate: 2.50 },
    { id: 'TYPE-PULABEL', name: 'PU Label', materials: ['1.2', '1.8', '2.2'], defaultRate: 14.00 }
  ]),
  saveLabelTypes: (data) => saveEntity('label_types', data),

  fetchCatalogs: () => fetchEntity('catalogs', []),
  saveCatalogs: (data) => saveEntity('catalogs', data),

  fetchInventory: () => fetchEntity('inventory', []),
  saveInventory: (data) => saveEntity('inventory', data),

  fetchProductionCycles: () => fetchEntity('production_cycles', [
    {
      id: 'CYCLE-STD-5',
      name: 'Standard 5-Step Tag Cycle',
      isDefault: true,
      steps: [
        { key: 'cutting', name: 'Paper Cutting', stepNumber: 1, description: 'Guillotine sheet cutting & sizing' },
        { key: 'printing', name: 'Printing', stepNumber: 2, description: 'Offset / digital press ink application' },
        { key: 'punching', name: 'Punching & Packing', stepNumber: 3, description: 'Die-cutting, creasing & stripping' },
        { key: 'handwork', name: 'Handwork Process', stepNumber: 4, description: 'Dori attachment & plastic seal lock' },
        { key: 'dispatch', name: 'Dispatch', stepNumber: 5, description: 'Quality check & dispatch packing' }
      ]
    }
  ]),
  saveProductionCycles: (data) => saveEntity('production_cycles', data)
};

// Financial Calculations & Ledger Engine
// Bills that count as money owed: finalized ones only. Draft (auto bills
// still to review) and cancelled invoices are left out of ledgers and dues.
// today's date here (toISOString gives yesterday before 5:30 in the morning)
function localDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
window.uBMS.localDate = localDate;

function isPostedInvoice(inv) {
  return !!inv && inv.status !== 'draft' && inv.status !== 'cancelled';
}

// Next number in a yearly series such as INV-2026-007 or PAY-2026-0042.
function nextSeriesId(prefix, records, width) {
  const year = new Date().getFullYear();
  const re = new RegExp(`^${prefix}-${year}-(\\d+)$`);
  let max = 0;
  (records || []).forEach(r => {
    const m = String((r && r.id) || '').match(re);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  return `${prefix}-${year}-${String(max + 1).padStart(width, '0')}`;
}
function nextInvoiceId(invoices) { return nextSeriesId('INV', invoices, 3); }
function nextPaymentId(payments) { return nextSeriesId('PAY', payments, 4); }

// Which (non-cancelled) invoice already bills an order item, or null.
// Newer invoices carry sourceOrderId on each line; older ones only name the
// order, so for those the item is matched by its id or name.
function findInvoiceForItem(invoices, order, item, idx) {
  if (!order) return null;
  const ids = [order.id, order.customerOrderId].filter(Boolean);
  for (const inv of invoices || []) {
    if (!inv || inv.status === 'cancelled') continue;
    const lines = inv.items || [];
    const hit = lines.some(l => {
      if (l.sourceOrderId) {
        if (l.sourceOrderId !== order.id) return false;
        if (l.sourceItemIndex !== undefined && l.sourceItemIndex !== null) return Number(l.sourceItemIndex) === idx;
        return (item.id && l.id === item.id) || (!item.id && l.name === item.name) || (order.items || []).length === 1;
      }
      const invOrders = [inv.orderId, ...(inv.orderIds || []), ...(inv.adminOrderIds || [])].filter(Boolean);
      if (!invOrders.some(x => ids.includes(x))) return false;
      return (item.id && l.id === item.id) || l.name === item.name || (order.items || []).length === 1;
    });
    if (hit) return inv;
  }
  return null;
}

function computeCustomerGeneralLedger(customerId, invoices = [], payments = []) {
  // Filter for this customer
  const custInvoices = invoices.filter(i => i.customerId === customerId && isPostedInvoice(i));
  const custPayments = payments.filter(p => p.customerId === customerId);

  // Combine into single ledger journal
  const entries = [];

  custInvoices.forEach(inv => {
    entries.push({
      id: inv.id,
      date: inv.issueDate,
      type: 'Invoice / Debit',
      refNo: inv.id,
      particulars: `Sales Invoice against Order ${inv.orderId || 'N/A'}`,
      debit: Number(inv.total) || 0,
      credit: 0
    });
  });

  custPayments.forEach(pay => {
    entries.push({
      id: pay.id,
      date: pay.date,
      type: 'Payment / Credit',
      refNo: pay.referenceNumber || pay.id,
      particulars: `Payment Received (${pay.paymentMode}) against ${pay.invoiceId || 'Account'}`,
      debit: 0,
      credit: Number(pay.amount) || 0
    });
  });

  // Sort chronologically
  entries.sort((a, b) => new Date(a.date) - new Date(b.date));

  // Compute running balance
  let runningBalance = 0;
  const journal = entries.map(entry => {
    runningBalance += (entry.debit - entry.credit);
    return {
      ...entry,
      balance: runningBalance
    };
  });

  const totalDebited = custInvoices.reduce((acc, i) => acc + (Number(i.total) || 0), 0);
  const totalCredited = custPayments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
  const closingBalance = totalDebited - totalCredited;

  return {
    journal,
    totalDebited,
    totalCredited,
    closingBalance
  };
}

function computeOutstandingLedger(customerId, invoices = [], payments = []) {
  const custInvoices = invoices.filter(i => i.customerId === customerId && isPostedInvoice(i) && Number(i.balanceDue) > 0);
  const now = new Date();

  let totalBillsDue = 0;
  let aging0to30 = 0;
  let aging31to60 = 0;
  let aging60Plus = 0;

  const unpaidBills = [];
  const partialBills = [];

  const bills = custInvoices.map(inv => {
    const due = Number(inv.balanceDue) || 0;
    const paid = Number(inv.paidAmount) || 0;
    const total = Number(inv.total) || 0;
    totalBillsDue += due;

    const issueDate = new Date(inv.issueDate);
    const diffDays = Math.max(0, Math.floor((now - issueDate) / (1000 * 60 * 60 * 24)));
    const isOverdue = inv.dueDate ? new Date(inv.dueDate) < now : diffDays > 10;
    const overdueDays = inv.dueDate ? Math.max(0, Math.floor((now - new Date(inv.dueDate)) / (1000 * 60 * 60 * 24))) : Math.max(0, diffDays - 10);

    if (diffDays <= 30) {
      aging0to30 += due;
    } else if (diffDays <= 60) {
      aging31to60 += due;
    } else {
      aging60Plus += due;
    }

    const billType = (inv.status === 'partial' || paid > 0) ? 'partial' : 'unpaid';
    const billObj = {
      ...inv,
      itemKind: 'bill',
      billType,
      statusLabel: billType === 'partial' ? 'Partially Paid' : 'Unpaid',
      total,
      paidAmount: paid,
      balanceDue: due,
      balanceEffect: due, // Positive debit on outstanding
      diffDays,
      isOverdue,
      overdueDays
    };

    if (billType === 'partial') {
      partialBills.push(billObj);
    } else {
      unpaidBills.push(billObj);
    }

    return billObj;
  });

  // Extract Payments on Account (Unallocated / Advance receipts)
  const custPayments = (payments || []).filter(p => p.customerId === customerId);
  const paymentsOnAccount = custPayments.filter(p => {
    const invId = (p.invoiceId || '').trim().toLowerCase();
    return !invId || invId === 'general account' || invId === 'on account' || invId === 'n/a' || invId === 'advance' || invId === 'account' || invId.includes('account');
  }).map(p => ({
    id: p.id,
    itemKind: 'payment',
    type: 'payment_on_account',
    billType: 'payment_on_account',
    statusLabel: 'Payment on Account',
    date: p.date,
    amount: Number(p.amount) || 0,
    total: Number(p.amount) || 0,
    paidAmount: Number(p.amount) || 0,
    balanceDue: 0,
    balanceEffect: -(Number(p.amount) || 0), // Credit reduction on outstanding
    paymentMode: p.paymentMode || 'Cash',
    referenceNumber: p.referenceNumber || p.id,
    orderId: p.referenceNumber || 'On Account',
    receivedBy: p.receivedBy || '',
    notes: p.notes || 'Payment on Account (Advance)'
  }));

  const totalPaymentOnAccount = paymentsOnAccount.reduce((sum, p) => sum + p.amount, 0);
  const netOutstanding = totalBillsDue - totalPaymentOnAccount;

  // Unified breakdown items: Bills + Payments on Account
  const breakdownItems = [
    ...bills,
    ...paymentsOnAccount
  ].sort((a, b) => new Date(b.date || b.issueDate) - new Date(a.date || a.issueDate));

  return {
    bills,
    unpaidBills,
    partialBills,
    paymentsOnAccount,
    breakdownItems,
    totalBillsDue,
    totalPaymentOnAccount,
    netOutstanding,
    totalOutstanding: totalBillsDue,
    aging0to30,
    aging31to60,
    aging60Plus
  };
}

function formatCurrency(amount) {
  const num = Number(amount) || 0;
  return '₹' + num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDate(isoOrDateStr) {
  if (!isoOrDateStr) return 'N/A';
  try {
    const d = new Date(isoOrDateStr);
    if (isNaN(d.getTime())) return isoOrDateStr;
    return d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  } catch (e) {
    return isoOrDateStr;
  }
}

// Generate customer abbreviation code (e.g. "MG Creation" -> "MGC", "Raymond" -> "RAY")
function generateCustomerAbbr(companyOrName) {
  if (!companyOrName) return 'ITM';
  if (typeof companyOrName === 'object') {
    if (companyOrName.abbr) return companyOrName.abbr;
    companyOrName = companyOrName.company || companyOrName.name;
  }
  const clean = String(companyOrName).replace(/[^a-zA-Z0-9\s]/g, '').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'ITM';

  const known = {
    'MG CREATION': 'MGC',
    'AARIYA CREATION': 'ARC',
    'TAGX': 'TGX',
    'D TAG': 'DTAG'
  };
  const upper = clean.toUpperCase();
  if (known[upper]) return known[upper];

  let abbr = '';
  if (words.length === 1) {
    abbr = words[0].slice(0, 3).toUpperCase();
  } else {
    if (words[0].length <= 3 && words[0] === words[0].toUpperCase()) {
      abbr = words[0] + words.slice(1).map(w => w[0].toUpperCase()).join('');
    } else {
      abbr = words.map(w => w[0].toUpperCase()).join('');
    }
  }

  abbr = abbr.replace(/[^A-Z0-9]/g, '');
  if (abbr.length > 4) abbr = abbr.slice(0, 4);
  if (abbr.length < 2) abbr = (clean.slice(0, 3)).toUpperCase();
  return abbr || 'ITM';
}

// Generate customer-side order ID (e.g. "MGC01", "MGC02", "ARC01")
function getNextCustomerOrderId(customerOrCompanyOrAbbr, orders = []) {
  let abbr = 'ITM';
  if (typeof customerOrCompanyOrAbbr === 'string') {
    abbr = generateCustomerAbbr(customerOrCompanyOrAbbr);
  } else if (customerOrCompanyOrAbbr && typeof customerOrCompanyOrAbbr === 'object') {
    abbr = customerOrCompanyOrAbbr.abbr || generateCustomerAbbr(customerOrCompanyOrAbbr.company || customerOrCompanyOrAbbr.name);
  }

  let maxNum = 0;
  // Match MGC01 at the end of order ID or in customerOrderId: e.g. TGRS01-ORD-2026-MGC01 or MGC01 or ORD-MGC01
  const regex = new RegExp(`(?:^|[-_])${abbr}[-_]?([0-9]+)$`, 'i');

  (orders || []).forEach(o => {
    if (!o) return;
    const cid = o.customerOrderId || o.id || '';
    const match = cid.match(regex);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxNum) {
        maxNum = num;
      }
    }
  });

  const nextNum = maxNum + 1;
  return `${abbr}${String(nextNum).padStart(2, '0')}`;
}

// Generate full Admin master order ID: TGRS01-ORD-2026-MGC01
function getNextAdminOrderId(customerOrCompanyOrAbbr, orders = []) {
  const custOrderId = getNextCustomerOrderId(customerOrCompanyOrAbbr, orders);
  
  let maxGlobal = 0;
  const tgrsRegex = /^TGRS([0-9]+)/i;

  (orders || []).forEach(o => {
    if (!o) return;
    const match = (o.id || '').match(tgrsRegex);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxGlobal) {
        maxGlobal = num;
      }
    }
  });

  if (maxGlobal === 0 && Array.isArray(orders) && orders.length > 0) {
    maxGlobal = orders.length;
  }

  const nextGlobal = maxGlobal + 1;
  const year = 2026;
  return `TGRS${String(nextGlobal).padStart(2, '0')}-ORD-${year}-${custOrderId}`;
}

// Generate unique sequential item code for a customer (e.g. "MGC01", "MGC02")
function getNextItemCode(abbr, orders = [], stagedItems = []) {
  if (!abbr) abbr = 'ITM';
  let maxNum = 0;
  const regex = new RegExp(`^${abbr}[-_]?(\\d+)$`, 'i');

  const checkItem = (item) => {
    if (!item) return;
    const code = item.itemCode || item.name || '';
    const match = code.match(regex);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxNum) {
        maxNum = num;
      }
    }
  };

  (orders || []).forEach(o => (o.items || []).forEach(checkItem));
  (stagedItems || []).forEach(checkItem);

  const nextNum = maxNum + 1;
  return `${abbr}${String(nextNum).padStart(2, '0')}`;
}

window.uBMS.STAGES = STAGES;
Object.assign(window.uBMS, { STAGE_LABELS, orderStage, orderStageLabel, orderStageTone, orderGroup, invoiceStatusLabel });
window.uBMS.ROLES = ROLES;
window.uBMS.HANDWORK_DEFAULTS = HANDWORK_DEFAULTS;
window.uBMS.DataService = DataService;
window.uBMS.computeCustomerGeneralLedger = computeCustomerGeneralLedger;
window.uBMS.isPostedInvoice = isPostedInvoice;
window.uBMS.nextInvoiceId = nextInvoiceId;
window.uBMS.nextPaymentId = nextPaymentId;
window.uBMS.findInvoiceForItem = findInvoiceForItem;
window.uBMS.computeOutstandingLedger = computeOutstandingLedger;
window.uBMS.formatCurrency = formatCurrency;
window.uBMS.formatDate = formatDate;
window.uBMS.generateCustomerAbbr = generateCustomerAbbr;
window.uBMS.getNextItemCode = getNextItemCode;
window.uBMS.getNextCustomerOrderId = getNextCustomerOrderId;
window.uBMS.getNextAdminOrderId = getNextAdminOrderId;
window.uBMS.getNextOrderId = getNextAdminOrderId;


// Format Item Name according to formula: {Customer Abrevation}_{item_type}_{Brand Name}_{x}
function formatItemName(customerAbbr, itemType, brandName, itemIndex) {
  const abbr = (customerAbbr || 'ITM').trim().toUpperCase();
  const cleanType = (itemType || 'Item').trim().replace(/\s+/g, '_');
  const cleanBrand = (brandName && brandName.trim()) ? brandName.trim().replace(/\s+/g, '_') : 'Brand';
  const index = itemIndex || 1;
  return `${abbr}_${cleanType}_${cleanBrand}_${index}`;
}

// Calculate increasing number variable 'x' for items per customer
function getCustomerNextItemIndex(customer, orders = [], stagedItems = []) {
  if (!customer) return 1;
  const custId = customer.id;
  const custEmail = customer.email;
  const custName = customer.name;
  const custCompany = customer.company;
  const custAbbr = customer.abbr || generateCustomerAbbr(custCompany || custName);

  let maxIndex = 0;
  let totalCustomerItems = 0;

  // Regex to match item names ending in _(\d+) or formatted as {abbr}_{type}_{brand}_{x}
  const patternRegex = new RegExp(`^${custAbbr}_.+_(\\d+)$`, 'i');
  const genericIndexRegex = /_(\d+)$/;

  const inspectItem = (item) => {
    if (!item) return;
    totalCustomerItems++;
    const name = item.name || item.itemName || item.itemCode || '';

    const exactMatch = name.match(patternRegex);
    if (exactMatch) {
      const val = parseInt(exactMatch[1], 10);
      if (!isNaN(val) && val > maxIndex) {
        maxIndex = val;
      }
      return;
    }

    const genericMatch = name.match(genericIndexRegex);
    if (genericMatch) {
      const val = parseInt(genericMatch[1], 10);
      if (!isNaN(val) && val > maxIndex) {
        maxIndex = val;
      }
    }
  };

  (orders || []).forEach(o => {
    const isThisCust = (custId && o.customerId === custId) ||
                       (custEmail && o.customerEmail === custEmail) ||
                       (custName && o.customerName === custName) ||
                       (custCompany && o.customerCompany === custCompany);
    if (isThisCust && Array.isArray(o.items)) {
      o.items.forEach(inspectItem);
    }
  });

  (stagedItems || []).forEach(inspectItem);

  return Math.max(maxIndex + 1, totalCustomerItems + 1);
}

window.uBMS.formatItemName = formatItemName;
window.uBMS.getCustomerNextItemIndex = getCustomerNextItemIndex;

// Clean customer-facing order ID helper: extracts client order ID (e.g. "MGC01", "MGC01, MGC02")
function getCustomerFacingOrderId(orderOrId) {
  if (!orderOrId) return '';
  if (typeof orderOrId === 'object') {
    if (orderOrId.customerOrderId) return orderOrId.customerOrderId;
    if (orderOrId.orderId) return getCustomerFacingOrderId(orderOrId.orderId);
    if (orderOrId.id && !orderOrId.id.startsWith('INV-')) return getCustomerFacingOrderId(orderOrId.id);
    return '';
  }
  const str = String(orderOrId).trim();
  if (str.includes(',')) {
    return str.split(',').map(s => getCustomerFacingOrderId(s.trim())).filter(Boolean).join(', ');
  }
  if (/^TGRS\d*-ORD-[\d]+-(.+)$/i.test(str)) {
    return str.replace(/^TGRS\d*-ORD-[\d]+-/i, '');
  }
  if (/^TGRS\d*-(.+)$/i.test(str)) {
    return str.replace(/^TGRS\d*-/i, '');
  }
  const parts = str.split('-');
  if (parts.length > 2 && /^[A-Z]{2,4}\d+$/i.test(parts[parts.length - 1])) {
    return parts[parts.length - 1];
  }
  return str;
}
window.uBMS.getCustomerFacingOrderId = getCustomerFacingOrderId;

// --- TWO-TIER NAVIGATION ARCHITECTURE (Left Groups + Top Sub-Nav) ---
const CUSTOMER_NAV_GROUPS = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    defaultTab: 'dashboard',
    tabs: [
      { key: 'dashboard', label: 'Dashboard Overview' }
    ]
  },
  {
    id: 'orders',
    label: 'Orders',
    defaultTab: 'order_register',
    tabs: [
      { key: 'place_order', label: 'Place Order' },
      { key: 'order_register', label: 'Order Register' }
    ]
  },
  {
    id: 'billing',
    label: 'Billing',
    defaultTab: 'invoice_list',
    tabs: [
      { key: 'invoice_list', label: 'Invoice List' },
      { key: 'invoice_register', label: 'Invoice Register' },
      { key: 'outstanding_ledger', label: 'Outstanding Ledger' },
      { key: 'general_ledger', label: 'General Ledger' }
    ]
  },
  {
    id: 'support',
    label: 'Support',
    defaultTab: 'chat',
    tabs: [
      { key: 'chat', label: 'Chat with Acc Manager' }
    ]
  }
];

// Every tab names the permission needed to see it (see server/roles.js).
// The server enforces the same permissions on the data itself.
const ALL_ADMIN_NAV_GROUPS = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    defaultTab: 'dashboard',
    tabs: [
      { key: 'dashboard', label: 'Dashboard Overview', perm: ['orders.view'] }
    ]
  },
  {
    id: 'mywork',
    label: 'My Work',
    defaultTab: 'my_punch',
    tabs: [
      { key: 'my_punch', label: 'Punch In / Out', perm: ['self.punch'] },
      { key: 'my_payslip', label: 'My Attendance & Pay', perm: ['self.payroll'] },
      { key: 'my_leave', label: 'My Leave & Requests', perm: ['self.payroll'] }
    ]
  },
  {
    id: 'orders',
    label: 'Orders',
    defaultTab: 'all_orders',
    tabs: [
      { key: 'place_order', label: 'Place Order', perm: ['orders.create'] },
      { key: 'all_orders', label: 'Order Register', perm: ['orders.view'] },
      { key: 'order_pipeline', label: 'Live Order Pipeline', perm: ['orders.view', 'production.view', 'dispatch.manage'] }
    ]
  },
  {
    id: 'operations',
    label: 'Production',
    defaultTab: 'prod_floor',
    tabs: [
      { key: 'prod_floor', label: 'Production Floor', perm: ['production.view'] },
      { key: 'prod_costing', label: 'Costing Register', perm: ['production.costing'] },
      { key: 'inventory', label: 'Raw Materials & Stock', perm: ['inventory.view'] },
      { key: 'label_config', label: 'Paper Catalogs & Types', perm: ['inventory.manage'] }
    ]
  },
  {
    id: 'handwork',
    label: 'Handwork',
    defaultTab: 'hw_board',
    tabs: [
      { key: 'hw_board', label: 'Handwork Batches', perm: ['handwork.view'] },
      { key: 'hw_costing', label: 'Handwork Costing', perm: ['handwork.costing'] }
    ]
  },
  {
    id: 'dispatch',
    label: 'Dispatch',
    defaultTab: 'dispatch_queue',
    tabs: [
      { key: 'dispatch_queue', label: 'Ready to Dispatch', perm: ['dispatch.manage'] }
    ]
  },
  {
    id: 'billing',
    label: 'Billing',
    defaultTab: 'bill_drafts',
    tabs: [
      { key: 'bill_drafts', label: 'Auto Bills to Review', section: 'Bills', perm: ['billing.manage'] },
      { key: 'create_invoice', label: 'Create Invoice', section: 'Bills', perm: ['billing.manage'] },
      { key: 'invoice_list', label: 'Invoice List', section: 'Bills', perm: ['billing.view'] },
      { key: 'invoice_register', label: 'Invoice Register', section: 'Bills', perm: ['billing.view'] },
      { key: 'payment_in', label: 'Payment In', section: 'Payments', perm: ['billing.manage'] },
      { key: 'general_ledger', label: 'General Ledger', section: 'Payments', perm: ['billing.view'] },
      { key: 'outstanding_ledger', label: 'Outstanding Ledger', section: 'Payments', perm: ['billing.view'] }
    ]
  },
  {
    id: 'accounting',
    label: 'Accounting',
    defaultTab: 'acc_overview',
    tabs: [
      { key: 'acc_overview', label: 'Overview & P&L', perm: ['accounting.view'] },
      { key: 'acc_expenses', label: 'Expenses', perm: ['accounting.view'] },
      { key: 'acc_purchases', label: 'Purchases & Vendors', perm: ['accounting.view'] },
      { key: 'acc_cashbook', label: 'Cash & Bank Book', perm: ['accounting.view'] },
      { key: 'acc_order_profit', label: 'Profit per Order', perm: ['accounting.view'] },
      { key: 'acc_gst', label: 'GST Summary', perm: ['accounting.view'] }
    ]
  },
  {
    id: 'attendance_payroll',
    label: 'Attendance & Payroll',
    defaultTab: 'payroll_month',
    menuSections: ['Setup'], // rarely used: shown as one dropdown button
    tabs: [
      // `section` groups the tabs under small headings in the top bar
      { key: 'daily_attendance', label: 'Daily Attendance', section: 'Attendance', perm: ['payroll.view'] },
      { key: 'leave_requests', label: 'Leave & Requests', section: 'Attendance', perm: ['payroll.view'] },
      { key: 'ot_approvals', label: 'Overtime Approvals', section: 'Attendance', perm: ['ot.approve'] },
      { key: 'payroll_month', label: 'Monthly Payroll', section: 'Payroll', perm: ['payroll.view'] },
      { key: 'payroll_reports', label: 'Payroll Reports', section: 'Payroll', perm: ['payroll.view'] },
      { key: 'advances', label: 'Loans & Advances', section: 'Payroll', perm: ['payroll.view'] },
      { key: 'employees', label: 'Employees', section: 'Staff', perm: ['payroll.view'] },
      { key: 'change_history', label: 'Change History', section: 'Staff', perm: ['payroll.view'] },
      { key: 'shift_management', label: 'Shifts', section: 'Setup', perm: ['payroll.view'] },
      { key: 'payroll_rules', label: 'Payroll Rules', section: 'Setup', perm: ['payroll.view', 'settings.manage'] },
      { key: 'face_enroll', label: 'Face Punch', section: 'Setup', perm: ['face.enroll', 'users.manage'] }
    ]
  },
  {
    id: 'settings',
    label: 'Settings',
    defaultTab: 'users_access',
    tabs: [
      { key: 'users_access', label: 'Users & Access', perm: ['users.manage'] },
      { key: 'company_settings', label: 'Company & Rates', perm: ['settings.manage'] }
    ]
  }
];

// Filtered copy for the signed-in user (same array object, updated in place).
const ADMIN_NAV_GROUPS = [];
function applyNavPermissions(permissions) {
  const perms = new Set(permissions || []);
  const allowed = (tab) => !tab.perm || tab.perm.some(p => perms.has(p));
  const filtered = ALL_ADMIN_NAV_GROUPS.map(g => {
    const tabs = g.tabs.filter(allowed);
    if (!tabs.length) return null;
    const defaultTab = tabs.some(t => t.key === g.defaultTab) ? g.defaultTab : tabs[0].key;
    return { ...g, tabs, defaultTab };
  }).filter(Boolean);
  ADMIN_NAV_GROUPS.splice(0, ADMIN_NAV_GROUPS.length, ...filtered);
  return ADMIN_NAV_GROUPS;
}
function firstAllowedTab() {
  const g = ADMIN_NAV_GROUPS[0];
  return g ? g.defaultTab : 'my_punch';
}
function canSeeTab(tab) {
  return ADMIN_NAV_GROUPS.some(g => g.tabs.some(t => t.key === tab));
}

function getCustomerGroupForTab(tab) {
  if (tab === 'profile') return 'dashboard';
  if (['invoice_list', 'invoice_register', 'outstanding_ledger', 'general_ledger'].includes(tab)) return 'billing';
  const grp = CUSTOMER_NAV_GROUPS.find(g => g.tabs.some(t => t.key === tab));
  return grp ? grp.id : 'orders';
}

function getAdminGroupForTab(tab) {
  if (tab === 'profile') return 'dashboard';
  if (['all_invoices', 'payments', 'ledgers'].includes(tab)) return 'billing';
  if (['payroll', 'payroll_register', 'attendance_reports', 'attendance_dashboard', 'staff_loans', 'face_report'].includes(tab)) return 'attendance_payroll';
  if (tab === 'production') return 'operations';
  const grp = ALL_ADMIN_NAV_GROUPS.find(g => g.tabs.some(t => t.key === tab));
  return grp ? grp.id : 'orders';
}

window.uBMS.CUSTOMER_NAV_GROUPS = CUSTOMER_NAV_GROUPS;
window.uBMS.ADMIN_NAV_GROUPS = ADMIN_NAV_GROUPS;
window.uBMS.ALL_ADMIN_NAV_GROUPS = ALL_ADMIN_NAV_GROUPS;
window.uBMS.applyNavPermissions = applyNavPermissions;
window.uBMS.firstAllowedTab = firstAllowedTab;
window.uBMS.canSeeTab = canSeeTab;
window.uBMS.getCustomerGroupForTab = getCustomerGroupForTab;
window.uBMS.getAdminGroupForTab = getAdminGroupForTab;
