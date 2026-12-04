'use strict';
// Full & final settlement when someone leaves:
//   wages from the last paid month up to the last working day
// + unused paid leave (optional encashment) + any other additions
// − the whole remaining loan balance − open salary advances − other deductions
// Then the person is marked as left: login disabled, face data deleted, loans
// closed, and later payroll months skip them.

const crypto = require('node:crypto');
const db = require('./db');
const { round2 } = require('./workflow');
const { httpError } = require('./auth');
const engine = require('./payrollEngine');
const hr = require('./hr');

const pad = (n) => String(n).padStart(2, '0');
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const nextMonth = (m) => { const [y, mm] = m.split('-').map(Number); const d = new Date(y, mm, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };

function lastPaidMonth(staffId) {
  let last = null;
  for (const run of db.list('payroll_runs')) {
    const line = (run.lines || []).find(l => l.staffId === staffId);
    if (line && line.payment && (!last || run.month > last)) last = run.month;
  }
  return last;
}

function compute(staffId, lastDay, opts = {}) {
  const member = db.get('users.team', staffId);
  const summary = db.get('payroll.staffSummary', staffId);
  if (!member && !summary) throw httpError(404, 'Employee not found');
  if (!isDate(lastDay)) throw httpError(400, 'Choose the last working day');
  if (summary && summary.joinDate && lastDay < summary.joinDate) throw httpError(400, 'Last day is before the joining date');
  if (db.find('settlements', x => x.staffId === staffId).length) throw httpError(409, 'This employee is already settled');
  for (const run of db.list('payroll_runs')) {
    const line = (run.lines || []).find(l => l.staffId === staffId);
    if (line && !line.payment && ['approved', 'paid'].includes(run.status)) {
      throw httpError(409, `${run.month} payroll is approved but ${line.name}'s salary is not paid yet. Pay it from Monthly Payroll first.`);
    }
  }
  const paidUpTo = lastPaidMonth(staffId);
  const lastMonth = lastDay.slice(0, 7);
  const months = [];
  for (let m = paidUpTo ? nextMonth(paidUpTo) : lastMonth; m <= lastMonth; m = nextMonth(m)) months.push(m);
  if (paidUpTo && paidUpTo > lastMonth) throw httpError(409, `Salary is already paid up to ${paidUpTo}, after the last day`);

  const lines = months.map(m => {
    const run = engine.getRun(m);
    return engine.staffMonth(staffId, m, (run && run.adjustments) || {}, { noRecoveries: true, leaveDate: lastDay });
  });
  const issues = lines.flatMap(l => l.issues);
  const monthRows = lines.map(l => ({
    month: months[lines.indexOf(l)], paidDays: l.attendance.paidDays, gross: l.earnings.gross,
    cuts: round2(l.deductions.lateCut + l.deductions.earlyCut + l.deductions.other),
    firstHalf: l.firstHalf ? l.firstHalf.earned : 0,
    earned: round2(l.earnings.gross - l.deductions.lateCut - l.deductions.earlyCut - l.deductions.other - (l.firstHalf ? l.firstHalf.earned : 0)),
  }));
  const wages = round2(monthRows.reduce((a, r) => a + r.earned, 0));

  // unused paid leave, valued at the day rate on the last day
  const p = engine.profile(staffId);
  const rate = engine.dayRate(engine.wageOn(p.history, lastDay), lastMonth);
  const encashTypes = (hr.policy().types || []).filter(t => t.paid && t.encash !== false);
  const bal = hr.leaveBalances(staffId, lastDay).types;
  const encashDays = opts.encashLeave ? round2(bal.filter(b => encashTypes.some(t => t.key === b.key)).reduce((a, b) => a + Math.max(0, b.left || 0), 0)) : 0;
  const encash = round2(encashDays * rate);

  const loans = db.find('payroll.loans', l => l.staffId === staffId && String(l.status || 'Active') === 'Active' && Number(l.remainingBalance) > 0);
  const loanBalance = round2(loans.reduce((a, l) => a + Number(l.remainingBalance), 0));
  const advances = db.find('advances', a => a.staffId === staffId && round2(a.amount - (a.recovered || 0)) > 0);
  const advanceBalance = round2(advances.reduce((a, x) => a + x.amount - (x.recovered || 0), 0));
  const clean = (list) => (Array.isArray(list) ? list : []).filter(x => x && x.label && Number(x.amount) > 0).map(x => ({ label: String(x.label).slice(0, 80), amount: round2(Number(x.amount)) }));
  const additions = clean(opts.additions);
  const deductions = clean(opts.deductions);
  const net = round2(wages + encash + additions.reduce((a, x) => a + x.amount, 0) - loanBalance - advanceBalance - deductions.reduce((a, x) => a + x.amount, 0));
  return {
    staffId, name: (member && member.name) || summary.name, lastDay, joinDate: summary && summary.joinDate || null,
    paidUpTo, months, monthRows, issues,
    wages, dayRate: round2(rate), encashDays, encash, leaveBalances: bal,
    loans: loans.map(l => ({ loanId: l.loanId, balance: Number(l.remainingBalance) })), loanBalance,
    advances: advances.map(a => ({ id: a.id, balance: round2(a.amount - (a.recovered || 0)) })), advanceBalance,
    additions, deductions, net,
  };
}

function confirm(ctx, b) {
  const pv = compute(b.staffId, b.lastDay, b);
  if (pv.issues.length) throw httpError(409, `Fix missed punches first: ${pv.issues.map(i => i.date).join(', ')}`);
  return db.tx(() => {
    const date = b.date || new Date().toISOString().slice(0, 10);
    const rec = {
      id: `FNF-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`, ...pv,
      reason: String(b.reason || '').slice(0, 200), mode: b.mode || 'Bank Transfer', paidOn: date,
      by: ctx.name, at: new Date().toISOString(),
    };
    db.put('settlements', rec, ctx.username);
    // close loans and advances
    for (const l of db.find('payroll.loans', x => x.staffId === b.staffId && String(x.status || 'Active') === 'Active' && Number(x.remainingBalance) > 0)) {
      const history = l.repaymentHistory || [];
      db.put('payroll.loans', { ...l, totalRepaid: round2((Number(l.totalRepaid) || 0) + Number(l.remainingBalance)), remainingBalance: 0, status: 'Closed',
        repaymentHistory: [...history, { emiNo: history.length + 1, date, amount: Number(l.remainingBalance), method: 'Full & final settlement', note: rec.id }] }, ctx.username);
    }
    for (const a of db.find('advances', x => x.staffId === b.staffId && round2(x.amount - (x.recovered || 0)) > 0)) {
      db.put('advances', { ...a, recovered: a.amount, status: 'recovered', recoveries: [...(a.recoveries || []), { month: 'F&F', amount: round2(a.amount - (a.recovered || 0)) }] }, ctx.username);
    }
    // mark as left everywhere
    const s = db.get('payroll.staffSummary', b.staffId);
    if (s) db.put('payroll.staffSummary', { ...s, leaveDate: b.lastDay, status: 'Left' }, ctx.username);
    const m = db.get('users.team', b.staffId);
    if (m) db.put('users.team', { ...m, status: 'Inactive', leaveDate: b.lastDay }, ctx.username);
    db.raw().prepare('UPDATE accounts SET active = 0 WHERE profile_id = ?').run(b.staffId);
    db.raw().prepare('DELETE FROM sessions WHERE account_id IN (SELECT id FROM accounts WHERE profile_id = ?)').run(b.staffId);
    db.remove('faces', b.staffId, ctx.username);
    db.audit(ctx.username, 'settlement', 'payroll', b.staffId, { staffId: b.staffId, by: ctx.name, lastDay: b.lastDay, net: rec.net, months: rec.months });
    return rec;
  });
}

module.exports = { compute, confirm, lastPaidMonth };
