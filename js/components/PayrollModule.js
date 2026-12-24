// Monthly payroll, overtime approvals, advances, payroll rules, face registration & report
window.uBMS = window.uBMS || {};

(function () {
  const { inr, num, fmtDate, fmtDateTime, fmtTime, today, useApi, PageHeader, Card, Stat, Badge, Btn, Input, Select, StaffSearch, Modal, Empty, Loading, Table, post } = window.uBMS.ui;
  const can = (me, ...p) => !!(me && p.some(x => (me.permissions || []).includes(x)));

  const thisMonth = () => today().slice(0, 7);
  const prevMonth = (m) => { const [y, mm] = m.split('-').map(Number); const d = new Date(y, mm - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const monthName = (m) => new Date(`${m}-01T12:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  // a salary payment: "2026-11-A" = 1–15 Nov, "2026-11-B" = 16–30 Nov
  const lastDayOf = (m) => { const [y, mm] = m.split('-').map(Number); return new Date(y, mm, 0).getDate(); };
  const shortMonth = (m) => new Date(`${m}-01T12:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  const periodLabel = (p) => (p ? `${p.slice(-1) === 'A' ? '1–15' : `16–${lastDayOf(p.slice(0, 7))}`} ${shortMonth(p.slice(0, 7))}` : '—');
  const nextPeriod = (p) => (p.endsWith('-A') ? `${p.slice(0, 7)}-B` : `${(() => { const [y, mm] = p.slice(0, 7).split('-').map(Number); const d = new Date(y, mm, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })()}-A`);
  const prevPeriod = (p) => (p.endsWith('-B') ? `${p.slice(0, 7)}-A` : `${prevMonth(p.slice(0, 7))}-B`);
  const periodOf = (date) => `${date.slice(0, 7)}-${Number(date.slice(8, 10)) <= 15 ? 'A' : 'B'}`;
  const hm = (min) => (min ? `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m` : '—');
  const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const KIND = {
    present: ['Present', 'green'], half: ['Half day', 'amber'], absent: ['Absent', 'red'], off: ['Weekly off', 'slate'],
    holiday: ['Holiday', 'purple'], paid_leave: ['Paid leave', 'blue'], unpaid_leave: ['Unpaid leave', 'red'],
    missed_out: ['Missed OUT', 'red'], in_progress: ['At work', 'blue'], future: ['—', 'slate'], not_employed: ['Not employed', 'slate'],
  };

  // Saves a value by itself shortly after the user stops changing it (no Save button).
  // The first value seen is the starting point and is not saved; a change still
  // waiting when the screen closes is saved straight away.
  function useAutoSave(value, save, delay = 800) {
    const [state, setState] = React.useState('');
    const base = React.useRef(null);
    const pending = React.useRef(null);
    const saveRef = React.useRef(save);
    saveRef.current = save;
    const key = value == null ? null : JSON.stringify(value);
    const run = async (v) => {
      pending.current = null;
      setState('saving');
      try { await saveRef.current(v); setState('saved'); } catch (e) { setState('error'); }
    };
    React.useEffect(() => {
      if (key === null) return;
      if (base.current === null) { base.current = key; return; }
      if (key === base.current) return;
      base.current = key;
      pending.current = value;
      setState('waiting');
      const t = setTimeout(() => run(value), delay);
      return () => clearTimeout(t);
    }, [key]);
    React.useEffect(() => () => { if (pending.current) saveRef.current(pending.current).catch(() => {}); }, []);
    return state;
  }
  function SaveState({ state }) {
    const text = { waiting: 'Saving…', saving: 'Saving…', saved: 'Saved', error: 'Not saved — check the values' }[state];
    return text ? <span className={`text-[12px] ${state === 'error' ? 'text-rose-600' : 'text-slate-500'}`}>{text}</span> : null;
  }

  function MonthPicker({ month, setMonth }) {
    return (
      <div className="flex items-end gap-2">
        <Btn kind="secondary" onClick={() => setMonth(prevMonth(month))} aria-label="Previous month">‹</Btn>
        <Input label="Month" type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} />
        <Btn kind="secondary" disabled={month >= thisMonth()} onClick={() => { const [y, m] = month.split('-').map(Number); const d = new Date(y, m, 1); setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); }} aria-label="Next month">›</Btn>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Fix one day
  // -------------------------------------------------------------------------
  function DayFix({ staffId, name, day, onClose, showToast }) {
    const to24 = (s) => { const m = String(s || '').match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i); if (!m) return ''; let h = Number(m[1]); if (m[3] && m[3].toUpperCase() === 'PM' && h < 12) h += 12; if (m[3] && m[3].toUpperCase() === 'AM' && h === 12) h = 0; return `${String(h).padStart(2, '0')}:${m[2]}`; };
    const [form, setForm] = React.useState({ status: '', checkIn: to24(day.checkIn), checkOut: to24(day.checkOut), note: day.note || '' });
    const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
    return (
      <Modal title={`${name} — ${fmtDate(day.date)}`} onClose={() => onClose(false)}>
        <div className="space-y-3">
          <p className="text-xs text-slate-600">Now: <strong>{KIND[day.kind][0]}</strong>{day.issue ? ` — ${day.issue}` : ''}</p>
          <div className="grid grid-cols-2 gap-3">
            <Input label="IN time" type="time" value={form.checkIn} onChange={e => set('checkIn', e.target.value)} />
            <Input label="OUT time" type="time" value={form.checkOut} onChange={e => set('checkOut', e.target.value)} />
          </div>
          <Select label="Or mark the day as" value={form.status} onChange={e => set('status', e.target.value)}>
            <option value="">Use the IN/OUT times</option>
            <option value="present">Present (full day)</option>
            <option value="half">Half day</option>
            <option value="absent">Absent</option>
            <option value="unpaid_leave">Leave (no pay)</option>
            <option value="off">Sunday / weekly off</option>
          </Select>
          <Input label="Reason (kept in the record)" value={form.note} onChange={e => set('note', e.target.value)} />
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Btn kind="secondary" onClick={() => onClose(false)}>Cancel</Btn>
          <Btn onClick={async () => {
            await post('/api/payroll/day', { staffId, date: day.date, status: form.status || null, checkIn: form.checkIn || null, checkOut: form.checkOut || null, note: form.note }, showToast, 'Day updated');
            onClose(true);
          }}>Save</Btn>
        </div>
      </Modal>
    );
  }

  // -------------------------------------------------------------------------
  // One person's month (days + adjustments + printable payslip)
  // -------------------------------------------------------------------------
  // A closed month was wrong: pay the difference (arrears) or cut it (recovery)
  // in the next month that is still open.
  function CorrectionForm({ line, month, showToast }) {
    const [f, setF] = React.useState({ kind: 'arrears', amount: '', note: '' });
    const [done, setDone] = React.useState(null);
    const save = async () => {
      const amt = Math.abs(Number(f.amount)) * (f.kind === 'arrears' ? 1 : -1);
      const r = await post('/api/payroll/correction', { staffId: line.staffId, forMonth: month, amount: amt, note: f.note }, showToast);
      setDone(r); setF({ kind: f.kind, amount: '', note: '' });
    };
    return (
      <div className="space-y-2">
        <p className="text-xs text-slate-600">This month is closed. If its pay was wrong, add the difference to a later salary.</p>
        <div className="grid grid-cols-2 gap-2">
          <Select label="Type" value={f.kind} onChange={e => setF(x => ({ ...x, kind: e.target.value }))}><option value="arrears">Arrears (pay more)</option><option value="recovery">Recovery (cut)</option></Select>
          <Input label="Amount ₹" type="number" value={f.amount} onChange={e => setF(x => ({ ...x, amount: e.target.value }))} />
        </div>
        <Input label="Reason" value={f.note} onChange={e => setF(x => ({ ...x, note: e.target.value }))} placeholder="e.g. 12th marked absent by mistake" />
        <Btn disabled={!(Number(f.amount) > 0) || !f.note.trim()} onClick={() => save().catch(() => {})}>Add to next salary</Btn>
        {done && <p className="text-xs text-emerald-700">Added to the {monthName(done.month)} salary.</p>}
      </div>
    );
  }

  function StaffMonthModal({ line, month, locked, canEdit, onClose, showToast, onChanged }) {
    const [fix, setFix] = React.useState(null);
    const [adj, setAdj] = React.useState({ bonus: line.earnings.bonus || '', deduction: line.deductions.other || '', note: line.deductions.otherNote || '', skipEmi: line.deductions.skipEmi });
    const adjState = useAutoSave(canEdit && !locked ? adj : null, async (v) => { await post('/api/payroll/adjust', { month, staffId: line.staffId, ...v }, showToast); onChanged(); });
    const printSlip = () => {
      const w = window.open('', '_blank', 'width=700,height=900');
      if (!w) return;
      const row = (a, b) => `<tr><td>${a}</td><td style="text-align:right">${b}</td></tr>`;
      const doc = w.document;
      doc.title = `Payslip ${line.name} ${month}`;
      const style = doc.createElement('style');
      style.textContent = 'body{font:14px system-ui;margin:32px;color:#0f172a}table{width:100%;border-collapse:collapse}td{padding:6px 0;border-bottom:1px solid #e2e8f0}h1{font-size:20px;margin:0}.m{color:#64748b}';
      doc.head.appendChild(style);
      const body = doc.createElement('div');
      // values are numbers/strings from our own server; names escaped
      const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      body.innerHTML = `<h1>Payslip — ${esc(monthName(month))}</h1><p class="m">${esc(line.name)} • ${esc(line.role || '')} • ${esc(line.wageType)}</p>
        <table>${row('Paid days', line.attendance.paidDays)}${row('Present / half / absent', `${line.attendance.present} / ${line.attendance.half} / ${line.attendance.absent}`)}
        ${row('Late (minutes)', line.attendance.lateMinutes)}${row('Overtime approved', hm(line.attendance.otApprovedMinutes))}</table><br>
        <table>${row('Basic pay', inr(line.earnings.base))}${row('Overtime', inr(line.earnings.overtime))}${row('Bonus', inr(line.earnings.bonus))}
        ${row('<b>Gross</b>', `<b>${inr(line.earnings.gross)}</b>`)}${row('Late cut', '− ' + inr(line.deductions.lateCut))}${row('Early leaving cut', '− ' + inr(line.deductions.earlyCut))}
        ${line.firstHalf ? row('Already paid for 1–15', '− ' + inr(line.firstHalf.earned - line.firstHalf.left)) : ''}${(line.corrections || []).map(c => row(`${c.amount > 0 ? 'Arrears' : 'Recovery'} for ${esc(monthName(c.forMonth))}: ${esc(c.note)}`, (c.amount > 0 ? '+ ' : '− ') + inr(Math.abs(c.amount)))).join('')}${row('Advance recovered', '− ' + inr(line.deductions.advance))}${row('Loan EMI', '− ' + inr(line.deductions.emi))}${row('Other deduction', '− ' + inr(line.deductions.other))}
        ${row(line.firstHalf ? '<b>Net pay (16th to month end)</b>' : '<b>Net pay</b>', `<b>${inr(line.net)}</b>`)}</table>
        <p class="m">${line.payment ? `Paid on ${esc(line.payment.date)} by ${esc(line.payment.mode)}` : 'Not yet paid'}</p>`;
      doc.body.appendChild(body);
      w.print();
    };
    return (
      <Modal title={`${line.name} — ${monthName(month)}`} onClose={() => onClose()} wide>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          <Stat label="Paid days" value={num(line.attendance.paidDays, 1)} sub={`${line.attendance.present} present • ${line.attendance.half} half • ${line.attendance.absent} absent`} />
          <Stat label="Late / early" value={`${line.attendance.lateMinutes} / ${line.attendance.earlyMinutes} min`} sub={`Cut ${inr(line.deductions.lateCut + line.deductions.earlyCut)}`} tone={line.attendance.lateMinutes ? 'warn' : undefined} />
          <Stat label="Overtime" value={hm(line.attendance.otApprovedMinutes)} sub={line.attendance.otPendingMinutes ? `${hm(line.attendance.otPendingMinutes)} waiting approval` : `Pay ${inr(line.earnings.overtime)}`} />
          <Stat label={line.firstHalf ? 'Month-end pay' : 'Net pay'} value={inr(line.net)} tone="good" sub={line.firstHalf ? `1–15 paid ${inr(line.firstHalf.paid)}` : `Gross ${inr(line.earnings.gross)}`} />
        </div>
        <div className="max-h-[45vh] overflow-y-auto border border-slate-200 rounded-xl">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-slate-50"><tr className="text-left text-[12px] uppercase text-slate-500">
              <th className="p-2">Date</th><th className="p-2">Day</th><th className="p-2">IN – OUT</th><th className="p-2 text-right">Worked</th><th className="p-2 text-right">Late</th><th className="p-2 text-right">Early</th><th className="p-2 text-right">OT</th><th className="p-2"></th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {line.days.map(d => (
                <tr key={d.date} className={d.kind === 'missed_out' ? 'bg-rose-50' : d.weeklyOff || d.holiday ? 'bg-slate-50/60' : ''}>
                  <td className="p-2 whitespace-nowrap">{d.date.slice(8)} {WEEKDAY[d.weekday]}</td>
                  <td className="p-2">{d.sandwich ? <Badge tone="red">Weekly off, unpaid (sandwich)</Badge> : <Badge tone={KIND[d.kind][1]}>{KIND[d.kind][0]}</Badge>}{d.holiday ? <span className="text-slate-500"> {d.holiday}</span> : null}{d.hrFixed ? <span className="text-slate-500" title={d.note || 'Changed by HR'}> (edited)</span> : null}</td>
                  <td className="p-2 tabular-nums whitespace-nowrap">{d.checkIn || '—'} – {d.checkOut || '—'}
                    {d.punches && d.punches.length > 2 && (() => {
                      const pairs = [];
                      for (const x of d.punches) { if (x.type === 'in') pairs.push([x.time, null]); else if (pairs.length && !pairs[pairs.length - 1][1]) pairs[pairs.length - 1][1] = x.time; }
                      const t = (v) => (v ? v.replace(/^0/, '') : 'no OUT');
                      const rows = pairs.map((pr, i) => <div key={i} className="tabular-nums">{t(pr[0])} – {t(pr[1])}</div>);
                      const out = d.outsideMinutes ? <span className="text-rose-700">{hm(d.outsideMinutes)} out, not paid</span> : null;
                      return <div className="text-[12px] text-slate-500 whitespace-normal mt-0.5">
                        {pairs.length <= 2 ? <>{rows}{out}</> : <details>
                          <summary className="cursor-pointer select-none font-semibold text-slate-600">{pairs.length} in–out pairs{out ? <span className="font-normal"> · {out}</span> : null}</summary>
                          {rows}
                        </details>}
                      </div>;
                    })()}</td>
                  <td className="p-2 text-right tabular-nums">{d.workedMinutes ? hm(d.workedMinutes) : ''}</td>
                  <td className="p-2 text-right tabular-nums">{d.lateMinutes || ''}</td>
                  <td className="p-2 text-right tabular-nums">{d.earlyMinutes || ''}</td>
                  <td className="p-2 text-right whitespace-nowrap">{d.otMinutes ? <>{hm(d.otMinutes)} <Badge tone={d.otStatus === 'approved' ? 'green' : d.otStatus === 'rejected' ? 'red' : 'amber'}>{d.otStatus}</Badge></> : ''}</td>
                  <td className="p-2 text-right">{canEdit && !locked && d.kind !== 'future' && d.kind !== 'not_employed' && <button className="underline" onClick={() => setFix(d)}>Fix</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          <table className="text-xs w-full">
            <tbody className="divide-y divide-slate-100">
              <tr><td className="py-1">Basic ({inr(line.perDay)} / day × {num(line.attendance.paidDays, 1)})</td><td className="py-1 text-right tabular-nums">{inr(line.earnings.base)}</td></tr>
              <tr><td className="py-1">Overtime ({inr(line.hourly)} / h)</td><td className="py-1 text-right tabular-nums">{inr(line.earnings.overtime)}</td></tr>
              <tr><td className="py-1">Bonus</td><td className="py-1 text-right tabular-nums">{inr(line.earnings.bonus)}</td></tr>
              <tr><td className="py-1">Late + early cut</td><td className="py-1 text-right tabular-nums">− {inr(line.deductions.lateCut + line.deductions.earlyCut)}</td></tr>
              {line.firstHalf && <tr><td className="py-1">Already paid for 1–15{line.firstHalf.left > 0 ? ` (${inr(line.firstHalf.left)} of it still unpaid, added here)` : ''}</td><td className="py-1 text-right tabular-nums">− {inr(line.firstHalf.earned - line.firstHalf.left)}</td></tr>}
              {(line.corrections || []).map(c => (
                <tr key={c.id}><td className="py-1">{c.amount > 0 ? 'Arrears' : 'Recovery'} for {monthName(c.forMonth)}: {c.note}
                  {canEdit && !locked && <button className="ml-2 text-rose-600 underline" onClick={async () => { if (!confirm('Remove this?')) return; await post('/api/payroll/correction/delete', { month, staffId: line.staffId, id: c.id }, showToast, 'Removed'); onChanged(); }}>remove</button>}</td>
                  <td className="py-1 text-right tabular-nums">{c.amount > 0 ? '+ ' : '− '}{inr(Math.abs(c.amount))}</td></tr>
              ))}
              <tr><td className="py-1">Advance recovered{line.deductions.advanceDue > line.deductions.advance ? ` (${inr(line.deductions.advanceDue, 0)} owed; ${inr(line.deductions.advanceDue - line.deductions.advance)} left for next month)` : ''}</td><td className="py-1 text-right tabular-nums">− {inr(line.deductions.advance)}</td></tr>
              <tr><td className="py-1">Loan EMI{line.deductions.skipEmi ? ' (skipped this month)' : line.deductions.emiCapped ? ' (limited to 50% of pay)' : ''}</td><td className="py-1 text-right tabular-nums">− {inr(line.deductions.emi)}</td></tr>
              <tr><td className="py-1">Other deduction {line.deductions.otherNote && `(${line.deductions.otherNote})`}</td><td className="py-1 text-right tabular-nums">− {inr(line.deductions.other)}</td></tr>
              <tr className="font-bold"><td className="py-1.5">Net pay</td><td className="py-1.5 text-right tabular-nums">{inr(line.net)}</td></tr>
            </tbody>
          </table>
          {canEdit && !locked ? (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <Input label="Bonus ₹" type="number" value={adj.bonus} onChange={e => setAdj(a => ({ ...a, bonus: e.target.value }))} />
                <Input label="Other deduction ₹" type="number" value={adj.deduction} onChange={e => setAdj(a => ({ ...a, deduction: e.target.value }))} />
              </div>
              <Input label="Reason" value={adj.note} onChange={e => setAdj(a => ({ ...a, note: e.target.value }))} />
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={adj.skipEmi} onChange={e => setAdj(a => ({ ...a, skipEmi: e.target.checked }))} /> Skip loan EMI this month</label>
              <div className="h-4"><SaveState state={adjState} /></div>
            </div>
          ) : locked && canEdit ? <CorrectionForm line={line} month={month} showToast={showToast} /> : <p className="text-xs text-slate-500">{locked ? 'This month is approved and locked.' : ''}</p>}
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Btn kind="secondary" onClick={printSlip}>Print payslip</Btn>
          <Btn onClick={() => onClose()}>Close</Btn>
        </div>
        {fix && <DayFix staffId={line.staffId} name={line.name} day={fix} showToast={showToast} onClose={(saved) => { setFix(null); if (saved) onChanged(); }} />}
      </Modal>
    );
  }

  // -------------------------------------------------------------------------
  // Monthly payroll
  // -------------------------------------------------------------------------
  // Salary is paid in two parts: days 1–15 (from the 16th) and the rest at month end.
  function PartSwitch({ part, setPart }) {
    const b = (k, label) => <button key={k} onClick={() => setPart(k)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${part === k ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-300' : 'text-slate-600 hover:bg-slate-100'}`}>{label}</button>;
    return <div className="inline-flex gap-1 p-1 bg-white border border-slate-200 rounded-xl mb-4">{b('half', '1–15 payment')}{b('end', 'Month-end payment')}</div>;
  }
  function MonthlyPayroll(props) {
    // after the 15th the 1–15 payment of this month is due; before it, last month's month-end payment
    const early = Number(today().slice(8, 10)) <= 15;
    const [part, setPart] = React.useState(early ? 'end' : 'half');
    const [month, setMonth] = React.useState(early ? prevMonth(thisMonth()) : thisMonth());
    const shared = { ...props, month, setMonth, switcher: <PartSwitch part={part} setPart={setPart} /> };
    return part === 'half' ? <HalfPayroll {...shared} /> : <MonthEndPayroll {...shared} />;
  }

  function PayForm({ payForm, setPayForm, title, text, onConfirm }) {
    return (
      <Modal title={title} onClose={() => setPayForm(null)}>
        <p className="text-xs text-slate-600 mb-3">{text}</p>
        <div className="space-y-3">
          <Select label="Paid by" value={payForm.mode} onChange={e => setPayForm(f => ({ ...f, mode: e.target.value }))}><option>Bank Transfer</option><option>Cash</option><option>UPI</option><option>Cheque</option></Select>
          <Input label="Date" type="date" value={payForm.date} onChange={e => setPayForm(f => ({ ...f, date: e.target.value }))} />
          <Input label="Reference" value={payForm.ref} onChange={e => setPayForm(f => ({ ...f, ref: e.target.value }))} />
          <Btn kind="good" onClick={onConfirm}>Confirm payment</Btn>
        </div>
      </Modal>
    );
  }

  // Status of one person's salary payment in a table row.
  function PayStatus({ l, open }) {
    if (l.hold) return <span title={`Held by ${l.hold.by}: ${l.hold.note}`}><Badge tone="red">on hold</Badge></span>;
    if (l.payment) return <Badge tone="green">paid {l.payment.date.slice(5)}</Badge>;
    if (l.paid > 0) return <Badge tone="amber">{inr(l.paid, 0)} of {inr(l.net, 0)}</Badge>;
    return open ? <Badge tone="amber">to pay</Badge> : <Badge>open</Badge>;
  }

  // One person's payment: parts paid so far, pay (all or part), take back the
  // last part, hold / release.
  function PersonPay({ line, month, kind, canPay, onClose, onChanged, showToast }) {
    const half = kind === 'half';
    const [f, setF] = React.useState({ amount: line.due, mode: 'Bank Transfer', date: today(), ref: '' });
    const [holdNote, setHoldNote] = React.useState('');
    const parts = line.payments || [];
    const done = async (fn) => { try { await fn(); onChanged(); onClose(); } catch (e) { /* toast shown */ } };
    const pay = () => done(() => post(half ? '/api/payroll/half/pay' : '/api/payroll/pay', { month, staffIds: [line.staffId], amount: Number(f.amount), mode: f.mode, date: f.date, ref: f.ref }, showToast,
      Number(f.amount) < line.due ? `Part payment of ${inr(Number(f.amount))} recorded` : `${line.name} paid`));
    const undo = () => { const last = parts[parts.length - 1]; if (confirm(`Take back ${inr(last.amount)} paid on ${fmtDate(last.date)} (${last.mode})?${parts.length === 1 ? ' Advance / EMI cut with it becomes due again.' : ''}`)) done(() => post(half ? '/api/payroll/half/undo' : '/api/payroll/pay/undo', { month, staffId: line.staffId }, showToast, 'Payment taken back')); };
    const hold = (on) => done(() => post('/api/payroll/hold', { month, staffId: line.staffId, hold: on, note: holdNote }, showToast, on ? 'Salary put on hold' : 'Hold released'));
    return (
      <Modal title={`${line.name} — ${half ? '1–15' : 'month-end'} payment, ${monthName(month)}`} onClose={onClose}>
        <div className="grid grid-cols-3 gap-2 mb-3">
          <Stat label="Salary" value={inr(line.net)} />
          <Stat label="Paid" value={inr(line.paid || 0)} />
          <Stat label="Left to pay" value={inr(line.due)} tone={line.due > 0 ? 'warn' : 'good'} />
        </div>
        {parts.length > 0 && (
          <table className="w-full text-xs mb-3"><tbody className="divide-y divide-slate-100">
            {parts.map((x, i) => <tr key={x.id || i}><td className="py-1.5">{fmtDate(x.date)}</td><td className="py-1.5">{x.mode}{x.ref ? ` • ${x.ref}` : ''}</td><td className="py-1.5 text-slate-500">{x.by}</td><td className="py-1.5 text-right tabular-nums font-semibold">{inr(x.amount)}</td></tr>)}
          </tbody></table>
        )}
        {line.hold ? (
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-900 mb-3">
            <b>On hold</b> — {line.hold.note} <span className="text-rose-700">({line.hold.by}, {fmtDate(line.hold.at.slice(0, 10))})</span>
            <div className="mt-2"><Btn kind="secondary" onClick={() => hold(false)}>Release hold</Btn></div>
          </div>
        ) : line.due > 0 && canPay && (
          <div className="space-y-2 mb-3">
            <div className="grid grid-cols-2 gap-2">
              <Input label="Amount ₹" type="number" value={f.amount} onChange={e => setF(x => ({ ...x, amount: e.target.value }))} />
              <Select label="Paid by" value={f.mode} onChange={e => setF(x => ({ ...x, mode: e.target.value }))}><option>Bank Transfer</option><option>Cash</option><option>UPI</option><option>Cheque</option></Select>
              <Input label="Date" type="date" value={f.date} onChange={e => setF(x => ({ ...x, date: e.target.value }))} />
              <Input label="Reference" value={f.ref} onChange={e => setF(x => ({ ...x, ref: e.target.value }))} />
            </div>
            <p className="text-[12px] text-slate-500">Pay less than {inr(line.due)} to pay in parts (e.g. some cash now, the rest by bank). Each part goes into the cash / bank book.</p>
            <Btn kind="good" disabled={!(Number(f.amount) > 0) || Number(f.amount) > line.due + 0.005} onClick={pay}>{Number(f.amount) < line.due ? `Pay ${inr(Number(f.amount) || 0)} now` : `Pay ${inr(line.due)}`}</Btn>
          </div>
        )}
        {line.due > 0 && !canPay && !line.hold && <p className="text-xs text-slate-500 mb-3">{half ? 'The 1–15 payment can be made from the 16th, while the month is open.' : 'Approve the month first, then pay.'}</p>}
        <div className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
          {parts.length > 0 && !(half && !canPay) && <Btn kind="secondary" onClick={undo}>Take back last payment</Btn>}
          {!line.hold && line.due > 0 && <>
            <div className="flex-1 min-w-[160px]"><Input label="Hold reason" value={holdNote} onChange={e => setHoldNote(e.target.value)} placeholder="e.g. documents pending" /></div>
            <Btn kind="danger" disabled={!holdNote.trim()} onClick={() => hold(true)}>Hold salary</Btn>
          </>}
        </div>
      </Modal>
    );
  }

  // Bank upload sheet: what is left to pay to each person, with account / IFSC.
  async function downloadBankSheet(month, part, showToast) {
    try {
      const d = await window.uBMS.api('GET', `/api/payroll/bank-sheet?month=${month}&part=${part}`);
      if (!d.rows.length) { showToast('Nothing left to pay', 'warning'); return; }
      const missing = d.rows.filter(x => !x.accountNo && !x.upi);
      window.uBMS.downloadCsv(`bank-transfer-${part === 'half' ? '1-15-' : ''}${month}.csv`, [
        ['Name', 'Account name', 'Account number', 'IFSC', 'Bank', 'UPI', 'Amount', 'Narration'],
        ...d.rows.map(x => [x.name, x.accountName, x.accountNo ? `'${x.accountNo}` : '', x.ifsc, x.bankName, x.upi, x.amount, `Salary ${part === 'half' ? '1-15 ' : ''}${month}`])]);
      if (missing.length) showToast(`No bank account or UPI for: ${missing.map(x => x.name).join(', ')}. Add them in Employees.`, 'warning');
    } catch (e) { showToast(e.message, 'warning'); }
  }

  function HalfPayroll({ me, showToast, month, setMonth, switcher }) {
    const { data, error, loading, reload } = useApi(`/api/payroll/half?month=${month}`);
    const [payForm, setPayForm] = React.useState(null);
    const [person, setPerson] = React.useState(null);
    const [q, setQ] = React.useState('');
    const header = <PageHeader title={`1–15 Payment — ${monthName(month)}`} subtitle="Exactly what each person earned on days 1 to 15, less any advance due in this payment. Loan EMI, bonus and other deductions are taken at month end." actions={<MonthPicker month={month} setMonth={setMonth} />} />;
    if (loading || error) return <div>{header}{switcher}<Loading error={error} /></div>;
    const v = data;
    const canEdit = can(me, 'payroll.manage');
    const lines = v.lines.filter(l => !q || l.name.toLowerCase().includes(q.toLowerCase()));
    const unpaid = v.lines.filter(l => l.due > 0 && !l.hold);
    const personLine = person && v.lines.find(l => l.staffId === person);
    const exportCsv = () => window.uBMS.downloadCsv(`salary-1-15-${month}.csv`, [
      ['Name', 'Paid days', 'Late+early cut', 'OT pay', 'Earned', 'Advance', 'Net', 'Paid so far', 'Fully paid on'],
      ...v.lines.map(l => [l.name, l.attendance.paidDays, l.deductions.lateCut + l.deductions.earlyCut, l.earnings.overtime, l.earned, l.deductions.advance, l.net, l.paid, l.payment ? l.payment.date : l.hold ? 'on hold' : ''])]);
    return (
      <div>
        {header}
        {switcher}
        <p className="text-xs text-slate-600 mb-3">
          Earned {inr(v.totals.earned, 0)} • advances cut {inr(v.totals.advance, 0)} • <b>to pay {inr(v.totals.net, 0)}</b> • paid so far {inr(v.totals.paid, 0)}
          {v.locked ? ' • This month is approved: anything not paid here is paid with the month-end payment.' : !v.canPay ? ` • Can be paid from 16 ${monthName(month)}.` : ''}
        </p>
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name" className="border border-slate-300 rounded-xl px-3 py-1.5 text-xs w-56" />
          <div className="ml-auto flex flex-wrap gap-2">
            <Btn kind="secondary" onClick={exportCsv}>Export CSV</Btn>
            {canEdit && v.canPay && unpaid.length > 0 && <Btn kind="secondary" onClick={() => downloadBankSheet(month, 'half', showToast)}>Bank sheet</Btn>}
            {canEdit && v.canPay && unpaid.length > 0 && <Btn kind="good" onClick={() => setPayForm({ mode: 'Bank Transfer', date: today(), ref: '' })}>Pay all unpaid</Btn>}
          </div>
        </div>
        <Card>
          <Table head={['Name', { label: 'Late/early cut', right: true }, { label: 'OT pay', right: true }, { label: 'Earned 1–15', right: true }, { label: 'Advance', right: true }, { label: 'Net', right: true }, 'Status', '']}
            empty={!lines.length && <Empty>No one has worked days in 1–15 yet.</Empty>}>
            {lines.map(l => (
              <tr key={l.staffId}>
                <td className="py-2 pr-3 font-semibold">{l.name}{l.issues && l.issues.length ? <span className="ml-1"><Badge tone="red">{l.issues.length} missed</Badge></span> : null}<div className="font-normal text-slate-500">{l.role}</div></td>
                <td className="py-2 pr-3 text-right tabular-nums">{l.deductions.lateCut + l.deductions.earlyCut ? `− ${inr(l.deductions.lateCut + l.deductions.earlyCut)}` : '—'}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{l.earnings.overtime ? inr(l.earnings.overtime) : '—'}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{inr(l.earned)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{l.deductions.advanceDue ? `− ${inr(l.deductions.advance)}` : '—'}{l.deductions.advanceDue > l.deductions.advance ? <div className="text-amber-700">of {inr(l.deductions.advanceDue, 0)} owed</div> : null}</td>
                <td className="py-2 pr-3 text-right tabular-nums font-bold">{inr(l.net)}</td>
                <td className="py-2 pr-3"><PayStatus l={l} open={v.canPay} /></td>
                <td className="py-2 pr-3 text-right whitespace-nowrap">{canEdit && (l.paid > 0 || l.hold || (v.canPay && l.earned > 0)) && (
                  <Btn kind={l.due > 0 && !l.hold && v.canPay ? 'good' : 'secondary'} onClick={() => setPerson(l.staffId)}>{l.due > 0 && !l.hold && v.canPay ? 'Pay' : 'Payments'}</Btn>)}</td>
              </tr>
            ))}
          </Table>
        </Card>
        {payForm && <PayForm payForm={payForm} setPayForm={setPayForm}
          title={`1–15 payment — ${monthName(month)}`}
          text={<>Pays what is left for 1–15 to {unpaid.length} {unpaid.length === 1 ? 'person' : 'people'} ({inr(unpaid.reduce((a, l) => a + l.due, 0))}){v.lines.some(l => l.hold) ? '; salaries on hold are skipped' : ''}. Advances due are recovered and the payment goes into the cash / bank book.</>}
          onConfirm={async () => { await post('/api/payroll/half/pay', { month, ...payForm }, showToast, '1–15 salaries paid'); setPayForm(null); reload(true); }} />}
        {personLine && <PersonPay line={personLine} month={month} kind="half" canPay={v.canPay} showToast={showToast} onChanged={() => reload(true)} onClose={() => setPerson(null)} />}
      </div>
    );
  }

  function MonthEndPayroll({ me, showToast, setTab, month, setMonth, switcher }) {
    const { data, error, loading, reload } = useApi(`/api/payroll/month?month=${month}`);
    const [open, setOpen] = React.useState(null);
    const [payForm, setPayForm] = React.useState(null);
    const [person, setPerson] = React.useState(null);
    const [q, setQ] = React.useState('');
    if (loading || error) return <div><PageHeader title="Monthly Payroll" actions={<MonthPicker month={month} setMonth={setMonth} />} />{switcher}<Loading error={error} /></div>;
    const v = data;
    const locked = ['approved', 'paid'].includes(v.status);
    const canEdit = can(me, 'payroll.manage');
    const lines = v.lines.filter(l => !q || l.name.toLowerCase().includes(q.toLowerCase()));
    const openLine = open && v.lines.find(l => l.staffId === open);
    const personLine = person && v.lines.find(l => l.staffId === person);
    const unpaid = v.lines.filter(l => l.due > 0 && !l.hold);
    const exportCsv = () => window.uBMS.downloadCsv(`payroll-${month}.csv`, [
      ['Name', 'Wage type', 'Paid days', 'Present', 'Half', 'Absent', 'Late min', 'Early min', 'OT approved h', 'Basic', 'OT pay', 'Bonus', 'Gross', 'Late+early cut', 'Paid for 1-15', 'Advance', 'EMI', 'Other', 'Net', 'Paid so far', 'Fully paid on'],
      ...v.lines.map(l => [l.name, l.wageType, l.attendance.paidDays, l.attendance.present, l.attendance.half, l.attendance.absent, l.attendance.lateMinutes, l.attendance.earlyMinutes,
        (l.attendance.otApprovedMinutes / 60).toFixed(2), l.earnings.base, l.earnings.overtime, l.earnings.bonus, l.earnings.gross,
        l.deductions.lateCut + l.deductions.earlyCut, l.firstHalf ? l.firstHalf.earned : 0, l.deductions.advance, l.deductions.emi, l.deductions.other, l.net, l.paid, l.payment ? l.payment.date : l.hold ? 'on hold' : ''])
    ]);
    return (
      <div>
        <PageHeader
          title={`Monthly Payroll — ${monthName(month)}`}
          subtitle="The whole month's pay, less what was already paid for 1–15. Click a row for the day-by-day detail."
          actions={<><MonthPicker month={month} setMonth={setMonth} /><Btn kind="secondary" onClick={exportCsv}>Export CSV</Btn></>}
        />
        {switcher}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
          <Stat label="Status" value={{ open: 'Open', draft: 'Open', approved: 'Approved', paid: 'Paid' }[v.status]} sub={v.approvedBy ? `by ${v.approvedBy}` : v.canApprove ? 'Ready to review' : 'Month still running'} tone={v.status === 'paid' ? 'good' : undefined} />
          <Stat label="Gross" value={inr(v.totals.gross, 0)} />
          <Stat label="Deductions" value={inr(v.totals.deductions, 0)} />
          <Stat label="Net payable" value={inr(v.totals.net, 0)} tone="good" />
          <Stat label="Paid so far" value={inr(v.totals.paid, 0)} />
        </div>
        {v.issues.length > 0 && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3 mb-4 text-xs text-rose-900">
            <strong>{v.issues.length} missed punch(es) must be fixed before approval:</strong>
            <div className="flex flex-wrap gap-2 mt-2">{v.issues.map(i => <button key={i.staffId + i.date} className="underline" onClick={() => setOpen(i.staffId)}>{i.name} — {fmtDate(i.date)}</button>)}</div>
          </div>
        )}
        {v.pendingOt.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 mb-4 text-xs text-amber-900 flex flex-wrap items-center gap-2">
            <strong>{v.pendingOt.length} overtime entr{v.pendingOt.length === 1 ? 'y is' : 'ies are'} waiting for approval.</strong> Unapproved overtime is not paid.
            {can(me, 'ot.approve') && <button className="underline" onClick={() => setTab('ot_approvals')}>Review overtime</button>}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name" className="border border-slate-300 rounded-xl px-3 py-1.5 text-xs w-56" />
          <div className="ml-auto flex flex-wrap gap-2">
            {canEdit && !locked && <Btn disabled={!v.canApprove || v.issues.length > 0} title={!v.canApprove ? 'Approve after the month ends' : ''} onClick={async () => {
              if (!confirm(`Approve and lock payroll for ${monthName(month)}? Attendance for this month can no longer be changed.`)) return;
              await post('/api/payroll/approve', { month }, showToast, 'Payroll approved'); reload(true);
            }}>Approve &amp; lock month</Btn>}
            {canEdit && v.status === 'approved' && unpaid.length > 0 && <Btn kind="secondary" onClick={() => downloadBankSheet(month, 'end', showToast)}>Bank sheet</Btn>}
            {canEdit && v.status === 'approved' && unpaid.length > 0 && <Btn kind="good" onClick={() => setPayForm({ mode: 'Bank Transfer', date: today(), ref: '' })}>Pay all unpaid</Btn>}
            {me.role === 'owner' && v.status === 'approved' && v.totals.paid === 0 && <Btn kind="danger" onClick={async () => { if (!confirm('Reopen this month for changes?')) return; await post('/api/payroll/reopen', { month }, showToast, 'Month reopened'); reload(true); }}>Reopen</Btn>}
          </div>
        </div>
        <Card>
          <Table head={['Name', 'Basis', { label: 'Late/early', right: true }, { label: 'OT', right: true }, { label: 'Gross', right: true }, { label: 'Paid 1–15', right: true }, { label: 'Advance', right: true }, { label: 'EMI', right: true }, { label: 'Net', right: true }, 'Payment', '']}
            empty={!lines.length && <Empty>No staff.</Empty>}>
            {lines.map(l => (
              <tr key={l.staffId} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpen(l.staffId)}>
                <td className="py-2 pr-3 font-semibold">{l.name}{l.issues && l.issues.length ? <span className="ml-1"><Badge tone="red">{l.issues.length} missed</Badge></span> : null}<div className="font-normal text-slate-500">{l.role}</div></td>
                <td className="py-2 pr-3">{l.wageType.replace(' Basis', '')}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{l.attendance.lateMinutes + l.attendance.earlyMinutes ? `${l.attendance.lateMinutes + l.attendance.earlyMinutes} min` : '—'}<div className="text-slate-500">{l.deductions.lateCut + l.deductions.earlyCut ? `− ${inr(l.deductions.lateCut + l.deductions.earlyCut)}` : ''}</div></td>
                <td className="py-2 pr-3 text-right tabular-nums">{hm(l.attendance.otApprovedMinutes)}<div className="text-slate-500">{l.attendance.otPendingMinutes ? `${hm(l.attendance.otPendingMinutes)} pending` : ''}</div></td>
                <td className="py-2 pr-3 text-right tabular-nums">{inr(l.earnings.gross)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{l.firstHalf ? `− ${inr(l.firstHalf.earned - l.firstHalf.left)}` : '—'}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{l.deductions.advanceDue ? inr(l.deductions.advance) : '—'}{l.deductions.advanceDue > l.deductions.advance ? <div className="text-amber-700">of {inr(l.deductions.advanceDue, 0)} owed</div> : null}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{l.deductions.emiDue ? inr(l.deductions.emi) : '—'}{l.deductions.emiDue > l.deductions.emi ? <div className="text-amber-700">of {inr(l.deductions.emiDue, 0)} due</div> : null}</td>
                <td className="py-2 pr-3 text-right tabular-nums font-bold">{inr(l.net)}</td>
                <td className="py-2 pr-3"><PayStatus l={l} open={locked} /></td>
                <td className="py-2 pr-3 text-right whitespace-nowrap">{canEdit && (l.paid > 0 || l.hold || (locked && l.net > 0)) && (
                  <Btn kind={l.due > 0 && !l.hold && locked ? 'good' : 'secondary'} onClick={e => { e.stopPropagation(); setPerson(l.staffId); }}>{l.due > 0 && !l.hold && locked ? 'Pay' : 'Payments'}</Btn>
                )}</td>
              </tr>
            ))}
          </Table>
        </Card>
        {openLine && <StaffMonthModal line={openLine} month={month} locked={locked} canEdit={canEdit} showToast={showToast} onChanged={() => reload(true)} onClose={() => setOpen(null)} />}
        {payForm && <PayForm payForm={payForm} setPayForm={setPayForm}
          title={`Month-end payment — ${monthName(month)}`}
          text={<>Pays what is left to {unpaid.length} {unpaid.length === 1 ? 'person' : 'people'} ({inr(unpaid.reduce((a, l) => a + l.due, 0))}){v.lines.some(l => l.hold) ? '; salaries on hold are skipped' : ''}. Advances and loan EMIs are recovered and the payment goes into the cash / bank book.</>}
          onConfirm={async () => { await post('/api/payroll/pay', { month, ...payForm }, showToast, 'Salaries marked paid'); setPayForm(null); reload(true); }} />}
        {personLine && <PersonPay line={personLine} month={month} kind="end" canPay={v.status === 'approved' || v.status === 'paid'} showToast={showToast} onChanged={() => reload(true)} onClose={() => setPerson(null)} />}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Overtime approvals
  // -------------------------------------------------------------------------
  function OtApprovals({ showToast }) {
    const [month, setMonth] = React.useState(thisMonth());
    const { data, error, loading, reload } = useApi(`/api/payroll/ot-pending?month=${month}`);
    const [mins, setMins] = React.useState({});
    const decide = async (o, decision) => {
      await post('/api/payroll/ot', { staffId: o.staffId, date: o.date, decision, minutes: mins[o.staffId + o.date] }, showToast, decision === 'approve' ? 'Overtime approved' : 'Overtime rejected');
      reload(true);
    };
    return (
      <div>
        <PageHeader title="Overtime Approvals" subtitle={data ? `Overtime counts after ${data.rules.otAfterMinutes} minutes extra, in ${data.rules.otStepMinutes}-minute steps. Work on Sundays and holidays is all overtime. Only approved overtime is paid.` : ''} actions={<MonthPicker month={month} setMonth={setMonth} />} />
        {loading || error ? <Loading error={error} /> : (
          <Card>
            <Table head={['Name', 'Date', 'IN – OUT', { label: 'Worked', right: true }, { label: 'Overtime', right: true }, 'Approve minutes', '']} empty={!data.pendingOt.length && <Empty>No overtime waiting for approval.</Empty>}>
              {data.pendingOt.map(o => (
                <tr key={o.staffId + o.date}>
                  <td className="py-2 pr-3 font-semibold">{o.name}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{fmtDate(o.date)} ({WEEKDAY[new Date(o.date + 'T12:00:00').getDay()]})</td>
                  <td className="py-2 pr-3 tabular-nums">{o.checkIn} – {o.checkOut}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{hm(o.workedMinutes)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums font-semibold">{hm(o.otMinutes)}</td>
                  <td className="py-2 pr-3"><input type="number" min="0" max={o.otMinutes} step="30" placeholder={o.otMinutes} value={mins[o.staffId + o.date] || ''} onChange={e => setMins(m => ({ ...m, [o.staffId + o.date]: e.target.value }))} className="w-24 border border-slate-300 rounded-lg px-2 py-1 text-xs" aria-label={`Minutes to approve for ${o.name}`} /></td>
                  <td className="py-2 pr-3 whitespace-nowrap space-x-2"><Btn kind="good" onClick={() => decide(o, 'approve')}>Approve</Btn><Btn kind="danger" onClick={() => decide(o, 'reject')}>Reject</Btn></td>
                </tr>
              ))}
            </Table>
          </Card>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Salary advances
  // -------------------------------------------------------------------------
  function Advances({ me, users, showToast }) {
    const list = useApi('/api/advances');
    const [form, setForm] = React.useState({ staffId: '', amount: '', date: today(), mode: 'Cash', note: '' });
    const [edit, setEdit] = React.useState(null);
    const team = (users && users.team) || [];
    const people = team.map(t => ({ id: t.id, name: t.name, role: t.roleLabel || t.role }));
    if (list.loading || list.error) return <Loading error={list.error} />;
    const open = list.data.filter(a => a.status !== 'recovered');
    const canManage = can(me, 'payroll.manage');
    // choices: the payment just before the advance date's half, its own, and the next two.
    // "" = let the system pick the next payment made after the advance.
    const choices = (date) => { const own = periodOf(date || today()); const n = nextPeriod(own); return [prevPeriod(own), own, n, nextPeriod(n)]; };
    const CutFrom = ({ value, onChange, date, auto }) => (
      <Select label="Cut from salary payment" value={value} onChange={e => onChange(e.target.value)}>
        {auto && <option value="">Next payment after it</option>}
        {[...choices(date), ...(value && !choices(date).includes(value) ? [value] : [])].map(p => <option key={p} value={p}>{periodLabel(p)}</option>)}
      </Select>
    );
    const remove = async (a) => {
      if (!confirm(`Delete the ${inr(a.amount, 0)} advance given to ${a.name} on ${fmtDate(a.date)}?`)) return;
      await post('/api/payroll/advances/delete', { id: a.id }, showToast, 'Advance deleted');
      list.reload(true);
    };
    return (
      <div>
        <PageHeader title="Loans & Advances" subtitle="Salary is paid twice a month (1–15 and 16 to month end). An advance is cut in full from the next payment after it, or the one you choose; what does not fit moves to the next payment. A loan is repaid by a monthly EMI." />
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          {can(me, 'payroll.manage') && (
            <Card title="New salary advance">
              <div className="space-y-2">
                <StaffSearch label="Staff" people={people} value={form.staffId} onChange={id => setForm(f => ({ ...f, staffId: id }))} />
                <div className="grid grid-cols-2 gap-2">
                  <Input label="Amount ₹" type="number" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} />
                  <Input label="Date" type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value, fromPeriod: '' }))} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Select label="Given as" value={form.mode} onChange={e => setForm(f => ({ ...f, mode: e.target.value }))}><option>Cash</option><option>Bank Transfer</option><option>UPI</option></Select>
                  {CutFrom({ value: form.fromPeriod || '', date: form.date, auto: true, onChange: p => setForm(f => ({ ...f, fromPeriod: p })) })}
                </div>
                <Input label="Reason" value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} />
                <Btn disabled={!form.staffId || !form.amount} onClick={async () => { await post('/api/payroll/advances', form, showToast, 'Advance recorded'); setForm(f => ({ ...f, staffId: '', amount: '', note: '', fromPeriod: '' })); list.reload(true); }}>Give advance</Btn>
              </div>
            </Card>
          )}
          <Card title={`Salary advances · ${inr(open.reduce((a, x) => a + x.amount - (x.recovered || 0), 0), 0)} to recover`} className="xl:col-span-2">
            <Table head={['Date', 'Name', { label: 'Amount', right: true }, { label: 'Recovered', right: true }, 'Cut from', 'Status', 'Reason', '']} empty={!list.data.length && <Empty>No advances.</Empty>}>
              {list.data.map(a => (
                <tr key={a.id}>
                  <td className="py-2 pr-3">{fmtDate(a.date)}</td><td className="py-2 pr-3 font-semibold">{a.name}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{inr(a.amount)}</td><td className="py-2 pr-3 text-right tabular-nums">{inr(a.recovered || 0)}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{periodLabel(a.cutFrom || a.fromPeriod)}</td>
                  <td className="py-2 pr-3"><Badge tone={a.status === 'recovered' ? 'green' : 'amber'}>{a.status}</Badge></td><td className="py-2 pr-3">{a.note}</td>
                  <td className="py-2 text-right whitespace-nowrap">{canManage && !(a.recovered > 0) && (
                    <span className="inline-flex gap-1.5">
                      <Btn kind="secondary" onClick={() => setEdit({ id: a.id, staffId: a.staffId, amount: a.amount, date: a.date, mode: a.mode || 'Cash', note: a.note || '', fromPeriod: a.fromPeriodChosen ? a.fromPeriod : '' })}>Edit</Btn>
                      <Btn kind="danger" onClick={() => remove(a)}>Delete</Btn>
                    </span>
                  )}</td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>
        {edit && (
          <Modal title="Change advance" onClose={() => setEdit(null)}>
            <p className="text-xs text-slate-600 mb-3">An advance can be changed or deleted until part of it has been cut from salary. A payment that is already made cannot be chosen.</p>
            <div className="space-y-3">
              <StaffSearch label="Staff" people={people} value={edit.staffId} onChange={id => setEdit(f => ({ ...f, staffId: id }))} />
              <div className="grid grid-cols-2 gap-2">
                <Input label="Amount ₹" type="number" value={edit.amount} onChange={e => setEdit(f => ({ ...f, amount: e.target.value }))} />
                <Input label="Date" type="date" value={edit.date} onChange={e => setEdit(f => ({ ...f, date: e.target.value }))} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Select label="Given as" value={edit.mode} onChange={e => setEdit(f => ({ ...f, mode: e.target.value }))}><option>Cash</option><option>Bank Transfer</option><option>UPI</option></Select>
                {CutFrom({ value: edit.fromPeriod, date: edit.date, auto: true, onChange: p => setEdit(f => ({ ...f, fromPeriod: p })) })}
              </div>
              <Input label="Reason" value={edit.note} onChange={e => setEdit(f => ({ ...f, note: e.target.value }))} />
              <Btn disabled={!edit.staffId || !(Number(edit.amount) > 0) || !edit.date} onClick={async () => { await post('/api/payroll/advances/update', edit, showToast, 'Advance updated'); setEdit(null); list.reload(true); }}>Save changes</Btn>
            </div>
          </Modal>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Payroll rules & holidays
  // -------------------------------------------------------------------------
  // Owner only: fill made-up punches to try payroll, and remove them again.
  function TestDataCard({ showToast }) {
    const info = useApi('/api/admin/test-data');
    const [from, setFrom] = React.useState('2026-10-01');
    const [busy, setBusy] = React.useState(false);
    const [last, setLast] = React.useState(null);
    const run = async (action) => {
      if (action === 'remove' && !confirm('Delete all test punches? Real punches are not touched.')) return;
      if (action === 'fill' && !confirm(`Add test punches for every employee from ${fmtDate(from)} to yesterday, on days that have no punch? A backup is made first.`)) return;
      setBusy(true);
      try {
        const r = await post('/api/admin/test-data', { action, from }, showToast, action === 'remove' ? 'Test punches removed' : 'Test punches added');
        setLast(r); info.reload(true);
      } catch (e) { /* toast shown */ } finally { setBusy(false); }
    };
    const n = info.data ? info.data.punches : 0;
    return (
      <Card title="Test data" className="xl:col-span-2">
        <p className="text-xs text-slate-600 mb-3">Fills made-up punches for every employee so you can try payroll: mostly normal days, some late, leaving early, absent, half day, overtime waiting for approval and a few forgotten OUT punches this month. Days that already have a punch, Sundays, holidays and approved months are left alone. Every test punch is marked and can be removed in one go.</p>
        <div className="flex flex-wrap items-end gap-2">
          <Input label="From" type="date" value={from} onChange={e => setFrom(e.target.value)} />
          <Btn disabled={busy} onClick={() => run('fill')}>{busy ? 'Working…' : 'Fill test punches'}</Btn>
          {n > 0 && <Btn kind="danger" disabled={busy} onClick={() => run('remove')}>Remove {n} test punches</Btn>}
        </div>
        {n > 0 && info.data && <p className="text-xs text-slate-500 mt-2">{n} test punches from {fmtDate(info.data.from)} to {fmtDate(info.data.to)}.</p>}
        {last && last.punches !== undefined && <p className="text-xs text-emerald-700 mt-2">Added {last.punches} punches for {last.people} people. Backup saved: {last.backup}</p>}
        {last && last.removed !== undefined && <p className="text-xs text-emerald-700 mt-2">Removed {last.removed} test punches.{last.lockedMonths.length ? ` Months ${last.lockedMonths.join(', ')} were approved with them: reopen and approve again.` : ''}</p>}
      </Card>
    );
  }

  function PayrollRules({ me, showToast }) {
    const { data, error, loading, reload } = useApi('/api/settings');
    const [r, setR] = React.useState(null);
    const [hol, setHol] = React.useState(null);
    const [newHol, setNewHol] = React.useState({ date: '', name: '' });
    // filled once from the server; after that the screen is the source and saves itself
    React.useEffect(() => { if (data && !r) { setR(data.payroll_rules); setHol(data.holidays.list || []); } }, [data]);
    const isOwner = can(me, 'settings.manage');
    const rulesState = useAutoSave(isOwner ? r : null, (v) => post('/api/settings/payroll_rules', v, showToast));
    const canHol = can(me, 'payroll.manage') || isOwner;
    const holState = useAutoSave(canHol ? hol : null, (v) => post('/api/settings/holidays', { list: v }, showToast), 300);
    if (loading || error || !r) return <Loading error={error} />;
    const set = (k, v) => setR(x => ({ ...x, [k]: v }));
    return (
      <div>
        <PageHeader title="Payroll Rules" subtitle="These rules decide everyone's pay. Changes save by themselves and apply to months that are not yet approved." />
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <Card title="Rules">
            {!isOwner && <p className="text-xs text-slate-500 mb-2">Only the owner can change the rules.</p>}
            <div className="space-y-3">
              <Select label="Monthly salary is divided by" value={r.salaryBasis} disabled={!isOwner} onChange={e => set('salaryBasis', e.target.value)}>
                <option value="calendar">Days in the month — Sundays paid</option>
                <option value="fixed26">26 working days — Sundays not paid</option>
                <option value="fixed30">30 days, every month</option>
              </Select>
              <div>
                <span className="block text-[12px] font-semibold text-slate-600 mb-1">Weekly off (shifts can have their own)</span>
                <div className="flex flex-wrap gap-2">{WEEKDAY.map((d, i) => (
                  <label key={d} className="flex items-center gap-1 text-xs"><input type="checkbox" disabled={!isOwner} checked={(r.weeklyOffDays || []).includes(i)} onChange={e => set('weeklyOffDays', e.target.checked ? [...(r.weeklyOffDays || []), i] : (r.weeklyOffDays || []).filter(x => x !== i))} />{d}</label>
                ))}</div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Select label="Late arrival" value={r.lateRule} disabled={!isOwner} onChange={e => set('lateRule', e.target.value)}><option value="minutes">Cut exact minutes late</option><option value="none">Only mark, no cut</option></Select>
                <Select label="Leaving early" value={r.earlyLeaveRule} disabled={!isOwner} onChange={e => set('earlyLeaveRule', e.target.value)}><option value="minutes">Cut exact minutes early</option><option value="none">No cut</option></Select>
                <Input label="Grace minutes (if shift has none)" type="number" disabled={!isOwner} value={r.defaultGraceMinutes} onChange={e => set('defaultGraceMinutes', e.target.value)} />
                <Input label="Half day if worked less than (hours)" type="number" step="0.5" disabled={!isOwner} value={r.halfDayMinHours} onChange={e => set('halfDayMinHours', e.target.value)} />
                <Input label="Overtime starts after (minutes extra)" type="number" disabled={!isOwner} value={r.otAfterMinutes} onChange={e => set('otAfterMinutes', e.target.value)} />
                <Input label="Overtime counted in steps of (minutes)" type="number" disabled={!isOwner} value={r.otStepMinutes} onChange={e => set('otStepMinutes', e.target.value)} />
                <Input label="Overtime rate (× hourly)" type="number" step="0.25" disabled={!isOwner} value={r.otMultiplier} onChange={e => set('otMultiplier', e.target.value)} />
                <Input label="Loan EMI max % of pay" type="number" disabled={!isOwner} value={r.emiMaxPercent} onChange={e => set('emiMaxPercent', e.target.value)} />
              </div>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" disabled={!isOwner} checked={r.otNeedsApproval !== false} onChange={e => set('otNeedsApproval', e.target.checked)} /> Overtime must be approved before it is paid</label>
              <label className="flex items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5" disabled={!isOwner} checked={!!r.sandwichRule} onChange={e => set('sandwichRule', e.target.checked)} /> <span><strong>Sandwich rule</strong>: a Sunday is not paid when the person is absent on the working day before <em>and</em> after it.</span></label>
              <p className="text-[12px] text-slate-500">A forgotten OUT punch always has to be fixed by HR before the month can be approved. Shift times, break and grace time are set in Setup, Shifts.</p>
              {isOwner && <div className="h-4"><SaveState state={rulesState} /></div>}
            </div>
          </Card>
          {me && me.role === 'owner' && <TestDataCard showToast={showToast} />}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Face registration
  // -------------------------------------------------------------------------
  const PROMPTS = ['Look straight at the camera', 'Turn your head slightly left', 'Turn your head slightly right', 'Lift your chin a little', 'Look straight again'];

  function EnrollModal({ person, onClose, showToast }) {
    const videoRef = React.useRef(null);
    const streamRef = React.useRef(null);
    const [phase, setPhase] = React.useState('consent'); // consent → camera → done
    const [consent, setConsent] = React.useState(false);
    const [msg, setMsg] = React.useState('');
    const [samples, setSamples] = React.useState([]);
    const [busy, setBusy] = React.useState(false);
    const [similar, setSimilar] = React.useState(null);

    React.useEffect(() => () => window.uBMSFace && window.uBMSFace.stopCamera(streamRef.current), []);

    const loadFaceScript = () => new Promise((res, rej) => {
      if (window.uBMSFace) return res();
      const s = document.createElement('script'); s.src = '/js/faceEngine.js?v=1'; s.onload = res; s.onerror = () => rej(new Error('Could not load face engine'));
      document.head.appendChild(s);
    });

    const startCamera = async () => {
      setPhase('camera');
      setMsg('Loading face recognition…');
      try {
        await loadFaceScript();
        await window.uBMSFace.load();
        streamRef.current = await window.uBMSFace.startCamera(videoRef.current, 'user');
        setMsg(PROMPTS[0]);
      } catch (e) {
        setMsg(window.uBMSFace ? window.uBMSFace.cameraHelp(e) : e.message);
      }
    };

    const capture = async () => {
      setBusy(true);
      try {
        const faces = await window.uBMSFace.detectAll(videoRef.current);
        if (faces.length !== 1) { setMsg(faces.length ? 'Only one face should be in view' : 'No face found — come closer, face the light'); return; }
        if (faces[0].detection.score < 0.6) { setMsg('Face not clear enough — face the light and hold still'); return; }
        const next = [...samples, Array.from(faces[0].descriptor)];
        setSamples(next);
        setMsg(next.length < PROMPTS.length ? PROMPTS[next.length] : 'All samples taken. Save to finish.');
      } catch (e) { setMsg(e.message); } finally { setBusy(false); }
    };

    const save = async (force) => {
      setBusy(true);
      try {
        await window.uBMS.api('POST', '/api/face/enroll', { staffId: person.staffId, descriptors: samples, consent: true, force: !!force });
        showToast(`${person.name} registered for face punch`, 'success');
        window.uBMSFace.stopCamera(streamRef.current);
        onClose(true);
      } catch (e) {
        if (e.status === 409) setSimilar(e.message); else { showToast(e.message, 'warning'); setSamples([]); setMsg(PROMPTS[0]); }
      } finally { setBusy(false); }
    };

    return (
      <Modal title={`Register face — ${person.name}`} onClose={() => { window.uBMSFace && window.uBMSFace.stopCamera(streamRef.current); onClose(false); }} wide>
        {phase === 'consent' ? (
          <div className="space-y-3 text-sm text-slate-700">
            <p>Before registering, read this to <strong>{person.name}</strong>:</p>
            <ul className="list-disc ml-5 text-xs space-y-1">
              <li>The gate tablet will recognise your face to mark your attendance (IN and OUT).</li>
              <li>We store only a set of numbers describing your face, not your photo. A small photo is saved with each punch for 90 days to check disputes.</li>
              <li>It is used only for attendance and pay in this company.</li>
              <li>You can ask HR to delete your face data at any time; it is deleted when you leave. Without face data, HR marks your attendance by hand.</li>
            </ul>
            <label className="flex items-start gap-2 text-sm font-semibold"><input type="checkbox" className="mt-1" checked={consent} onChange={e => setConsent(e.target.checked)} /> {person.name} agrees to use face punch.</label>
            <p className="text-xs text-slate-500">Best results: register on the gate tablet itself, in the same light as the gate.</p>
            <Btn disabled={!consent} onClick={startCamera}>Start camera</Btn>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="relative bg-slate-900 rounded-2xl overflow-hidden aspect-[4/3]">
              <video ref={videoRef} className="w-full h-full object-cover" style={{ transform: 'scaleX(-1)' }} muted playsInline />
            </div>
            <div className="space-y-3">
              <div className="text-sm font-semibold text-slate-900" role="status">{msg}</div>
              <div className="flex gap-1.5" aria-label={`${samples.length} of ${PROMPTS.length} samples`}>
                {PROMPTS.map((_, i) => <span key={i} className={`h-2 flex-1 rounded-full ${i < samples.length ? 'bg-emerald-500' : 'bg-slate-200'}`} />)}
              </div>
              {samples.length < PROMPTS.length
                ? <Btn disabled={busy} onClick={capture}>{busy ? 'Checking…' : `Take sample ${samples.length + 1} of ${PROMPTS.length}`}</Btn>
                : <Btn kind="good" disabled={busy} onClick={() => save(false)}>Save face</Btn>}
              {samples.length > 0 && <Btn kind="secondary" onClick={() => { setSamples([]); setMsg(PROMPTS[0]); setSimilar(null); }}>Start again</Btn>}
              {similar && (
                <div className="text-xs bg-amber-50 border border-amber-200 rounded-xl p-3 text-amber-900">
                  {similar}
                  <div className="mt-2"><Btn kind="secondary" onClick={() => save(true)}>Save anyway</Btn></div>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    );
  }

  function FaceRegistration({ me, showToast }) {
    const { data, error, loading, reload } = useApi('/api/face/staff');
    const [enroll, setEnroll] = React.useState(null);
    const [kiosk, setKiosk] = React.useState(null);
    const [face, setFace] = React.useState(null);
    React.useEffect(() => { if (data) setFace(data.settings); }, [data]);
    if (loading || error) return <Loading error={error} />;
    const canEnroll = can(me, 'face.enroll');
    const done = data.staff.filter(s => s.enrolled).length;
    return (
      <div>
        <PageHeader title="Face Punch" subtitle="Register each person once. The gate tablet recognises them and punches IN or OUT."
          actions={can(me, 'users.manage') && <Btn kind="secondary" onClick={async () => {
            const username = prompt('Username for the gate tablet login:', 'gate');
            if (!username) return;
            const r = await post('/api/admin/kiosk-login', { username }, showToast);
            setKiosk(r);
          }}>Create gate tablet login</Btn>} />
        <p className="text-xs text-slate-600 mb-3">
          <b className="text-slate-900">{done} of {data.staff.filter(s => s.active).length}</b> people registered &middot; on the gate tablet open <b className="text-slate-900">/kiosk</b> and sign in with the gate login
        </p>
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <Card className="xl:col-span-2">
            <Table head={['Name', 'Role', 'Face', 'Registered', '']}>
              {data.staff.filter(s => s.active).map(s => (
                <tr key={s.staffId}>
                  <td className="py-2 pr-3 font-semibold">{s.name}</td>
                  <td className="py-2 pr-3">{s.role}</td>
                  <td className="py-2 pr-3">{s.enrolled ? <Badge tone="green">{s.samples} samples</Badge> : <Badge>not registered</Badge>}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{s.enrolledAt ? `${fmtDate(s.enrolledAt)} by ${s.enrolledBy}` : '—'}</td>
                  <td className="py-2 pr-3 whitespace-nowrap space-x-2">
                    {canEnroll && <Btn kind={s.enrolled ? 'secondary' : 'primary'} onClick={() => setEnroll(s)}>{s.enrolled ? 'Register again' : 'Register'}</Btn>}
                    {canEnroll && s.enrolled && <Btn kind="danger" onClick={async () => { if (!confirm(`Delete ${s.name}'s face data?`)) return; await window.uBMS.api('DELETE', `/api/face/${encodeURIComponent(s.staffId)}`); showToast('Face data deleted', 'success'); reload(true); }}>Delete</Btn>}
                  </td>
                </tr>
              ))}
            </Table>
          </Card>
          {face && can(me, 'settings.manage') && (
            <Card title="Recognition settings">
              <div className="space-y-2">
                <Input label="Strictness (0.30 very strict – 0.55 relaxed)" type="number" step="0.01" min="0.3" max="0.6" value={face.matchThreshold} onChange={e => setFace(f => ({ ...f, matchThreshold: e.target.value }))} hint="If people often get 'Not recognised', raise slightly. If anyone is ever punched as someone else, lower it." />
                <Input label="Must beat the next person by" type="number" step="0.01" value={face.minMargin} onChange={e => setFace(f => ({ ...f, minMargin: e.target.value }))} />
                <Input label="Frames in a row" type="number" value={face.framesNeeded} onChange={e => setFace(f => ({ ...f, framesNeeded: e.target.value }))} />
                <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={!!face.requireBlink} onChange={e => setFace(f => ({ ...f, requireBlink: e.target.checked }))} /> Ask for a blink or head turn before punching (slower; blocks someone holding up a photo)</label>
                <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={face.speakGreeting !== false} onChange={e => setFace(f => ({ ...f, speakGreeting: e.target.checked }))} /> Greet aloud on each punch ("Good morning, Meet.")</label>
                {face.speakGreeting !== false && (() => {
                  const kv = data.kioskVoices;
                  if (!kv) return <p className="text-[12px] text-slate-500 pl-5">The gate tablet's voices show here once it runs uBMS Face 4.35 or newer.</p>;
                  const voices = (kv.voices || []).filter(v => v.installed !== false)
                    .sort((x, y) => (y.male - x.male) || x.lang.localeCompare(y.lang) || x.name.localeCompare(y.name));
                  return (
                    <div className="pl-5 space-y-1">
                      <label className="block text-xs font-semibold text-slate-600">Voice on the gate tablet</label>
                      <select className="w-full border border-slate-300 rounded-lg px-2 py-1.5 text-xs bg-white" value={face.voiceName || ''} onChange={e => setFace(f => ({ ...f, voiceName: e.target.value }))}>
                        <option value="">Automatic: a man's English voice{kv.chosen ? ` (now ${kv.chosen})` : ''}</option>
                        {voices.map(v => <option key={v.name} value={v.name}>{v.male ? 'Man · ' : ''}{v.name} · {v.lang}{v.net ? ' · needs internet' : ''}</option>)}
                      </select>
                      {kv.maleFound && !voices.some(v => v.male && /^en-GB/i.test(v.lang)) && (
                        <p className="text-[12px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-2">
                          Using a man's {/en-in/i.test(kv.chosen) ? 'Indian' : /en-us/i.test(kv.chosen) ? 'American' : ''} English voice: no British voice is downloaded on the gate tablet. For a British voice: Android Settings → Accessibility → Text-to-speech → Speech Services by Google → ⚙ → Install voice data → English (United Kingdom) → download; then restart the uBMS Face app. Tap the line at the bottom of the kiosk screen to hear the voice.
                        </p>
                      )}
                      {!kv.maleFound && (
                        <p className="text-[12px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2">
                          The gate tablet has no man's English voice installed, so it uses a woman's voice. On the tablet: Play Store → update <b>Speech Services by Google</b>; then Android Settings → Accessibility → Text-to-speech → Preferred engine: Speech Services by Google → ⚙ → Install voice data → English (United Kingdom) → download. Restart the uBMS Face app afterwards.
                        </p>
                      )}
                      <p className="text-[12px] text-slate-500">Reported by {kv.device || 'the gate tablet'} on {new Date(kv.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{kv.engine ? ` · engine ${kv.engine}` : ''}. A new choice reaches the tablet within 5 minutes, or at once when the app restarts.</p>
                    </div>
                  );
                })()}
                <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={face.saveSnapshot !== false} onChange={e => setFace(f => ({ ...f, saveSnapshot: e.target.checked }))} /> Save a small photo with each punch (kept 90 days)</label>
                <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={face.enabled !== false} onChange={e => setFace(f => ({ ...f, enabled: e.target.checked }))} /> Face punch switched on</label>
                <Btn onClick={async () => { await post('/api/settings/face', face, showToast, 'Saved'); reload(true); }}>Save</Btn>
              </div>
            </Card>
          )}
        </div>
        {enroll && <EnrollModal person={enroll} showToast={showToast} onClose={(saved) => { setEnroll(null); if (saved) reload(true); }} />}
        {kiosk && (
          <Modal title="Gate tablet login" onClose={() => setKiosk(null)}>
            <p className="text-xs text-slate-600 mb-3">On the tablet open <strong>{window.location.origin}/kiosk</strong> and sign in once with these details. This login can only run the face kiosk; it cannot see orders, pay or accounts. The password is shown only now.</p>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 font-mono text-sm space-y-1">
              <div>Username: <strong>{kiosk.account.username}</strong></div>
              <div>Password: <strong>{kiosk.password}</strong></div>
            </div>
            <div className="flex justify-end mt-4"><Btn onClick={() => setKiosk(null)}>Done</Btn></div>
          </Modal>
        )}
        <FaceReport />
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Face punch report (accuracy during the trial)
  // -------------------------------------------------------------------------
  // Shown at the bottom of the Face Punch page (it used to be its own tab).
  function FaceReport() {
    const [month, setMonth] = React.useState(thisMonth());
    const { data, error, loading } = useApi(`/api/face/report?month=${month}`);
    const [photo, setPhoto] = React.useState(null);
    return (
      <div className="mt-8 pt-6 border-t border-slate-200">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Recognition report</h2>
            <p className="text-xs text-slate-500 max-w-2xl">How well the gate tablet recognised people this month. Higher confidence is better.</p>
          </div>
          <MonthPicker month={month} setMonth={setMonth} />
        </div>
        {loading || error ? <Loading error={error} /> : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
              <Stat label="Face punches" value={num(data.totals.recognised)} />
              <Stat label="Recognised on first try" value={data.totals.firstTry === null ? '—' : `${data.totals.firstTry}%`} tone={data.totals.firstTry !== null && data.totals.firstTry < 90 ? 'warn' : 'good'} />
              <Stat label="'Not recognised' events" value={num(data.totals.unrecognised)} sub="someone stood in front but was not matched" />
              <Stat label="Blink check timeouts" value={num(data.totals.noBlink)} />
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <Card title="Per person">
                <Table head={['Name', { label: 'Punches', right: true }, { label: 'Confidence', right: true }, { label: 'Avg tries', right: true }, { label: 'Avg seconds', right: true }]} empty={!data.people.length && <Empty>No face punches this month.</Empty>}>
                  {data.people.map(p => (
                    <tr key={p.staffId}><td className="py-2 pr-3 font-semibold">{p.name}</td><td className="py-2 pr-3 text-right">{p.punches}</td>
                      <td className="py-2 pr-3 text-right"><Badge tone={p.confidence >= 30 ? 'green' : p.confidence >= 15 ? 'amber' : 'red'}>{p.confidence}%</Badge></td>
                      <td className="py-2 pr-3 text-right">{p.avgAttempts}</td><td className="py-2 pr-3 text-right">{p.avgSeconds}</td></tr>
                  ))}
                </Table>
                <p className="text-[12px] text-slate-500 mt-2">Low confidence or many tries for one person: register them again on the gate tablet in normal gate light.</p>
              </Card>
              <Card title="Recent face punches">
                <div className="max-h-[420px] overflow-y-auto">
                  <Table head={['When', 'Name', 'Type', { label: 'Match', right: true }, '']}>
                    {data.recent.map(r => (
                      <tr key={r.id}><td className="py-1.5 pr-3 whitespace-nowrap">{fmtDateTime(r.at)}</td><td className="py-1.5 pr-3">{r.name}</td><td className="py-1.5 pr-3"><Badge tone={r.type === 'in' ? 'green' : 'blue'}>{r.type.toUpperCase()}</Badge></td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">{r.match.distance}</td>
                        <td className="py-1.5 pr-3">{r.hasPhoto && <button className="underline text-xs" onClick={async () => setPhoto({ ...r, image: (await window.uBMS.api('GET', `/api/face/photo/${r.id}`)).image })}>Photo</button>}</td></tr>
                    ))}
                  </Table>
                </div>
              </Card>
            </div>
          </>
        )}
        {photo && (
          <Modal title={`${photo.name} — ${photo.type.toUpperCase()} ${fmtDateTime(photo.at)}`} onClose={() => setPhoto(null)}>
            <img src={photo.image} alt={`Punch snapshot of ${photo.name}`} className="w-full rounded-xl" />
          </Modal>
        )}
      </div>
    );
  }

  window.uBMS.MODULES.payroll_month = (p) => <MonthlyPayroll {...p} />;
  window.uBMS.MODULES.ot_approvals = (p) => <OtApprovals {...p} />;
  window.uBMS.MODULES.advances = (p) => <Advances {...p} />;
  window.uBMS.MODULES.payroll_rules = (p) => <PayrollRules {...p} />;
  window.uBMS.MODULES.face_enroll = (p) => <FaceRegistration {...p} />;
  window.uBMS.MODULES.face_report = (p) => <FaceRegistration {...p} />; // old tab, now part of Face Punch
})();
