// Employees (profile, bank, salary history, full & final), Leave & Requests,
// Change History, and My Leave for staff.
window.uBMS = window.uBMS || {};

(function () {
  const { inr, num, fmtDate, fmtDateTime, today, useApi, PageHeader, Card, Stat, Badge, Btn, Input, Select, Modal, Empty, Loading, Table, post } = window.uBMS.ui;
  const can = (me, ...p) => !!(me && p.some(x => (me.permissions || []).includes(x)));
  const wageText = (e) => (e.wageType === 'Monthly Basis' ? `${inr(e.monthlySalary, 0)} / month` : e.wageType === 'Daily Basis' ? `${inr(e.dailyWage, 0)} / day` : `Piece rate${e.ratePerTag ? ` ${inr(e.ratePerTag)}/pc` : ''}`);

  // -------------------------------------------------------------------------
  // Employee profile modal
  // -------------------------------------------------------------------------
  function SettlementPanel({ emp, showToast, onDone }) {
    const [form, setForm] = React.useState({ lastDay: today(), encashLeave: true, reason: '', mode: 'Bank Transfer', date: today(), additions: [], deductions: [] });
    const [pv, setPv] = React.useState(null);
    const [err, setErr] = React.useState('');
    const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); setPv(null); };
    const preview = async () => {
      setErr('');
      try { setPv(await window.uBMS.api('POST', '/api/hr/settlement/preview', { staffId: emp.staffId, ...form })); } catch (e) { setErr(e.message); }
    };
    const lineEditor = (k, label) => (
      <div className="space-y-1">
        <div className="flex items-center justify-between"><span className="text-[11px] font-semibold text-slate-600">{label}</span><button className="text-xs underline" onClick={() => set(k, [...form[k], { label: '', amount: '' }])}>+ add</button></div>
        {form[k].map((x, i) => (
          <div key={i} className="flex gap-2">
            <input className="flex-1 border border-slate-300 rounded-lg px-2 py-1 text-xs" placeholder="What for" value={x.label} onChange={e => set(k, form[k].map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} />
            <input className="w-24 border border-slate-300 rounded-lg px-2 py-1 text-xs" type="number" placeholder="₹" value={x.amount} onChange={e => set(k, form[k].map((y, j) => (j === i ? { ...y, amount: e.target.value } : y)))} />
            <button className="text-rose-600 text-xs" onClick={() => set(k, form[k].filter((_, j) => j !== i))} aria-label="Remove">✕</button>
          </div>
        ))}
      </div>
    );
    const printLetter = () => {
      const w = window.open('', '_blank', 'width=760,height=900'); if (!w) return;
      const d = w.document; d.title = `Full & final — ${pv.name}`;
      const st = d.createElement('style'); st.textContent = 'body{font:13px system-ui;margin:36px;color:#0f172a}table{width:100%;border-collapse:collapse;margin:10px 0}td{padding:5px 0;border-bottom:1px solid #e2e8f0}td.r{text-align:right}h1{font-size:18px}.sig{display:flex;gap:40px;margin-top:60px}.sig div{flex:1;border-top:1px solid #000;text-align:center;padding-top:4px}';
      d.head.appendChild(st);
      const el = (t, x) => { const e = d.createElement(t); if (x !== undefined) e.textContent = x; return e; };
      d.body.append(el('div', window.uBMS.companyName || ''), el('h1', 'Full & Final Settlement'),
        el('p', `${pv.name} • joined ${pv.joinDate ? fmtDate(pv.joinDate) : '—'} • last working day ${fmtDate(pv.lastDay)}${form.reason ? ` • ${form.reason}` : ''}`));
      const t = d.createElement('table');
      const row = (a, b) => { const tr = d.createElement('tr'); const x = el('td', a); const y = el('td', b); y.className = 'r'; tr.append(x, y); t.append(tr); };
      pv.monthRows.forEach(m => row(`Wages ${m.month} (${m.paidDays} paid days)`, inr(m.earned)));
      if (pv.encash) row(`Leave encashment (${pv.encashDays} days × ${inr(pv.dayRate)})`, inr(pv.encash));
      pv.additions.forEach(a => row(a.label, inr(a.amount)));
      if (pv.loanBalance) row('Less: loan balance recovered', `− ${inr(pv.loanBalance)}`);
      if (pv.advanceBalance) row('Less: salary advance recovered', `− ${inr(pv.advanceBalance)}`);
      pv.deductions.forEach(a => row(`Less: ${a.label}`, `− ${inr(a.amount)}`));
      row(pv.net >= 0 ? 'Net payable to employee' : 'Net recoverable from employee', inr(Math.abs(pv.net)));
      d.body.append(t, el('p', 'I have received the above amount in full and final settlement of all my dues.'));
      const sig = d.createElement('div'); sig.className = 'sig'; sig.append(el('div', 'Employee'), el('div', 'HR / Accounts'), el('div', 'Authorised signatory')); d.body.append(sig);
      setTimeout(() => w.print(), 300);
    };
    return (
      <div className="space-y-3">
        <p className="text-xs text-slate-600">Pays wages from the last paid month up to the last working day, recovers the whole loan balance and open advances, then closes the employee: login disabled, face data deleted, left out of later payroll.</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Input label="Last working day" type="date" value={form.lastDay} onChange={e => set('lastDay', e.target.value)} />
          <Input label="Reason" placeholder="Resigned / terminated…" value={form.reason} onChange={e => set('reason', e.target.value)} />
          <Select label="Paid by" value={form.mode} onChange={e => set('mode', e.target.value)}><option>Bank Transfer</option><option>Cash</option><option>UPI</option><option>Cheque</option></Select>
          <Input label="Payment date" type="date" value={form.date} onChange={e => set('date', e.target.value)} />
        </div>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={form.encashLeave} onChange={e => set('encashLeave', e.target.checked)} /> Pay for unused paid leave (leave encashment)</label>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{lineEditor('additions', 'Other additions (bonus, gratuity…)')}{lineEditor('deductions', 'Other deductions (notice period, damages…)')}</div>
        {err && <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2" role="alert">{err}</p>}
        <Btn kind="secondary" onClick={preview}>Calculate</Btn>
        {pv && (
          <div className="border border-slate-200 rounded-xl p-3">
            {pv.issues.length > 0 && <p className="text-xs text-rose-700 mb-2">Fix missed punches first: {pv.issues.map(i => fmtDate(i.date)).join(', ')}</p>}
            <table className="w-full text-xs"><tbody className="divide-y divide-slate-100">
              {pv.monthRows.map(m => <tr key={m.month}><td className="py-1">Wages {m.month} ({num(m.paidDays, 1)} paid days)</td><td className="py-1 text-right tabular-nums">{inr(m.earned)}</td></tr>)}
              {!pv.monthRows.length && <tr><td className="py-1 text-slate-500" colSpan="2">Salary already paid up to {pv.paidUpTo}</td></tr>}
              <tr><td className="py-1">Leave encashment ({pv.encashDays} days × {inr(pv.dayRate)})</td><td className="py-1 text-right tabular-nums">{inr(pv.encash)}</td></tr>
              {pv.additions.map((a, i) => <tr key={i}><td className="py-1">{a.label}</td><td className="py-1 text-right tabular-nums">{inr(a.amount)}</td></tr>)}
              <tr><td className="py-1">Loan balance recovered</td><td className="py-1 text-right tabular-nums">− {inr(pv.loanBalance)}</td></tr>
              <tr><td className="py-1">Advances recovered</td><td className="py-1 text-right tabular-nums">− {inr(pv.advanceBalance)}</td></tr>
              {pv.deductions.map((a, i) => <tr key={i}><td className="py-1">{a.label}</td><td className="py-1 text-right tabular-nums">− {inr(a.amount)}</td></tr>)}
              <tr className="font-bold"><td className="py-1.5">{pv.net >= 0 ? 'Net payable' : 'Employee owes the company'}</td><td className={`py-1.5 text-right tabular-nums ${pv.net < 0 ? 'text-rose-700' : ''}`}>{inr(Math.abs(pv.net))}</td></tr>
            </tbody></table>
            <div className="flex gap-2 mt-3">
              <Btn kind="secondary" onClick={printLetter}>Print settlement letter</Btn>
              <Btn kind="danger" disabled={pv.issues.length > 0} onClick={async () => {
                if (!confirm(`Settle ${emp.name}? Their login will be disabled and they will be removed from future payroll. This cannot be undone.`)) return;
                await post('/api/hr/settlement', { staffId: emp.staffId, ...form }, showToast, 'Full & final settled');
                onDone();
              }}>Confirm settlement</Btn>
            </div>
          </div>
        )}
      </div>
    );
  }

  function EmployeeModal({ emp, shifts, me, showToast, onClose, onChanged }) {
    const [tab, setTab] = React.useState('details');
    const [p, setP] = React.useState({ joinDate: emp.joinDate || '', phone: emp.phone, department: emp.department, shiftId: emp.shiftId || '', overtimeRatePerHour: emp.overtimeRatePerHour, upi: emp.upi, bank: { ...emp.bank } });
    const [sal, setSal] = React.useState({ from: today(), wageType: emp.wageType, monthlySalary: emp.monthlySalary || '', dailyWage: emp.dailyWage || '', ratePerTag: emp.ratePerTag || '', note: '' });
    const canEdit = can(me, 'payroll.manage') && emp.active;
    const tabs = [['details', 'Details & bank'], ['salary', 'Salary history'], ['leave', 'Leave'], ...(can(me, 'payroll.manage') && emp.active ? [['fnf', 'Full & final']] : [])];
    return (
      <Modal title={`${emp.name}${emp.active ? '' : ' (left)'}`} onClose={onClose} wide>
        <div className="flex flex-wrap gap-2 mb-4">{tabs.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${tab === k ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}`}>{l}</button>)}</div>
        {tab === 'details' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <Input label="Joining date" type="date" disabled={!canEdit} value={p.joinDate} onChange={e => setP(x => ({ ...x, joinDate: e.target.value }))} />
              <Input label="Phone" disabled={!canEdit} value={p.phone || ''} onChange={e => setP(x => ({ ...x, phone: e.target.value }))} />
              <Input label="Department" disabled={!canEdit} value={p.department || ''} onChange={e => setP(x => ({ ...x, department: e.target.value }))} />
              <Select label="Shift" disabled={!canEdit} value={p.shiftId} onChange={e => setP(x => ({ ...x, shiftId: e.target.value }))}>
                <option value="">Default</option>{shifts.map(s => <option key={s.shiftId} value={s.shiftId}>{s.name} ({s.startTime}–{s.endTime})</option>)}
              </Select>
              {emp.leaveDate && <Input label="Last working day" disabled value={emp.leaveDate} />}
            </div>
            <div className="text-[11px] font-bold uppercase text-slate-500 pt-2">Salary account</div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Input label="Account holder" disabled={!canEdit} value={p.bank.accountName || ''} onChange={e => setP(x => ({ ...x, bank: { ...x.bank, accountName: e.target.value } }))} />
              <Input label="Account number" disabled={!canEdit} inputMode="numeric" value={p.bank.accountNo || ''} onChange={e => setP(x => ({ ...x, bank: { ...x.bank, accountNo: e.target.value } }))} />
              <Input label="IFSC" disabled={!canEdit} value={p.bank.ifsc || ''} onChange={e => setP(x => ({ ...x, bank: { ...x.bank, ifsc: e.target.value } }))} />
              <Input label="Bank" disabled={!canEdit} value={p.bank.bankName || ''} onChange={e => setP(x => ({ ...x, bank: { ...x.bank, bankName: e.target.value } }))} />
              <Input label="UPI ID" disabled={!canEdit} placeholder="name@bank" value={p.upi || ''} onChange={e => setP(x => ({ ...x, upi: e.target.value }))} />
            </div>
            {canEdit && <Btn onClick={async () => { await post('/api/hr/profile', { staffId: emp.staffId, ...p }, showToast, 'Saved'); onChanged(); }}>Save details</Btn>}
          </div>
        )}
        {tab === 'salary' && (
          <div className="space-y-4">
            <Table head={['From', 'Basis', { label: 'Amount', right: true }, 'Reason', 'By', '']}>
              {[...emp.salaryHistory].reverse().map(h => (
                <tr key={h.from}>
                  <td className="py-1.5 pr-3">{h.from === '0000-01-01' ? 'Start' : fmtDate(h.from)}{h.from > today() && <span className="ml-1"><Badge tone="blue">upcoming</Badge></span>}</td>
                  <td className="py-1.5 pr-3">{h.wageType.replace(' Basis', '')}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums">{h.wageType === 'Monthly Basis' ? `${inr(h.monthlySalary, 0)}/mo` : h.wageType === 'Daily Basis' ? `${inr(h.dailyWage, 0)}/day` : '—'}</td>
                  <td className="py-1.5 pr-3">{h.note || ''}</td><td className="py-1.5 pr-3">{h.by || ''}</td>
                  <td className="py-1.5 pr-3">{canEdit && emp.salaryHistory.length > 1 && h.from !== '0000-01-01' && <button className="text-rose-600 text-xs" onClick={async () => { if (!confirm('Remove this salary change?')) return; await post('/api/hr/salary/remove', { staffId: emp.staffId, from: h.from }, showToast, 'Removed'); onChanged(); }}>Remove</button>}</td>
                </tr>
              ))}
            </Table>
            {canEdit && (
              <div className="border border-slate-200 rounded-xl p-3 space-y-2">
                <div className="text-xs font-bold">Change salary</div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <Input label="Starts from" type="date" value={sal.from} onChange={e => setSal(x => ({ ...x, from: e.target.value }))} />
                  <Select label="Basis" value={sal.wageType} onChange={e => setSal(x => ({ ...x, wageType: e.target.value }))}><option>Monthly Basis</option><option>Daily Basis</option><option>Piece-Rate Basis</option></Select>
                  {sal.wageType === 'Monthly Basis' && <Input label="Monthly salary ₹" type="number" value={sal.monthlySalary} onChange={e => setSal(x => ({ ...x, monthlySalary: e.target.value }))} />}
                  {sal.wageType === 'Daily Basis' && <Input label="Daily wage ₹" type="number" value={sal.dailyWage} onChange={e => setSal(x => ({ ...x, dailyWage: e.target.value }))} />}
                  <Input label="Reason" placeholder="Annual raise…" value={sal.note} onChange={e => setSal(x => ({ ...x, note: e.target.value }))} />
                </div>
                <p className="text-[11px] text-slate-500">Days before the start date keep the old salary; a change in the middle of a month is paid day by day. Months already approved are not changed.</p>
                <Btn onClick={async () => { await post('/api/hr/salary', { staffId: emp.staffId, ...sal }, showToast, 'Salary updated'); onChanged(); }}>Save salary change</Btn>
              </div>
            )}
          </div>
        )}
        {tab === 'leave' && (
          <div>
            <p className="text-xs text-slate-600 mb-2">Leave year {emp.leave.year.label} ({fmtDate(emp.leave.year.from)} – {fmtDate(emp.leave.year.to)})</p>
            <Table head={['Type', 'Paid', { label: 'Quota', right: true }, { label: 'Used', right: true }, { label: 'Pending', right: true }, { label: 'Left', right: true }]}>
              {emp.leave.types.map(t => <tr key={t.key}><td className="py-1.5 pr-3 font-semibold">{t.name}</td><td className="py-1.5 pr-3">{t.paid ? 'Yes' : 'No'}</td><td className="py-1.5 pr-3 text-right">{t.quota ?? '—'}</td><td className="py-1.5 pr-3 text-right">{t.used}</td><td className="py-1.5 pr-3 text-right">{t.pending}</td><td className="py-1.5 pr-3 text-right font-bold">{t.left ?? '—'}</td></tr>)}
            </Table>
          </div>
        )}
        {tab === 'fnf' && <SettlementPanel emp={emp} showToast={showToast} onDone={() => { onChanged(); onClose(); }} />}
      </Modal>
    );
  }

  function Employees({ me, showToast, setTab }) {
    const { data, error, loading, reload } = useApi('/api/hr/employees');
    const pay = useApi('/api/payroll');
    const [open, setOpen] = React.useState(null);
    const [show, setShow] = React.useState('active');
    const [q, setQ] = React.useState('');
    if (loading || error) return <Loading error={error} />;
    const list = data.employees.filter(e => (show === 'all' || (show === 'active' ? e.active : !e.active)) && (!q || `${e.name} ${e.department} ${e.role}`.toLowerCase().includes(q.toLowerCase())));
    const openEmp = open && data.employees.find(e => e.staffId === open);
    const missingBank = data.employees.filter(e => e.active && !e.bank.accountNo && !e.upi).length;
    return (
      <div>
        <PageHeader title="Employees" subtitle="Joining date, salary account, salary changes, leave balances and full & final settlement. New people are added in Settings → Users & Access (with their login)."
          actions={can(me, 'users.manage') && <Btn onClick={() => setTab('users_access')}>+ Add employee</Btn>} />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <Stat label="Working now" value={num(data.employees.filter(e => e.active).length)} />
          <Stat label="Monthly salary bill" value={inr(data.employees.filter(e => e.active && e.wageType === 'Monthly Basis').reduce((a, e) => a + e.monthlySalary, 0), 0)} sub="monthly-basis staff" />
          <Stat label="No bank / UPI saved" value={num(missingBank)} tone={missingBank ? 'warn' : undefined} />
          <Stat label="Left" value={num(data.employees.filter(e => !e.active).length)} />
        </div>
        <div className="flex flex-wrap gap-2 mb-3">
          {[['active', 'Working'], ['left', 'Left'], ['all', 'All']].map(([k, l]) => <button key={k} onClick={() => setShow(k)} className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${show === k ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200'}`}>{l}</button>)}
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search" className="ml-auto border border-slate-300 rounded-xl px-3 py-1.5 text-xs w-56" />
        </div>
        <Card>
          <Table head={['Name', 'Department', 'Joined', 'Shift', 'Salary', 'Bank / UPI', { label: 'PL left', right: true }, { label: 'Loan + advance', right: true }, 'Status']} empty={!list.length && <Empty>No employees.</Empty>}>
            {list.map(e => {
              const pl = e.leave.types.find(t => t.paid);
              return (
                <tr key={e.staffId} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpen(e.staffId)}>
                  <td className="py-2 pr-3 font-semibold">{e.name}<div className="font-normal text-slate-500">{e.role}</div></td>
                  <td className="py-2 pr-3">{e.department || '—'}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{e.joinDate ? fmtDate(e.joinDate) : <span className="text-amber-700">not set</span>}</td>
                  <td className="py-2 pr-3">{e.shiftName}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">{wageText(e)}{e.upcomingChange && <div><Badge tone="blue">change on {fmtDate(e.upcomingChange.from)}</Badge></div>}</td>
                  <td className="py-2 pr-3">{e.bank.accountNo ? `${e.bank.bankName || 'Bank'} ••${e.bank.accountNo.slice(-4)}` : e.upi || <span className="text-amber-700">missing</span>}</td>
                  <td className="py-2 pr-3 text-right">{pl && pl.left !== null ? pl.left : '—'}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{e.loanBalance + e.advanceBalance ? inr(e.loanBalance + e.advanceBalance, 0) : '—'}</td>
                  <td className="py-2 pr-3">{e.active ? <Badge tone="green">working</Badge> : <Badge>left {e.leaveDate ? fmtDate(e.leaveDate) : ''}</Badge>}</td>
                </tr>
              );
            })}
          </Table>
        </Card>
        {openEmp && <EmployeeModal emp={openEmp} shifts={(pay.data && pay.data.shifts) || []} me={me} showToast={showToast} onClose={() => setOpen(null)} onChanged={() => reload(true)} />}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Leave & Requests (HR)
  // -------------------------------------------------------------------------
  function LeaveRequests({ me, users, showToast }) {
    const reqs = useApi('/api/hr/requests');
    const bal = useApi('/api/hr/leave-balances');
    const pol = useApi('/api/settings');
    const [view, setView] = React.useState('pending');
    const [add, setAdd] = React.useState(null);
    const [policy, setPolicy] = React.useState(null);
    React.useEffect(() => { if (pol.data) setPolicy(pol.data.leave_policy); }, [pol.data]);
    if (reqs.loading || bal.loading || reqs.error || bal.error) return <Loading error={reqs.error || bal.error} />;
    const canEdit = can(me, 'payroll.manage');
    const pendingLeave = reqs.data.leave.filter(r => r.status === 'pending');
    const pendingCorr = reqs.data.corrections.filter(r => r.status === 'pending');
    const decide = async (kind, r, decision) => {
      const note = decision === 'reject' ? prompt('Reason for rejecting (shown to the employee):', '') : '';
      if (note === null) return;
      await post(`/api/hr/${kind}/${r.id}/decide`, { decision, note }, showToast, decision === 'approve' ? 'Approved' : 'Rejected');
      reqs.reload(true); bal.reload(true);
    };
    const types = (policy && policy.types) || [];
    return (
      <div>
        <PageHeader title="Leave & Requests" subtitle="Leave requests and punch corrections sent by staff from their phones. Approving leave marks the days on attendance; approving a correction fixes the punch."
          actions={canEdit && <Btn onClick={() => setAdd({ staffId: '', type: types[0] ? types[0].key : '', from: today(), to: today(), reason: '' })}>+ Enter leave for someone</Btn>} />
        <div className="flex flex-wrap gap-2 mb-4">
          {[['pending', `Waiting (${pendingLeave.length + pendingCorr.length})`], ['balances', 'Leave balances'], ['all', 'All requests'], ['policy', 'Leave types & quota']].map(([k, l]) => <button key={k} onClick={() => setView(k)} className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${view === k ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200'}`}>{l}</button>)}
        </div>
        {view === 'pending' && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <Card title={`Leave requests (${pendingLeave.length})`}>
              <Table head={['Employee', 'Type', 'Dates', { label: 'Days', right: true }, 'Reason', '']} empty={!pendingLeave.length && <Empty>No leave waiting.</Empty>}>
                {pendingLeave.map(r => {
                  const b = (bal.data.people.find(p => p.staffId === r.staffId) || { types: [] }).types.find(t => t.key === r.type);
                  return (
                    <tr key={r.id}>
                      <td className="py-2 pr-3 font-semibold">{r.name}</td>
                      <td className="py-2 pr-3">{r.typeName}{b && b.left !== null && <div className="text-slate-500">{b.left} left</div>}</td>
                      <td className="py-2 pr-3 whitespace-nowrap">{fmtDate(r.from)}{r.to !== r.from ? ` – ${fmtDate(r.to)}` : ''}</td>
                      <td className="py-2 pr-3 text-right">{r.days}</td>
                      <td className="py-2 pr-3">{r.reason}</td>
                      <td className="py-2 pr-3 whitespace-nowrap space-x-1">{canEdit && <><Btn kind="good" onClick={() => decide('leave', r, 'approve')}>Approve</Btn><Btn kind="danger" onClick={() => decide('leave', r, 'reject')}>Reject</Btn></>}</td>
                    </tr>
                  );
                })}
              </Table>
            </Card>
            <Card title={`Punch corrections (${pendingCorr.length})`}>
              <Table head={['Employee', 'Date', 'Now', 'Asked', 'Reason', '']} empty={!pendingCorr.length && <Empty>No corrections waiting.</Empty>}>
                {pendingCorr.map(r => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3 font-semibold">{r.name}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{fmtDate(r.date)}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{r.current.checkIn || '—'} – {r.current.checkOut || '—'}</td>
                    <td className="py-2 pr-3 whitespace-nowrap font-semibold">{r.checkIn || r.current.checkIn || '—'} – {r.checkOut || r.current.checkOut || '—'}</td>
                    <td className="py-2 pr-3">{r.reason}</td>
                    <td className="py-2 pr-3 whitespace-nowrap space-x-1">{canEdit && <><Btn kind="good" onClick={() => decide('correction', r, 'approve')}>Approve</Btn><Btn kind="danger" onClick={() => decide('correction', r, 'reject')}>Reject</Btn></>}</td>
                  </tr>
                ))}
              </Table>
            </Card>
          </div>
        )}
        {view === 'balances' && (
          <Card title={`Leave year ${bal.data.year.label}`}>
            <Table head={['Employee', ...types.map(t => ({ label: `${t.name} (used / left)`, right: true }))]}>
              {bal.data.people.map(p => (
                <tr key={p.staffId}><td className="py-1.5 pr-3 font-semibold">{p.name}</td>
                  {types.map(t => { const b = p.types.find(x => x.key === t.key) || {}; return <td key={t.key} className="py-1.5 pr-3 text-right tabular-nums">{b.used} / {b.left ?? '—'}{b.pending ? <span className="text-amber-700"> (+{b.pending} asked)</span> : ''}</td>; })}
                </tr>
              ))}
            </Table>
          </Card>
        )}
        {view === 'all' && (
          <Card>
            <Table head={['Employee', 'Request', 'Dates', 'Status', 'Decided by', '']} empty={!reqs.data.leave.length && !reqs.data.corrections.length && <Empty>No requests yet.</Empty>}>
              {[...reqs.data.leave.map(r => ({ ...r, kind: 'leave', sort: r.requestedAt })), ...reqs.data.corrections.map(r => ({ ...r, kind: 'correction', sort: r.requestedAt }))].sort((a, b) => b.sort.localeCompare(a.sort)).map(r => (
                <tr key={r.id}>
                  <td className="py-1.5 pr-3 font-semibold">{r.name}</td>
                  <td className="py-1.5 pr-3">{r.kind === 'leave' ? `${r.typeName} (${r.days} day${r.days === 1 ? '' : 's'})` : `Correction ${r.checkIn ? `IN ${r.checkIn} ` : ''}${r.checkOut ? `OUT ${r.checkOut}` : ''}`}{r.reason ? <div className="text-slate-500">{r.reason}</div> : null}</td>
                  <td className="py-1.5 pr-3 whitespace-nowrap">{r.kind === 'leave' ? `${fmtDate(r.from)}${r.to !== r.from ? ` – ${fmtDate(r.to)}` : ''}` : fmtDate(r.date)}</td>
                  <td className="py-1.5 pr-3"><Badge tone={r.status === 'approved' ? 'green' : r.status === 'pending' ? 'amber' : 'red'}>{r.status}</Badge></td>
                  <td className="py-1.5 pr-3">{r.decidedBy || ''}{r.decisionNote ? <div className="text-slate-500">{r.decisionNote}</div> : null}</td>
                  <td className="py-1.5 pr-3">{canEdit && r.kind === 'leave' && ['pending', 'approved'].includes(r.status) && <button className="text-xs underline text-rose-700" onClick={async () => { if (!confirm('Cancel this leave?')) return; await post(`/api/hr/leave/${r.id}/cancel`, {}, showToast, 'Leave cancelled'); reqs.reload(true); bal.reload(true); }}>Cancel</button>}</td>
                </tr>
              ))}
            </Table>
          </Card>
        )}
        {view === 'policy' && policy && (
          <Card title="Leave types & yearly quota">
            <div className="space-y-2">
              <Select label="Leave year" value={policy.yearStartMonth} disabled={!canEdit} onChange={e => setPolicy(x => ({ ...x, yearStartMonth: Number(e.target.value) }))}><option value={4}>April – March</option><option value={1}>January – December</option></Select>
              {policy.types.map((t, i) => (
                <div key={i} className="grid grid-cols-12 gap-2 items-end">
                  <Input className="col-span-2" label={i === 0 ? 'Code' : ''} value={t.key} disabled={!canEdit} onChange={e => setPolicy(x => ({ ...x, types: x.types.map((y, j) => (j === i ? { ...y, key: e.target.value } : y)) }))} />
                  <Input className="col-span-4" label={i === 0 ? 'Name' : ''} value={t.name} disabled={!canEdit} onChange={e => setPolicy(x => ({ ...x, types: x.types.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)) }))} />
                  <Input className="col-span-2" label={i === 0 ? 'Days / year' : ''} type="number" placeholder="no limit" value={t.perYear ?? ''} disabled={!canEdit} onChange={e => setPolicy(x => ({ ...x, types: x.types.map((y, j) => (j === i ? { ...y, perYear: e.target.value === '' ? null : Number(e.target.value) } : y)) }))} />
                  <label className="col-span-1 text-xs flex items-center gap-1 pb-2"><input type="checkbox" disabled={!canEdit} checked={!!t.paid} onChange={e => setPolicy(x => ({ ...x, types: x.types.map((y, j) => (j === i ? { ...y, paid: e.target.checked } : y)) }))} />Paid</label>
                  <label className="col-span-2 text-xs flex items-center gap-1 pb-2"><input type="checkbox" disabled={!canEdit} checked={!!t.encash} onChange={e => setPolicy(x => ({ ...x, types: x.types.map((y, j) => (j === i ? { ...y, encash: e.target.checked } : y)) }))} />Encash on leaving</label>
                  {canEdit && <button className="col-span-1 text-rose-600 text-xs pb-2" onClick={() => setPolicy(x => ({ ...x, types: x.types.filter((_, j) => j !== i) }))} aria-label="Remove type">✕</button>}
                </div>
              ))}
              <p className="text-[11px] text-slate-500">Someone who joins during the year gets the quota for the remaining months only.</p>
              {canEdit && <div className="flex gap-2">
                <Btn kind="secondary" onClick={() => setPolicy(x => ({ ...x, types: [...x.types, { key: '', name: '', paid: true, perYear: 0, encash: false }] }))}>+ Leave type</Btn>
                <Btn onClick={async () => { await post('/api/settings/leave_policy', policy, showToast, 'Saved'); pol.reload(true); bal.reload(true); }}>Save</Btn>
              </div>}
            </div>
          </Card>
        )}
        {add && (
          <Modal title="Enter leave" onClose={() => setAdd(null)}>
            <div className="space-y-3">
              <Select label="Employee" value={add.staffId} onChange={e => setAdd(a => ({ ...a, staffId: e.target.value }))}><option value="">Choose…</option>{bal.data.people.map(p => <option key={p.staffId} value={p.staffId}>{p.name}</option>)}</Select>
              <Select label="Type" value={add.type} onChange={e => setAdd(a => ({ ...a, type: e.target.value }))}>{types.map(t => <option key={t.key} value={t.key}>{t.name}</option>)}</Select>
              <div className="grid grid-cols-2 gap-3"><Input label="From" type="date" value={add.from} onChange={e => setAdd(a => ({ ...a, from: e.target.value }))} /><Input label="To" type="date" value={add.to} onChange={e => setAdd(a => ({ ...a, to: e.target.value }))} /></div>
              <Input label="Reason" value={add.reason} onChange={e => setAdd(a => ({ ...a, reason: e.target.value }))} />
              <Btn disabled={!add.staffId} onClick={async () => { await post('/api/hr/leave', { ...add, approve: true }, showToast, 'Leave entered'); setAdd(null); reqs.reload(true); bal.reload(true); }}>Save (approved)</Btn>
            </div>
          </Modal>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Change history
  // -------------------------------------------------------------------------
  function ChangeHistory({ users }) {
    const monthAgo = (() => { const d = new Date(); d.setDate(d.getDate() - 30); return d.toISOString().slice(0, 10); })();
    const [f, setF] = React.useState({ from: monthAgo, to: today(), staffId: '' });
    const { data, error, loading } = useApi(`/api/hr/history?from=${f.from}&to=${f.to}&staffId=${f.staffId}`);
    const team = (users && users.team) || [];
    const describe = (e) => {
      const d = e.detail || {};
      switch (e.action) {
        case 'attendance-fix': return `${fmtDate(d.date)}: ${d.status ? `marked ${d.status.replace('_', ' ')}` : ''} ${d.checkIn ? `IN ${d.checkIn}` : ''} ${d.checkOut ? `OUT ${d.checkOut}` : ''}${d.before && (d.before.checkIn || d.before.checkOut) ? ` (was ${d.before.checkIn || '—'}–${d.before.checkOut || '—'})` : ''}${d.note ? ` — ${d.note}` : ''}`;
        case 'salary-change': return `from ${fmtDate(d.from)}: ${d.before || '—'} → ${d.after}${d.note ? ` (${d.note})` : ''}`;
        case 'ot-decision': return `${fmtDate(d.date)}: ${d.decision} ${d.minutes} of ${d.of} min`;
        case 'payroll-adjust': return `${d.month}: bonus ${inr(d.bonus, 0)}, deduction ${inr(d.deduction, 0)}${d.skipEmi ? ', EMI skipped' : ''}${d.note ? ` (${d.note})` : ''}`;
        case 'payroll-approve': return `${d.month} net ${inr(d.net, 0)}`;
        case 'payroll-paid': return `${d.month}: ${d.people} people by ${d.mode} on ${d.date}`;
        case 'advance': return `${inr(d.amount, 0)} on ${fmtDate(d.date)}`;
        case 'settlement': return `last day ${fmtDate(d.lastDay)}, net ${inr(d.net, 0)}`;
        case 'sync': return `${e.ref}: ${(d.changed || []).join(', ')}`;
        default: return [d.type, d.from && `${fmtDate(d.from)}${d.to && d.to !== d.from ? ` – ${fmtDate(d.to)}` : ''}`, d.date && fmtDate(d.date), d.days && `${d.days} day(s)`, d.changed && d.changed.join(', '), d.note].filter(Boolean).join(' • ');
      }
    };
    return (
      <div>
        <PageHeader title="Change History" subtitle="Every change to attendance, salaries, leave, overtime, advances and payroll months: who did it and when." />
        <div className="flex flex-wrap items-end gap-2 mb-4">
          <Input label="From" type="date" value={f.from} onChange={e => setF(x => ({ ...x, from: e.target.value }))} />
          <Input label="To" type="date" value={f.to} onChange={e => setF(x => ({ ...x, to: e.target.value }))} />
          <Select label="Employee" value={f.staffId} onChange={e => setF(x => ({ ...x, staffId: e.target.value }))}><option value="">Everyone</option>{team.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
          {data && <Btn kind="secondary" className="ml-auto" onClick={() => window.uBMS.downloadCsv('change-history.csv', [['When', 'Who', 'What', 'Employee', 'Details'], ...data.entries.map(e => [e.at, e.who, e.text, e.name, describe(e)])])}>Excel (CSV)</Btn>}
        </div>
        {loading || error ? <Loading error={error} /> : (
          <Card>
            <Table head={['When', 'Who', 'What', 'Employee', 'Details']} empty={!data.entries.length && <Empty>No changes in this period.</Empty>}>
              {data.entries.map((e, i) => (
                <tr key={i}><td className="py-1.5 pr-3 whitespace-nowrap">{fmtDateTime(e.at)}</td><td className="py-1.5 pr-3">{e.who}</td><td className="py-1.5 pr-3 font-semibold">{e.text}</td><td className="py-1.5 pr-3">{e.name}</td><td className="py-1.5 pr-3 text-slate-600">{describe(e)}</td></tr>
              ))}
            </Table>
          </Card>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // My leave (desktop; phones use the staff app)
  // -------------------------------------------------------------------------
  function MyLeave({ showToast }) {
    const { data, error, loading, reload } = useApi('/api/me/leave');
    const [form, setForm] = React.useState({ type: '', from: today(), to: today(), reason: '' });
    const [corr, setCorr] = React.useState(null);
    if (loading || error) return <Loading error={error} />;
    const type = form.type || (data.types[0] && data.types[0].key);
    return (
      <div>
        <PageHeader title="My Leave & Requests" subtitle={`Leave year ${data.balances.year.label}. HR approves requests; you will see the result here.`} />
        {data.missedPunches.length > 0 && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3 mb-4 text-xs text-rose-900">
            <strong>You forgot to punch OUT:</strong> {data.missedPunches.map(m => <button key={m.date} className="underline ml-2" onClick={() => setCorr({ date: m.date, checkOut: '', reason: '' })}>{fmtDate(m.date)} (IN {m.checkIn})</button>)}
          </div>
        )}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          {data.balances.types.map(t => <Stat key={t.key} label={t.name} value={t.left === null ? `${t.used} used` : `${t.left} left`} sub={t.quota === null ? 'no limit' : `${t.used} used of ${t.quota}${t.pending ? ` • ${t.pending} asked` : ''}`} />)}
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <Card title="Ask for leave">
            <div className="space-y-2">
              <Select label="Type" value={type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>{data.types.map(t => <option key={t.key} value={t.key}>{t.name}</option>)}</Select>
              <div className="grid grid-cols-2 gap-2"><Input label="From" type="date" value={form.from} onChange={e => setForm(f => ({ ...f, from: e.target.value, to: f.to < e.target.value ? e.target.value : f.to }))} /><Input label="To" type="date" value={form.to} onChange={e => setForm(f => ({ ...f, to: e.target.value }))} /></div>
              <Input label="Reason" value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} />
              <Btn onClick={async () => { await post('/api/me/leave', { ...form, type }, showToast, 'Request sent'); reload(true); }}>Send request</Btn>
            </div>
          </Card>
          <Card title="My requests" className="xl:col-span-2">
            <Table head={['Request', 'Dates', 'Status', '']} empty={!data.requests.leave.length && !data.requests.corrections.length && <Empty>No requests yet.</Empty>}>
              {data.requests.leave.map(r => (
                <tr key={r.id}><td className="py-1.5 pr-3">{r.typeName} ({r.days})</td><td className="py-1.5 pr-3">{fmtDate(r.from)}{r.to !== r.from ? ` – ${fmtDate(r.to)}` : ''}</td>
                  <td className="py-1.5 pr-3"><Badge tone={r.status === 'approved' ? 'green' : r.status === 'pending' ? 'amber' : 'red'}>{r.status}</Badge>{r.decisionNote ? <div className="text-slate-500">{r.decisionNote}</div> : null}</td>
                  <td className="py-1.5 pr-3">{r.status === 'pending' && <button className="text-xs underline" onClick={async () => { await post(`/api/me/leave/${r.id}/cancel`, {}, showToast, 'Cancelled'); reload(true); }}>Cancel</button>}</td></tr>
              ))}
              {data.requests.corrections.map(r => (
                <tr key={r.id}><td className="py-1.5 pr-3">Punch correction {r.checkIn ? `IN ${r.checkIn} ` : ''}{r.checkOut ? `OUT ${r.checkOut}` : ''}</td><td className="py-1.5 pr-3">{fmtDate(r.date)}</td>
                  <td className="py-1.5 pr-3"><Badge tone={r.status === 'approved' ? 'green' : r.status === 'pending' ? 'amber' : 'red'}>{r.status}</Badge></td><td /></tr>
              ))}
            </Table>
          </Card>
        </div>
        {corr && (
          <Modal title={`Correct ${fmtDate(corr.date)}`} onClose={() => setCorr(null)}>
            <div className="space-y-3">
              <Input label="When did you leave? (OUT time)" type="time" value={corr.checkOut} onChange={e => setCorr(c => ({ ...c, checkOut: e.target.value }))} />
              <Input label="Reason" value={corr.reason} onChange={e => setCorr(c => ({ ...c, reason: e.target.value }))} />
              <Btn disabled={!corr.checkOut} onClick={async () => { await post('/api/me/correction', corr, showToast, 'Sent to HR'); setCorr(null); reload(true); }}>Send to HR</Btn>
            </div>
          </Modal>
        )}
      </div>
    );
  }

  window.uBMS.MODULES.employees = (p) => <Employees {...p} />;
  window.uBMS.MODULES.leave_requests = (p) => <LeaveRequests {...p} />;
  window.uBMS.MODULES.change_history = (p) => <ChangeHistory {...p} />;
  window.uBMS.MODULES.my_leave = (p) => <MyLeave {...p} />;
})();
