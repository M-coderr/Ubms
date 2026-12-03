// Production Floor (step entries with crew, time and counts) and Costing Register
window.uBMS = window.uBMS || {};

(function () {
  const { inr, num, fmtDate, fmtDateTime, fmtTime, localInput, useApi, PageHeader, Card, Stat, Badge, Btn, Input, Select, Modal, Empty, Loading, Table, post } = window.uBMS.ui;

  const STEP_LABEL = { cutting: 'Paper Cutting', printing: 'Printing', punching: 'Punching', done: 'Production done' };
  const STEP_TONE = { cutting: 'amber', printing: 'blue', punching: 'purple', done: 'green' };
  const can = (me, ...p) => !!(me && p.some(x => (me.permissions || []).includes(x)));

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
        onClose(true);
      } catch (e) {
        setBusy(false);
      }
    };

    return (
      <Modal title={`Manual ${cfg.label} entry — ${job.jobId}`} onClose={() => onClose(false)} wide>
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
  // Job card creation: one job card per order item, one row per pc
  // -------------------------------------------------------------------------
  const sheetsFor = (qty, ups) => (Number(ups) > 0 ? Math.ceil(qty / Number(ups)) : 0);

  function JobCardCreate({ orderId, remaining = 0, onClose, showToast }) {
    const { data, error, loading } = useApi(`/api/production/plan/${encodeURIComponent(orderId)}`);
    const [form, setForm] = React.useState(null);
    const [busy, setBusy] = React.useState(false);
    React.useEffect(() => {
      if (!data) return;
      setForm(data.items.map(it => ({
        on: !it.existingJob && !it.dispatched,
        priority: data.order.priority === 'urgent' ? 'urgent' : 'normal',
        note: '',
        pcs: it.pcs.map(pc => ({ ups: pc.lastUps || '', colours: pc.lastColours || '', sheets: '' })),
      })));
    }, [data]);
    if (loading || error || !form) return <Modal title="Create job cards" onClose={() => onClose(false)}><Loading error={error} /></Modal>;
    const setItem = (i, k, v) => setForm(f => f.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
    const setPc = (i, p, k, v) => setForm(f => f.map((x, j) => (j === i ? { ...x, pcs: x.pcs.map((y, q) => (q === p ? { ...y, [k]: v } : y)) } : x)));
    const chosen = form.map((f, i) => ({ f, it: data.items[i] })).filter(x => x.f.on);
    const missing = chosen.some(x => x.f.pcs.some(p => !(Number(p.ups) > 0)));

    const submit = async () => {
      setBusy(true);
      try {
        const out = await post('/api/production/jobs', {
          orderId,
          items: chosen.map(({ f, it }) => ({
            itemIndex: it.itemIndex, priority: f.priority, note: f.note,
            pcs: f.pcs.map(p => ({ ups: Number(p.ups), colours: Number(p.colours) || 0, ...(p.sheets !== '' ? { sheets: Number(p.sheets) } : {}) })),
          })),
        }, showToast);
        showToast && showToast(`Created ${out.jobNumbers.join(', ')} — now on the cutting screen`, 'success');
        onClose(true);
      } catch (e) { setBusy(false); }
    };

    return (
      <Modal title={`Job cards — order ${data.order.customerOrderId || data.order.id}`} onClose={() => onClose(false)} wide>
        <p className="text-xs text-slate-500 mb-3">
          {data.order.customerCompany} • One job card per item. Enter ups and colours for each pc; sheets are worked out from the order qty + wastage (200 per 5,000, minimum 200).
          {remaining > 0 && <> {remaining} more order(s) after this one.</>}
        </p>
        <div className="space-y-3 max-h-[62vh] overflow-y-auto pr-1">
          {data.items.map((it, i) => {
            const f = form[i];
            const locked = !!it.existingJob || it.dispatched;
            return (
              <div key={i} className={`border rounded-xl p-3 ${f.on ? 'border-slate-300' : 'border-slate-200 opacity-60'}`}>
                <label className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <input type="checkbox" checked={f.on} disabled={locked} onChange={e => setItem(i, 'on', e.target.checked)} />
                  {it.name}
                  <span className="font-normal text-xs text-slate-500">{num(it.qty)} + {num(it.wastage)} wastage = <strong>{num(it.productionQty)}</strong> tags</span>
                  {it.existingJob && <Badge tone="green">{it.existingJob}</Badge>}
                  {it.dispatched && <Badge tone="slate">dispatched</Badge>}
                </label>
                {f.on && (
                  <>
                    <div className="mt-2 space-y-1.5">
                      {it.pcs.map((pc, p) => {
                        const v = f.pcs[p];
                        const auto = sheetsFor(it.productionQty, v.ups);
                        const sheets = v.sheets !== '' ? Number(v.sheets) : auto;
                        const low = pc.stockSheets !== null && sheets > pc.stockSheets;
                        return (
                          <div key={p} className="grid grid-cols-12 gap-2 items-end">
                            <div className="col-span-12 sm:col-span-4 text-xs">
                              <div className="font-semibold text-slate-800">P{pc.pcNo} · {pc.title}</div>
                              <div className="text-slate-500 truncate">{pc.paperName}{pc.size ? ` • ${pc.size}` : ''}</div>
                            </div>
                            <Input className="col-span-4 sm:col-span-2" label={p === 0 ? 'Ups' : ''} type="number" min="1" inputMode="numeric" value={v.ups} onChange={e => setPc(i, p, 'ups', e.target.value)} />
                            <Input className="col-span-4 sm:col-span-2" label={p === 0 ? 'Colours' : ''} type="number" min="0" inputMode="numeric" value={v.colours} onChange={e => setPc(i, p, 'colours', e.target.value)} />
                            <Input className="col-span-4 sm:col-span-2" label={p === 0 ? 'Sheets' : ''} type="number" min="1" inputMode="numeric" value={v.sheets} placeholder={auto ? String(auto) : 'auto'} onChange={e => setPc(i, p, 'sheets', e.target.value)} />
                            <div className={`col-span-12 sm:col-span-2 text-[11px] pb-2 ${low ? 'text-rose-700 font-semibold' : 'text-slate-500'}`}>
                              {pc.stockSheets === null ? '' : low ? `Only ${num(pc.stockSheets)} in stock` : `${num(pc.stockSheets)} in stock`}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="grid grid-cols-12 gap-2 mt-2">
                      <Select className="col-span-4 sm:col-span-3" label="Priority" value={f.priority} onChange={e => setItem(i, 'priority', e.target.value)}>
                        <option value="normal">Normal</option>
                        <option value="urgent">Urgent</option>
                      </Select>
                      <Input className="col-span-8 sm:col-span-9" label="Note for the floor (optional)" value={f.note} onChange={e => setItem(i, 'note', e.target.value)} />
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Btn kind="secondary" onClick={() => onClose(false)}>{remaining > 0 ? 'Skip' : 'Cancel'}</Btn>
          <Btn onClick={submit} disabled={busy || !chosen.length || missing}>{busy ? 'Creating…' : `Create ${chosen.length} job card${chosen.length === 1 ? '' : 's'}`}</Btn>
        </div>
      </Modal>
    );
  }
  window.uBMS.JobCardCreate = JobCardCreate;

  // -------------------------------------------------------------------------
  // Start (pick helpers) and End (enter sheets) for printing / punching
  // -------------------------------------------------------------------------
  function StartModal({ job, board, me, onClose, showToast }) {
    const step = job.stage;
    const cfg = (board.stepConfig || []).find(s => s.key === step) || { minStaff: 1 };
    const need = Math.max(0, (Number(cfg.minStaff) || 1) - 1);
    const [ids, setIds] = React.useState([]);
    const [busy, setBusy] = React.useState(false);
    const busyMap = board.busy || {};
    const staff = (board.staff || []).filter(s => s.id !== me.profileId);
    staff.sort((a, b) => (!!busyMap[a.id] - !!busyMap[b.id]) || a.name.localeCompare(b.name));
    const toggle = (id) => setIds(x => (x.includes(id) ? x.filter(y => y !== id) : [...x, id]));
    const go = async () => {
      setBusy(true);
      try { await post('/api/production/start', { jobId: job.jobId, helperIds: ids }, showToast, `${STEP_LABEL[step]} started`); onClose(true); }
      catch (e) { setBusy(false); }
    };
    return (
      <Modal title={`Start ${STEP_LABEL[step]} — ${job.jobId}`} onClose={() => onClose(false)}>
        <p className="text-xs text-slate-600 mb-2">Pick the helpers working with you{need ? ` (at least ${need})` : ''}. The job shows on their phones until you end it.</p>
        <div className="border border-slate-200 rounded-xl max-h-72 overflow-y-auto divide-y divide-slate-100">
          {staff.map(s => {
            const on = busyMap[s.id];
            return (
              <label key={s.id} className={`flex items-center gap-2 px-3 py-2 text-sm ${on ? 'text-slate-400' : 'cursor-pointer hover:bg-slate-50'}`}>
                <input type="checkbox" disabled={!!on} checked={ids.includes(s.id)} onChange={() => toggle(s.id)} />
                <span className="font-semibold">{s.name}</span>
                <span className="text-xs text-slate-500 truncate">{on ? `busy on ${on}` : s.role}</span>
              </label>
            );
          })}
        </div>
        <div className="flex justify-between items-center mt-4">
          <Badge tone={ids.length >= need ? 'green' : 'red'}>{ids.length + 1} people</Badge>
          <div className="flex gap-2">
            <Btn kind="secondary" onClick={() => onClose(false)}>Cancel</Btn>
            <Btn onClick={go} disabled={busy || ids.length < need}>{busy ? 'Starting…' : 'Start now'}</Btn>
          </div>
        </div>
      </Modal>
    );
  }

  function EndModal({ job, onClose, showToast }) {
    const step = job.stage;
    const run = job[step].running;
    const [good, setGood] = React.useState('');
    const [waste, setWaste] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const mins = Math.round((Date.now() - new Date(run.startedAt)) / 60000);
    const go = async () => {
      setBusy(true);
      try {
        await post('/api/production/end', { jobId: job.jobId, goodQty: Number(good), ...(waste !== '' ? { wasteQty: Number(waste) } : {}) }, showToast, `${STEP_LABEL[step]} finished for ${job.jobId}`);
        onClose(true);
      } catch (e) { setBusy(false); }
    };
    return (
      <Modal title={`End ${STEP_LABEL[step]} — ${job.jobId}`} onClose={() => onClose(false)}>
        <div className="text-xs text-slate-600 mb-3">
          Started {fmtTime(run.startedAt)} by {run.startedBy} • {Math.floor(mins / 60)}h {mins % 60}m so far • crew: {run.staff.map(s => s.name).join(', ')}
          <div>Sheets in: <strong>{num(job.currentInput)}</strong></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Input label={`Sheets ${step === 'printing' ? 'printed' : 'punched'}`} type="number" min="0" inputMode="numeric" value={good} onChange={e => setGood(e.target.value)} autoFocus />
          <Input label="Waste sheets" type="number" min="0" inputMode="numeric" value={waste} placeholder="auto" onChange={e => setWaste(e.target.value)} hint="Empty = sheets in − good" />
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Btn kind="secondary" onClick={() => onClose(false)}>Cancel</Btn>
          <Btn onClick={go} disabled={busy || good === ''}>{busy ? 'Saving…' : 'End job'}</Btn>
        </div>
      </Modal>
    );
  }

  function printTicket(group) {
    const first = group.pcs[0];
    const esc = (v) => String(v === undefined || v === null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const rows = group.pcs.map(p => `<tr><td>P${p.pcNo || 1}</td><td>${esc(p.cardTitle || '')}</td><td>${esc(p.paperName)}</td><td>${esc(p.size || '')}</td><td>${p.ups}</td><td>${p.numPrintingColors || ''}</td><td>${p.issuedSheets}</td></tr>`).join('');
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<!doctype html><title>${esc(group.key)}</title><style>body{font:13px system-ui;margin:24px}h1{margin:0 0 4px}table{border-collapse:collapse;width:100%;margin-top:12px}td,th{border:1px solid #999;padding:6px;text-align:left}</style>
      <h1>Job card ${esc(group.key)}${first.priority === 'urgent' ? ' — URGENT' : ''}</h1>
      <div>Order ${esc(first.customerOrderId)} • ${esc(first.partyName)} • ${esc(fmtDate(first.date))}</div>
      <div><strong>${esc(first.itemName)}</strong> — order ${num(first.orderQty)} + wastage ${num(first.wastageQty)} = ${num(first.productionQty)} tags</div>
      ${first.note ? `<div>Note: ${esc(first.note)}</div>` : ''}
      <table><tr><th>Pc</th><th>Part</th><th>Paper</th><th>Size</th><th>Ups</th><th>Colours</th><th>Sheets</th></tr>${rows}</table>
      <p>Cut ______ &nbsp; Printed ______ &nbsp; Punched ______ &nbsp; Karigar ______</p>`);
    w.document.close();
    w.print();
  }

  // -------------------------------------------------------------------------
  // Production floor: job cards grouped by number, pcs underneath
  // -------------------------------------------------------------------------
  function StepPill({ job, step }) {
    const s = job[step] || {};
    const field = { cutting: 'goodSheetsCut', printing: 'goodSheetsPrinted', punching: 'goodSheetsPunched' }[step];
    const st = s.status === 'completed' ? 'done' : s.running ? 'working' : job.stage === step ? 'next' : 'wait';
    const cls = st === 'done' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : st === 'working' ? 'bg-sky-50 border-sky-300 text-sky-800' : st === 'next' ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-slate-50 border-slate-200 text-slate-400';
    return (
      <div className={`border rounded-lg px-2 py-1 text-[10px] ${cls}`}>
        <div className="font-bold">{STEP_LABEL[step]}</div>
        <div className="tabular-nums">{st === 'working' ? `running ${Math.round((Date.now() - new Date(s.running.startedAt)) / 60000)} min` : s[field] !== undefined && s[field] !== null ? `${num(s[field])} good` : st === 'next' ? 'waiting' : '—'}{s.wasteSheets ? ` • ${num(s.wasteSheets)} waste` : ''}</div>
      </div>
    );
  }

  const ORDER = ['cutting', 'printing', 'punching', 'done'];

  function ProductionFloor({ me, showToast }) {
    const { data, error, loading, reload } = useApi('/api/production/board');
    const [filter, setFilter] = React.useState('active');
    const [q, setQ] = React.useState('');
    const [modal, setModal] = React.useState(null);
    const [open, setOpen] = React.useState({});
    const [, tick] = React.useState(0);
    React.useEffect(() => { const t = setInterval(() => tick(x => x + 1), 30000); return () => clearInterval(t); }, []);
    if (loading || error) return <Loading error={error} />;
    const canWork = can(me, 'production.update');
    const canPlan = can(me, 'production.plan');
    const close = (saved) => { setModal(null); if (saved) reload(true); };

    const groups = Object.values(data.jobs.filter(j => j.status !== 'cancelled').reduce((acc, j) => {
      const key = j.jobNumber || j.jobId;
      (acc[key] = acc[key] || { key, pcs: [] }).pcs.push(j);
      return acc;
    }, {})).map(g => {
      g.pcs.sort((a, b) => (a.pcNo || 0) - (b.pcNo || 0));
      g.stage = ORDER[Math.min(...g.pcs.map(p => ORDER.indexOf(p.stage)))];
      g.onHold = g.pcs.some(p => p.onHold);
      g.running = g.pcs.some(p => (p.printing && p.printing.running) || (p.punching && p.punching.running));
      g.urgent = g.pcs.some(p => p.priority === 'urgent');
      return g;
    });
    const match = (g, k) => (k === 'active' ? g.stage !== 'done' : k === 'hold' ? g.onHold : g.stage === k);
    const shown = groups.filter(g => match(g, filter) && (!q || g.pcs.some(j => `${g.key} ${j.customerOrderId} ${j.partyName} ${j.itemName} ${j.paperName}`.toLowerCase().includes(q.toLowerCase()))))
      .sort((a, b) => (b.urgent - a.urgent) || (b.running - a.running) || String(a.key).localeCompare(String(b.key)));

    const hold = (g) => post('/api/production/hold', { jobNumber: g.key, onHold: !g.onHold }, showToast, g.onHold ? `${g.key} resumed` : `${g.key} on hold`).then(() => reload(true)).catch(() => {});
    const cancel = (g) => {
      const reason = prompt(`Cancel ${g.key}? The item can then get a new job card.\nReason:`);
      if (reason) post('/api/production/cancel', { jobNumber: g.key, reason }, showToast, `${g.key} cancelled`).then(() => reload(true)).catch(() => {});
    };
    const cut = (j) => post('/api/production/cut', { jobId: j.jobId }, showToast, `${j.jobId} cut — sent to printing`).then(() => reload(true)).catch(() => {});

    const action = (j) => {
      if (!canWork || j.stage === 'done' || j.onHold) return null;
      if (j.stage === 'cutting') return <Btn onClick={() => cut(j)}>Mark cut</Btn>;
      const run = j[j.stage] && j[j.stage].running;
      if (run) {
        const mine = run.startedById === me.profileId || canPlan;
        return mine ? <Btn onClick={() => setModal({ kind: 'end', job: j })}>End {STEP_LABEL[j.stage]}</Btn> : <span className="text-xs text-sky-700">Running — {run.startedBy}</span>;
      }
      return <Btn onClick={() => setModal({ kind: 'start', job: j })}>Start {STEP_LABEL[j.stage]}</Btn>;
    };

    return (
      <div>
        <PageHeader
          title="Production Floor"
          subtitle="One job card per item; each pc is cut, printed and punched separately. Printing and punching are started and ended with the crew, so time and labour cost are recorded automatically."
          actions={<Btn kind="secondary" onClick={() => reload()}>Refresh</Btn>}
        />

        {canPlan && (data.waiting || []).length > 0 && (
          <Card className="mb-4">
            <div className="text-xs font-semibold text-slate-700 mb-2">Waiting for job cards</div>
            <div className="flex flex-wrap gap-2">
              {data.waiting.map(w => (
                <button key={w.orderId} onClick={() => setModal({ kind: 'create', orderId: w.orderId })} className="text-left border border-amber-200 bg-amber-50 hover:bg-amber-100 rounded-xl px-3 py-2 text-xs">
                  <div className="font-semibold text-slate-900">{w.customerOrderId} • {w.partyName}</div>
                  <div className="text-slate-600">{w.items.join(', ')}</div>
                </button>
              ))}
            </div>
          </Card>
        )}

        <div className="flex flex-wrap items-center gap-2 mb-4">
          {['active', 'cutting', 'printing', 'punching', 'hold', 'done'].map(k => (
            <button key={k} onClick={() => setFilter(k)} className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${filter === k ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700'}`}>
              {k === 'active' ? 'All active' : k === 'hold' ? 'On hold' : STEP_LABEL[k]} ({groups.filter(g => match(g, k)).length})
            </button>
          ))}
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search job, order, party, paper" className="ml-auto border border-slate-300 rounded-xl px-3 py-1.5 text-xs w-full sm:w-64" />
        </div>

        {shown.length === 0 && <Card><Empty>No job cards here.</Empty></Card>}

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
          {shown.map(g => {
            const f = g.pcs[0];
            const entries = g.pcs.flatMap(p => (p.entries || []).map(e => ({ ...e, pc: p.pcNo })));
            return (
              <Card key={g.key}>
                <div className="flex gap-3">
                  {f.image ? <img src={f.image} alt="" className="w-14 h-14 rounded-xl object-cover border border-slate-200 shrink-0" /> : <div className="w-14 h-14 rounded-xl bg-slate-100 shrink-0" />}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900 text-sm">{g.key}</span>
                      <Badge tone={STEP_TONE[g.stage]}>{STEP_LABEL[g.stage]}</Badge>
                      {g.urgent && <Badge tone="red">urgent</Badge>}
                      {g.onHold && <Badge tone="slate">on hold</Badge>}
                    </div>
                    <div className="text-xs text-slate-600 truncate">{f.itemName} • {f.partyName} • order {f.customerOrderId}</div>
                    <div className="text-[11px] text-slate-500 tabular-nums">{num(f.orderQty)} + {num(f.wastageQty || 0)} wastage = {num(f.productionQty)} tags • {g.pcs.length} pc{g.pcs.length === 1 ? '' : 's'}</div>
                    {f.note && <div className="text-[11px] text-amber-800 mt-0.5">Note: {f.note}</div>}
                  </div>
                </div>
                <div className="mt-3 space-y-2">
                  {g.pcs.map(j => (
                    <div key={j.jobId} className="border border-slate-100 rounded-xl p-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs mb-1.5">
                        <span className="font-semibold text-slate-900">P{j.pcNo || 1}{j.cardTitle ? ` · ${j.cardTitle}` : ''}</span>
                        <span className="text-slate-500 truncate">{j.paperName} • {num(j.ups)} ups • {num(j.issuedSheets)} sheets{j.numPrintingColors ? ` • ${j.numPrintingColors} col` : ''}</span>
                        <span className="ml-auto">{action(j)}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2">{(j.steps || []).map(s => <StepPill key={s} job={j} step={s} />)}</div>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-3 mt-3 text-xs">
                  <button className="underline text-slate-700" onClick={() => printTicket(g)}>Print ticket</button>
                  {canPlan && g.stage !== 'done' && <button className="underline text-slate-700" onClick={() => hold(g)}>{g.onHold ? 'Resume' : 'Hold'}</button>}
                  {canPlan && g.stage !== 'done' && <button className="underline text-rose-700" onClick={() => cancel(g)}>Cancel</button>}
                  {canPlan && g.stage !== 'done' && !g.onHold && <button className="underline text-slate-500" onClick={() => setModal({ kind: 'manual', job: g.pcs.find(p => p.stage !== 'done') })}>Manual entry</button>}
                  {entries.length > 0 && (
                    <button className="underline text-slate-600 ml-auto" onClick={() => setOpen(o => ({ ...o, [g.key]: !o[g.key] }))}>
                      {open[g.key] ? 'Hide' : 'Show'} {entries.length} entr{entries.length === 1 ? 'y' : 'ies'}
                    </button>
                  )}
                </div>
                {open[g.key] && (
                  <div className="mt-3">
                    <Table head={['Pc', 'Step', 'When', 'Hours', 'Crew', { label: 'Good', right: true }, { label: 'Waste', right: true }, ...(can(me, 'production.costing') ? [{ label: 'Labour', right: true }] : [])]}>
                      {entries.map(e => (
                        <tr key={e.id}>
                          <td className="py-1.5 pr-3">P{e.pc || 1}</td>
                          <td className="py-1.5 pr-3">{STEP_LABEL[e.step]}{e.complete ? ' ✓' : ''}</td>
                          <td className="py-1.5 pr-3 whitespace-nowrap">{fmtDate(e.startTime)} {fmtTime(e.startTime)}–{fmtTime(e.endTime)}</td>
                          <td className="py-1.5 pr-3 tabular-nums">{e.hours}</td>
                          <td className="py-1.5 pr-3">{(e.staff || []).map(s => s.name).join(', ')}</td>
                          <td className="py-1.5 pr-3 text-right tabular-nums">{num(e.goodQty)}</td>
                          <td className="py-1.5 pr-3 text-right tabular-nums">{num(e.wasteQty)}</td>
                          {can(me, 'production.costing') && <td className="py-1.5 pr-3 text-right tabular-nums">{inr(e.labourCost)}</td>}
                        </tr>
                      ))}
                    </Table>
                  </div>
                )}
              </Card>
            );
          })}
        </div>

        {modal && modal.kind === 'create' && <JobCardCreate orderId={modal.orderId} showToast={showToast} onClose={close} />}
        {modal && modal.kind === 'start' && <StartModal job={modal.job} board={data} me={me} showToast={showToast} onClose={close} />}
        {modal && modal.kind === 'end' && <EndModal job={modal.job} showToast={showToast} onClose={close} />}
        {modal && modal.kind === 'manual' && <EntryModal job={modal.job} board={data} me={me} showToast={showToast} onClose={close} />}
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
