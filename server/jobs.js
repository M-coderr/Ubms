'use strict';
// Job cards and the shop-floor flow on top of the production engine.
//
//   Job card  = one order item, numbered JO-0001, JO-0002 ... (never reused)
//   Pc        = one paper part of that item; stored as its own production
//               record JO-0001-P1, JO-0001-P2 ... and cut, printed and punched
//               separately.
//   Wastage   = 200 tags per full 5,000 (min 200), added to every pc.
//
// Printing and punching are started and ended on the phone; the operator
// picks the helpers working with them and the job shows on each helper's
// phone while it runs. Cutting is one tap ("Mark cut").
// When every pc of an item is punched its handwork batch appears; a manager
// assigns one karigar, who enters the tags made. Each finished item can be
// dispatched on its own.

const db = require('./db');
const { can } = require('./roles');
const { httpError } = require('./auth');
const wf = require('./workflow');
const ops = require('./operations');
const pay = require('./payroll');

const LIVE = ['approved', 'confirmed', 'in_production', 'ready_dispatch'];
const TIMED_STEPS = ['printing', 'punching'];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function findCatalog(id, code) {
  const cats = db.list('catalogs');
  return cats.find(c => id && c.id === id) || cats.find(c => code && c.code === code) || null;
}

function paperLabel(cat, fallback) {
  return cat ? `${cat.code} · ${cat.name}${cat.gsm ? ` ${cat.gsm}gsm` : ''}` : (fallback || 'Paper not set');
}

// The pcs (paper parts) of an order item.
function pcsFromItem(item) {
  const cards = item.isMultiCard && Array.isArray(item.cards) && item.cards.length
    ? item.cards
    : [{ title: '1 Pc', catalogId: item.catalogId, catalogCode: item.catalogCode, dimension: item.dimension }];
  return cards.map((c, i) => {
    const cat = findCatalog(c.catalogId, c.catalogCode);
    return {
      pcNo: i + 1,
      title: c.title || `Pc ${i + 1}`,
      catalogId: cat ? cat.id : (c.catalogId || null),
      catalogCode: cat ? cat.code : (c.catalogCode || null),
      paperName: paperLabel(cat, c.catalogCode || item.material),
      stockSheets: cat && cat.stockSheets !== undefined ? Number(cat.stockSheets) : null,
      size: c.dimension || item.dimension || '',
    };
  });
}

// ---------------------------------------------------------------------------
// Printing order form: die and butter (film) new or repeat, colour names.
// Die: repeat when a tag of the same size was made before (the die is per size).
// Butter: repeat when this item code's same pc was printed before (artwork).
// ---------------------------------------------------------------------------
const FORM_STATUS = ['new', 'repeat'];
const normSize = (s) => String(s || '').toLowerCase().replace(/inch(es)?|in\b|"|\s/g, '').replace(/[×*]/g, 'x');

function printFormDefaults(job, all) {
  const earlier = (all || db.list('production')).filter(j => j.jobId !== job.jobId && j.status !== 'cancelled'
    && String(j.createdAt || j.date || '') < String(job.createdAt || job.date || '9999'));
  const size = normSize(job.size);
  return {
    // no size on the order: the die is known only from the same item's pc
    dieStatus: size
      ? (earlier.some(j => normSize(j.size) === size) ? 'repeat' : 'new')
      : (job.itemCode && earlier.some(j => j.itemCode === job.itemCode && (j.pcNo || 1) === (job.pcNo || 1)) ? 'repeat' : 'new'),
    butterStatus: job.itemCode && earlier.some(j => j.itemCode === job.itemCode && (j.pcNo || 1) === (job.pcNo || 1)) ? 'repeat' : 'new',
    colourNames: '',
  };
}

// Fill in die / butter / colour names on job cards made before these fields existed.
function withPrintForm(job, all) {
  if (job.dieStatus && job.butterStatus) return job;
  const d = printFormDefaults(job, all);
  return { ...job, dieStatus: job.dieStatus || d.dieStatus, butterStatus: job.butterStatus || d.butterStatus, colourNames: job.colourNames || '' };
}

// body: { pcs: [{ jobId, dieStatus, butterStatus, colourNames, size?, formImage? }] }
function setPrintForm(ctx, body) {
  return db.tx(() => {
    const pcs = Array.isArray(body.pcs) ? body.pcs : [];
    if (!pcs.length) throw httpError(400, 'Nothing to save');
    return pcs.map(p => {
      const job = db.get('production', p.jobId);
      if (!job) throw httpError(404, `Job card ${p.jobId} not found`);
      if (!FORM_STATUS.includes(p.dieStatus) || !FORM_STATUS.includes(p.butterStatus)) throw httpError(400, 'Die and butter must be new or repeat');
      const next = { ...job, dieStatus: p.dieStatus, butterStatus: p.butterStatus, colourNames: String(p.colourNames || '').slice(0, 80) };
      if (p.size !== undefined) next.size = String(p.size || '').trim().slice(0, 60);
      // this pc's own artwork for the form (cropped from the order artwork or uploaded); '' clears it
      if (p.formImage !== undefined) {
        const img = String(p.formImage || '');
        if (img && !/^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,/i.test(img)) throw httpError(400, 'Artwork must be an image');
        if (img.length > 12 * 1024 * 1024) throw httpError(413, 'Artwork image is too large');
        if (img) next.formImage = img; else delete next.formImage;
      }
      db.put('production', next, ctx.username);
      return next;
    });
  });
}

// The single order form of a job card (one order item): everything the floor
// needs from cutting to billing, with what has been done so far. No prices.
function orderForm(jobNumber) {
  const all = db.list('production');
  const pcs = all.filter(j => j.jobNumber === jobNumber && j.status !== 'cancelled')
    .sort((a, b) => (a.pcNo || 0) - (b.pcNo || 0)).map(j => withPrintForm(j, all));
  if (!pcs.length) throw httpError(404, 'Job card not found');
  const first = pcs[0];
  const order = db.get('orders', first.orderId) || {};
  const item = (order.items || [])[first.itemIndex] || {};
  for (const j of pcs) j.image = wf.itemImage(order, item, (j.pcNo || 1) - 1) || wf.itemImage(null, { image: j.image });
  const hw = db.get('handwork', `HW-${first.orderId}-${first.itemIndex + 1}`);
  const dsp = item.dispatchId ? db.get('dispatches', item.dispatchId) : null;
  const inv = db.find('invoices', i => i.status !== 'cancelled' && (i.items || []).some(l => l.sourceOrderId === first.orderId && Number(l.sourceItemIndex) === first.itemIndex))[0] || null;
  const step = (j, s, field) => (j[s] && j[s].status === 'completed' ? { done: true, sheets: j[s][field] ?? null, waste: j[s].wasteSheets ?? null, at: j[s].completedTime || j[s].completedAt || null, by: j[s].operatorName || null } : { done: false, running: !!(j[s] && j[s].running) });
  return {
    jobNumber,
    order: { id: order.id, customerOrderId: order.customerOrderId, orderType: order.orderType || null, createdAt: order.createdAt || null, priority: order.priority || null,
      customerNotes: order.customerNotes || '', productionNotes: (order.internalNotes || []).map(n => n && n.text).filter(Boolean).join(' · ') },
    item: { orderType: item.orderType || null, name: item.name || first.itemName, itemCode: item.itemCode || first.itemCode, brandName: item.brandName || null, type: item.type || null, image: wf.itemImage(order, item) || null, dori: item.dori || null, plastic: item.plastic || null, needsHandwork: wf.itemNeedsHandwork(item) },
    pcs: pcs.map(j => ({ ...j, cut: step(j, 'cutting', 'goodSheetsCut'), printed: step(j, 'printing', 'goodSheetsPrinted'), punched: step(j, 'punching', 'goodSheetsPunched') })),
    handwork: hw ? { karigarName: hw.karigarName, completedQty: hw.completedQty || 0, status: hw.status } : null,
    dispatch: dsp ? { id: dsp.id, date: dsp.date, qty: (dsp.items || []).find(l => l.itemIndex === first.itemIndex)?.qty ?? null, packages: dsp.packages, carrier: dsp.carrier } : null,
    invoice: inv ? { id: inv.id, status: inv.status, date: inv.date || inv.issueDate || null } : null,
  };
}

function jobsOf(jobNumber) {
  return db.find('production', j => j.jobNumber === jobNumber && j.status !== 'cancelled');
}

function nowIso() { return new Date().toISOString(); }

// ---------------------------------------------------------------------------
// Planning: what the create screen needs for an order
// ---------------------------------------------------------------------------
function plan(orderId) {
  const order = db.get('orders', orderId);
  if (!order) throw httpError(404, 'Order not found');
  const live = wf.liveJobs(orderId);
  const all = db.list('production');
  return {
    order: { id: order.id, customerOrderId: order.customerOrderId, customerCompany: order.customerCompany, status: order.status, expectedDelivery: order.expectedDelivery, priority: order.priority },
    items: (order.items || []).map((item, idx) => {
      const qty = Number(item.quantity) || 0;
      const wastage = wf.wastageFor(qty);
      const existing = live.find(j => j.itemIndex === idx);
      // Repeat order: offer the ups / colours used last time for the same item code
      const last = item.itemCode ? all.find(j => j.itemCode === item.itemCode && j.jobNumber && j.status !== 'cancelled') : null;
      const lastPcs = last ? all.filter(j => j.jobNumber === last.jobNumber) : [];
      return {
        itemIndex: idx, name: item.name || item.itemCode || `Item ${idx + 1}`, itemCode: item.itemCode || null, size: item.dimension || '',
        image: item.image || null, qty, wastage, productionQty: qty + wastage,
        dispatched: !!item.dispatched,
        existingJob: existing ? (existing.jobNumber || existing.jobId) : null,
        pcs: pcsFromItem(item).map(pc => {
          const lp = lastPcs.find(j => j.pcNo === pc.pcNo);
          return { ...pc, lastUps: lp ? lp.ups : null, lastColours: lp ? lp.numPrintingColors : null };
        }),
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Create job cards: one per item, one production record per pc
// body: { orderId, items: [{ itemIndex, priority, note, pcs: [{ ups, colours, sheets? }] }] }
// ---------------------------------------------------------------------------
function createJobCards(ctx, body) {
  return db.tx(() => {
    const order = db.get('orders', body.orderId);
    if (!order) throw httpError(404, 'Order not found');
    if (!LIVE.includes(order.status)) throw httpError(409, 'Approve the order before creating job cards');
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) throw httpError(400, 'Choose at least one item');
    const live = wf.liveJobs(order.id);
    const all = db.list('production');
    const created = [];
    const today = pay.localDate();

    for (const it of items) {
      const idx = Number(it.itemIndex);
      const item = (order.items || [])[idx];
      if (!item) throw httpError(400, `Item ${idx + 1} not found on the order`);
      const name = item.name || item.itemCode || `Item ${idx + 1}`;
      if (item.dispatched) throw httpError(409, `${name} is already dispatched`);
      const has = live.find(j => j.itemIndex === idx);
      if (has || created.some(j => j.itemIndex === idx)) throw httpError(409, `${name} already has job card ${has ? (has.jobNumber || has.jobId) : ''}`.trim());
      const pcs = pcsFromItem(item);
      const given = Array.isArray(it.pcs) ? it.pcs : [];
      if (given.length !== pcs.length) throw httpError(400, `${name}: enter ups and colours for all ${pcs.length} pc(s)`);

      const qty = Number(item.quantity) || 0;
      const wastage = wf.wastageFor(qty);
      const prodQty = qty + wastage;
      const priority = it.priority === 'urgent' ? 'urgent' : 'normal';
      const jobNumber = db.nextNumber('jobcard', 'JO-', 4);

      pcs.forEach((pc, i) => {
        const g = given[i] || {};
        const ups = Math.round(Number(g.ups));
        const colours = Math.round(Number(g.colours));
        if (!(ups > 0)) throw httpError(400, `${name} P${pc.pcNo}: enter ups`);
        if (!(colours >= 1 && colours <= 8)) throw httpError(400, `${name} P${pc.pcNo}: choose colours`);
        const sheets = Number(g.sheets) > 0 ? Math.round(Number(g.sheets)) : Math.ceil(prodQty / ups);
        const job = {
          jobId: `${jobNumber}-P${pc.pcNo}`,
          jobNumber, pcNo: pc.pcNo, totalPcs: pcs.length,
          date: today, createdAt: nowIso(), createdBy: ctx.name,
          orderId: order.id, orderNumber: order.id, customerOrderId: order.customerOrderId || null,
          customerId: order.customerId, customerName: order.customerName,
          partyName: order.customerCompany || order.customerName, customerCompany: order.customerCompany,
          itemIndex: idx, itemId: item.id || null, itemCode: item.itemCode || null, itemName: name, brandName: item.brandName || null,
          cardTitle: pc.title, cardIndex: pc.pcNo, totalCardsInSet: pcs.length, isMultiCardComponent: pcs.length > 1,
          catalogId: pc.catalogId, catalogCode: pc.catalogCode, paperName: pc.paperName, size: pc.size,
          image: wf.itemImage(order, item, i),
          orderQty: qty, wastageQty: wastage, productionQty: prodQty, targetQty: prodQty,
          ups, numPrintingColors: colours, namePrintingColors: `${colours} colour${colours === 1 ? '' : 's'}`,
          issuedSheets: sheets, targetSheets: sheets, bufferSheets: 0, minimumAllowedFloor: Math.ceil(qty / ups),
          priority, note: String(it.note || '').slice(0, 300),
          status: 'active', onHold: false,
          cycleSteps: [...wf.PROD_STEPS], currentStage: 'cutting',
          cutting: { status: 'pending' }, printing: { status: 'locked' }, punching: { status: 'locked' },
          history: [{ at: nowIso(), by: ctx.name, text: 'Job card created' }],
        };
        Object.assign(job, printFormDefaults(job, all));
        if (FORM_STATUS.includes(g.dieStatus)) job.dieStatus = g.dieStatus;
        if (FORM_STATUS.includes(g.butterStatus)) job.butterStatus = g.butterStatus;
        if (g.colourNames) job.colourNames = String(g.colourNames).slice(0, 80);
        db.put('production', job, ctx.username);
        created.push(job);
      });
    }

    const numbers = [...new Set(created.map(j => j.jobNumber))];
    db.put('orders', {
      ...order,
      status: ['approved', 'confirmed'].includes(order.status) ? 'in_production' : order.status,
      timeline: [...(order.timeline || []), {
        stage: 'in_production', title: 'Job cards created',
        description: numbers.map(n => `${n} (${created.find(j => j.jobNumber === n).itemName})`).join(', '),
        timestamp: wf.nowLabel(), author: ctx.name,
      }],
    }, ctx.username);
    wf.reconcileOrder(order.id);
    return { jobs: created, jobNumbers: numbers };
  });
}

// ---------------------------------------------------------------------------
// Hold / cancel a whole job card (all its pcs)
// ---------------------------------------------------------------------------
function anyRunning(pcs) {
  return pcs.some(j => TIMED_STEPS.some(s => j[s] && j[s].running));
}

function setHold(ctx, { jobNumber, onHold }) {
  return db.tx(() => {
    const pcs = jobsOf(jobNumber);
    if (!pcs.length) throw httpError(404, 'Job card not found');
    if (onHold && anyRunning(pcs)) throw httpError(409, 'A pc is running. End it before putting the job on hold');
    for (const j of pcs) {
      db.put('production', { ...j, onHold: !!onHold, history: [...(j.history || []), { at: nowIso(), by: ctx.name, text: onHold ? 'Put on hold' : 'Resumed' }] }, ctx.username);
    }
    return { jobNumber, onHold: !!onHold };
  });
}

function cancelJob(ctx, { jobNumber, reason }) {
  return db.tx(() => {
    const pcs = jobsOf(jobNumber);
    if (!pcs.length) throw httpError(404, 'Job card not found');
    if (!reason || !String(reason).trim()) throw httpError(400, 'Give a reason for cancelling');
    if (anyRunning(pcs)) throw httpError(409, 'A pc is running. End it first');
    if (pcs.every(j => wf.jobStage(j) === 'done')) throw httpError(409, 'All pcs are already punched; this job is in handwork');
    for (const j of pcs) {
      db.put('production', { ...j, status: 'cancelled', cancelReason: String(reason).trim(), cancelledAt: nowIso(), cancelledBy: ctx.name,
        history: [...(j.history || []), { at: nowIso(), by: ctx.name, text: `Cancelled: ${String(reason).trim()}` }] }, ctx.username);
    }
    wf.reconcileOrder(pcs[0].orderId);
    return { jobNumber, cancelled: true };
  });
}

// ---------------------------------------------------------------------------
// Shop floor: one-tap cut, start / end printing & punching with helpers
// ---------------------------------------------------------------------------
function checkWorkable(job) {
  if (!job) throw httpError(404, 'Job card not found');
  if (job.status === 'cancelled') throw httpError(409, 'This job card was cancelled');
  if (job.onHold) throw httpError(409, 'This job card is on hold');
}

function busyStaff() {
  const busy = {};
  for (const j of db.list('production')) {
    if (j.status === 'cancelled') continue;
    for (const s of TIMED_STEPS) {
      const r = j[s] && j[s].running;
      if (r) (r.staff || []).forEach(p => { busy[p.staffId] = `${j.jobId} ${s}`; });
    }
  }
  return busy;
}

function markCut(ctx, { jobId }) {
  return db.tx(() => {
    const job = db.get('production', jobId);
    checkWorkable(job);
    if (wf.jobStage(job) !== 'cutting') throw httpError(409, 'This pc is already cut');
    const now = nowIso();
    return ops.recordEntry(ctx, {
      jobId, step: 'cutting', staffIds: [ctx.profileId], startTime: now, endTime: now, quick: true,
      goodQty: Number(job.issuedSheets || job.targetSheets) || 0, wasteQty: 0, complete: true,
    });
  });
}

function startStep(ctx, { jobId, helperIds }) {
  return db.tx(() => {
    const job = db.get('production', jobId);
    checkWorkable(job);
    const step = wf.jobStage(job);
    if (!TIMED_STEPS.includes(step)) throw httpError(409, step === 'cutting' ? 'Cut this pc first' : 'This pc is already punched');
    if (job[step] && job[step].running) throw httpError(409, `Already running by ${job[step].running.startedBy}`);
    const staffIds = [...new Set([ctx.profileId, ...(helperIds || [])].filter(Boolean))];
    const busy = busyStaff();
    for (const id of staffIds) {
      if (busy[id]) {
        const who = db.get('users.team', id);
        throw httpError(409, `${who ? who.name : id} is busy on ${busy[id]}`);
      }
    }
    const cfg = wf.getSetting('production_steps').steps.find(s => s.key === step) || { minStaff: 1, label: step };
    if (staffIds.length < (Number(cfg.minStaff) || 1)) {
      throw httpError(400, `${cfg.label} needs at least ${cfg.minStaff} people (you + ${cfg.minStaff - 1} helper${cfg.minStaff - 1 === 1 ? '' : 's'})`);
    }
    const staff = staffIds.map(id => { const m = db.get('users.team', id); return { staffId: id, name: m ? m.name : id }; });
    const next = {
      ...job,
      currentStage: step,
      [step]: { ...(job[step] || {}), status: 'in_progress', running: { startedAt: nowIso(), staff, startedBy: ctx.name, startedById: ctx.profileId } },
      history: [...(job.history || []), { at: nowIso(), by: ctx.name, text: `${cfg.label} started${staff.length > 1 ? ` with ${staff.slice(1).map(s => s.name).join(', ')}` : ''}` }],
    };
    db.put('production', next, ctx.username);
    return { job: next };
  });
}

function endStep(ctx, { jobId, goodQty, wasteQty }) {
  return db.tx(() => {
    const job = db.get('production', jobId);
    if (!job) throw httpError(404, 'Job card not found');
    const step = wf.jobStage(job);
    const run = job[step] && job[step].running;
    if (!run) throw httpError(409, 'This pc is not running');
    if (run.startedById !== ctx.profileId && !can(ctx, 'production.plan')) throw httpError(403, `Started by ${run.startedBy}; only they or a supervisor can end it`);
    let end = new Date();
    if (end <= new Date(run.startedAt)) end = new Date(new Date(run.startedAt).getTime() + 1000);
    const out = ops.recordEntry(ctx, {
      jobId, step, staffIds: run.staff.map(s => s.staffId),
      startTime: run.startedAt, endTime: end.toISOString(),
      goodQty, wasteQty: wasteQty === undefined ? null : wasteQty, complete: true,
      allowExcess: true,
    });
    const after = db.get('production', jobId);
    const cleared = { ...after, [step]: { ...after[step] } };
    delete cleared[step].running;
    cleared.history = [...(after.history || []), { at: nowIso(), by: ctx.name, text: `${step === 'printing' ? 'Printing' : 'Punching'} done: ${goodQty} sheets` }];
    db.put('production', cleared, ctx.username);
    return { ...out, job: cleared };
  });
}

// What is on my phone right now: steps I'm part of, and handwork assigned to me.
function myWork(ctx) {
  const running = [];
  for (const j of db.list('production')) {
    if (j.status === 'cancelled') continue;
    for (const s of TIMED_STEPS) {
      const r = j[s] && j[s].running;
      if (r && (r.staff || []).some(p => p.staffId === ctx.profileId)) {
        running.push({ jobId: j.jobId, jobNumber: j.jobNumber, step: s, startedAt: r.startedAt, startedBy: r.startedBy, startedById: r.startedById,
          staff: r.staff, partyName: j.partyName, itemName: j.itemName, cardTitle: j.cardTitle, paperName: j.paperName, image: j.image });
      }
    }
  }
  const handwork = db.find('handwork', b => b.karigarId === ctx.profileId && b.status !== 'completed').map(b => ({
    id: b.id, orderId: b.orderId, customerOrderId: b.customerOrderId, customerCompany: b.customerCompany, itemName: b.itemName,
    image: b.image, dori: b.dori, plastic: b.plastic, requiredQty: b.requiredQty, limitQty: b.limitQty || b.requiredQty,
    labourRatePerPiece: b.labourRatePerPiece, assignedAt: b.assignedAt,
  }));
  return { running, handwork, busy: busyStaff() };
}

// ---------------------------------------------------------------------------
// Handwork: manager assigns one karigar per item; the karigar enters tags made
// ---------------------------------------------------------------------------
function assignKarigar(ctx, { batchId, karigarId, rate }) {
  return db.tx(() => {
    const batch = db.get('handwork', batchId);
    if (!batch) throw httpError(404, 'Handwork batch not found');
    if (batch.status === 'completed') throw httpError(409, 'This handwork is already complete');
    if ((Number(batch.completedQty) || 0) > 0 && batch.karigarId && batch.karigarId !== karigarId) {
      throw httpError(409, `${batch.karigarName} has already recorded tags on this item`);
    }
    const k = db.get('users.team', karigarId);
    if (!k) throw httpError(400, 'Choose a karigar');
    const next = { ...batch, karigarId: k.id, karigarName: k.name, assignedAt: nowIso(), assignedBy: ctx.name, status: batch.status === 'pending' ? 'assigned' : batch.status };
    if (rate !== undefined && rate !== '' && Number(rate) !== Number(batch.labourRatePerPiece)) {
      if (!can(ctx, 'handwork.costing')) throw httpError(403, 'Only costing roles can change the piece rate');
      next.labourRatePerPiece = Math.max(0, Number(rate) || 0);
    }
    db.put('handwork', next, ctx.username);
    return next;
  });
}

function karigarDone(ctx, { batchId, tagsMade }) {
  return db.tx(() => {
    const batch = db.get('handwork', batchId);
    if (!batch) throw httpError(404, 'Handwork batch not found');
    if (batch.karigarId !== ctx.profileId) throw httpError(403, 'This item is not assigned to you');
    return ops.recordHandwork(ctx, { batchId, karigarId: ctx.profileId, pieces: Math.round(Number(tagsMade)), complete: true });
  });
}

// ---------------------------------------------------------------------------
// Dispatch queue: finished items, one row per item
// ---------------------------------------------------------------------------
function readyItems() {
  const rows = [];
  for (const o of db.find('orders', x => LIVE.includes(x.status))) {
    for (const idx of wf.readyItemIndexes(o)) {
      const item = o.items[idx];
      const made = wf.madeQtyFor(o, idx);
      rows.push({
        orderId: o.id, customerOrderId: o.customerOrderId, customerCompany: o.customerCompany, itemIndex: idx,
        name: item.name || item.itemCode, image: item.image || null, orderedQty: Number(item.quantity) || 0,
        madeQty: made, qty: made !== null ? made : Number(item.quantity) || 0, limitQty: wf.tagLimitFor(item),
        overLimit: made !== null && made > wf.tagLimitFor(item),
      });
    }
  }
  return rows;
}

module.exports = {
  plan, createJobCards, setHold, setPrintForm, orderForm, withPrintForm, printFormDefaults, cancelJob, markCut, startStep, endStep, myWork, busyStaff,
  assignKarigar, karigarDone, readyItems, pcsFromItem,
};
