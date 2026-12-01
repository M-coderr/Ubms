// Production Floor (step entries with crew, time and counts) and Costing Register
window.uBMS = window.uBMS || {};

(function () {
  const { inr, num, fmtDate, fmtDateTime, fmtTime, localInput, useApi, PageHeader, Card, Stat, Badge, Btn, Input, Select, Modal, Empty, Loading, Table, post } = window.uBMS.ui;

  const STEP_LABEL = { cutting: 'Paper Cutting', printing: 'Printing', punching: 'Punching', done: 'Production done' };
  const STEP_TONE = { cutting: 'amber', printing: 'blue', punching: 'purple', done: 'green' };
  const can = (me, ...p) => !!(me && p.some(x => (me.permissions || []).includes(x)));

  // timers survive page reloads on this device
  const timerKey = (jobId) => `ubms_timer_${jobId}`;
  const getTimer = (jobId) => { try { return localStorage.getItem(timerKey(jobId)); } catch (e) { return null; } };
  const setTimer = (jobId, v) => { try { v ? localStorage.setItem(timerKey(jobId), v) : localStorage.removeItem(timerKey(jobId)); } catch (e) {} };

  function downloadCsv(name, rows) {
    const esc = (v) => `"${String(v === null || v === undefined ? '' : v).replace(/"/g, '""')}"`;
    const csv = rows.map(r => r.map(esc).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  window.uBMS.downloadCsv = downloadCsv;

  // -------------------------------------------------------------------------
  // Entry form
  // -------------------------------------------------------------------------
  function EntryModal({ job, board, me, onClose, showToast, presetStart }) {
    const step = job.stage;
    const cfg = (board.stepConfig || []).find(s => s.key === step) || { minStaff: 1, label: STEP_LABEL[step] };
    const done = (job.entries || []).filter(e => e.step === step);
    const goodSoFar = done.reduce((a, e) => a + e.goodQty, 0);
    const wasteSoFar = done.reduce((a, e) => a + e.wasteQty, 0);
    const remaining = Math.max(0, (job.currentInput || 0) - goodSoFar - wasteSoFar);
    const now = new Date();
    const [form, setForm] = React.useState({
      staffIds: [],
      startTime: presetStart ? localInput(new Date(presetStart)) : localInput(new Date(now.getTime() - 60 * 60000)),
      endTime: localInput(now),
      goodQty: '',
      wasteQty: '',
      machine: '',
      notes: '',
      complete: true,
      overrideReason: ''
    });
    const [busy, setBusy] = React.useState(false);
    const [filter, setFilter] = React.useState('');
    const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
    const toggle = (id) => set('staffIds', form.staffIds.includes(id) ? form.staffIds.filter(x => x !== id) : [...form.staffIds, id]);
    const hours = (new Date(form.endTime) - new Date(form.startTime)) / 3600000;
    const short = form.staffIds.length < (cfg.minStaff || 1);
    const autoWaste = form.complete && form.wasteQty === '' && form.goodQty !== '' ? Math.max(0, remaining - Number(form.goodQty)) : null;
    const staff = (board.staff || []).filter(s => !filter || `${s.name} ${s.role} ${s.department}`.toLowerCase().includes(filter.toLowerCase()));
    const rateSum = (board.staff || []).filter(s => form.staffIds.includes(s.id)).reduce((a, s) => a + (s.hourlyRate || 0), 0);

    const submit = async () => {
      setBusy(true);
      try {
        await post('/api/production/entry', {
          jobId: job.jobId, step,
          staffIds: form.staffIds,
          startTime: new Date(form.startTime).toISOString(),
          endTime: new Date(form.endTime).toISOString(),
          goodQty: form.goodQty === '' ? null : Number(form.goodQty),
          wasteQty: form.wasteQty === '' ? null : Number(form.wasteQty),
          machine: form.machine, notes: form.notes, complete: form.complete,
          overrideMinStaff: short && !!form.overrideReason, overrideReason: form.overrideReason
        }, showToast, form.complete ? `${cfg.label} finished for ${job.jobId}` : 'Entry saved');
        setTimer(job.jobId, null);
        onClose(true);
      } catch (e) {
        setBusy(false);
      }
    };

    return (
      <Modal title={`${cfg.label} entry — ${job.jobId}`} onClose={() => onClose(false)} wide>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="space-y-3">
            <div className="text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 grid grid-cols-2 gap-2">
              <div><span className="text-slate-500">Order</span><div className="font-semibold">{job.customerOrderId} • {job.partyName}</div></div>
              <div><span className="text-slate-500">Item / card</span><div className="font-semibold">{job.itemName} {job.isMultiCardComponent ? `(${job.cardTitle})` : ''}</div></div>
              <div><span className="text-slate-500">Sheets into this step</span><div className="font-semibold tabular-nums">{num(job.currentInput)}</div></div>
              <div><span className="text-slate-500">Still to account for</span><div className="font-semibold tabular-nums">{num(remaining)}</div></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Input label="Started" type="datetime-local" value={form.startTime} onChange={e => set('startTime', e.target.value)} />
              <Input label="Finished" type="datetime-local" value={form.endTime} onChange={e => set('endTime', e.target.value)} />
            </div>
            <div className="text-[11px] text-slate-600">Time taken: <strong>{hours > 0 ? `${hours.toFixed(2)} h` : '—'}</strong>
              {can(me, 'production.costing') && hours > 0 && rateSum > 0 && <> • Labour cost ≈ <strong>{inr(hours * rateSum)}</strong></>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Input label="Good sheets" type="number" min="0" inputMode="numeric" value={form.goodQty} onChange={e => set('goodQty', e.target.value)} />
              <Input label="Waste sheets" type="number" min="0" inputMode="numeric" value={form.wasteQty} placeholder={autoWaste !== null ? `auto: ${autoWaste}` : ''} onChange={e => set('wasteQty', e.target.value)}
                hint={form.complete ? 'Leave empty to calculate it automatically' : ''} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Input label="Machine (optional)" value={form.machine} onChange={e => set('machine', e.target.value)} />
              <Input label="Notes (optional)" value={form.notes} onChange={e => set('notes', e.target.value)} />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <input type="checkbox" checked={form.complete} onChange={e => set('complete', e.target.checked)} />
              {cfg.label} is finished for this job (move it to the next step)
            </label>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11px] font-semibold text-slate-600">Crew who worked on it</span>
              <Badge tone={short ? 'red' : 'green'}>{form.staffIds.length} / min {cfg.minStaff}</Badge>
            </div>
            <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Search staff" className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs mb-2" />
            <div className="border border-slate-200 rounded-xl max-h-64 overflow-y-auto divide-y divide-slate-100">
              {staff.map(s => (
                <label key={s.id} className="flex items-center gap-2 px-3 py-2 text-xs cursor-pointer hover:bg-slate-50">
                  <input type="checkbox" checked={form.staffIds.includes(s.id)} onChange={() => toggle(s.id)} />
                  <span className="font-semibold text-slate-900">{s.name}</span>
                  <span className="text-slate-500 truncate">{s.role}</span>
                  {s.hourlyRate !== undefined && <span className="ml-auto tabular-nums text-slate-500">{inr(s.hourlyRate)}/h</span>}
                </label>
              ))}
            </div>
            {short && (
              <div className="mt-2 text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2">
                {cfg.label} needs at least {cfg.minStaff} people.
                {can(me, 'production.plan') && (
                  <Input className="mt-2" label="Reason for fewer people (supervisor override)" value={form.overrideReason} onChange={e => set('overrideReason', e.target.value)} />
                )}
              </div>
            )}
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-5">
          <Btn kind="secondary" onClick={() => onClose(false)}>Cancel</Btn>
          <Btn onClick={submit} disabled={busy || form.goodQty === '' || hours <= 0 || (short && !form.overrideReason)}>{busy ? 'Saving…' : 'Save entry'}</Btn>
        </div>
      </Modal>
    );
  }

  // -------------------------------------------------------------------------
  // Production floor
  // -------------------------------------------------------------------------
  function StepPill({ job, step }) {
    const s = job[step] || {};
    const field = { cutting: 'goodSheetsCut', printing: 'goodSheetsPrinted', punching: 'goodSheetsPunched' }[step];
    const st = s.status === 'completed' ? 'done' : job.stage === step ? (s.status === 'in_progress' ? 'working' : 'next') : 'wait';
    const cls = st === 'done' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : st === 'working' ? 'bg-sky-50 border-sky-300 text-sky-800' : st === 'next' ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-slate-50 border-slate-200 text-slate-400';
    return (
      <div className={`border rounded-lg px-2 py-1 text-[10px] ${cls}`}>
        <div className="font-bold">{STEP_LABEL[step]}</div>
        <div className="tabular-nums">{s[field] !== undefined && s[field] !== null ? `${num(s[field])} good` : st === 'next' ? 'waiting' : '—'}{s.wasteSheets ? ` • ${num(s.wasteSheets)} waste` : ''}</div>
      </div>
    );
  }

  function ProductionFloor({ me, showToast }) {
    const { data, error, loading, reload } = useApi('/api/production/board');
    const [filter, setFilter] = React.useState('active');
    const [q, setQ] = React.useState('');
    const [entryFor, setEntryFor] = React.useState(null);
    const [open, setOpen] = React.useState({});
    const [, tick] = React.useState(0);
    React.useEffect(() => { const t = setInterval(() => tick(x => x + 1), 30000); return () => clearInterval(t); }, []);
    if (loading || error) return <Loading error={error} />;
    const canEnter = can(me, 'production.update');
    const jobs = data.jobs.filter(j => {
      if (filter === 'active' && j.stage === 'done') return false;
      if (['cutting', 'printing', 'punching', 'done'].includes(filter) && j.stage !== filter) return false;
      if (q && !`${j.jobId} ${j.customerOrderId} ${j.partyName} ${j.itemName} ${j.paperName}`.toLowerCase().includes(q.toLowerCase())) return false;
      return true;
    });
    const count = (k) => data.jobs.filter(j => (k === 'active' ? j.stage !== 'done' : j.stage === k)).length;

    return (
      <div>
        <PageHeader
          title="Production Floor"
          subtitle="Record every step with the crew, start and finish time, good sheets and waste. When a step is finished the job moves to the next step and the order status updates for the customer automatically."
          actions={<Btn kind="secondary" onClick={() => reload()}>Refresh</Btn>}
        />
        <div className="flex flex-wrap items-center gap-2 mb-4">
          {['active', 'cutting', 'printing', 'punching', 'done'].map(k => (
            <button key={k} onClick={() => setFilter(k)} className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${filter === k ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>
              {k === 'active' ? 'All active' : STEP_LABEL[k]} ({count(k)})
            </button>
          ))}
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search job, order, party, paper" className="ml-auto border border-slate-300 rounded-xl px-3 py-1.5 text-xs w-full sm:w-64" />
        </div>

        {jobs.length === 0 && <Card><Empty>No job cards here. Approved orders get job cards from Orders → Order Register → Start Production.</Empty></Card>}

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
          {jobs.map(j => {
            const timer = getTimer(j.jobId);
            return (
              <Card key={j.jobId}>
                <div className="flex gap-3">
                  {j.image ? <img src={j.image} alt="" className="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0" /> : <div className="w-16 h-16 rounded-xl bg-slate-100 shrink-0" />}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900 text-sm">{j.jobId}</span>
                      <Badge tone={STEP_TONE[j.stage]}>{STEP_LABEL[j.stage]}</Badge>
                      {j.priority && j.priority !== 'standard' && <Badge tone="red">{j.priority}</Badge>}
                    </div>
                    <div className="text-xs text-slate-600 truncate">Order {j.customerOrderId} • {j.partyName} • {fmtDate(j.date)}</div>
                    <div className="text-xs text-slate-600 truncate">{j.itemName}{j.isMultiCardComponent ? ` — ${j.cardTitle}` : ''} • {j.paperName}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">Order {num(j.orderQty)} pcs • make {num(j.productionQty)} • {num(j.ups)} ups • {num(j.issuedSheets)} sheets • {j.numPrintingColors} colour(s)</div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 mt-3">
                  {(j.steps || []).map(s => <StepPill key={s} job={j} step={s} />)}
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-3">
                  {canEnter && j.stage !== 'done' && (
                    timer ? (
                      <>
                        <Btn onClick={() => setEntryFor({ job: j, presetStart: timer })}>Stop &amp; record ({Math.round((Date.now() - new Date(timer)) / 60000)} min)</Btn>
                        <Btn kind="secondary" onClick={() => { setTimer(j.jobId, null); tick(x => x + 1); }}>Cancel timer</Btn>
                      </>
                    ) : (
                      <>
                        <Btn kind="secondary" onClick={() => { setTimer(j.jobId, new Date().toISOString()); tick(x => x + 1); }}>Start {STEP_LABEL[j.stage]} timer</Btn>
                        <Btn onClick={() => setEntryFor({ job: j })}>Record entry</Btn>
                      </>
                    )
                  )}
                  {(j.entries || []).length > 0 && (
                    <button className="text-xs text-slate-600 underline ml-auto" onClick={() => setOpen(o => ({ ...o, [j.jobId]: !o[j.jobId] }))}>
                      {open[j.jobId] ? 'Hide' : 'Show'} {j.entries.length} entr{j.entries.length === 1 ? 'y' : 'ies'}
                    </button>
                  )}
                </div>
                {open[j.jobId] && (
                  <div className="mt-3">
                    <Table head={['Step', 'When', 'Hours', 'Crew', { label: 'Good', right: true }, { label: 'Waste', right: true }, ...(can(me, 'production.costing') ? [{ label: 'Labour', right: true }] : []), 'By']}>
                      {j.entries.map(e => (
                        <tr key={e.id}>
                          <td className="py-1.5 pr-3">{STEP_LABEL[e.step]}{e.complete ? ' ✓' : ''}</td>
                          <td className="py-1.5 pr-3 whitespace-nowrap">{fmtDate(e.startTime)} {fmtTime(e.startTime)}–{fmtTime(e.endTime)}</td>
                          <td className="py-1.5 pr-3 tabular-nums">{e.hours}</td>
                          <td className="py-1.5 pr-3">{(e.staff || []).map(s => s.name).join(', ')}</td>
                          <td className="py-1.5 pr-3 text-right tabular-nums">{num(e.goodQty)}</td>
                          <td className="py-1.5 pr-3 text-right tabular-nums">{num(e.wasteQty)}</td>
                          {can(me, 'production.costing') && <td className="py-1.5 pr-3 text-right tabular-nums">{inr(e.labourCost)}</td>}
                          <td className="py-1.5 pr-3">{e.enteredBy}</td>
                        </tr>
                      ))}
                    </Table>
                  </div>
                )}
              </Card>
            );
          })}
        </div>

        {entryFor && (
          <EntryModal
            job={entryFor.job} presetStart={entryFor.presetStart} board={data} me={me} showToast={showToast}
            onClose={(saved) => { setEntryFor(null); if (saved) reload(true); }}
          />
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Costing register
  // -------------------------------------------------------------------------
  function MaterialsModal({ job, onClose, showToast }) {
    const [rows, setRows] = React.useState(job.materials && job.materials.length ? job.materials : [{ name: '', qty: '', unit: '', rate: '' }]);
    const set = (i, k, v) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
    const total = rows.reduce((a, r) => a + (Number(r.qty) || 0) * (Number(r.rate) || 0), 0);
    return (
      <Modal title={`Other material — ${job.jobId}`} onClose={onClose}>
        <p className="text-xs text-slate-500 mb-3">Ink, plates, varnish, lamination or anything else used for this job besides the paper.</p>
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-12 gap-2 items-end">
              <Input className="col-span-5" label={i === 0 ? 'Material' : ''} value={r.name} onChange={e => set(i, 'name', e.target.value)} />
              <Input className="col-span-2" label={i === 0 ? 'Qty' : ''} type="number" value={r.qty} onChange={e => set(i, 'qty', e.target.value)} />
              <Input className="col-span-2" label={i === 0 ? 'Unit' : ''} value={r.unit} onChange={e => set(i, 'unit', e.target.value)} />
              <Input className="col-span-2" label={i === 0 ? 'Rate ₹' : ''} type="number" value={r.rate} onChange={e => set(i, 'rate', e.target.value)} />
              <button className="col-span-1 text-rose-600 text-xs pb-2" onClick={() => setRows(rs => rs.filter((_, j) => j !== i))} aria-label="Remove line">✕</button>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between mt-3">
          <Btn kind="secondary" onClick={() => setRows(rs => [...rs, { name: '', qty: '', unit: '', rate: '' }])}>+ Add line</Btn>
          <span className="text-xs font-semibold">Total {inr(total)}</span>
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Btn kind="secondary" onClick={onClose}>Cancel</Btn>
          <Btn onClick={async () => { await post('/api/production/materials', { jobId: job.jobId, materials: rows }, showToast, 'Materials saved'); onClose(true); }}>Save</Btn>
        </div>
      </Modal>
    );
  }

  function ProductionCosting({ me, showToast }) {
    const { data, error, loading, reload } = useApi('/api/production/costing');
    const [byOrder, setByOrder] = React.useState(false);
    const [mat, setMat] = React.useState(null);
    const [q, setQ] = React.useState('');
    if (loading || error) return <Loading error={error} />;
    const jobs = data.jobs.filter(j => !q || `${j.jobId} ${j.customerOrderId} ${j.partyName} ${j.itemName}`.toLowerCase().includes(q.toLowerCase()));
    const sum = (k) => jobs.reduce((a, j) => a + (Number(j[k]) || 0), 0);
    const orders = Object.values(jobs.reduce((acc, j) => {
      const o = acc[j.orderId] || (acc[j.orderId] = { orderId: j.orderId, customerOrderId: j.customerOrderId, partyName: j.partyName, jobs: 0, orderQty: 0, paperCost: 0, materialCost: 0, labourCost: 0, totalCost: 0, manHours: 0 });
      o.jobs++; o.paperCost += j.paperCost; o.materialCost += j.materialCost; o.labourCost += j.labourCost; o.totalCost += j.totalCost; o.manHours += j.manHours;
      o.orderQty = Math.max(o.orderQty, j.orderQty);
      return acc;
    }, {}));

    const exportCsv = () => downloadCsv('production-costing.csv', [
      ['Job', 'Order', 'Party', 'Item', 'Paper', 'Sheets', 'Sheet rate', 'Paper cost', 'Other material', 'Cutting h', 'Cutting cost', 'Printing h', 'Printing cost', 'Punching h', 'Punching cost', 'Labour', 'Total', 'Order qty', 'Cost per pc'],
      ...jobs.map(j => [j.jobId, j.customerOrderId, j.partyName, j.itemName, j.paperName, j.sheets, j.sheetRate, j.paperCost, j.materialCost,
        j.steps.cutting.hours, j.steps.cutting.cost, j.steps.printing.hours, j.steps.printing.cost, j.steps.punching.hours, j.steps.punching.cost,
        j.labourCost, j.totalCost, j.orderQty, j.costPerPiece])
    ]);

    return (
      <div>
        <PageHeader
          title="Production Costing Register"
          subtitle="Cost per job = paper (sheets issued × sheet rate) + other material + labour. Labour for each step = hours taken × the hourly cost of everyone in the crew, worked out from their salary. Handwork is costed separately."
          actions={<><Btn kind="secondary" onClick={exportCsv}>Export CSV</Btn><Btn kind="secondary" onClick={() => reload()}>Refresh</Btn></>}
        />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
          <Stat label="Paper" value={inr(sum('paperCost'), 0)} />
          <Stat label="Other material" value={inr(sum('materialCost'), 0)} />
          <Stat label="Labour" value={inr(sum('labourCost'), 0)} sub={`${num(sum('manHours'), 1)} man-hours`} />
          <Stat label="Total production cost" value={inr(sum('totalCost'), 0)} />
          <Stat label="Job cards" value={num(jobs.length)} />
        </div>
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <button onClick={() => setByOrder(false)} className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${!byOrder ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200'}`}>Per job card</button>
          <button onClick={() => setByOrder(true)} className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${byOrder ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200'}`}>Per order</button>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search" className="ml-auto border border-slate-300 rounded-xl px-3 py-1.5 text-xs w-full sm:w-56" />
        </div>
        <Card>
          {!byOrder ? (
            <Table head={['Job', 'Order / party', 'Item & paper', { label: 'Sheets × rate', right: true }, { label: 'Paper', right: true }, { label: 'Material', right: true }, { label: 'Cutting', right: true }, { label: 'Printing', right: true }, { label: 'Punching', right: true }, { label: 'Total', right: true }, { label: 'Per pc', right: true }, '']}
              empty={!jobs.length && <Empty>No job cards yet.</Empty>}>
              {jobs.map(j => (
                <tr key={j.jobId} className="align-top">
                  <td className="py-2 pr-3 font-semibold whitespace-nowrap">{j.jobId}<div className="font-normal"><Badge tone={j.stage === 'done' ? 'green' : 'amber'}>{STEP_LABEL[j.stage]}</Badge></div></td>
                  <td className="py-2 pr-3">{j.customerOrderId}<div className="text-slate-500">{j.partyName}</div></td>
                  <td className="py-2 pr-3">{j.itemName}<div className="text-slate-500">{j.paperName}</div></td>
                  <td className="py-2 pr-3 text-right tabular-nums whitespace-nowrap">{num(j.sheets)} × {inr(j.sheetRate)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{inr(j.paperCost)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{inr(j.materialCost)}</td>
                  {['cutting', 'printing', 'punching'].map(s => (
                    <td key={s} className="py-2 pr-3 text-right tabular-nums whitespace-nowrap">{inr(j.steps[s].cost)}<div className="text-slate-500">{j.steps[s].hours} h • {j.steps[s].staff.length} ppl</div></td>
                  ))}
                  <td className="py-2 pr-3 text-right tabular-nums font-bold">{inr(j.totalCost)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{inr(j.costPerPiece, 4)}</td>
                  <td className="py-2 pr-3">{can(me, 'production.update') && <button className="text-xs underline text-slate-700 whitespace-nowrap" onClick={() => setMat(j)}>Materials</button>}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <Table head={['Order', 'Party', { label: 'Job cards', right: true }, { label: 'Paper', right: true }, { label: 'Material', right: true }, { label: 'Labour', right: true }, { label: 'Man-hours', right: true }, { label: 'Total', right: true }, { label: 'Per pc', right: true }]}
              empty={!orders.length && <Empty>No job cards yet.</Empty>}>
              {orders.map(o => (
                <tr key={o.orderId}>
                  <td className="py-2 pr-3 font-semibold">{o.customerOrderId}</td>
                  <td className="py-2 pr-3">{o.partyName}</td>
                  <td className="py-2 pr-3 text-right">{o.jobs}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{inr(o.paperCost)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{inr(o.materialCost)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{inr(o.labourCost)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{num(o.manHours, 1)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums font-bold">{inr(o.totalCost)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{o.orderQty ? inr(o.totalCost / o.orderQty, 4) : '—'}</td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
        {mat && <MaterialsModal job={mat} showToast={showToast} onClose={(saved) => { setMat(null); if (saved) reload(true); }} />}
      </div>
    );
  }

  window.uBMS.MODULES.prod_floor = (p) => <ProductionFloor {...p} />;
  window.uBMS.MODULES.prod_costing = (p) => <ProductionCosting {...p} />;
})();
