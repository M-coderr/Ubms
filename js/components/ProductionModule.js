// Production Floor (step entries with crew, time and counts) and Costing Register
window.uBMS = window.uBMS || {};

(function () {
  const { inr, num, fmtDate, fmtDateTime, fmtTime, localInput, useApi, PageHeader, Card, Stat, Badge, Btn, RowMenu, Input, Select, Modal, Empty, Loading, Table, post } = window.uBMS.ui;

  const STEP_LABEL = { cutting: 'Paper Cutting', printing: 'Printing', punching: 'Punching', done: 'Production done' };
  const STEP_TONE = { cutting: 'blue', printing: 'blue', punching: 'blue', done: 'green' };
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
            <div className="text-[12px] text-slate-600">Time taken: <strong>{hours > 0 ? `${hours.toFixed(2)} h` : '—'}</strong>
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
              <span className="text-[12px] font-semibold text-slate-600">Crew who worked on it</span>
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
              <div className="mt-2 text-[12px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2">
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
                            <div className={`col-span-12 sm:col-span-2 text-[12px] pb-2 ${low ? 'text-rose-700 font-semibold' : 'text-slate-500'}`}>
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

  // -------------------------------------------------------------------------
  // Order form helpers: paper / size / ODN / colour text as the factory writes it.
  // -------------------------------------------------------------------------
  const esc = (v) => String(v === undefined || v === null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // "Paper #17 · Grey Linning 300gsm" -> "17. GREY LINNING"
  function formPaper(job) {
    const name = String(job.paperName || '');
    const m = name.match(/(\d+)\s*·\s*(.+?)(?:\s+\d+\s*gsm)?\s*$/i);
    return (m ? `${Number(m[1])}. ${m[2]}` : name || 'PAPER NOT SET').toUpperCase();
  }
  function formSize(job) {
    const s = String(job.size || '').trim().toUpperCase().replace(/(\d)\s*[X×*]\s*(?=\d)/g, '$1X');
    if (!s) return '';
    return /[A-Z]{2,}|"/.test(s.replace(/X/g, '')) ? s : `${s} INCH`;
  }
  // ODN: the order's running number and the job card date, e.g. 63_22-12-2026
  function formOdn(job) {
    const m = String(job.orderId || '').match(/^TGRS0*(\d+)/i);
    const no = m ? m[1] : (job.customerOrderId || job.orderId || '');
    const d = String(job.date || job.createdAt || '').slice(0, 10).split('-');
    return d.length === 3 ? `${no}_${d[2]}-${d[1]}-${d[0]}` : String(no);
  }
  // Number of colours and which: { count: '2 COLOURS', names: 'RED, BLACK' }
  function colourParts(job) {
    const n = Number(job.numPrintingColors) || 0;
    return { count: n ? `${n} COLOUR${n === 1 ? '' : 'S'}` : '', names: String(job.colourNames || '').trim().toUpperCase() };
  }
  function formColours(job) {
    const c = colourParts(job);
    return [c.count, c.names].filter(Boolean).join(' · ');
  }
  function formDate(v) {
    const d = String(v || '').slice(0, 10).split('-');
    return d.length === 3 ? `${d[2]}-${d[1]}-${d[0]}` : '';
  }

  // Auto-crop: find the separate pieces drawn side by side on a plain
  // background (the customer's combined artwork) and cut each one out.
  // A border line drawn around the whole artwork is ignored, and so are small
  // marks (size labels, text); overlapping shapes (an
  // assembled view with dori) merge into one block. Blocks are read left to
  // right, top to bottom, and the first `count` are returned. null = not found.
  function autoCropPieces(src, count) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const W = img.naturalWidth, H = img.naturalHeight;
        const scale = Math.min(1, 700 / Math.max(W, H));
        const w = Math.max(1, Math.round(W * scale)), h = Math.max(1, Math.round(H * scale));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); // transparent = background
        ctx.drawImage(img, 0, 0, w, h);
        const px = ctx.getImageData(0, 0, w, h).data;
        // background colour = most common colour just inside the edges (the very
        // edge can be a border line)
        const at = (x, y) => { const i = (y * w + x) * 4; return [px[i], px[i + 1], px[i + 2]]; };
        const seenColours = {};
        [0.015, 0.03, 0.045].forEach(f => {
          const dx = Math.round(w * f), dy = Math.round(h * f);
          const add = (x, y) => { const c = at(x, y), k = c.map(v => v >> 4).join(); (seenColours[k] = seenColours[k] || { n: 0, c }).n++; };
          for (let x = dx; x < w - dx; x++) { add(x, dy); add(x, h - 1 - dy); }
          for (let y = dy; y < h - dy; y++) { add(dx, y); add(w - 1 - dx, y); }
        });
        const bg = (Object.values(seenColours).sort((a, b) => b.n - a.n)[0] || { c: [255, 255, 255] }).c;
        const ink = new Uint8Array(w * h);
        for (let i = 0; i < w * h; i++) {
          const d = Math.abs(px[i * 4] - bg[0]) + Math.abs(px[i * 4 + 1] - bg[1]) + Math.abs(px[i * 4 + 2] - bg[2]);
          ink[i] = d > 60 ? 1 : 0;
        }
        // connected blocks of ink (8-neighbour), as bounding boxes
        const seen = new Uint8Array(w * h);
        let boxes = [];
        const stack = [];
        for (let i = 0; i < w * h; i++) {
          if (!ink[i] || seen[i]) continue;
          let x0 = w, y0 = h, x1 = 0, y1 = 0, n = 0;
          stack.push(i); seen[i] = 1;
          while (stack.length) {
            const k = stack.pop(); const x = k % w, y = (k - x) / w; n++;
            if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
              const nx = x + dx, ny = y + dy;
              if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
              const q = ny * w + nx;
              if (ink[q] && !seen[q]) { seen[q] = 1; stack.push(q); }
            }
          }
          boxes.push({ x0, y0, x1, y1, n });
        }
        const area = (b) => (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1);
        const overlap = (a, b) => a.x0 <= b.x1 + 2 && b.x0 <= a.x1 + 2 && a.y0 <= b.y1 + 2 && b.y0 <= a.y1 + 2;
        // drop border lines: as big as the picture, with hardly any ink
        const noBorder = boxes.filter(b => !((b.x1 - b.x0) > w * 0.85 && (b.y1 - b.y0) > h * 0.85 && b.n < area(b) * 0.15));
        if (noBorder.length) boxes = noBorder;
        // Labels beside a piece must not stretch its box: when the large blocks
        // alone are enough, use only those and wipe the labels out of the crop.
        const largest = Math.max(...boxes.map(area), 0);
        const large = boxes.filter(b => area(b) >= largest * 0.25);
        let labels = [];
        if (large.length >= count) { labels = boxes.filter(b => !large.includes(b)); boxes = large; }
        // merge touching / overlapping / nested boxes until stable
        let merged = true;
        while (merged) {
          merged = false;
          for (let a = 0; a < boxes.length && !merged; a++) for (let b = a + 1; b < boxes.length; b++) {
            if (overlap(boxes[a], boxes[b])) {
              const A = boxes[a], B = boxes[b];
              boxes[a] = { x0: Math.min(A.x0, B.x0), y0: Math.min(A.y0, B.y0), x1: Math.max(A.x1, B.x1), y1: Math.max(A.y1, B.y1) };
              boxes.splice(b, 1); merged = true; break;
            }
          }
        }
        const big = Math.max(...boxes.map(area), 0);
        boxes = boxes.filter(b => area(b) >= big * 0.25 && (b.x1 - b.x0) > w * 0.05 && (b.y1 - b.y0) > h * 0.1);
        // reading order: rows (blocks side by side), then left to right
        const rows = [];
        boxes.sort((a, b) => a.y0 - b.y0).forEach(b => {
          const row = rows.find(r => r.some(o => Math.min(o.y1, b.y1) - Math.max(o.y0, b.y0) > Math.min(o.y1 - o.y0, b.y1 - b.y0) * 0.5));
          if (row) row.push(b); else rows.push([b]);
        });
        boxes = rows.flatMap(r => r.sort((a, b) => a.x0 - b.x0));
        if (boxes.length < count) return resolve(null);
        const out = boxes.slice(0, count).map(b => {
          const pad = 2;
          const sx = Math.max(0, Math.floor((b.x0 - pad) / scale)), sy = Math.max(0, Math.floor((b.y0 - pad) / scale));
          const sw = Math.min(W - sx, Math.ceil((b.x1 - b.x0 + 1 + pad * 2) / scale)), sh = Math.min(H - sy, Math.ceil((b.y1 - b.y0 + 1 + pad * 2) / scale));
          const o = document.createElement('canvas'); o.width = sw; o.height = sh;
          const octx = o.getContext('2d'); octx.fillStyle = '#fff'; octx.fillRect(0, 0, sw, sh);
          octx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
          octx.fillStyle = `rgb(${bg.join(',')})`;
          labels.filter(l => overlap(l, b) && !(l.x0 >= b.x0 && l.x1 <= b.x1 && l.y0 >= b.y0 && l.y1 <= b.y1)).forEach(l => {
            octx.fillRect((l.x0 - 1) / scale - sx, (l.y0 - 1) / scale - sy, (l.x1 - l.x0 + 3) / scale, (l.y1 - l.y0 + 3) / scale);
          });
          return o.toDataURL('image/png');
        });
        resolve(out);
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }
  window.uBMS.autoCropPieces = autoCropPieces;

  // The single order form of a job card (one item): the reference for all
  // work from cutting to billing. No prices. f = /api/production/order-form data.
  // The order form of a job card (one item), A4 landscape, in the factory's
  // own style: pcs side by side (3 per page), each with NEW/REPEAT butter & die,
  // paper, artwork, size, QTY, printing colour, PULLING, DATE, and a cut /
  // print / punch strip; item strip on top, handwork / packing / dispatch / bill
  // below. No prices, no client details.
  function formHtml(f) {
    const pcs = f.pcs, first = pcs[0] || {};
    const it = f.item, o = f.order, hw = f.handwork, ds = f.dispatch, inv = f.invoice;
    const d = (v) => (v ? fmtDate(v) : '');
    const line = '<span class="line"></span>';
    const none = (v) => !v || /^\s*(none|no|-)\s*$/i.test(v);
    const fin = [!none(it.dori) ? `Dori: ${esc(it.dori)}` : '', !none(it.plastic) ? `Plastic: ${esc(it.plastic)}` : ''].filter(Boolean).join(' · ');
    const st = (label, s) => `<div class="st ${s && s.done ? 'ok' : ''}"><b>${label}</b> ${s && s.done ? `${num(s.sheets)} · ${esc(formDate(s.at).slice(0, 5))}` : s && s.running ? 'running' : line}</div>`;
    const col = (j) => {
      const c = colourParts(j);
      const die = j.dieStatus === 'repeat' ? 'REPEAT' : 'NEW', but = j.butterStatus === 'repeat' ? 'REPEAT' : 'NEW';
      return `<section class="pc">
        <div class="pcno">P${j.pcNo || 1}${j.cardTitle ? ` · ${esc(j.cardTitle)}` : ''} <span>${esc(j.ups)} ups</span></div>
        <div class="dib"><span class="${but === 'NEW' ? 'n' : 'r'}">${but} BUTTER</span> &amp; <span class="${die === 'NEW' ? 'n' : 'r'}">${die} DIE</span></div>
        <div class="paper">${esc(formPaper(j))}</div>
        <div class="art">${(j.formImage || j.image) ? `<img src="${esc(j.formImage || j.image)}" alt="">` : '<small>No artwork</small>'}</div>
        <div class="size">${esc(formSize(j))}</div>
        <div class="ln qty">QTY:- ${num(j.orderQty)}</div>
        <div class="ln col">PRINTING COLOR:- ${esc(c.count)}</div><div class="cn">${c.names ? esc(c.names) : `Which: ${line}`}</div>
        <div class="ln pull">PULLING:- ${num(j.issuedSheets)} SHEETS</div>
        <div class="ln date">DATE:- ${esc(formDate(j.date || j.createdAt))}</div>
        <div class="steps">${st('Cut', j.cut)}${st('Print', j.printed)}${st('Punch', j.punched)}</div>
      </section>`;
    };
    // 3 pcs per landscape page
    const pages = [];
    for (let i = 0; i < pcs.length; i += 3) pages.push(pcs.slice(i, i + 3));
    const top = `<header>
        <div class="h1">${esc(it.name)}${first.priority === 'urgent' || o.priority === 'urgent' ? ' <span class="urgent">URGENT</span>' : ''}</div>
        <div class="facts">
          <div><small>Tag qty</small><b>${num(first.orderQty)}</b><i>+${num(first.wastageQty)} wastage</i></div>
          <div><small>Pcs</small><b>${pcs.length}</b><i>${fin || 'No dori / plastic'}</i></div>
          <div><small>Order date</small><b>${esc(d(o.createdAt))}</b></div>
          <div><small>Type</small><b>${esc(it.orderType || o.orderType || 'New')}</b></div>
        </div>
        <div class="job">${esc(f.jobNumber)}</div>
      </header>
      ${[first.note, o.productionNotes, o.customerNotes].some(Boolean) ? `<div class="note"><b>Note:</b> ${esc([...new Set([first.note, o.productionNotes, o.customerNotes].filter(Boolean))].join(' · '))}</div>` : ''}`;
    const bottom = `<div class="after">
        <div class="box"><small>Handwork${fin ? ` · ${fin}` : ''}</small>${it.needsHandwork ? `Karigar ${hw && hw.karigarName ? `<b>${esc(hw.karigarName)}</b>` : line} &nbsp; Tags made ${hw && hw.completedQty ? `<b>${num(hw.completedQty)}</b>` : line}` : 'Not needed'}</div>
        <div class="box"><small>Packing</small>Boxes ${ds && ds.packages ? `<b>${esc(ds.packages)}</b>` : line} &nbsp; By ${line}</div>
        <div class="box"><small>Dispatch</small>${ds ? `<b>${esc(ds.id)}</b> · ${esc(d(ds.date))} · ${num(ds.qty)} tags` : `Qty ${line} &nbsp; Date ${line}`}</div>
        <div class="box"><small>Bill</small>${inv ? `<b>${esc(inv.id)}</b>${inv.status === 'draft' ? ' (draft)' : ''}` : `No. ${line}`}</div>
      </div>`;
    const body = pages.map((p, i) => `<div class="page">${top}<div class="pcs n${p.length}">${p.map(col).join('')}</div>${i === pages.length - 1 ? bottom : ''}<footer><span>${esc(f.jobNumber)}${pages.length > 1 ? ` · page ${i + 1} of ${pages.length}` : ''}</span><span>Printed ${esc(fmtDateTime(new Date().toISOString()))}</span></footer></div>`).join('');
    return `<!doctype html><html><head><meta charset="utf-8"><title>Order form ${esc(f.jobNumber)}</title><style>
      @page { size: A4 landscape; margin: 7mm; }
      * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #111; }
      .page { height: 195mm; display: flex; flex-direction: column; page-break-after: always; break-after: page; }
      .page:last-child { page-break-after: auto; break-after: auto; }
      small { display: block; font-size: 7pt; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: .05em; }
      .line { display: inline-block; min-width: 20mm; border-bottom: 1px solid #94a3b8; height: 3.5mm; vertical-align: bottom; }
      header { display: flex; align-items: center; gap: 4mm; background: #0f172a; color: #fff; border-radius: 3mm; padding: 2.2mm 4mm; }
      .h1 { font-size: 15pt; font-weight: 800; flex: 1; min-width: 0; }
      .urgent { background: #dc2626; font-size: 8pt; padding: .6mm 2.5mm; border-radius: 99px; vertical-align: middle; }
      .facts { display: flex; gap: 5mm; } .facts div { line-height: 1.15; } .facts small { color: #94a3b8; }
      .facts b { font-size: 11pt; } .facts i { display: block; font-style: normal; font-size: 7.5pt; color: #cbd5e1; }
      .job { font-size: 17pt; font-weight: 800; padding-left: 4mm; border-left: 1px solid #334155; }
      .note { margin-top: 1.8mm; background: #fffbeb; border: 1px solid #fcd34d; border-radius: 2mm; padding: 1.2mm 3mm; font-size: 9.5pt; }
      .pcs { flex: 1; display: grid; gap: 3mm; margin-top: 2.5mm; min-height: 0; }
      .pcs.n1 { grid-template-columns: minmax(0, 120mm); justify-content: center; }
      .pcs.n2 { grid-template-columns: repeat(2, minmax(0, 120mm)); justify-content: center; }
      .pcs.n3 { grid-template-columns: repeat(3, 1fr); }
      .pc { border: 1px solid #cbd5e1; border-radius: 3mm; display: flex; flex-direction: column; align-items: center; text-align: center; padding: 2mm 3mm 0; min-height: 0; overflow: hidden; }
      .pcno { align-self: stretch; display: flex; justify-content: space-between; font-size: 8.5pt; font-weight: 700; color: #475569; }
      .pcno span { color: #64748b; font-weight: 600; }
      .dib { font-size: 15pt; font-weight: 800; color: #111; margin-top: .5mm; white-space: nowrap; }
      .dib .n { color: #d3392b; } .dib .r { color: #15803d; }
      .paper { font-size: 12pt; font-weight: 800; color: #3a2f8f; margin-top: .5mm; }
      .art { flex: 1; min-height: 0; width: 100%; display: flex; align-items: center; justify-content: center; margin: 1.5mm 0 1mm; }
      .art img { max-width: 100%; max-height: 100%; object-fit: contain; }
      .size { font-size: 10pt; font-weight: 700; }
      .ln { font-size: 13pt; font-weight: 800; line-height: 1.3; }
      .qty { color: #d3392b; margin-top: 1mm; } .col, .pull { color: #3a2f8f; } .date { color: #4d8170; }
      .cn { font-size: 10.5pt; font-weight: 800; color: #3a2f8f; margin-top: -.5mm; }
      .steps { align-self: stretch; display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid #e2e8f0; margin: 2mm -3mm 0; }
      .st { font-size: 8pt; padding: 1.5mm 1.5mm; border-right: 1px solid #e2e8f0; text-align: left; white-space: nowrap; overflow: hidden; }
      .st:last-child { border-right: 0; } .st.ok { background: #f0fdf4; } .st .line { min-width: 12mm; }
      .after { display: grid; grid-template-columns: 1.4fr 1fr 1.2fr .8fr; gap: 2.5mm; margin-top: 2.5mm; font-size: 9pt; }
      .box { border: 1px solid #cbd5e1; border-radius: 2mm; padding: 1.5mm 2.5mm; }
      footer { display: flex; justify-content: space-between; color: #94a3b8; font-size: 7pt; margin-top: 1.5mm; }
    </style></head><body>${body}</body></html>`;
  }

  function printOrderForm(f) {
    const w = window.open('', '_blank');
    if (!w) return alert('Allow pop-ups for uBMS to print the order form.');
    w.document.write(formHtml(f));
    w.document.close();
    const imgs = [...w.document.images];
    Promise.all(imgs.map(i => (i.complete ? null : new Promise(r => { i.onload = i.onerror = r; })))).then(() => w.print());
  }

  function OrderFormModal({ group, canEdit, onClose, showToast }) {
    const [rows, setRows] = React.useState(group.pcs.map(j => ({ jobId: j.jobId, dieStatus: j.dieStatus || 'new', butterStatus: j.butterStatus || 'new', colourNames: j.colourNames || '', size: j.size || '', formImage: j.formImage || '' })));
    const [busy, setBusy] = React.useState(false);
    const [cropped, setCropped] = React.useState(false);
    const [cropFor, setCropFor] = React.useState(null); // pc index being cropped
    const multi = group.pcs.length > 1;
    const orderArt = (group.pcs.find(j => j.image) || {}).image;
    const autoCrop = async (quiet) => {
      const pieces = await autoCropPieces(orderArt, group.pcs.length);
      if (!pieces) { if (!quiet) showToast && showToast(`Could not find ${group.pcs.length} separate pieces in the artwork; crop them one by one`, 'warning'); return; }
      // on opening, never replace a picture that is already there
      setRows(r => (quiet && r.some(x => x.formImage) ? r : r.map((x, i) => ({ ...x, formImage: pieces[i] }))));
      setCropped(true);
    };
    // a set without pictures of its own is cropped as soon as the form opens
    React.useEffect(() => { if (canEdit && multi && orderArt && rows.every(x => !x.formImage)) autoCrop(true); }, []);
    const upload = (i, file) => {
      if (!file) return;
      const r = new FileReader();
      r.onload = (e) => set(i, 'formImage', e.target.result);
      r.readAsDataURL(file);
    };
    const set = (i, k, v) => setRows(r => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
    const merged = group.pcs.map((j, i) => ({ ...j, ...rows[i] }));
    const missingArt = multi ? merged.filter(j => !j.formImage).map(j => `P${j.pcNo || 1}`) : [];
    const go = async () => {
      setBusy(true);
      try {
        if (canEdit) await post('/api/production/print-form', { pcs: rows }, showToast);
        const res = await fetch(`/api/production/order-form/${encodeURIComponent(group.key)}`, { credentials: 'same-origin' });
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Could not load the order form');
        printOrderForm(await res.json());
        onClose(canEdit);
      } catch (e) { setBusy(false); showToast && showToast(e.message, 'error'); }
    };
    return (
      <>
      <Modal title={`Order form — ${group.key}`} onClose={() => onClose(false)} wide>
        <p className="text-xs text-slate-500 mb-3">Prints one A4 page for the floor, without prices. Check the picture, size, die, butter and colours of each pc.</p>
        {canEdit && multi && orderArt && (
          <div className="flex flex-wrap items-center gap-3 mb-3">
            <Btn kind="secondary" onClick={() => autoCrop(false)}>Crop all pcs again</Btn>
            {cropped && !missingArt.length && <span className="text-xs text-slate-600">Pcs were cropped from the order artwork, left to right. Check each picture.</span>}
          </div>
        )}
        {missingArt.length > 0 && (
          <div className="text-[12px] bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2 mb-2">
            {missingArt.join(', ')}: no own picture yet. The form will show the full artwork. Use Crop or Upload.
          </div>
        )}
        <div className="space-y-2">
          {merged.map((j, i) => (
            <div key={j.jobId} className="grid grid-cols-12 gap-3 items-end border border-slate-200 rounded-xl p-3">
              <div className="col-span-12 sm:col-span-4 flex items-center gap-2 text-xs min-w-0">
                {(j.formImage || j.image) ? <img src={j.formImage || j.image} alt="" className="w-20 h-20 rounded-lg object-contain bg-white border border-slate-200 shrink-0" /> : <div className="w-20 h-20 rounded-lg bg-slate-100 shrink-0" />}
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900">P{j.pcNo || 1} · {formPaper(j)}</div>
                  <div className="text-slate-500 tabular-nums">Qty {num(j.orderQty)}</div>
                  <div className="text-slate-500 tabular-nums">Pulling {num(j.issuedSheets)} sheets</div>
                  {canEdit && (
                    <div className="flex flex-wrap gap-x-3 mt-0.5">
                      {j.image && <button type="button" className="font-semibold text-brand-700 hover:underline cursor-pointer" onClick={() => setCropFor(i)}>Crop</button>}
                      <label className="font-semibold text-brand-700 hover:underline cursor-pointer">Upload<input type="file" accept="image/*" className="hidden" onChange={e => upload(i, e.target.files && e.target.files[0])} /></label>
                      {j.formImage && <button type="button" className="font-semibold text-rose-700 hover:underline cursor-pointer" onClick={() => set(i, 'formImage', '')}>Remove</button>}
                    </div>
                  )}
                </div>
              </div>
              <Input className="col-span-12 sm:col-span-2" label="Size (inch)" placeholder="2.75 x 4.10" value={rows[i].size} disabled={!canEdit} onChange={e => set(i, 'size', e.target.value)} />
              <Select className="col-span-6 sm:col-span-2" label="Die" value={rows[i].dieStatus} disabled={!canEdit} onChange={e => set(i, 'dieStatus', e.target.value)}>
                <option value="new">New</option><option value="repeat">Repeat</option>
              </Select>
              <Select className="col-span-6 sm:col-span-2" label="Butter" value={rows[i].butterStatus} disabled={!canEdit} onChange={e => set(i, 'butterStatus', e.target.value)}>
                <option value="new">New</option><option value="repeat">Repeat</option>
              </Select>
              <Input className="col-span-12 sm:col-span-2" label={colourParts(j).count ? `Which ${colourParts(j).count.toLowerCase()}` : 'Which colours'} placeholder="e.g. Red, Black" value={rows[i].colourNames} disabled={!canEdit} onChange={e => set(i, 'colourNames', e.target.value)} />
            </div>
          ))}
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Btn kind="secondary" onClick={() => onClose(false)}>Cancel</Btn>
          <Btn onClick={go} disabled={busy}>{busy ? 'Saving…' : canEdit ? 'Save & print order form' : 'Print order form'}</Btn>
        </div>
      </Modal>
      {cropFor !== null && (
        <div className="relative z-[70]">
          <window.uBMS.ImageCropModal
            imageSrc={group.pcs[cropFor].image}
            onSave={(url) => { set(cropFor, 'formImage', url); setCropFor(null); }}
            onClose={() => setCropFor(null)}
          />
        </div>
      )}
      </>
    );
  }

  // -------------------------------------------------------------------------
  // Production floor: one list. A job card on the left, a line per pc on the
  // right with its three steps and the one thing to do next.
  // -------------------------------------------------------------------------
  // One step of one pc: done with its count, running, to do, or not yet.
  function StepCell({ job, step }) {
    const s = job[step] || {};
    const good = s[{ cutting: 'goodSheetsCut', printing: 'goodSheetsPrinted', punching: 'goodSheetsPunched' }[step]];
    const has = good !== undefined && good !== null;
    const waste = Number(s.wasteSheets) || 0;
    const highWaste = waste > (waste + (Number(good) || 0)) * 0.2; // over a fifth of the sheets
    let main;
    if (!(job.steps || []).includes(step)) main = <span className="text-slate-400">Not needed</span>;
    else if (s.running) main = <span className="font-semibold text-brand-700">Running {Math.round((Date.now() - new Date(s.running.startedAt)) / 60000)} min</span>;
    else if (s.status === 'completed') main = <span className="font-semibold text-emerald-700">&#10003; {has ? num(good) : 'Done'}</span>;
    else if (job.stage === step) main = <span className="font-semibold text-amber-700">{has && Number(good) > 0 ? `${num(good)} so far` : 'To do'}</span>;
    else main = <span className="text-slate-300">&mdash;</span>;
    return (
      <div className="text-xs tabular-nums">
        <div className="xl:hidden text-[12px] text-slate-500">{STEP_SHORT[step]}</div>
        {main}
        {waste > 0 && <div className={`text-[12px] ${highWaste ? 'text-rose-700 font-semibold' : 'text-slate-500'}`}>{num(waste)} waste</div>}
      </div>
    );
  }
  const STEPS = ['cutting', 'printing', 'punching'];
  const STEP_SHORT = { cutting: 'Cutting', printing: 'Printing', punching: 'Punching' };
  // the same columns for the heading and every line (stacked below 1280 px)
  const JOB_COLS = 'xl:grid xl:grid-cols-[270px_minmax(0,1fr)] min-[1750px]:grid-cols-[360px_minmax(0,1fr)] xl:gap-4';
  const PC_COLS = 'xl:grid xl:grid-cols-[minmax(0,1fr)_100px_100px_100px_132px_32px] min-[1750px]:grid-cols-[minmax(0,1fr)_140px_140px_140px_140px_32px] xl:gap-3 xl:items-center';

  function JobPicture({ src }) {
    const [bad, setBad] = React.useState(false);
    return src && !bad
      ? <img src={src} alt="" onError={() => setBad(true)} className="w-14 h-14 rounded-lg object-contain bg-white border border-slate-200 shrink-0" />
      : <div className="w-14 h-14 rounded-lg bg-slate-100 border border-slate-200 shrink-0 flex items-center justify-center text-[12px] font-semibold text-slate-400">ART</div>;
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

    const step = (label, run) => <button type="button" onClick={run} className="w-full sm:w-36 xl:w-full h-9 xl:h-8 px-2 rounded-lg text-xs font-semibold whitespace-nowrap bg-brand-700 hover:bg-brand-800 text-white cursor-pointer">{label}</button>;
    const action = (j) => {
      if (j.stage === 'done') return null;
      if (j.onHold) return <span className="text-xs text-slate-500">On hold</span>;
      if (!canWork) return null;
      if (j.stage === 'cutting') return step('Mark cut', () => cut(j));
      const run = j[j.stage] && j[j.stage].running;
      if (run) {
        const mine = run.startedById === me.profileId || canPlan;
        return mine ? step(`End ${j.stage}`, () => setModal({ kind: 'end', job: j })) : <span className="text-xs text-slate-500">with {run.startedBy}</span>;
      }
      return step(`Start ${j.stage}`, () => setModal({ kind: 'start', job: j }));
    };

    return (
      <div>
        <PageHeader
          title="Production Floor"
          subtitle="Every job card, one line for each pc. Press the blue button when a step is done or started."
        />

        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs">
          <div className="flex flex-wrap items-center gap-1 p-3 border-b border-slate-200">
            {['active', 'cutting', 'printing', 'punching', 'hold', 'done'].map(k => (
              <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k} className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${filter === k ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-50'}`}>
                {k === 'active' ? 'All' : k === 'hold' ? 'On hold' : k === 'done' ? 'Done' : STEP_SHORT[k]} <span className="font-normal tabular-nums">{groups.filter(g => match(g, k)).length}</span>
              </button>
            ))}
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search job, order, party, paper" aria-label="Search job cards" className="ml-auto border border-slate-300 rounded-lg px-3 py-1.5 text-xs w-full sm:w-64" />
          </div>

          <div className={`hidden px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-[12px] font-semibold text-slate-500 ${JOB_COLS}`}>
            <div>Job card</div>
            <div className={PC_COLS}><div>Pc and paper</div>{STEPS.map(s => <div key={s}>{STEP_SHORT[s]}</div>)}<div>Next step</div><div /></div>
          </div>

          <div className="divide-y divide-slate-200">
            {canPlan && filter === 'active' && !q && (data.waiting || []).map(w => (
              <div key={w.orderId} className="flex flex-wrap items-center gap-3 px-4 py-3 bg-amber-50">
                <div className="min-w-0 flex-1 text-xs">
                  <div className="font-semibold text-slate-900">Order {w.customerOrderId} &middot; {w.partyName}</div>
                  <div className="text-slate-600">{w.items.join(', ')}</div>
                </div>
                <span className="hidden sm:inline text-xs font-semibold text-amber-800">No job card yet</span>
                <button type="button" onClick={() => setModal({ kind: 'create', orderId: w.orderId })} className="h-8 px-3 rounded-lg text-xs font-semibold bg-brand-700 hover:bg-brand-800 text-white cursor-pointer">Make job card</button>
              </div>
            ))}

            {shown.length === 0 && <Empty>No job cards here.</Empty>}

            {shown.map(g => {
              const f = g.pcs[0];
              const entries = g.pcs.flatMap(p => (p.entries || []).map(e => ({ ...e, pc: p.pcNo })));
              const live = canPlan && g.stage !== 'done';
              const menu = live ? [
                { label: g.onHold ? 'Resume' : 'Put on hold', run: () => hold(g) },
                ...(g.onHold ? [] : [{ label: 'Enter a step by hand', run: () => setModal({ kind: 'manual', job: g.pcs.find(p => p.stage !== 'done') }) }]),
                { label: 'Cancel job card', danger: true, run: () => cancel(g) }
              ] : [];
              return (
                <div key={g.key} className="px-4 py-3">
                  <div className={JOB_COLS}>
                    <div className="flex gap-3 min-w-0">
                      <JobPicture src={f.image} />
                      <div className="min-w-0 flex-1 text-xs">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-slate-900 text-sm">{g.key}</span>
                          <span className="font-semibold text-slate-700 min-w-0 break-words">{f.itemName}</span>
                          {g.urgent && <Badge tone="red">Urgent</Badge>}
                          {g.onHold && <Badge tone="slate">On hold</Badge>}
                        </div>
                        <div className="text-slate-700 break-words">{f.partyName} &middot; order {f.customerOrderId}</div>
                        <div className="text-slate-500 tabular-nums" title={`${num(f.orderQty)} ordered + ${num(f.wastageQty || 0)} wastage`}>{num(f.productionQty)} tags <span className="whitespace-nowrap">({num(f.orderQty)} + {num(f.wastageQty || 0)})</span></div>
                        {f.note && <div className="text-amber-800">Note: {f.note}</div>}
                        <div className="flex flex-wrap gap-3 mt-1">
                          <button type="button" className="font-semibold text-brand-700 hover:underline cursor-pointer" onClick={() => setModal({ kind: 'form', group: g })}>Order form</button>
                          {entries.length > 0 && <button type="button" aria-expanded={!!open[g.key]} className="font-semibold text-slate-600 hover:underline cursor-pointer" onClick={() => setOpen(o => ({ ...o, [g.key]: !o[g.key] }))}>{open[g.key] ? 'Hide entries' : `${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}`}</button>}
                        </div>
                      </div>
                      <div className="xl:hidden"><RowMenu items={menu} label={g.key} /></div>
                    </div>
                    <div className="divide-y divide-slate-100 mt-2 xl:mt-0">
                      {g.pcs.map((j, i) => (
                        <div key={j.jobId} className={`py-2.5 xl:first:pt-0 xl:last:pb-0 ${PC_COLS}`}>
                          <div className="min-w-0 text-xs">
                            <div className="font-semibold text-slate-900">{j.cardTitle || `Pc ${j.pcNo || 1}`}</div>
                            <div className="text-slate-500 break-words">{j.paperName}</div>
                            <div className="text-slate-500 tabular-nums">{num(j.issuedSheets)} sheets &middot; {num(j.ups)} ups{j.numPrintingColors ? ` · ${j.numPrintingColors} colour${Number(j.numPrintingColors) === 1 ? '' : 's'}` : ''}</div>
                          </div>
                          <div className="grid grid-cols-3 gap-2 my-2 xl:my-0 xl:contents">{STEPS.map(s => <StepCell key={s} job={j} step={s} />)}</div>
                          <div>{action(j)}</div>
                          <div className="hidden xl:block">{i === 0 && <RowMenu items={menu} label={g.key} />}</div>
                        </div>
                      ))}
                    </div>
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
                </div>
              );
            })}
          </div>
        </div>

        {modal && modal.kind === 'create' && <JobCardCreate orderId={modal.orderId} showToast={showToast} onClose={close} />}
        {modal && modal.kind === 'start' && <StartModal job={modal.job} board={data} me={me} showToast={showToast} onClose={close} />}
        {modal && modal.kind === 'end' && <EndModal job={modal.job} showToast={showToast} onClose={close} />}
        {modal && modal.kind === 'manual' && <EntryModal job={modal.job} board={data} me={me} showToast={showToast} onClose={close} />}
        {modal && modal.kind === 'form' && <OrderFormModal group={modal.group} canEdit={canPlan} showToast={showToast} onClose={close} />}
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
          <button onClick={() => setByOrder(false)} className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${!byOrder ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-300' : 'bg-white border border-slate-200'}`}>Per job card</button>
          <button onClick={() => setByOrder(true)} className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${byOrder ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-300' : 'bg-white border border-slate-200'}`}>Per order</button>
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
