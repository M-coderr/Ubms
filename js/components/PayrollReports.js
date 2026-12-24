// Payroll reports: employee month, late & OT, loans & advances, muster roll,
// salary payment sheet, yearly summary. All numbers come from the payroll
// engine, so they always agree with Monthly Payroll.
window.uBMS = window.uBMS || {};

(function () {
  const { inr, num, fmtDate, today, useApi, PageHeader, Card, Stat, Badge, Btn, Input, Select, StaffSearch, Empty, Loading, Table } = window.uBMS.ui;

  const thisMonth = () => today().slice(0, 7);
  const prevMonth = (m) => { const [y, mm] = m.split('-').map(Number); const d = new Date(y, mm - 2, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const monthName = (m) => new Date(`${m}-01T12:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const shortMonth = (m) => new Date(`${m}-01T12:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
  const hm = (min) => (min ? `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m` : '—');
  const hours = (min) => Math.round((min || 0) / 6) / 10;
  const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DAY = { present: 'Present', half: 'Half day', absent: 'Absent', off: 'Weekly off', holiday: 'Holiday', paid_leave: 'Paid leave', unpaid_leave: 'Unpaid leave', missed_out: 'Missed OUT', in_progress: 'At work', future: '', not_employed: '' };
  const MUSTER = { present: 'P', half: '½', absent: 'A', off: 'WO', holiday: 'H', paid_leave: 'L', unpaid_leave: 'LWP', missed_out: 'M', in_progress: 'P', future: '', not_employed: '—' };
  const statusText = (s) => ({ open: 'Open (not approved)', draft: 'Open (not approved)', approved: 'Approved', paid: 'Paid' }[s] || s);

  // ---------------------------------------------------------------- print
  // Opens a clean printable page (use "Save as PDF" in the print dialog).
  function printReport({ title, subtitle, sections, landscape, signatures }) {
    const w = window.open('', '_blank', 'width=1000,height=800');
    if (!w) { alert('Allow pop-ups to print'); return; }
    const d = w.document;
    d.title = title;
    const style = d.createElement('style');
    style.textContent = `@page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 12mm; }
      body { font: 11px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; }
      h1 { font-size: 17px; margin: 0 0 2px; } .sub { color: #475569; margin-bottom: 12px; }
      h2 { font-size: 13px; margin: 16px 0 6px; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
      th, td { border: 1px solid #cbd5e1; padding: 3px 5px; text-align: left; vertical-align: top; }
      th { background: #f1f5f9; font-size: 10px; text-transform: uppercase; }
      td.r, th.r { text-align: right; font-variant-numeric: tabular-nums; } td.c, th.c { text-align: center; }
      tr.total td { font-weight: 700; background: #f8fafc; }
      .sig { display: flex; gap: 40px; margin-top: 40px; } .sig div { flex: 1; border-top: 1px solid #0f172a; padding-top: 4px; text-align: center; }
      .company { font-weight: 700; font-size: 12px; color: #334155; }`;
    d.head.appendChild(style);
    const el = (tag, text, cls) => { const e = d.createElement(tag); if (text !== undefined && text !== null) e.textContent = String(text); if (cls) e.className = cls; return e; };
    d.body.appendChild(el('div', (window.uBMS.companyName || 'uBMS'), 'company'));
    d.body.appendChild(el('h1', title));
    if (subtitle) d.body.appendChild(el('div', subtitle, 'sub'));
    for (const s of sections) {
      if (s.heading) d.body.appendChild(el('h2', s.heading));
      const t = d.createElement('table');
      const thead = d.createElement('thead'); const hr = d.createElement('tr');
      s.head.forEach(h => { const th = el('th', typeof h === 'object' ? h.label : h); if (h && h.right) th.className = 'r'; if (h && h.center) th.className = 'c'; hr.appendChild(th); });
      thead.appendChild(hr); t.appendChild(thead);
      const tb = d.createElement('tbody');
      for (const row of s.rows) {
        const tr = d.createElement('tr');
        if (row.total) tr.className = 'total';
        (row.cells || row).forEach((v, i) => { const h = s.head[i]; tr.appendChild(el('td', v, h && h.right ? 'r' : h && h.center ? 'c' : '')); });
        tb.appendChild(tr);
      }
      t.appendChild(tb); d.body.appendChild(t);
    }
    if (signatures) {
      const sig = el('div', null, 'sig');
      signatures.forEach(sg => sig.appendChild(el('div', sg)));
      d.body.appendChild(sig);
    }
    d.body.appendChild(el('div', `Printed ${new Date().toLocaleString('en-IN')}`, 'sub'));
    setTimeout(() => w.print(), 300);
  }

  // The same table on screen, as CSV and in print.
  function ReportTable({ head, rows, empty }) {
    return (
      <Table head={head} empty={!rows.length && <Empty>{empty || 'Nothing to show.'}</Empty>}>
        {rows.map((r, i) => (
          <tr key={i} className={r.total ? 'font-bold bg-slate-50' : ''}>
            {(r.cells || r).map((v, j) => <td key={j} className={`py-1.5 pr-3 ${head[j] && head[j].right ? 'text-right tabular-nums' : head[j] && head[j].center ? 'text-center' : ''}`}>{v}</td>)}
          </tr>
        ))}
      </Table>
    );
  }
  const csvOf = (head, rows) => [head.map(h => (typeof h === 'object' ? h.label : h)), ...rows.map(r => r.cells || r)];

  function MonthBar({ month, setMonth, extra, onCsv, onPrint }) {
    return (
      <div className="flex flex-wrap items-end gap-2 mb-4">
        <Btn kind="secondary" onClick={() => setMonth(prevMonth(month))} aria-label="Previous month">‹</Btn>
        <Input label="Month" type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} />
        <Btn kind="secondary" disabled={month >= thisMonth()} onClick={() => { const [y, m] = month.split('-').map(Number); const d = new Date(y, m, 1); setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); }} aria-label="Next month">›</Btn>
        {extra}
        <div className="ml-auto flex gap-2">
          {onCsv && <Btn kind="secondary" onClick={onCsv}>Excel (CSV)</Btn>}
          {onPrint && <Btn onClick={onPrint}>Print / PDF</Btn>}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------- 1. employee month
  function EmployeeMonth({ users }) {
    const [month, setMonth] = React.useState(prevMonth(thisMonth()));
    const [staffId, setStaffId] = React.useState('');
    const { data, error, loading } = useApi(`/api/payroll/month?month=${month}`);
    if (loading || error) return <Loading error={error} />;
    const line = data.lines.find(l => l.staffId === staffId) || data.lines[0];
    if (!line) return <Empty>No staff.</Empty>;
    const a = line.attendance, e = line.earnings, dd = line.deductions;
    const days = line.days.filter(d => d.kind !== 'future');
    const dayHead = ['Date', 'Day', 'Status', 'IN', 'OUT', { label: 'Worked', right: true }, { label: 'Late min', right: true }, { label: 'Early min', right: true }, { label: 'OT', right: true }, 'OT status', 'Note'];
    const dayRows = days.map(d => [`${d.date.slice(8)}-${d.date.slice(5, 7)}`, WEEKDAY[d.weekday], DAY[d.kind] + (d.holiday ? ` (${d.holiday})` : ''), d.checkIn || '', d.checkOut || '', d.workedMinutes ? hm(d.workedMinutes) : '', d.lateMinutes || '', d.earlyMinutes || '', d.otMinutes ? hm(d.otMinutes) : '', d.otStatus || '', d.note || '']);
    const sumHead = ['Item', { label: 'Value', right: true }];
    const sumRows = [
      ['Wage basis', line.wageType + (line.wageType === 'Monthly Basis' ? ` — ${inr(line.monthlySalary, 0)}/month` : line.wageType === 'Daily Basis' ? ` — ${inr(line.dailyWage, 0)}/day` : '')],
      ['Rate per day / per hour', `${inr(line.perDay)} / ${inr(line.hourly)}`],
      ['Present / half / absent', `${a.present} / ${a.half} / ${a.absent}`],
      ['Weekly off / holidays / paid leave / unpaid leave', `${a.off} / ${a.holidays} / ${a.paidLeave} / ${a.unpaidLeave}`],
      ['Paid days', num(a.paidDays, 1)],
      ['Hours worked', num(a.workedHours, 1)],
      ['Late (days / minutes)', `${a.lateDays} / ${a.lateMinutes}`],
      ['Left early (minutes)', a.earlyMinutes],
      ['Overtime approved / pending', `${hm(a.otApprovedMinutes)} / ${hm(a.otPendingMinutes)}`],
      ['Basic pay', inr(e.base)], ['Overtime pay', inr(e.overtime)], ['Bonus', inr(e.bonus)], ...(e.arrears ? [['Arrears (earlier month)', inr(e.arrears)]] : []),
      { total: true, cells: ['Gross', inr(e.gross)] },
      ['Late + early cut', `− ${inr(dd.lateCut + dd.earlyCut)}`], ...(line.firstHalf ? [['Paid for 1–15', `− ${inr(line.firstHalf.earned - (line.firstHalf.left || 0))}`]] : []), ...(dd.recovery ? [['Recovery (earlier month)', `− ${inr(dd.recovery)}`]] : []), ['Advance recovered' + (dd.advanceDue > dd.advance ? ` (${inr(dd.advanceDue - dd.advance)} left for next month)` : ''), `− ${inr(dd.advance)}`], ['Loan EMI', `− ${inr(dd.emi)}`],
      ['Other deduction' + (dd.otherNote ? ` (${dd.otherNote})` : ''), `− ${inr(dd.other)}`],
      { total: true, cells: [line.firstHalf ? 'Month-end pay' : 'Net pay', inr(line.net)] },
      ['Payment', line.payment ? `${line.payment.date} • ${line.payment.mode}` : statusText(data.status)],
    ];
    const team = (users && users.team) || [];
    return (
      <div>
        <MonthBar month={month} setMonth={setMonth}
          extra={<StaffSearch label="Employee" className="w-56" people={data.lines.map(l => ({ id: l.staffId, name: l.name, role: l.role }))} value={line.staffId} onChange={id => id && setStaffId(id)} />}
          onCsv={() => window.uBMS.downloadCsv(`attendance-${line.name}-${month}.csv`, [...csvOf(dayHead, dayRows), [], ...csvOf(sumHead, sumRows)])}
          onPrint={() => printReport({ title: `Employee Monthly Report — ${monthName(month)}`, subtitle: `${line.name} • ${line.role || ''} • ${line.shift || ''} • ${statusText(data.status)}`,
            sections: [{ heading: 'Day by day', head: dayHead, rows: dayRows }, { heading: 'Pay', head: sumHead, rows: sumRows }], signatures: ['Employee', 'HR / Accounts', 'Authorised signatory'] })}
        />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
          <Stat label="Paid days" value={num(a.paidDays, 1)} sub={`${a.present} P • ${a.half} ½ • ${a.absent} A`} />
          <Stat label="Late" value={`${a.lateMinutes} min`} sub={`${a.lateDays} day(s) • cut ${inr(dd.lateCut)}`} tone={a.lateMinutes ? 'warn' : undefined} />
          <Stat label="Overtime" value={hm(a.otApprovedMinutes)} sub={`Pay ${inr(e.overtime)}`} />
          <Stat label="Gross" value={inr(e.gross, 0)} />
          <Stat label="Net pay" value={inr(line.net, 0)} tone="good" sub={line.payment ? `Paid ${line.payment.date}` : statusText(data.status)} />
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <Card title="Day by day" className="xl:col-span-2"><ReportTable head={dayHead} rows={dayRows} /></Card>
          <Card title="Pay calculation"><ReportTable head={sumHead} rows={sumRows} /></Card>
        </div>
      </div>
    );
  }

  // ----------------------------------------------------------- 2. late & OT
  function LateOt() {
    const [month, setMonth] = React.useState(prevMonth(thisMonth()));
    const [detail, setDetail] = React.useState(false);
    const { data, error, loading } = useApi(`/api/payroll/month?month=${month}`);
    if (loading || error) return <Loading error={error} />;
    const lines = data.lines;
    const head = ['Employee', { label: 'Late days', right: true }, { label: 'Late min', right: true }, { label: 'Late cut', right: true }, { label: 'Early min', right: true }, { label: 'Early cut', right: true },
      { label: 'OT days', right: true }, { label: 'OT pending', right: true }, { label: 'OT approved', right: true }, { label: 'OT rejected', right: true }, { label: 'OT pay', right: true }];
    const rows = lines.map(l => {
      const otDays = l.days.filter(d => d.otMinutes > 0);
      const rejected = otDays.filter(d => d.otStatus === 'rejected').reduce((x, d) => x + d.otMinutes, 0);
      return [l.name, l.attendance.lateDays, l.attendance.lateMinutes, inr(l.deductions.lateCut), l.attendance.earlyMinutes, inr(l.deductions.earlyCut),
        otDays.length, hm(l.attendance.otPendingMinutes), hm(l.attendance.otApprovedMinutes), hm(rejected), inr(l.earnings.overtime)];
    });
    const sum = (f) => lines.reduce((x, l) => x + f(l), 0);
    rows.push({ total: true, cells: ['Total', sum(l => l.attendance.lateDays), sum(l => l.attendance.lateMinutes), inr(sum(l => l.deductions.lateCut)), sum(l => l.attendance.earlyMinutes), inr(sum(l => l.deductions.earlyCut)),
      '', hm(sum(l => l.attendance.otPendingMinutes)), hm(sum(l => l.attendance.otApprovedMinutes)), '', inr(sum(l => l.earnings.overtime))] });
    const dHead = ['Employee', 'Date', 'IN', 'OUT', { label: 'Late min', right: true }, { label: 'Early min', right: true }, { label: 'OT', right: true }, 'OT status'];
    const dRows = [];
    for (const l of lines) for (const d of l.days) if (d.lateMinutes || d.earlyMinutes || d.otMinutes) {
      dRows.push([l.name, `${fmtDate(d.date)} ${WEEKDAY[d.weekday]}`, d.checkIn || '', d.checkOut || '', d.lateMinutes || '', d.earlyMinutes || '', d.otMinutes ? hm(d.otMinutes) : '', d.otStatus || '']);
    }
    return (
      <div>
        <MonthBar month={month} setMonth={setMonth}
          extra={<label className="flex items-center gap-2 text-xs pb-2"><input type="checkbox" checked={detail} onChange={e => setDetail(e.target.checked)} /> Show day-wise detail</label>}
          onCsv={() => window.uBMS.downloadCsv(`late-ot-${month}.csv`, [...csvOf(head, rows), [], ...csvOf(dHead, dRows)])}
          onPrint={() => printReport({ title: `Late & Overtime Report — ${monthName(month)}`, subtitle: `${statusText(data.status)} • late counted after shift grace, cut at hourly rate • OT after ${data.rules.otAfterMinutes} min in ${data.rules.otStepMinutes}-min steps`, landscape: true,
            sections: [{ heading: 'Summary', head, rows }, ...(detail ? [{ heading: 'Day-wise', head: dHead, rows: dRows }] : [])] })}
        />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <Stat label="Late minutes (all staff)" value={num(sum(l => l.attendance.lateMinutes))} sub={`Cut ${inr(sum(l => l.deductions.lateCut + l.deductions.earlyCut), 0)} incl. early leaving`} tone="warn" />
          <Stat label="Overtime approved" value={`${num(hours(sum(l => l.attendance.otApprovedMinutes)), 1)} h`} sub={`Pay ${inr(sum(l => l.earnings.overtime), 0)}`} />
          <Stat label="Overtime waiting approval" value={`${num(hours(sum(l => l.attendance.otPendingMinutes)), 1)} h`} tone={sum(l => l.attendance.otPendingMinutes) ? 'warn' : undefined} />
          <Stat label="Most late" value={(lines.slice().sort((x, y) => y.attendance.lateMinutes - x.attendance.lateMinutes)[0] || {}).name || '—'} />
        </div>
        <Card title="Per employee"><ReportTable head={head} rows={rows} /></Card>
        {detail && <Card title="Day-wise" className="mt-4"><ReportTable head={dHead} rows={dRows} empty="No late arrivals, early leaving or overtime this month." /></Card>}
      </div>
    );
  }

  // ---------------------------------------------------------- 3. loans & advances
  function LoansAdvances() {
    const pay = useApi('/api/payroll');
    const adv = useApi('/api/advances');
    const [openLoan, setOpenLoan] = React.useState(null);
    const [show, setShow] = React.useState('active');
    if (pay.loading || adv.loading || pay.error || adv.error) return <Loading error={pay.error || adv.error} />;
    const loans = (pay.data.loans || []).filter(l => show === 'all' || String(l.status || 'Active') === 'Active');
    const monthsLeft = (l) => (Number(l.monthlyEmi) > 0 ? Math.ceil(Number(l.remainingBalance) / Number(l.monthlyEmi)) : null);
    const endMonth = (l) => {
      const n = monthsLeft(l);
      if (!n || Number(l.remainingBalance) <= 0) return '—';
      const d = new Date(); d.setMonth(d.getMonth() + n - 1);
      return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
    };
    const head = ['Employee', 'Loan date', 'Reason', { label: 'Principal', right: true }, { label: 'EMI', right: true }, { label: 'Repaid', right: true }, { label: 'Balance', right: true }, { label: 'EMIs left', right: true }, 'Ends', 'Status'];
    const rows = loans.map(l => [l.staffName || l.staffId, l.disbursedDate ? fmtDate(l.disbursedDate) : '', l.reason || '', inr(l.principalAmount), inr(l.monthlyEmi), inr(l.totalRepaid || 0), inr(l.remainingBalance), monthsLeft(l) ?? '—', endMonth(l), l.status || 'Active']);
    const total = (f) => loans.reduce((x, l) => x + (Number(f(l)) || 0), 0);
    if (loans.length) rows.push({ total: true, cells: ['Total', '', '', inr(total(l => l.principalAmount)), inr(total(l => l.monthlyEmi)), inr(total(l => l.totalRepaid)), inr(total(l => l.remainingBalance)), '', '', ''] });
    const advs = adv.data.filter(a => show === 'all' || a.status !== 'recovered');
    const aHead = ['Employee', 'Date', 'Reason', 'Mode', { label: 'Amount', right: true }, { label: 'Recovered', right: true }, { label: 'Balance', right: true }, 'Status'];
    const aRows = advs.map(a => [a.name, fmtDate(a.date), a.note || '', a.mode, inr(a.amount), inr(a.recovered || 0), inr(a.amount - (a.recovered || 0)), a.status]);
    return (
      <div>
        <div className="flex flex-wrap items-end gap-2 mb-4">
          <Select label="Show" value={show} onChange={e => setShow(e.target.value)}><option value="active">Running loans / open advances</option><option value="all">All, including closed</option></Select>
          <div className="ml-auto flex gap-2">
            <Btn kind="secondary" onClick={() => window.uBMS.downloadCsv('loans-advances.csv', [...csvOf(head, rows), [], ...csvOf(aHead, aRows)])}>Excel (CSV)</Btn>
            <Btn onClick={() => printReport({ title: 'Staff Loans & Advances', subtitle: `As on ${fmtDate(today())}`, landscape: true, sections: [{ heading: 'Loans', head, rows }, { heading: 'Salary advances', head: aHead, rows: aRows }] })}>Print / PDF</Btn>
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <Stat label="Loan balance outstanding" value={inr(total(l => (String(l.status || 'Active') === 'Active' ? l.remainingBalance : 0)), 0)} tone="warn" />
          <Stat label="Monthly EMI to recover" value={inr(total(l => (String(l.status || 'Active') === 'Active' ? Math.min(Number(l.monthlyEmi), Number(l.remainingBalance)) : 0)), 0)} />
          <Stat label="Advances to recover" value={inr(adv.data.reduce((x, a) => x + a.amount - (a.recovered || 0), 0), 0)} />
          <Stat label="Running loans" value={num((pay.data.loans || []).filter(l => String(l.status || 'Active') === 'Active').length)} />
        </div>
        <Card title="Loans">
          <Table head={head} empty={!loans.length && <Empty>No loans.</Empty>}>
            {rows.map((r, i) => (
              <tr key={i} className={r.total ? 'font-bold bg-slate-50' : 'cursor-pointer hover:bg-slate-50'} onClick={() => !r.total && setOpenLoan(loans[i])}>
                {(r.cells || r).map((v, j) => <td key={j} className={`py-1.5 pr-3 ${head[j].right ? 'text-right tabular-nums' : ''}`}>{v}</td>)}
              </tr>
            ))}
          </Table>
          <p className="text-[12px] text-slate-500 mt-2">Click a loan to see every EMI. EMIs are cut from salary when a payroll month is paid (never more than the pay-rule limit).</p>
        </Card>
        <Card title="Salary advances" className="mt-4"><ReportTable head={aHead} rows={aRows} empty="No advances." /></Card>
        {openLoan && (
          <window.uBMS.ui.Modal title={`Loan — ${openLoan.staffName}`} onClose={() => setOpenLoan(null)}>
            <p className="text-xs text-slate-600 mb-2">{inr(openLoan.principalAmount)} on {fmtDate(openLoan.disbursedDate)} • EMI {inr(openLoan.monthlyEmi)} • balance {inr(openLoan.remainingBalance)}</p>
            <ReportTable head={['#', 'Date', 'Method', { label: 'Amount', right: true }, 'Note']}
              rows={(openLoan.repaymentHistory || []).map(h => [h.emiNo, fmtDate(h.date), h.method, inr(h.amount), h.note || ''])} empty="No EMI recovered yet." />
          </window.uBMS.ui.Modal>
        )}
      </div>
    );
  }

  // ------------------------------------------------------------ 4. muster roll
  function MusterRoll() {
    const [month, setMonth] = React.useState(prevMonth(thisMonth()));
    const { data, error, loading } = useApi(`/api/payroll/month?month=${month}`);
    if (loading || error) return <Loading error={error} />;
    const dayNums = Array.from({ length: data.daysInMonth }, (_, i) => i + 1);
    const head = ['Employee', ...dayNums.map(d => ({ label: String(d), center: true })), { label: 'P', right: true }, { label: '½', right: true }, { label: 'A', right: true }, { label: 'L', right: true }, { label: 'Paid days', right: true }];
    const rows = data.lines.map(l => [l.name, ...l.days.map(d => (d.sandwich ? 'SW' : MUSTER[d.kind])), l.attendance.present, l.attendance.half, l.attendance.absent, l.attendance.paidLeave + l.attendance.unpaidLeave, num(l.attendance.paidDays, 1)]);
    const color = { P: 'text-emerald-700', A: 'text-rose-700 font-bold', '½': 'text-amber-700', WO: 'text-slate-400', H: 'text-violet-700', L: 'text-sky-700', LWP: 'text-rose-600', M: 'text-rose-700 font-bold' };
    return (
      <div>
        <MonthBar month={month} setMonth={setMonth}
          onCsv={() => window.uBMS.downloadCsv(`muster-roll-${month}.csv`, csvOf(head, rows))}
          onPrint={() => printReport({ title: `Muster Roll — ${monthName(month)}`, subtitle: 'P present • ½ half day • A absent • WO weekly off • H holiday • L paid leave • LWP leave without pay • M missed OUT punch • SW weekly off not paid (sandwich rule)', landscape: true, sections: [{ head, rows }], signatures: ['Prepared by', 'Checked by', 'Authorised signatory'] })}
        />
        <Card>
          <div className="overflow-x-auto">
            <table className="text-[12px] border-collapse">
              <thead><tr>
                <th className="sticky left-0 bg-white text-left pr-3 py-1">Employee</th>
                {data.lines[0] && data.lines[0].days.map(d => <th key={d.date} className={`px-1 py-1 text-center font-semibold ${d.weeklyOff || d.holiday ? 'text-slate-400' : 'text-slate-600'}`}>{Number(d.date.slice(8))}<div className="font-normal">{WEEKDAY[d.weekday][0]}</div></th>)}
                <th className="px-2 text-right">P</th><th className="px-2 text-right">½</th><th className="px-2 text-right">A</th><th className="px-2 text-right">L</th><th className="px-2 text-right">Paid</th>
              </tr></thead>
              <tbody>
                {data.lines.map(l => (
                  <tr key={l.staffId} className="border-t border-slate-100">
                    <td className="sticky left-0 bg-white pr-3 py-1 font-semibold whitespace-nowrap">{l.name}</td>
                    {l.days.map(d => <td key={d.date} className={`px-1 text-center ${d.sandwich ? 'text-rose-700 font-bold' : color[MUSTER[d.kind]] || ''}`} title={`${fmtDate(d.date)}: ${d.sandwich ? 'Weekly off not paid (sandwich rule)' : DAY[d.kind]}${d.checkIn ? ` ${d.checkIn}–${d.checkOut || ''}` : ''}`}>{d.sandwich ? 'SW' : MUSTER[d.kind]}</td>)}
                    <td className="px-2 text-right">{l.attendance.present}</td><td className="px-2 text-right">{l.attendance.half}</td><td className="px-2 text-right">{l.attendance.absent}</td>
                    <td className="px-2 text-right">{l.attendance.paidLeave + l.attendance.unpaidLeave}</td><td className="px-2 text-right font-bold">{num(l.attendance.paidDays, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[12px] text-slate-500 mt-2">P present • ½ half day • A absent • WO weekly off • H holiday • L paid leave • LWP leave without pay • M missed OUT punch (fix in Monthly Payroll) • SW weekly off not paid (sandwich rule)</p>
        </Card>
      </div>
    );
  }

  // ------------------------------------------------------- 5. salary payment sheet
  function SalarySheet() {
    const [month, setMonth] = React.useState(prevMonth(thisMonth()));
    const { data, error, loading } = useApi(`/api/payroll/month?month=${month}`);
    if (loading || error) return <Loading error={error} />;
    const head = ['#', 'Employee', { label: 'Paid days', right: true }, { label: 'Gross', right: true }, { label: 'Deductions', right: true }, { label: 'Net pay', right: true }, 'Paid on / mode', 'Signature'];
    const lines = data.lines.filter(l => l.net > 0 || l.earnings.gross > 0);
    const rows = lines.map((l, i) => [i + 1, l.name, num(l.attendance.paidDays, 1), inr(l.earnings.gross), inr(l.deductions.total), inr(l.net), l.payment ? `${l.payment.date} • ${l.payment.mode}` : '', '']);
    rows.push({ total: true, cells: ['', 'Total', '', inr(lines.reduce((x, l) => x + l.earnings.gross, 0)), inr(lines.reduce((x, l) => x + l.deductions.total, 0)), inr(lines.reduce((x, l) => x + l.net, 0)), '', ''] });
    return (
      <div>
        <MonthBar month={month} setMonth={setMonth}
          onCsv={() => window.uBMS.downloadCsv(`salary-sheet-${month}.csv`, csvOf(head, rows))}
          onPrint={() => printReport({ title: `Salary Payment Sheet — ${monthName(month)}`, subtitle: statusText(data.status), sections: [{ head, rows }], signatures: ['Prepared by', 'Paid by', 'Authorised signatory'] })}
        />
        {!['approved', 'paid'].includes(data.status) && <div className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-3 py-2 mb-3">This month is not approved yet; amounts can still change.</div>}
        <Card><ReportTable head={head} rows={rows} empty="Nobody to pay this month." /></Card>
      </div>
    );
  }

  // -------------------------------------------------------------- 6. yearly summary
  function fyStartMonth() {
    const d = new Date();
    const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
    return `${y}-04`;
  }
  function YearlySummary() {
    const [from, setFrom] = React.useState(fyStartMonth());
    const [to, setTo] = React.useState(thisMonth());
    const [measure, setMeasure] = React.useState('net');
    const { data, error, loading } = useApi(`/api/payroll/range?from=${from}&to=${to}`);
    const MEASURES = { net: ['Net pay', v => inr(v.net, 0), v => v.net], gross: ['Gross', v => inr(v.gross, 0), v => v.gross], paidDays: ['Paid days', v => num(v.paidDays, 1), v => v.paidDays],
      absent: ['Absent days', v => v.absent, v => v.absent], lateMinutes: ['Late minutes', v => v.lateMinutes, v => v.lateMinutes], otMinutes: ['OT hours', v => hours(v.otMinutes), v => hours(v.otMinutes)] };
    const [label, fmt, raw] = MEASURES[measure];
    const bar = (
      <div className="flex flex-wrap items-end gap-2 mb-4">
        <Input label="From" type="month" value={from} onChange={e => e.target.value && setFrom(e.target.value)} />
        <Input label="To" type="month" value={to} onChange={e => e.target.value && setTo(e.target.value)} />
        <Select label="Show" value={measure} onChange={e => setMeasure(e.target.value)}>{Object.entries(MEASURES).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</Select>
        {data && <div className="ml-auto flex gap-2">
          <Btn kind="secondary" onClick={() => window.uBMS.downloadCsv(`payroll-${from}-to-${to}.csv`, [['Employee', 'Month', 'Status', 'Paid days', 'Absent', 'Late min', 'OT h', 'Gross', 'Deductions', 'Net', 'Paid'],
            ...data.people.flatMap(p => data.months.filter(m => p.months[m]).map(m => { const v = p.months[m]; return [p.name, m, v.status, v.paidDays, v.absent, v.lateMinutes, hours(v.otMinutes), v.gross, v.deductions, v.net, v.paid ? 'yes' : 'no']; }))])}>Excel (CSV)</Btn>
          <Btn onClick={() => printReport({ title: `Payroll Summary — ${label}`, subtitle: `${monthName(from)} to ${monthName(to)}`, landscape: true, sections: [{ head: tableHead, rows: tableRows }] })}>Print / PDF</Btn>
        </div>}
      </div>
    );
    if (loading || error) return <div>{bar}<Loading error={error} /></div>;
    var tableHead = ['Employee', ...data.months.map(m => ({ label: shortMonth(m), right: true })), { label: 'Total', right: true }];
    var tableRows = data.people.map(p => {
      const vals = data.months.map(m => (p.months[m] ? fmt(p.months[m]) : ''));
      const total = data.months.reduce((x, m) => x + (p.months[m] ? raw(p.months[m]) : 0), 0);
      return [p.name, ...vals, ['net', 'gross'].includes(measure) ? inr(total, 0) : num(total, 1)];
    });
    return (
      <div>
        {bar}
        <Card title={`${label} by month`}>
          <ReportTable head={tableHead} rows={tableRows} empty="No payroll in this period." />
          <p className="text-[12px] text-slate-500 mt-2">Months not yet approved are worked out from current attendance and may still change.</p>
        </Card>
      </div>
    );
  }

  // -------------------------------------------------------------- page
  const REPORTS = [
    { key: 'employee', title: 'One employee', desc: 'One person, one month: every day and the full pay calculation.', C: EmployeeMonth },
    { key: 'lateot', title: 'Late & Overtime', desc: 'Late minutes, early leaving and overtime for everyone, with cuts and OT pay.', C: LateOt },
    { key: 'loans', title: 'Loans & Advances', desc: 'Running loans with EMIs left and end month; open salary advances.', C: LoansAdvances },
    { key: 'muster', title: 'Muster Roll', desc: 'Attendance sheet for everyone, every day: P present, A absent, ½ half day, WO weekly off, H holiday, L leave.', C: MusterRoll },
    { key: 'salary', title: 'Salary Payment Sheet', desc: 'Net pay per person with a signature column, for paying in cash. Print / PDF opens a printable page.', C: SalarySheet },
    { key: 'yearly', title: 'Yearly Summary', desc: 'Month by month per person: pay, paid days, absences, late and OT.', C: YearlySummary },
  ];

  function PayrollReports(props) {
    const [key, setKey] = React.useState('employee');
    const r = REPORTS.find(x => x.key === key);
    return (
      <div>
        <PageHeader title="Payroll Reports" subtitle={r.desc} />
        <div className="flex flex-wrap gap-2 mb-4">
          {REPORTS.map(x => (
            <button key={x.key} onClick={() => setKey(x.key)} aria-pressed={key === x.key}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${key === x.key ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-300' : 'bg-white border border-slate-200 text-slate-700 hover:border-slate-400'}`}>
              {x.title}
            </button>
          ))}
        </div>
        <r.C key={key} {...props} />
      </div>
    );
  }

  window.uBMS.MODULES.payroll_reports = (p) => <PayrollReports {...p} />;
})();
