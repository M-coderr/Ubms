'use strict';
// Production step entries, handwork entries and the two costing registers.
//
// Production cost of a job card = paper + other material + labour, where
// labour for each step = hours taken x (sum of hourly rates of the crew).
// Handwork is costed separately and never added to production cost.

const crypto = require('node:crypto');
const db = require('./db');
const { can } = require('./roles');
const { httpError } = require('./auth');
const wf = require('./workflow');
const pay = require('./payroll');

const id = (p) => `${p}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const STEP_FIELDS = {
  cutting: 'goodSheetsCut', printing: 'goodSheetsPrinted', punching: 'goodSheetsPunched',
};

function stepConfig() {
  return wf.getSetting('production_steps').steps;
}

function catalogFor(job) {
  const keys = [job.catalogId, job.catalogCode, job.paperName].filter(Boolean).map(s => String(s).toLowerCase());
  return db.list('catalogs').find(c => keys.some(k => k === String(c.id).toLowerCase() || k === String(c.code).toLowerCase() || k === String(c.name).toLowerCase()
    || k.startsWith(String(c.code).toLowerCase() + ' '))) || null;
}

// Sheets going into a step: what the previous step produced.
function stepInput(job, step) {
  const steps = wf.jobSteps(job);
  const i = steps.indexOf(step);
  if (i <= 0) return Number(job.issuedSheets || job.targetSheets) || 0;
  const prev = steps[i - 1];
  return Number(job[prev] && job[prev][STEP_FIELDS[prev]]) || Number(job.issuedSheets || job.targetSheets) || 0;
}

// ---------------------------------------------------------------------------
// Production board
// ---------------------------------------------------------------------------
function staffDirectory(ctx) {
  const showRates = can(ctx, 'production.costing');
  return db.list('users.team').filter(m => m.status !== 'Inactive').map(m => {
    const p = pay.staffProfile(m.id);
    return { id: m.id, name: m.name, role: p.role || m.roleLabel, department: p.department, ...(showRates ? { hourlyRate: pay.hourlyRate(m.id) } : {}) };
  });
}

function board(ctx) {
  const logs = db.list('production_logs');
  const showCost = can(ctx, 'production.costing');
  const allJobs = db.list('production');
  const { withPrintForm } = require('./jobs');
  const orderCache = {};
  const jobs = allJobs.map(raw => {
    const j = { ...withPrintForm(raw, allJobs) };
    j.image = wf.itemImage(null, { image: j.image });
    if (!j.image && j.orderId) {
      const o = orderCache[j.orderId] || (orderCache[j.orderId] = db.get('orders', j.orderId) || {});
      const it = (o.items || [])[j.itemIndex];
      if (it) j.image = wf.itemImage(o, it, (j.pcNo || 1) - 1);
    }
    const stage = wf.jobStage(j);
    const jl = logs.filter(l => l.jobId === j.jobId);
    return {
      ...j,
      stage,
      steps: wf.jobSteps(j),
      currentInput: stage === 'done' ? null : stepInput(j, stage),
      entries: jl.map(l => (showCost ? l : stripCost(l))),
    };
  });
  // approved orders with items that still need a job card
  const live = db.list('production').filter(j => j.status !== 'cancelled');
  const waiting = db.find('orders', o => ['approved', 'confirmed', 'in_production'].includes(o.status)).map(o => {
    const items = (o.items || []).map((it, idx) => ({ idx, it })).filter(({ idx, it }) => !it.dispatched && !live.some(j => j.orderId === o.id && (j.itemIndex === idx || j.itemIndex === undefined)));
    return items.length ? { orderId: o.id, customerOrderId: o.customerOrderId, partyName: o.customerCompany, items: items.map(x => x.it.name || x.it.itemCode || `Item ${x.idx + 1}`) } : null;
  }).filter(Boolean);
  return { jobs, stepConfig: stepConfig(), staff: staffDirectory(ctx), busy: require('./jobs').busyStaff(), waiting };
}

function stripCost(l) {
  const { labourCost, staff, ...rest } = l;
  return { ...rest, staff: (staff || []).map(s => ({ staffId: s.staffId, name: s.name })) };
}

// Record work on a job card step. Several entries per step are allowed (e.g.
// printing over two shifts); `complete: true` closes the step.
function recordEntry(ctx, body) {
  const { jobId, step } = body;
  return db.tx(() => {
    const job = db.get('production', jobId);
    if (!job) throw httpError(404, 'Job card not found');
    if (job.status === 'cancelled') throw httpError(409, 'This job card was cancelled');
    if (job.onHold) throw httpError(409, 'This job card is on hold');
    const stage = wf.jobStage(job);
    if (!wf.PROD_STEPS.includes(step)) throw httpError(400, 'Unknown step');
    if (stage === 'done') throw httpError(409, 'All production steps of this job are already complete');
    if (step !== stage) throw httpError(409, `This job is at ${stage}; finish that step first`);
    const order = db.get('orders', job.orderId);
    if (order && !['approved', 'confirmed', 'in_production', 'ready_dispatch'].includes(order.status)) {
      throw httpError(409, `Order is ${order.status}; production entries are not allowed`);
    }

    const cfg = stepConfig().find(s => s.key === step) || { minStaff: 1, label: step };
    const staffIds = [...new Set((body.staffIds || []).filter(Boolean))];
    if (staffIds.length < (Number(cfg.minStaff) || 1)) {
      if (!(body.overrideMinStaff && body.overrideReason && can(ctx, 'production.plan'))) {
        throw httpError(400, `${cfg.label} needs at least ${cfg.minStaff} people; ${staffIds.length} selected`);
      }
    }
    const start = new Date(body.startTime);
    const end = new Date(body.endTime);
    if (isNaN(start) || isNaN(end)) throw httpError(400, 'Start and end time are required');
    const hours = (end - start) / 3600000;
    // cutting may be a one-tap "mark cut" with no time recorded
    if (hours < 0 || (hours === 0 && !(body.quick && step === 'cutting'))) throw httpError(400, 'End time must be after start time');
    if (hours > 24) throw httpError(400, 'One entry cannot be longer than 24 hours; split it per shift');

    const goodQty = Number(body.goodQty);
    if (!Number.isFinite(goodQty) || goodQty < 0) throw httpError(400, 'Enter the number of good sheets');
    const prevEntries = db.find('production_logs', l => l.jobId === jobId && l.step === step);
    const goodSoFar = prevEntries.reduce((a, l) => a + l.goodQty, 0);
    const wasteSoFar = prevEntries.reduce((a, l) => a + l.wasteQty, 0);
    const input = stepInput(job, step);
    let wasteQty = body.wasteQty === '' || body.wasteQty === undefined || body.wasteQty === null ? null : Number(body.wasteQty);
    if (wasteQty !== null && (!Number.isFinite(wasteQty) || wasteQty < 0)) throw httpError(400, 'Waste must be 0 or more');
    if (wasteQty === null) wasteQty = body.complete ? Math.max(0, input - goodSoFar - goodQty - wasteSoFar) : 0;
    if (goodSoFar + goodQty + wasteSoFar + wasteQty > input && !body.allowExcess) {
      throw httpError(400, `Good + waste (${goodSoFar + goodQty + wasteSoFar + wasteQty}) is more than the ${input} sheets that came into ${cfg.label}`);
    }

    const staff = staffIds.map(sid => {
      const p = pay.staffProfile(sid);
      return { staffId: sid, name: p.name, hourlyRate: pay.hourlyRate(sid) };
    });
    const rateSum = staff.reduce((a, s) => a + s.hourlyRate, 0);
    const entry = {
      id: id('PLOG'),
      jobId, orderId: job.orderId, customerOrderId: job.customerOrderId || null, step,
      date: pay.localDate(start),
      startTime: start.toISOString(), endTime: end.toISOString(),
      hours: wf.round2(hours), staff, staffCount: staff.length, manHours: wf.round2(hours * staff.length),
      inputQty: input, goodQty, wasteQty,
      machine: body.machine || '', notes: body.notes || '',
      overrideReason: staffIds.length < (Number(cfg.minStaff) || 1) ? body.overrideReason : undefined,
      labourCost: wf.round2(hours * rateSum),
      complete: !!body.complete,
      enteredBy: ctx.name, enteredAt: new Date().toISOString(),
    };
    db.put('production_logs', entry, ctx.username);

    // Roll the entries up onto the job card (fields the older screens read).
    const all = [...prevEntries, entry];
    const goodTotal = all.reduce((a, l) => a + l.goodQty, 0);
    const wasteTotal = all.reduce((a, l) => a + l.wasteQty, 0);
    const stepObj = {
      ...(job[step] || {}),
      status: entry.complete ? 'completed' : 'in_progress',
      operatorName: [...new Set(all.flatMap(l => l.staff.map(s => s.name)))].join(', '),
      startTime: (job[step] && job[step].startTime) || all[0].startTime,
      completedTime: entry.complete ? entry.endTime : null,
      [STEP_FIELDS[step]]: goodTotal,
      wasteSheets: wasteTotal,
      hours: wf.round2(all.reduce((a, l) => a + l.hours, 0)),
      manHours: wf.round2(all.reduce((a, l) => a + l.manHours, 0)),
    };
    const next = { ...job, [step]: stepObj };
    if (entry.complete) {
      const cycle = (Array.isArray(job.cycleSteps) ? job.cycleSteps.map(s => (typeof s === 'string' ? s : s.key)) : wf.PROD_STEPS);
      const after = cycle[cycle.indexOf(step) + 1];
      next.currentStage = after || 'completed';
      if (after && next[after]) next[after] = { ...next[after], status: 'pending' };
      if (step === 'cutting') deductPaper(job, input, ctx);
    } else {
      next.currentStage = step;
    }
    db.put('production', next, ctx.username);
    wf.reconcileOrder(job.orderId);
    return { entry: can(ctx, 'production.costing') ? entry : stripCost(entry), job: next };
  });
}

function deductPaper(job, sheets, ctx) {
  const cat = catalogFor(job);
  if (!cat || !Number.isFinite(Number(cat.stockSheets))) return;
  db.put('catalogs', { ...cat, stockSheets: Math.max(0, Number(cat.stockSheets) - sheets) }, ctx.username);
}

function setJobMaterials(ctx, { jobId, materials }) {
  const job = db.get('production', jobId);
  if (!job) throw httpError(404, 'Job card not found');
  const clean = (materials || []).filter(m => m && m.name).map(m => ({
    name: String(m.name), qty: Number(m.qty) || 0, unit: m.unit || '', rate: Number(m.rate) || 0,
    amount: wf.round2((Number(m.qty) || 0) * (Number(m.rate) || 0)),
  }));
  return db.tx(() => db.put('production', { ...job, materials: clean }, ctx.username));
}

// ---------------------------------------------------------------------------
// Production costing register
// ---------------------------------------------------------------------------
function jobCost(job, logs) {
  const cat = catalogFor(job);
  const sheetRate = Number(job.sheetRate) || (cat ? Number(cat.sheetRate) || 0 : 0);
  const cutLogs = logs.filter(l => l.step === 'cutting');
  // a cancelled job card used paper only if it was already cut
  const sheets = cutLogs.length ? cutLogs[0].inputQty : job.status === 'cancelled' ? 0 : Number(job.issuedSheets || job.targetSheets) || 0;
  const paperCost = wf.round2(sheets * sheetRate);
  const materialCost = wf.round2((job.materials || []).reduce((a, m) => a + (Number(m.amount) || 0), 0));
  const byStep = {};
  for (const s of wf.PROD_STEPS) {
    const ls = logs.filter(l => l.step === s);
    byStep[s] = {
      entries: ls.length,
      hours: wf.round2(ls.reduce((a, l) => a + l.hours, 0)),
      manHours: wf.round2(ls.reduce((a, l) => a + l.manHours, 0)),
      staff: [...new Set(ls.flatMap(l => l.staff.map(x => x.name)))],
      good: ls.reduce((a, l) => a + l.goodQty, 0),
      waste: ls.reduce((a, l) => a + l.wasteQty, 0),
      cost: wf.round2(ls.reduce((a, l) => a + l.labourCost, 0)),
    };
  }
  const labourCost = wf.round2(Object.values(byStep).reduce((a, s) => a + s.cost, 0));
  const totalCost = wf.round2(paperCost + materialCost + labourCost);
  const qty = Number(job.orderQty) || 0;
  return {
    jobId: job.jobId, orderId: job.orderId, customerOrderId: job.customerOrderId, partyName: job.partyName || job.customerCompany,
    itemName: job.itemName, cardTitle: job.cardTitle, paperName: job.paperName, date: job.date, stage: wf.jobStage(job),
    orderQty: qty, sheets, sheetRate, paperCost, materials: job.materials || [], materialCost,
    steps: byStep, labourCost, totalCost,
    manHours: wf.round2(Object.values(byStep).reduce((a, s) => a + s.manHours, 0)),
    costPerPiece: qty ? Math.round(totalCost / qty * 10000) / 10000 : 0,
  };
}

function productionCosting() {
  const logs = db.list('production_logs');
  return db.list('production').map(j => jobCost(j, logs.filter(l => l.jobId === j.jobId)));
}

// ---------------------------------------------------------------------------
// Handwork
// ---------------------------------------------------------------------------
function handworkBoard(ctx) {
  const logs = db.list('handwork_logs');
  const showCost = can(ctx, 'handwork.costing');
  const karigars = db.list('users.team').filter(m => {
    const r = `${m.role} ${m.roleLabel} ${m.department}`.toLowerCase();
    return /labour|karigar|handwork|artisan|dori/.test(r);
  }).map(m => ({ id: m.id, name: m.name }));
  return {
    batches: db.list('handwork').map(b => {
      const bl = logs.filter(l => l.batchId === b.id);
      const out = { ...b, entries: bl };
      if (!showCost) {
        delete out.labourCost;
        out.entries = bl.map(({ amount, rate, ...r }) => r);
      }
      return out;
    }),
    karigars,
    allStaff: db.list('users.team').map(m => ({ id: m.id, name: m.name })),
  };
}

function recordHandwork(ctx, body) {
  return db.tx(() => {
    const batch = db.get('handwork', body.batchId);
    if (!batch) throw httpError(404, 'Handwork batch not found');
    if (batch.status === 'completed') throw httpError(409, 'This batch is already complete');
    const pieces = Number(body.pieces);
    if (!Number.isInteger(pieces) || pieces <= 0) throw httpError(400, 'Enter the number of finished pieces');
    const karigar = db.get('users.team', body.karigarId);
    if (!karigar) throw httpError(400, 'Choose the karigar who did the work');
    if (batch.karigarId && batch.karigarId !== karigar.id) throw httpError(400, `This item is assigned to ${batch.karigarName}`);
    let rate = Number(batch.labourRatePerPiece) || 0;
    if (body.rate !== undefined && body.rate !== '' && Number(body.rate) !== rate) {
      if (!can(ctx, 'handwork.costing')) throw httpError(403, 'Only costing roles can change the piece rate');
      rate = Number(body.rate);
    }
    const date = body.date || pay.localDate();
    const log = {
      id: id('HLOG'), batchId: batch.id, orderId: batch.orderId, customerOrderId: batch.customerOrderId,
      karigarId: karigar.id, karigarName: karigar.name, date, pieces, rate,
      amount: wf.round2(pieces * rate), notes: body.notes || '', enteredBy: ctx.name, enteredAt: new Date().toISOString(),
    };
    db.put('handwork_logs', log, ctx.username);
    // mirror into the piece-rate ledger used by payroll
    db.put('payroll.pieceRateLedger', {
      id: log.id, date, jobId: batch.id, orderId: batch.orderId, staffId: karigar.id, name: karigar.name,
      piecesCompleted: pieces, ratePerTag: rate, earnedAmount: log.amount, status: 'Earned', source: 'handwork',
    }, ctx.username);
    const completedQty = (Number(batch.completedQty) || 0) + pieces;
    const done = !!body.complete || completedQty >= batch.requiredQty;
    const limit = Number(batch.limitQty) || batch.requiredQty;
    const next = {
      ...batch, completedQty,
      karigarId: batch.karigarId || karigar.id, karigarName: batch.karigarName || karigar.name,
      labourCost: wf.round2((Number(batch.labourCost) || 0) + log.amount),
      status: done ? 'completed' : 'in_progress',
      startedAt: batch.startedAt || log.enteredAt,
      completedAt: done ? log.enteredAt : null,
      shortBy: done && completedQty < batch.requiredQty ? batch.requiredQty - completedQty : 0,
      overLimit: completedQty > limit,
    };
    db.put('handwork', next, ctx.username);
    if (done) markItemMade(next, ctx);
    wf.reconcileOrder(batch.orderId);
    return { log, batch: next };
  });
}

function completeHandwork(ctx, { batchId, note }) {
  return db.tx(() => {
    const batch = db.get('handwork', batchId);
    if (!batch) throw httpError(404, 'Handwork batch not found');
    const next = { ...batch, status: 'completed', completedAt: new Date().toISOString(), closeNote: note || '',
      shortBy: Math.max(0, batch.requiredQty - (batch.completedQty || 0)) };
    db.put('handwork', next, ctx.username);
    markItemMade(next, ctx);
    wf.reconcileOrder(batch.orderId);
    return next;
  });
}

// Tags made become the item's produced quantity (used for billing).
function markItemMade(batch, ctx) {
  const order = db.get('orders', batch.orderId);
  if (!order || !order.items || !order.items[batch.itemIndex]) return;
  const limit = Number(batch.limitQty) || wf.tagLimitFor(order.items[batch.itemIndex]);
  const made = Number(batch.completedQty) || 0;
  const items = order.items.map((it, i) => (i === batch.itemIndex
    ? { ...it, producedQuantity: made, productionLimit: limit, producedOverLimit: made > limit }
    : it));
  db.put('orders', { ...order, items }, ctx.username);
}

function setHandworkMaterials(ctx, { batchId, materials }) {
  const batch = db.get('handwork', batchId);
  if (!batch) throw httpError(404, 'Handwork batch not found');
  const clean = (materials || []).filter(m => m && m.name).map(m => ({
    name: String(m.name), qty: Number(m.qty) || 0, unit: m.unit || '', rate: Number(m.rate) || 0,
    amount: wf.round2((Number(m.qty) || 0) * (Number(m.rate) || 0)),
  }));
  return db.tx(() => db.put('handwork', { ...batch, materials: clean }, ctx.username));
}

function handworkCosting() {
  const logs = db.list('handwork_logs');
  return db.list('handwork').map(b => {
    const bl = logs.filter(l => l.batchId === b.id);
    const labour = wf.round2(bl.reduce((a, l) => a + l.amount, 0));
    const material = wf.round2((b.materials || []).reduce((a, m) => a + (Number(m.amount) || 0), 0));
    const order = db.get('orders', b.orderId);
    const item = order && order.items ? order.items[b.itemIndex] || {} : {};
    const chargedPerPiece = (Number(item.doriRate) || 0) + (Number(item.plasticRate) || 0);
    const charged = wf.round2(chargedPerPiece * (b.completedQty || 0));
    const total = wf.round2(labour + material);
    return {
      id: b.id, orderId: b.orderId, customerOrderId: b.customerOrderId, customerCompany: b.customerCompany,
      itemName: b.itemName, dori: b.dori, plastic: b.plastic, status: b.status,
      requiredQty: b.requiredQty, completedQty: b.completedQty || 0,
      karigars: [...new Set(bl.map(l => l.karigarName))],
      labourCost: labour, materials: b.materials || [], materialCost: material, totalCost: total,
      costPerPiece: b.completedQty ? Math.round(total / b.completedQty * 10000) / 10000 : 0,
      chargedToCustomer: charged, margin: wf.round2(charged - total),
    };
  });
}

// ---------------------------------------------------------------------------
// Dispatch queue
// ---------------------------------------------------------------------------
function dispatchQueue() {
  const readyItems = require('./jobs').readyItems();
  const ids = [...new Set(readyItems.map(r => r.orderId))];
  return {
    ready: ids.map(id => db.get('orders', id)).filter(Boolean),
    readyItems,
    recent: db.list('dispatches').slice(0, 50),
  };
}

module.exports = {
  board, recordEntry, setJobMaterials, productionCosting, jobCost,
  handworkBoard, recordHandwork, completeHandwork, setHandworkMaterials, handworkCosting,
  dispatchQueue, stepInput, catalogFor,
};
