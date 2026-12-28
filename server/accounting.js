'use strict';
// Accounting: vendors, purchases (supplier bills), expenses, cash & bank book,
// profit & loss, GST summary and profit per order.

const crypto = require('node:crypto');
const db = require('./db');
const engine = require('./payrollEngine');
const { httpError } = require('./auth');
const wf = require('./workflow');
const ops = require('./operations');

const r2 = wf.round2;
const newId = (p) => `${p}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
// the factory's own date: a time saved as UTC (…T20:00Z) belongs to the next day here
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (iso) => {
  const s = String(iso || '');
  const d = s.length > 10 ? new Date(s) : null;
  return d && !isNaN(d) ? localDay(d) : s.slice(0, 10);
};
// goods value of a bill before GST, after its discount (old bills only have the total)
const netSale = (i) => r2((Number(i.total) || 0) - (Number(i.tax) || 0));
const inRange = (d, from, to) => (!from || day(d) >= from) && (!to || day(d) <= to);

const EXPENSE_CATEGORIES = [
  'Electricity', 'Rent', 'Ink & Chemicals', 'Plates & Dies', 'Machine Repair', 'Transport & Courier',
  'Packing Material', 'Salary & Wages', 'Staff Welfare', 'Office & Stationery', 'Telephone & Internet',
  'Bank Charges', 'Professional Fees', 'Taxes & Licences', 'Miscellaneous',
];
const PAY_MODES = ['Cash', 'Bank Transfer', 'UPI', 'Cheque'];
const accountOf = (mode) => (String(mode || '').toLowerCase() === 'cash' ? 'cash' : 'bank');

// ---------------------------------------------------------------------------
// Vendors
// ---------------------------------------------------------------------------
function saveVendor(ctx, v) {
  if (!v.name) throw httpError(400, 'Vendor name is required');
  const rec = {
    id: v.id || newId('VEN'), name: String(v.name).trim(), phone: v.phone || '', gstin: v.gstin || '',
    address: v.address || '', category: v.category || 'Paper & Board',
  };
  return db.tx(() => db.put('vendors', { ...(db.get('vendors', rec.id) || {}), ...rec }, ctx.username));
}

// ---------------------------------------------------------------------------
// Purchases (supplier bills). Paper lines linked to a catalog add to stock.
// ---------------------------------------------------------------------------
function savePurchase(ctx, p) {
  return db.tx(() => {
    const vendor = db.get('vendors', p.vendorId);
    if (!vendor) throw httpError(400, 'Choose a vendor');
    const items = (p.items || []).filter(i => i && i.name && Number(i.qty) > 0).map(i => ({
      name: String(i.name), category: i.category || 'Raw Material', catalogId: i.catalogId || null,
      qty: Number(i.qty), unit: i.unit || 'Nos', rate: Number(i.rate) || 0, amount: r2(Number(i.qty) * (Number(i.rate) || 0)),
    }));
    if (!items.length) throw httpError(400, 'Add at least one item');
    if (p.id && db.get('purchases', p.id)) throw httpError(409, 'Purchases cannot be edited; delete and re-enter');
    const subtotal = r2(items.reduce((a, i) => a + i.amount, 0));
    const taxRate = Number(p.taxRate) || 0;
    const tax = r2(subtotal * taxRate / 100);
    const total = r2(subtotal + tax + (Number(p.otherCharges) || 0));
    const paidNow = Math.min(Number(p.paidAmount) || 0, total);
    const date = p.date || localDay();
    const rec = {
      id: newId('PUR'), billNo: p.billNo || '', date, vendorId: vendor.id, vendorName: vendor.name, vendorGstin: vendor.gstin,
      items, subtotal, taxRate, tax, otherCharges: Number(p.otherCharges) || 0, total,
      payments: paidNow > 0 ? [{ id: newId('PP'), date, amount: paidNow, mode: p.paymentMode || 'Bank Transfer', ref: p.paymentRef || '' }] : [],
      paidAmount: paidNow, balance: r2(total - paidNow), status: paidNow >= total ? 'paid' : paidNow > 0 ? 'partial' : 'unpaid',
      notes: p.notes || '', enteredBy: ctx.name, stockAdded: false,
    };
    // stock in for paper catalog lines
    for (const it of items) {
      if (!it.catalogId) continue;
      const cat = db.get('catalogs', it.catalogId);
      if (!cat) continue;
      const updated = { ...cat, stockSheets: (Number(cat.stockSheets) || 0) + it.qty };
      if (p.updateRates) updated.sheetRate = it.rate;
      db.put('catalogs', updated, ctx.username);
      rec.stockAdded = true;
    }
    db.put('purchases', rec, ctx.username);
    return rec;
  });
}

function payPurchase(ctx, purchaseId, { amount, mode, date, ref }) {
  return db.tx(() => {
    const p = db.get('purchases', purchaseId);
    if (!p) throw httpError(404, 'Purchase not found');
    const amt = Number(amount);
    if (!(amt > 0)) throw httpError(400, 'Enter an amount');
    if (amt > p.balance + 0.001) throw httpError(400, `Only ${p.balance} is due on this bill`);
    const payments = [...(p.payments || []), { id: newId('PP'), date: date || localDay(), amount: amt, mode: mode || 'Bank Transfer', ref: ref || '' }];
    const paidAmount = r2(payments.reduce((a, x) => a + x.amount, 0));
    const next = { ...p, payments, paidAmount, balance: r2(p.total - paidAmount), status: paidAmount >= p.total ? 'paid' : 'partial' };
    db.put('purchases', next, ctx.username);
    return next;
  });
}

// ---------------------------------------------------------------------------
// Expenses and manual cash / bank entries
// ---------------------------------------------------------------------------
function saveExpense(ctx, e) {
  const amount = Number(e.amount);
  if (!(amount > 0)) throw httpError(400, 'Enter an amount');
  if (!e.category) throw httpError(400, 'Choose a category');
  const rec = {
    id: e.id || newId('EXP'), date: e.date || localDay(),
    category: e.category, amount: r2(amount), mode: e.mode || 'Cash', paidTo: e.paidTo || '',
    billNo: e.billNo || '', notes: e.notes || '', orderId: e.orderId || null, enteredBy: ctx.name,
  };
  return db.tx(() => db.put('expenses', rec, ctx.username));
}

function saveCashEntry(ctx, c) {
  const amount = Number(c.amount);
  if (!(amount > 0)) throw httpError(400, 'Enter an amount');
  if (!['cash', 'bank'].includes(c.account)) throw httpError(400, 'Account must be cash or bank');
  if (!['in', 'out'].includes(c.type)) throw httpError(400, 'Type must be in or out');
  const rec = {
    id: c.id || newId('CB'), date: c.date || localDay(), account: c.account, type: c.type,
    amount: r2(amount), narration: c.narration || '', kind: c.kind || 'manual', enteredBy: ctx.name,
  };
  return db.tx(() => db.put('cash_book', rec, ctx.username));
}

function deleteRecord(ctx, coll, id) {
  if (!['expenses', 'purchases', 'cash_book', 'vendors'].includes(coll)) throw httpError(400, 'Cannot delete that');
  if (coll === 'vendors' && db.find('purchases', p => p.vendorId === id).length) throw httpError(409, 'Vendor has purchases; cannot delete');
  return db.tx(() => {
    // a deleted purchase takes back the paper it added to stock (it is
    // re-entered when it was wrong, which would otherwise add it twice)
    const rec = coll === 'purchases' ? db.get(coll, id) : null;
    if (rec && rec.stockAdded) {
      for (const it of rec.items || []) {
        const cat = it.catalogId ? db.get('catalogs', it.catalogId) : null;
        if (cat) db.put('catalogs', { ...cat, stockSheets: Math.max(0, (Number(cat.stockSheets) || 0) - it.qty) }, ctx.username);
      }
    }
    return db.remove(coll, id, ctx.username);
  });
}

// ---------------------------------------------------------------------------
// Customer receipts. The receipt and the bill it is set off against are saved
// together, from the bill as it is now, so two people taking payments at the
// same time cannot overwrite each other and a bill is never marked paid
// without its receipt.
// ---------------------------------------------------------------------------
function nextReceiptId() {
  const year = new Date().getFullYear();
  const re = new RegExp(`^PAY-${year}-(\\d+)$`);
  let max = db.getMeta('counter:receipt', 0);
  for (const p of db.list('payments')) { const m = String(p.id).match(re); if (m) max = Math.max(max, Number(m[1])); }
  db.setMeta('counter:receipt', max + 1);
  return `PAY-${year}-${String(max + 1).padStart(4, '0')}`;
}
const billStatus = (total, paid) => (paid >= total - 0.004 ? 'paid' : paid > 0 ? 'partial' : 'unpaid');

function receivePayment(ctx, b) {
  return db.tx(() => {
    const customer = db.get('users.customers', b.customerId);
    if (!customer) throw httpError(400, 'Choose the customer who paid');
    const amount = r2(b.amount);
    if (!(amount > 0)) throw httpError(400, 'Enter the amount received');
    const inv = b.invoiceId ? db.get('invoices', b.invoiceId) : null;
    if (b.invoiceId && (!inv || inv.customerId !== customer.id)) throw httpError(400, 'That bill does not belong to this customer');
    if (inv && ['draft', 'cancelled'].includes(inv.status)) throw httpError(409, `${inv.id} is not a final bill`);
    const due = inv ? Math.max(0, r2(inv.balanceDue)) : 0;
    if (inv && !(due > 0)) throw httpError(409, `${inv.id} is already paid`);
    const applied = inv ? Math.min(amount, due) : amount;
    const extra = r2(amount - applied);
    const base = {
      customerId: customer.id, customerName: customer.name, customerCompany: customer.company,
      orderId: inv ? (inv.orderId || 'N/A') : 'N/A', date: new Date().toISOString(),
      paymentMode: String(b.paymentMode || 'Cash').slice(0, 40), referenceNumber: String(b.referenceNumber || '').trim().slice(0, 80),
      receivedBy: ctx.name,
    };
    const notes = String(b.notes || '').trim().slice(0, 300);
    const receipts = [db.put('payments', { id: nextReceiptId(), ...base, invoiceId: inv ? inv.id : 'General Account', amount: applied, notes }, ctx.username)];
    if (extra > 0) {
      receipts.push(db.put('payments', { id: nextReceiptId(), ...base, invoiceId: 'General Account', amount: extra,
        notes: `Excess over ${inv.id} kept on account${notes ? ` - ${notes}` : ''}` }, ctx.username));
    }
    let invoice = null;
    if (inv) {
      const paidAmount = r2((Number(inv.paidAmount) || 0) + applied);
      const balanceDue = r2(due - applied);
      invoice = db.put('invoices', { ...inv, paidAmount, balanceDue, status: balanceDue > 0 ? 'partial' : 'paid' }, ctx.username);
    }
    return { receipts, invoice };
  });
}

// A receipt entered by mistake: removed, and the bill it paid is due again.
function cancelReceipt(ctx, id, { reason } = {}) {
  if (!String(reason || '').trim()) throw httpError(400, 'Give the reason');
  return db.tx(() => {
    const p = db.get('payments', id);
    if (!p) throw httpError(404, 'Receipt not found');
    const inv = db.get('invoices', p.invoiceId);
    let invoice = null;
    if (inv) {
      const amount = Number(p.amount) || 0;
      const paidAmount = Math.max(0, r2((Number(inv.paidAmount) || 0) - amount));
      const balanceDue = Math.min(Number(inv.total) || 0, r2((Number(inv.balanceDue) || 0) + amount));
      invoice = db.put('invoices', { ...inv, paidAmount, balanceDue, status: billStatus(Number(inv.total) || 0, paidAmount) }, ctx.username);
    }
    db.remove('payments', id, ctx.username);
    db.audit(ctx.username, 'receipt-cancelled', 'payments', id, { reason: String(reason).trim().slice(0, 200), receipt: p });
    return { cancelled: id, invoice };
  });
}

// ---------------------------------------------------------------------------
// Cash & bank book: every money movement in one place, with running balance.
// ---------------------------------------------------------------------------
// Salaries paid from the Monthly Payroll screen (approved months).
// net = money paid out; earnedExPiece = wage cost excluding piece work
// (piece work is counted from handwork entries).
function salaryPayments() {
  const out = [];
  // each part of a salary payment is its own entry; the first part also carries
  // the advance / EMI recovered, so the wage cost adds up to what was earned
  const parts = (l, run, label, extra) => {
    const list = engine.paymentsOf(l);
    list.forEach((p, i) => out.push({ date: p.date, amount: p.amount, mode: p.mode, name: label, staffId: l.staffId, month: run.month,
      earnedExPiece: r2(p.amount + (i === 0 ? extra : 0)) }));
  };
  for (const run of db.list('payroll_runs')) {
    for (const l of run.lines || []) parts(l, run, l.name, r2((l.deductions.advance || 0) + (l.deductions.emi || 0)));
    for (const h of Object.values(run.half1 || {})) parts(h, run, `${h.name} (1–15)`, r2(h.deductions.advance || 0));
  }
  for (const st of db.list('settlements')) {
    const earned = r2(st.wages + st.encash + st.additions.reduce((a, x) => a + x.amount, 0) - st.deductions.reduce((a, x) => a + x.amount, 0));
    const piece = r2(st.monthRows.reduce((a, m) => a + (m.pieceRate || 0), 0));
    out.push({ date: st.paidOn, amount: Math.max(0, st.net), mode: st.mode, name: `${st.name} (full & final)`, staffId: st.staffId, month: 'F&F', earnedExPiece: r2(earned - piece) });
  }
  return out;
}

function cashBook({ from, to, account } = {}) {
  const opening = wf.getSetting('accounts_opening') || {};
  const rows = [];
  for (const p of db.list('payments')) {
    rows.push({ date: day(p.date), account: accountOf(p.paymentMode), type: 'in', amount: Number(p.amount) || 0,
      narration: `Receipt from ${p.customerCompany || p.customerName} (${p.paymentMode}) ${p.invoiceId || ''}`.trim(), source: 'Customer receipt', ref: p.id });
  }
  for (const e of db.list('expenses')) {
    rows.push({ date: e.date, account: accountOf(e.mode), type: 'out', amount: e.amount, narration: `${e.category}${e.paidTo ? ` - ${e.paidTo}` : ''}`, source: 'Expense', ref: e.id });
  }
  for (const p of db.list('purchases')) {
    for (const x of p.payments || []) {
      rows.push({ date: x.date, account: accountOf(x.mode), type: 'out', amount: x.amount, narration: `Paid ${p.vendorName} bill ${p.billNo || p.id}`, source: 'Supplier payment', ref: p.id });
    }
  }
  for (const s of salaryPayments()) {
    if (s.amount > 0) rows.push({ date: s.date, account: accountOf(s.mode), type: 'out', amount: s.amount, narration: `Salary ${s.month} - ${s.name}`, source: 'Salary', ref: s.staffId });
  }
  for (const a of db.list('advances')) {
    rows.push({ date: a.date, account: accountOf(a.mode), type: 'out', amount: a.amount, narration: `Salary advance - ${a.name}`, source: 'Advance', ref: a.id });
  }
  for (const l of db.list('payroll.loans')) {
    if (Number(l.principalAmount) > 0 && l.disbursedDate) {
      rows.push({ date: String(l.disbursedDate).slice(0, 10), account: accountOf(l.mode || 'Bank Transfer'), type: 'out', amount: Number(l.principalAmount), narration: `Staff loan - ${l.staffName || l.staffId}`, source: 'Staff loan', ref: l.loanId });
    }
    // money a staff member paid back by hand (EMIs cut from salary are not cash)
    for (const h of l.repaymentHistory || []) {
      if (h.method === 'Manual Payment' && Number(h.amount) > 0) {
        rows.push({ date: day(h.date), account: accountOf(h.mode || 'Cash'), type: 'in', amount: Number(h.amount), narration: `Loan repaid - ${l.staffName || l.staffId}`, source: 'Staff loan', ref: l.loanId });
      }
    }
  }
  for (const c of db.list('cash_book')) {
    rows.push({ date: c.date, account: c.account, type: c.type, amount: c.amount, narration: c.narration, source: 'Manual entry', ref: c.id, manual: true });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));
  const result = {};
  for (const acc of account ? [account] : ['cash', 'bank']) {
    let bal = Number(opening[acc === 'cash' ? 'openingCash' : 'openingBank']) || 0;
    const list = [];
    for (const r of rows.filter(x => x.account === acc)) {
      bal = r2(bal + (r.type === 'in' ? r.amount : -r.amount));
      if (inRange(r.date, from, null) && (!to || r.date <= to)) list.push({ ...r, balance: bal });
      else if (to && r.date > to) break;
    }
    const before = list.length ? r2(list[0].balance - (list[0].type === 'in' ? list[0].amount : -list[0].amount)) : bal;
    result[acc] = {
      opening: before,
      entries: list,
      totalIn: r2(list.filter(r => r.type === 'in').reduce((a, r) => a + r.amount, 0)),
      totalOut: r2(list.filter(r => r.type === 'out').reduce((a, r) => a + r.amount, 0)),
      closing: list.length ? list[list.length - 1].balance : before,
    };
  }
  return result;
}

// ---------------------------------------------------------------------------
// Profit & loss and GST
// ---------------------------------------------------------------------------
function finalInvoices(from, to) {
  return db.list('invoices').filter(i => i.status !== 'draft' && i.status !== 'cancelled' && inRange(i.issueDate, from, to));
}

function profitAndLoss({ from, to } = {}) {
  const invs = finalInvoices(from, to);
  const sales = r2(invs.reduce((a, i) => a + netSale(i), 0));
  const purchases = db.list('purchases').filter(p => inRange(p.date, from, to));
  const purchaseCost = r2(purchases.reduce((a, p) => a + p.subtotal + (p.otherCharges || 0), 0));
  const expenses = db.list('expenses').filter(e => inRange(e.date, from, to));
  const byCat = {};
  for (const e of expenses) byCat[e.category] = r2((byCat[e.category] || 0) + e.amount);
  const salaries = r2(salaryPayments().filter(s => inRange(s.date, from, to)).reduce((a, s) => a + s.earnedExPiece, 0));
  const handwork = r2(db.list('handwork_logs').filter(l => inRange(l.date, from, to)).reduce((a, l) => a + l.amount, 0));
  const totalExpenses = r2(Object.values(byCat).reduce((a, v) => a + v, 0));
  const grossProfit = r2(sales - purchaseCost);
  const netProfit = r2(grossProfit - totalExpenses - salaries - handwork);
  return {
    from, to,
    income: { sales, invoices: invs.length },
    directCosts: { purchases: purchaseCost, handworkLabour: handwork },
    grossProfit,
    expenses: { byCategory: byCat, total: totalExpenses, salaries },
    netProfit,
    margin: sales ? r2(netProfit / sales * 100) : 0,
    note: 'Salaries are counted when paid from Monthly Payroll (wages earned, including amounts recovered for advances and loans). Handwork piece wages are counted from handwork entries.',
  };
}

function gstSummary({ from, to } = {}) {
  const invs = finalInvoices(from, to);
  const purchases = db.list('purchases').filter(p => inRange(p.date, from, to));
  const outputTax = r2(invs.reduce((a, i) => a + (Number(i.tax) || 0), 0));
  const inputTax = r2(purchases.reduce((a, p) => a + (Number(p.tax) || 0), 0));
  const byRate = {};
  for (const i of invs) {
    const k = `${Number(i.taxRate) || 0}%`;
    byRate[k] = byRate[k] || { taxable: 0, tax: 0, invoices: 0 };
    byRate[k].taxable = r2(byRate[k].taxable + netSale(i));
    byRate[k].tax = r2(byRate[k].tax + (Number(i.tax) || 0));
    byRate[k].invoices++;
  }
  return { from, to, outputTax, inputTax, netPayable: r2(outputTax - inputTax), salesByRate: byRate };
}

// ---------------------------------------------------------------------------
// Profit per order: what was billed minus what it cost to make.
// ---------------------------------------------------------------------------
function orderProfit() {
  const prodCost = ops.productionCosting();
  const hwCost = ops.handworkCosting();
  const invoices = db.list('invoices').filter(i => i.status !== 'cancelled');
  return db.list('orders').filter(o => ['in_production', 'ready_dispatch', 'shipped', 'delivered'].includes(o.status)).map(o => {
    const jobs = prodCost.filter(j => j.orderId === o.id);
    const hws = hwCost.filter(h => h.orderId === o.id);
    let billed = 0;
    for (const inv of invoices) {
      // each line carries its share of the bill's discount
      const goods = (inv.items || []).reduce((a, it) => a + (Number(it.total) || 0), 0);
      const keep = goods > 0 ? 1 - Math.min(goods, Number(inv.discount) || 0) / goods : 1;
      for (const it of inv.items || []) if (it.sourceOrderId === o.id) billed += (Number(it.total) || 0) * keep;
    }
    const revenue = r2(billed || (Number(o.subtotal) || 0) - (Number(o.discount) || 0));
    const production = r2(jobs.reduce((a, j) => a + j.totalCost, 0));
    const handwork = r2(hws.reduce((a, h) => a + h.totalCost, 0));
    const cost = r2(production + handwork);
    return {
      orderId: o.id, customerOrderId: o.customerOrderId, customer: o.customerCompany, status: o.status, stage: o.stage,
      revenue, revenueBasis: billed ? 'invoiced' : 'order value', productionCost: production, handworkCost: handwork,
      totalCost: cost, profit: r2(revenue - cost), margin: revenue ? r2((revenue - cost) / revenue * 100) : 0,
      paper: r2(jobs.reduce((a, j) => a + j.paperCost, 0)), material: r2(jobs.reduce((a, j) => a + j.materialCost, 0)),
      labour: r2(jobs.reduce((a, j) => a + j.labourCost, 0)),
    };
  });
}

function receivables() {
  const invs = db.list('invoices').filter(i => i.status !== 'draft' && i.status !== 'cancelled' && Number(i.balanceDue) > 0);
  return r2(invs.reduce((a, i) => a + Number(i.balanceDue), 0));
}
function payables() {
  return r2(db.list('purchases').reduce((a, p) => a + (p.balance || 0), 0));
}

function overview(range) {
  const book = cashBook(range);
  return {
    pnl: profitAndLoss(range), gst: gstSummary(range),
    cash: book.cash.closing, bank: book.bank.closing,
    receivables: receivables(), payables: payables(),
    draftInvoices: db.find('invoices', i => i.status === 'draft').length,
  };
}

module.exports = {
  EXPENSE_CATEGORIES, PAY_MODES,
  saveVendor, savePurchase, payPurchase, saveExpense, saveCashEntry, deleteRecord, receivePayment, cancelReceipt,
  cashBook, profitAndLoss, gstSummary, orderProfit, overview,
};
