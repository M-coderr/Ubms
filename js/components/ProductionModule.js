// Production Module — job card creation, shop-floor queues, handwork & dispatch.
//
// Flow (per job card = one order item, with one or more pcs):
//   Each pc:   Cutting (mark cut) -> Printing (start/end + sheets) -> Punching (start/end + sheets)
//   Item:      Manager assigns karigar (once ALL pcs are punched) -> Karigar enters tags made -> Dispatch
//
// Exposes on window.uBMS:
//   ProductionModule  — role-aware screen (manager board or operator queue)
//   CreateJobModal    — job card creation for one or more approved orders
//   OperatorApp       — full-screen, phone-first shell for shop-floor roles
//   prod              — shared helpers (wastage, stages, job numbers)
window.uBMS = window.uBMS || {};

(function () {
  const OPERATOR_ROLES = ['cutting', 'printing', 'punching', 'helper', 'labourer'];
  const ROLE_LABEL = {
    cutting: 'Paper Cutting',
    printing: 'Printing',
    punching: 'Die Punching',
    helper: 'Helper',
    labourer: 'Handwork Karigar'
  };

  // ---------- Pure helpers ----------

  // 200 extra tags per full 5,000, minimum 200. (3,000 -> 200, 7,500 -> 200, 10,000 -> 400)
  const wastageFor = (qty) => Math.max(1, Math.floor((Number(qty) || 0) / 5000)) * 200;

  const nextJobSeq = (production) =>
    (production || []).reduce((m, j) => Math.max(m, Number(j.seq) || 0), 0) + 1;

  const jobNo = (seq) => `JO-${String(seq).padStart(4, '0')}`;

  const pcStage = (pc) => {
    if (pc.cutting?.status !== 'done') return 'cutting';
    if (pc.printing?.status !== 'done') return 'printing';
    if (pc.punching?.status !== 'done') return 'punching';
    return 'packed';
  };

  const jobStage = (job) => {
    if (job.status === 'cancelled') return 'cancelled';
    if (job.dispatch?.status === 'done') return 'completed';
    if ((job.pcs || []).some(pc => pcStage(pc) !== 'packed')) return 'floor';
    if (!job.handwork?.karigarId) return 'assign';
    if (job.handwork?.status !== 'done') return 'handwork';
    return 'dispatch';
  };

  const STAGE_LABEL = {
    floor: 'On floor',
    assign: 'Assign karigar',
    handwork: 'Handwork',
    dispatch: 'Ready to dispatch',
    completed: 'Dispatched',
    cancelled: 'Cancelled'
  };

  const tagLimit = (job) => (Number(job.orderQty) || 0) + (Number(job.wastage) || 0);

  const minutesBetween = (a, b) => Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000));

  const fmtMin = (m) => {
    const n = Math.max(0, Math.round(Number(m) || 0));
    const h = Math.floor(n / 60);
    return h > 0 ? `${h}h ${n % 60}m` : `${n}m`;
  };

  const fmtTime = (iso) => iso
    ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '—';

  const fmtDate = (iso) => iso
    ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : '—';

  const ageText = (iso) => {
    if (!iso) return '';
    const h = Math.floor((Date.now() - new Date(iso)) / 3600000);
    if (h < 1) return 'just now';
    if (h < 24) return `${h}h`;
    return `${Math.floor(h / 24)}d`;
  };

  // Time spent on printing & punching, including helper man-minutes (for job costing).
  const jobTime = (job) => {
    let machine = 0, man = 0;
    (job.pcs || []).forEach(pc => {
      ['printing', 'punching'].forEach(k => {
        const s = pc[k];
        if (s?.status === 'done' && s.minutes != null) {
          machine += s.minutes;
          man += s.minutes * (1 + (s.helpers || []).length);
        }
      });
    });
    return { machine, man };
  };

  const fastenerRate = (name, explicit, customRate, regularRate) => {
    if (typeof explicit === 'number') return explicit;
    const n = (name || '').toLowerCase();
    if (!n || n === 'none') return 0;
    return n.includes('custom') ? customRate : regularRate;
  };

  const sortQueue = (a, b) => {
    const pa = a.job.priority === 'urgent' ? 0 : 1;
    const pb = b.job.priority === 'urgent' ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return new Date(a.job.createdAt) - new Date(b.job.createdAt);
  };

  const asArray = (v) => Array.isArray(v) ? v : (Array.isArray(v?.value) ? v.value : []);

  const paperLabel = (cat, fallback) => cat
    ? `${cat.code} · ${cat.name}${cat.gsm ? ` ${cat.gsm}gsm` : ''}`
    : (fallback || 'Paper not set');

  const pcsFromItem = (item, catalogs) => {
    const cards = item.isMultiCard && item.cards && item.cards.length > 0
      ? item.cards
      : [{ title: '1 Pc', catalogId: item.catalogId, catalogCode: item.catalogCode, dimension: item.dimension }];
    return cards.map((c, i) => {
      const cat = catalogs.find(x => x.id === c.catalogId) || catalogs.find(x => x.code === c.catalogCode);
      return {
        no: i + 1,
        title: c.title || `Pc ${i + 1}`,
        catalogId: cat?.id || c.catalogId || null,
        paper: paperLabel(cat, c.catalogCode || item.material),
        size: c.dimension || item.dimension || ''
      };
    });
  };

  const addHistory = (job, by, text) => ({
    ...job,
    history: [...(job.history || []), { at: new Date().toISOString(), by, text }]
  });

  const nowLabel = () => new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

  window.uBMS.prod = { wastageFor, jobStage, pcStage, jobNo, tagLimit, jobTime, OPERATOR_ROLES };

  // Re-render every `ms` so running timers stay fresh.
  const useNow = (ms = 30000) => {
    const [now, setNow] = React.useState(Date.now());
    React.useEffect(() => {
      const t = setInterval(() => setNow(Date.now()), ms);
      return () => clearInterval(t);
    }, [ms]);
    return now;
  };

  // ---------- Small UI pieces ----------

  const Pill = ({ tone = 'slate', children }) => {
    const tones = {
      slate: 'bg-slate-100 text-slate-700 border-slate-200',
      red: 'bg-rose-50 text-rose-700 border-rose-200',
      amber: 'bg-amber-50 text-amber-800 border-amber-200',
      green: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      blue: 'bg-sky-50 text-sky-700 border-sky-200',
      dark: 'bg-slate-900 text-white border-slate-900'
    };
    return (
      <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-semibold whitespace-nowrap ${tones[tone]}`}>
        {children}
      </span>
    );
  };

  const Btn = ({ kind = 'dark', className = '', ...rest }) => {
    const kinds = {
      dark: 'bg-slate-900 hover:bg-slate-800 text-white',
      light: 'bg-white hover:bg-slate-50 text-slate-800 border border-slate-300',
      green: 'bg-emerald-600 hover:bg-emerald-700 text-white',
      red: 'bg-white hover:bg-rose-50 text-rose-700 border border-rose-200'
    };
    return (
      <button
        type="button"
        className={`rounded-xl font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${kinds[kind]} ${className}`}
        {...rest}
      />
    );
  };

  const inputCls = 'w-full bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-400';

  const PcChip = ({ pc }) => {
    const st = pcStage(pc);
    const running = (st === 'printing' && pc.printing?.status === 'running') || (st === 'punching' && pc.punching?.status === 'running');
    const text = {
      cutting: 'to cut',
      printing: running ? 'printing' : 'to print',
      punching: running ? 'punching' : 'to punch',
      packed: 'packed'
    }[st];
    const tone = st === 'packed' ? 'green' : running ? 'blue' : 'slate';
    return <Pill tone={tone}>P{pc.no} {text}</Pill>;
  };

  // ---------- Job ticket print ----------

  const printJobTicket = (job) => {
    const w = window.open('', '_blank', 'width=800,height=900');
    if (!w) return alert('Allow pop-ups to print the job ticket.');
    const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const rows = (job.pcs || []).map(pc => `
      <tr><td>P${pc.no}</td><td>${esc(pc.title)}</td><td>${esc(pc.paper)}</td><td>${esc(pc.size)}</td>
      <td>${pc.ups}</td><td>${pc.colours}</td><td><b>${pc.sheets}</b></td></tr>`).join('');
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(job.id)}</title>
      <style>body{font-family:Arial,sans-serif;padding:24px;color:#111}h1{margin:0;font-size:26px}
      table{width:100%;border-collapse:collapse;margin-top:12px;font-size:13px}td,th{border:1px solid #999;padding:6px;text-align:left}
      .grid{display:grid;grid-template-columns:1fr 1fr;gap:4px 24px;margin-top:12px;font-size:14px}.muted{color:#555}
      .urgent{border:2px solid #b91c1c;color:#b91c1c;padding:2px 8px;font-weight:bold}</style></head><body>
      <div style="display:flex;justify-content:space-between;align-items:center">
        <h1>${esc(job.id)}</h1>${job.priority === 'urgent' ? '<span class="urgent">URGENT</span>' : ''}</div>
      <div class="grid">
        <div><span class="muted">Date:</span> ${esc(fmtDate(job.createdAt))}</div>
        <div><span class="muted">Order:</span> ${esc(job.customerOrderId)}</div>
        <div><span class="muted">Party:</span> <b>${esc(job.partyName)}</b></div>
        <div><span class="muted">Item:</span> <b>${esc(job.itemName)}</b> ${esc(job.brandName || '')}</div>
        <div><span class="muted">Order qty:</span> ${Number(job.orderQty).toLocaleString('en-IN')} tags</div>
        <div><span class="muted">Wastage:</span> +${Number(job.wastage).toLocaleString('en-IN')} per pc</div>
        <div><span class="muted">Dori:</span> ${esc(job.dori || 'None')}</div>
        <div><span class="muted">Plastic:</span> ${esc(job.plastic || 'None')}</div>
      </div>
      <table><thead><tr><th>Pc</th><th>Part</th><th>Paper</th><th>Size</th><th>Ups</th><th>Colours</th><th>Sheets</th></tr></thead>
      <tbody>${rows}</tbody></table>
      ${job.note ? `<p><b>Note:</b> ${esc(job.note)}</p>` : ''}
      <table><tr><th>Stage</th><th>Operator</th><th>Sheets / Tags</th><th>Sign</th></tr>
      <tr><td>Cutting</td><td></td><td></td><td></td></tr><tr><td>Printing</td><td></td><td></td><td></td></tr>
      <tr><td>Punching</td><td></td><td></td><td></td></tr><tr><td>Handwork</td><td></td><td></td><td></td></tr></table>
      <script>window.onload=function(){window.print()}<\/script></body></html>`);
    w.document.close();
  };

  // ---------- Actions (shared by manager & operator screens) ----------

  function makeProductionActions(props) {
    const {
      production = [], orders = [], catalogs = [], inventory = [], payroll = {}, currentMember,
      onUpdateProduction, onUpdateOrder, onUpdateCatalogs, onUpdateInventory, onUpdatePayroll
    } = props;
    const me = { id: currentMember?.id, name: currentMember?.name || 'Unknown' };

    const patchJob = (jobId, fn) => {
      onUpdateProduction(production.map(j => j.id === jobId ? fn(j) : j));
    };

    const patchPc = (jobId, pcNo, fn, historyText) => {
      patchJob(jobId, j => {
        const next = { ...j, pcs: j.pcs.map(pc => pc.no === pcNo ? fn(pc) : pc) };
        return historyText ? addHistory(next, me.name, historyText) : next;
      });
    };

    const markCut = (job, pc) => {
      patchPc(job.id, pc.no, p => ({
        ...p,
        cutting: { status: 'done', byId: me.id, byName: me.name, at: new Date().toISOString() }
      }), `P${pc.no} cut (${pc.sheets} sheets)`);

      // Issued sheets leave paper stock when they are cut.
      if (pc.catalogId && onUpdateCatalogs) {
        onUpdateCatalogs(catalogs.map(c => c.id === pc.catalogId
          ? { ...c, stockSheets: Math.max(0, (Number(c.stockSheets) || 0) - (Number(pc.sheets) || 0)) }
          : c));
      }
    };

    const startStage = (job, pc, stageKey, helpers) => {
      patchPc(job.id, pc.no, p => ({
        ...p,
        [stageKey]: {
          status: 'running',
          operatorId: me.id,
          operatorName: me.name,
          helpers: helpers || [],
          startedAt: new Date().toISOString()
        }
      }), `P${pc.no} ${stageKey} started by ${me.name}${helpers?.length ? ` with ${helpers.map(h => h.name).join(', ')}` : ''}`);
    };

    const endStage = (job, pc, stageKey, sheets) => {
      const endedAt = new Date().toISOString();
      patchPc(job.id, pc.no, p => ({
        ...p,
        [stageKey]: {
          ...p[stageKey],
          status: 'done',
          endedAt,
          minutes: minutesBetween(p[stageKey].startedAt, endedAt),
          sheets: Number(sheets)
        }
      }), `P${pc.no} ${stageKey} done: ${sheets} sheets`);
    };

    const assignKarigar = (job, karigar, rate) => {
      patchJob(job.id, j => addHistory({
        ...j,
        handwork: {
          status: 'assigned',
          karigarId: karigar.id,
          karigarName: karigar.name,
          rate: Number(rate) || 0,
          assignedAt: new Date().toISOString(),
          assignedBy: me.name
        }
      }, me.name, `Handwork assigned to ${karigar.name} @ ₹${Number(rate).toFixed(2)}/tag`));
    };

    const completeHandwork = (job, tagsMade) => {
      const tags = Number(tagsMade);
      const limit = tagLimit(job);
      const overLimit = tags > limit;
      const payout = Math.round(tags * (Number(job.handwork?.rate) || 0) * 100) / 100;
      const at = new Date().toISOString();

      // 1. Job
      patchJob(job.id, j => addHistory({
        ...j,
        handwork: { ...j.handwork, status: 'done', tagsMade: tags, payout, completedAt: at, overLimit }
      }, me.name, `${tags} tags made${overLimit ? ` (above limit ${limit})` : ''}`));

      // 2. Order item: produced qty drives billing
      const order = orders.find(o => o.id === job.orderId);
      if (order) {
        const items = (order.items || []).map((it, idx) => idx === job.itemIndex ? {
          ...it,
          producedQuantity: tags,
          productionLimit: limit,
          producedOverLimit: overLimit,
          readyToDispatch: true,
          jobId: job.id
        } : it);
        const allReady = items.every(it => it.readyToDispatch || it.dispatched);
        onUpdateOrder({
          ...order,
          items,
          status: allReady && order.status === 'in_production' ? 'ready_dispatch' : order.status,
          timeline: [...(order.timeline || []), {
            stage: 'handwork',
            title: `${job.itemName}: handwork done`,
            description: `${tags} tags made by ${job.handwork?.karigarName}${overLimit ? ` — above limit of ${limit}` : ''}.`,
            timestamp: nowLabel(),
            author: me.name
          }]
        });
      }

      // 3. Karigar piece-rate payout
      if (onUpdatePayroll && job.handwork?.karigarId) {
        const workerId = job.handwork.karigarId;
        const summary = payroll.staffSummary || [];
        const exists = summary.some(s => s.staffId === workerId);
        const updatedSummary = exists
          ? summary.map(s => s.staffId === workerId ? { ...s, netPayable: (s.netPayable || 0) + payout } : s)
          : [...summary, {
            staffId: workerId,
            name: job.handwork.karigarName,
            role: 'Handwork Karigar',
            department: 'Handwork Assembly',
            monthlySalary: 0,
            workingDays: 26,
            presentDays: 26,
            netPayable: payout,
            status: 'Processing'
          }];
        onUpdatePayroll({
          ...payroll,
          staffSummary: updatedSummary,
          pieceRateLedger: [{
            date: at.split('T')[0],
            jobId: job.id,
            orderId: job.orderId,
            staffId: workerId,
            name: job.handwork.karigarName,
            piecesCompleted: tags,
            ratePerTag: job.handwork.rate,
            earnedAmount: payout,
            status: 'Earned'
          }, ...(payroll.pieceRateLedger || [])]
        });
      }

      // 4. Dori / plastic stock — only what this item actually uses, one stock line each
      const inv = asArray(inventory);
      if (onUpdateInventory && inv.length > 0) {
        const uses = (name) => name && name.toLowerCase() !== 'none';
        const doriLine = uses(job.dori) ? inv.find(i => i.category === 'dori') : null;
        const plasticLine = uses(job.plastic) ? inv.find(i => i.category === 'plastic') : null;
        if (doriLine || plasticLine) {
          onUpdateInventory(inv.map(i => (i === doriLine || i === plasticLine) ? {
            ...i,
            currentStock: Math.max(0, (i.currentStock || 0) - tags),
            lastDeductedDate: at.split('T')[0],
            lastDeductedJob: job.id
          } : i));
        }
      }
    };

    const dispatchJob = (job, carrier, tracking) => {
      const at = new Date().toISOString();
      const updatedProd = production.map(j => j.id === job.id ? addHistory({
        ...j,
        status: 'completed',
        dispatch: { status: 'done', carrier, tracking, at, by: me.name }
      }, me.name, `Dispatched via ${carrier}${tracking ? ` (${tracking})` : ''}`) : j);
      onUpdateProduction(updatedProd);

      const order = orders.find(o => o.id === job.orderId);
      if (order) {
        const items = (order.items || []).map((it, idx) => idx === job.itemIndex
          ? { ...it, dispatched: true, dispatchedAt: at }
          : it);
        const allDispatched = items.every(it => it.dispatched);
        onUpdateOrder({
          ...order,
          items,
          status: allDispatched ? 'shipped' : order.status,
          tracking: {
            carrier,
            trackingNumber: tracking || '—',
            status: allDispatched ? 'Dispatched from Factory' : 'Partially dispatched',
            lastUpdate: nowLabel()
          },
          timeline: [...(order.timeline || []), {
            stage: allDispatched ? 'shipped' : 'partial_dispatch',
            title: `${job.itemName} dispatched`,
            description: `Via ${carrier}${tracking ? ` (${tracking})` : ''}.${allDispatched ? ' All items dispatched.' : ''}`,
            timestamp: nowLabel(),
            author: me.name
          }]
        });
      }
    };

    const setHold = (job, onHold) => {
      patchJob(job.id, j => addHistory({ ...j, onHold }, me.name, onHold ? 'Put on hold' : 'Resumed'));
    };

    const cancelJob = (job, reason) => {
      patchJob(job.id, j => addHistory({ ...j, status: 'cancelled', cancelReason: reason }, me.name, `Cancelled: ${reason}`));
    };

    return { markCut, startStage, endStage, assignKarigar, completeHandwork, dispatchJob, setHold, cancelJob };
  }

  // ---------- Create Job Modal ----------

  function CreateJobModal({ orders: modalOrders, production = [], catalogs = [], currentMember, onCancel, onCreate }) {
    // Items of these orders that don't already have a live job card
    const rows = React.useMemo(() => {
      const list = [];
      modalOrders.forEach(order => {
        (order.items || []).forEach((item, idx) => {
          const existing = production.find(j => j.orderId === order.id && j.itemIndex === idx && j.status !== 'cancelled');
          list.push({ key: `${order.id}_${idx}`, order, item, idx, existing, pcs: pcsFromItem(item, catalogs) });
        });
      });
      return list;
    }, [modalOrders, production, catalogs]);

    const [draft, setDraft] = React.useState(() => {
      const d = {};
      rows.forEach(r => {
        if (r.existing) return;
        const qty = Number(r.item.quantity) || 0;
        const prodQty = qty + wastageFor(qty);
        // Repeat order: reuse ups/colours from the last job of the same item code
        const last = production.find(j => r.item.itemCode && j.itemCode === r.item.itemCode && j.status !== 'cancelled');
        d[r.key] = {
          include: true,
          priority: r.order.priority === 'urgent' ? 'urgent' : 'normal',
          note: '',
          pcs: r.pcs.map((pc, i) => {
            const lp = last?.pcs?.[i];
            const ups = lp?.ups ? String(lp.ups) : '';
            return {
              ups,
              colours: lp?.colours ? String(lp.colours) : '',
              sheets: ups ? String(Math.ceil(prodQty / Number(ups))) : '',
              sheetsEdited: false
            };
          })
        };
      });
      return d;
    });

    const setPcField = (key, i, field, value) => {
      setDraft(prev => {
        const r = rows.find(x => x.key === key);
        const qty = Number(r.item.quantity) || 0;
        const prodQty = qty + wastageFor(qty);
        const pcs = prev[key].pcs.map((p, idx) => {
          if (idx !== i) return p;
          const next = { ...p, [field]: value };
          if (field === 'sheets') next.sheetsEdited = true;
          if (field === 'ups' && !p.sheetsEdited) {
            next.sheets = Number(value) > 0 ? String(Math.ceil(prodQty / Number(value))) : '';
          }
          return next;
        });
        return { ...prev, [key]: { ...prev[key], pcs } };
      });
    };

    const setItemField = (key, field, value) =>
      setDraft(prev => ({ ...prev, [key]: { ...prev[key], [field]: value } }));

    const selected = rows.filter(r => !r.existing && draft[r.key]?.include);
    const firstSeq = nextJobSeq(production);
    const previewNo = (key) => {
      const pos = selected.findIndex(r => r.key === key);
      return pos === -1 ? null : jobNo(firstSeq + pos);
    };

    const missing = selected.some(r => draft[r.key].pcs.some(p => !(Number(p.ups) > 0) || !(Number(p.colours) > 0) || !(Number(p.sheets) > 0)));

    // Paper needed per catalog across the whole batch vs. stock
    const paperNeed = {};
    selected.forEach(r => r.pcs.forEach((pc, i) => {
      if (pc.catalogId) paperNeed[pc.catalogId] = (paperNeed[pc.catalogId] || 0) + (Number(draft[r.key].pcs[i].sheets) || 0);
    }));
    const shortCats = Object.keys(paperNeed).filter(id => {
      const c = catalogs.find(x => x.id === id);
      return c && c.stockSheets != null && paperNeed[id] > Number(c.stockSheets);
    });

    const handleCreate = () => {
      if (selected.length === 0) return;
      if (missing) return alert('Enter ups, colours and sheets for every pc.');
      if (shortCats.length > 0) {
        const names = shortCats.map(id => {
          const c = catalogs.find(x => x.id === id);
          return `${c.code}: need ${paperNeed[id]}, stock ${c.stockSheets}`;
        }).join('\n');
        if (!confirm(`Not enough paper in stock:\n${names}\n\nCreate job cards anyway?`)) return;
      }
      const createdAt = new Date().toISOString();
      const jobs = selected.map((r, pos) => {
        const d = draft[r.key];
        const qty = Number(r.item.quantity) || 0;
        const seq = firstSeq + pos;
        const doriRate = fastenerRate(r.item.dori, r.item.doriRate, 0.40, 0.20);
        const plasticRate = fastenerRate(r.item.plastic, r.item.plasticRate, 0.15, 0.10);
        return {
          id: jobNo(seq),
          seq,
          status: 'active',
          onHold: false,
          createdAt,
          createdBy: currentMember?.name,
          orderId: r.order.id,
          customerOrderId: r.order.customerOrderId || r.order.id,
          customerId: r.order.customerId,
          partyName: r.order.customerCompany || r.order.customerName,
          itemIndex: r.idx,
          itemId: r.item.id,
          itemCode: r.item.itemCode,
          itemName: r.item.name || r.item.itemCode || `Item ${r.idx + 1}`,
          brandName: r.item.brandName,
          image: r.item.image || null,
          size: r.item.dimension || '',
          orderQty: qty,
          wastage: wastageFor(qty),
          dori: r.item.dori || 'None',
          plastic: r.item.plastic || 'None',
          defaultRate: Math.round((doriRate + plasticRate) * 100) / 100,
          priority: d.priority,
          note: d.note.trim(),
          pcs: r.pcs.map((pc, i) => ({
            ...pc,
            ups: Number(d.pcs[i].ups),
            colours: Number(d.pcs[i].colours),
            sheets: Number(d.pcs[i].sheets),
            cutting: { status: 'pending' },
            printing: { status: 'pending' },
            punching: { status: 'pending' }
          })),
          handwork: { status: 'waiting' },
          dispatch: { status: 'waiting' },
          history: [{ at: createdAt, by: currentMember?.name, text: 'Job card created' }]
        };
      });
      onCreate(jobs);
    };

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-900/60">
        <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-xl">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
            <div>
              <h3 className="font-bold text-slate-900 text-base">Create job cards</h3>
              <p className="text-[11px] text-slate-500">One job card per item. Enter ups and colours for each pc.</p>
            </div>
            <button type="button" onClick={onCancel} className="text-slate-400 hover:text-slate-700 text-xl leading-none px-2">&times;</button>
          </div>

          <div className="overflow-y-auto px-5 py-4 space-y-4 flex-1">
            {modalOrders.map(order => (
              <div key={order.id} className="space-y-2">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-bold text-slate-900">{order.customerCompany || order.customerName}</span>
                  <Pill>Order {order.customerOrderId || order.id}</Pill>
                  {order.expectedDelivery && <span className="text-slate-500">Due {fmtDate(order.expectedDelivery)}</span>}
                </div>

                {rows.filter(r => r.order.id === order.id).map(r => {
                  const qty = Number(r.item.quantity) || 0;
                  const w = wastageFor(qty);
                  if (r.existing) {
                    return (
                      <div key={r.key} className="border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-500 flex justify-between">
                        <span>{r.item.name || r.item.itemCode}</span>
                        <span>Already on job card <b className="text-slate-700">{r.existing.id}</b></span>
                      </div>
                    );
                  }
                  const d = draft[r.key];
                  return (
                    <div key={r.key} className={`border rounded-xl p-3 space-y-2.5 ${d.include ? 'border-slate-300' : 'border-slate-200 opacity-60'}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-xs cursor-pointer">
                          <input type="checkbox" checked={d.include} onChange={e => setItemField(r.key, 'include', e.target.checked)} />
                          {previewNo(r.key) && <Pill tone="dark">{previewNo(r.key)}</Pill>}
                          <span className="font-bold text-slate-900">{r.item.name || r.item.itemCode}</span>
                          {r.item.dimension && <span className="text-slate-500">{r.item.dimension}</span>}
                        </label>
                        <span className="text-[11px] text-slate-600 font-mono">
                          {qty.toLocaleString('en-IN')} + {w} = <b>{(qty + w).toLocaleString('en-IN')}</b> tags / pc
                        </span>
                      </div>

                      {d.include && (
                        <>
                          <div className="space-y-1.5">
                            <div className="hidden sm:grid grid-cols-12 gap-2 text-[10px] font-semibold text-slate-500 uppercase px-1">
                              <span className="col-span-5">Pc / paper</span>
                              <span className="col-span-2">Ups</span>
                              <span className="col-span-2">Colours</span>
                              <span className="col-span-3">Sheets</span>
                            </div>
                            {r.pcs.map((pc, i) => {
                              const p = d.pcs[i];
                              const cat = catalogs.find(c => c.id === pc.catalogId);
                              const short = cat && cat.stockSheets != null && Number(p.sheets) > Number(cat.stockSheets);
                              return (
                                <div key={i} className="grid grid-cols-6 sm:grid-cols-12 gap-2 items-center bg-slate-50 rounded-lg p-2">
                                  <div className="col-span-6 sm:col-span-5 text-xs min-w-0">
                                    <div className="font-semibold text-slate-900 truncate">P{pc.no} · {pc.title}</div>
                                    <div className="text-[10px] text-slate-500 truncate">{pc.paper}{pc.size ? ` · ${pc.size}` : ''}</div>
                                  </div>
                                  <input type="number" min="1" placeholder="Ups" value={p.ups}
                                    onChange={e => setPcField(r.key, i, 'ups', e.target.value)}
                                    className={`${inputCls} col-span-2 font-mono`} />
                                  <select value={p.colours} onChange={e => setPcField(r.key, i, 'colours', e.target.value)}
                                    className={`${inputCls} col-span-2`}>
                                    <option value="">Colours</option>
                                    {[1, 2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n}</option>)}
                                  </select>
                                  <div className="col-span-2 sm:col-span-3">
                                    <input type="number" min="1" placeholder="Sheets" value={p.sheets}
                                      onChange={e => setPcField(r.key, i, 'sheets', e.target.value)}
                                      className={`${inputCls} font-mono font-bold ${short ? 'border-rose-400' : ''}`} />
                                    {cat && cat.stockSheets != null && (
                                      <div className={`text-[10px] mt-0.5 ${short ? 'text-rose-600 font-semibold' : 'text-slate-400'}`}>
                                        Stock {Number(cat.stockSheets).toLocaleString('en-IN')}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <div className="flex rounded-lg border border-slate-300 overflow-hidden text-xs shrink-0">
                              {['normal', 'urgent'].map(pr => (
                                <button key={pr} type="button" onClick={() => setItemField(r.key, 'priority', pr)}
                                  className={`px-3 py-1.5 font-semibold capitalize ${d.priority === pr ? (pr === 'urgent' ? 'bg-rose-600 text-white' : 'bg-slate-900 text-white') : 'bg-white text-slate-600'}`}>
                                  {pr}
                                </button>
                              ))}
                            </div>
                            <input type="text" placeholder="Note for floor (optional)" value={d.note}
                              onChange={e => setItemField(r.key, 'note', e.target.value)} className={inputCls} />
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-slate-100">
            <span className="text-[11px] text-slate-500">Wastage: 200 tags per full 5,000 (min 200), per pc.</span>
            <div className="flex gap-2 shrink-0">
              <Btn kind="light" className="text-xs px-4 py-2" onClick={onCancel}>Cancel</Btn>
              <Btn className="text-xs px-4 py-2" disabled={selected.length === 0} onClick={handleCreate}>
                Create {selected.length} job card{selected.length === 1 ? '' : 's'}
              </Btn>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------- Job detail drawer (manager) ----------

  function JobDrawer({ job, users, actions, onClose }) {
    const stage = jobStage(job);
    const karigars = (users?.team || []).filter(u => u.role === 'labourer');
    const [karigarId, setKarigarId] = React.useState(job.handwork?.karigarId || '');
    const [rate, setRate] = React.useState(String(job.handwork?.rate ?? job.defaultRate ?? 0));
    const [carrier, setCarrier] = React.useState('');
    const [tracking, setTracking] = React.useState('');
    const anyRunning = (job.pcs || []).some(pc => pc.printing?.status === 'running' || pc.punching?.status === 'running');
    const t = jobTime(job);

    const stageRow = (label, s, unit) => {
      if (!s || s.status === 'pending' || s.status === 'locked') return (
        <div className="flex justify-between text-[11px]"><span className="text-slate-500">{label}</span><span className="text-slate-400">waiting</span></div>
      );
      return (
        <div className="flex justify-between gap-2 text-[11px]">
          <span className="text-slate-500">{label}</span>
          <span className="text-right text-slate-800">
            {s.status === 'running' ? <b className="text-sky-700">running</b> : <b>{s.sheets != null ? `${s.sheets} ${unit}` : 'done'}</b>}
            {' · '}{s.operatorName || s.byName}
            {s.helpers?.length ? ` + ${s.helpers.map(h => h.name).join(', ')}` : ''}
            {s.minutes != null ? ` · ${fmtMin(s.minutes)}` : ''}
            {s.status === 'running' ? ` · since ${fmtTime(s.startedAt)}` : ''}
          </span>
        </div>
      );
    };

    return (
      <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40" onClick={onClose}>
        <div className="bg-white w-full max-w-lg h-full overflow-y-auto shadow-xl" onClick={e => e.stopPropagation()}>
          <div className="sticky top-0 bg-white border-b border-slate-100 px-5 py-4 flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-lg text-slate-900 font-mono">{job.id}</h3>
                {job.priority === 'urgent' && <Pill tone="red">Urgent</Pill>}
                {job.onHold && <Pill tone="amber">On hold</Pill>}
                <Pill tone={stage === 'completed' ? 'green' : stage === 'cancelled' ? 'red' : 'slate'}>{STAGE_LABEL[stage]}</Pill>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">{job.partyName} · Order {job.customerOrderId}</p>
            </div>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 text-xl px-2">&times;</button>
          </div>

          <div className="p-5 space-y-5 text-xs">
            <div className="flex gap-3">
              {job.image && <img src={job.image} alt="" className="w-16 h-16 rounded-lg object-cover border border-slate-200" />}
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 flex-1">
                <span className="text-slate-500">Item</span><span className="font-semibold">{job.itemName}</span>
                <span className="text-slate-500">Size</span><span>{job.size || '—'}</span>
                <span className="text-slate-500">Order qty</span><span className="font-mono">{job.orderQty.toLocaleString('en-IN')} + {job.wastage} per pc</span>
                <span className="text-slate-500">Dori / Plastic</span><span>{job.dori} / {job.plastic}</span>
                <span className="text-slate-500">Created</span><span>{fmtTime(job.createdAt)} by {job.createdBy}</span>
              </div>
            </div>
            {job.note && <div className="bg-amber-50 border border-amber-200 rounded-lg p-2 text-amber-900">Note: {job.note}</div>}

            <div className="space-y-2">
              <h4 className="font-bold text-slate-900 text-[11px] uppercase tracking-wide">Pcs</h4>
              {job.pcs.map(pc => (
                <div key={pc.no} className="border border-slate-200 rounded-lg p-2.5 space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="font-semibold">P{pc.no} · {pc.title}</span>
                    <PcChip pc={pc} />
                  </div>
                  <div className="text-[10px] text-slate-500">{pc.paper}{pc.size ? ` · ${pc.size}` : ''} · {pc.ups} ups · {pc.colours} col · <b>{pc.sheets} sheets</b></div>
                  {stageRow('Cutting', pc.cutting?.status === 'done' ? { ...pc.cutting, operatorName: pc.cutting.byName } : pc.cutting, '')}
                  {stageRow('Printing', pc.printing, 'sheets')}
                  {stageRow('Punching', pc.punching, 'sheets')}
                </div>
              ))}
              <div className="flex justify-between bg-slate-50 rounded-lg px-3 py-2">
                <span className="text-slate-600">Print + punch time</span>
                <span className="font-semibold">{fmtMin(t.machine)} machine · {fmtMin(t.man)} man-time</span>
              </div>
            </div>

            {/* Handwork */}
            <div className="space-y-2">
              <h4 className="font-bold text-slate-900 text-[11px] uppercase tracking-wide">Handwork</h4>
              {stage === 'floor' && <p className="text-slate-500">Available once all pcs are punched.</p>}
              {stage === 'assign' && !job.onHold && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <select value={karigarId} onChange={e => setKarigarId(e.target.value)} className={inputCls}>
                    <option value="">Select karigar</option>
                    {karigars.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}
                  </select>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-slate-500">₹/tag</span>
                    <input type="number" step="0.01" min="0" value={rate} onChange={e => setRate(e.target.value)} className={`${inputCls} w-20 font-mono`} />
                  </div>
                  <Btn className="text-xs px-4 py-1.5 shrink-0" disabled={!karigarId}
                    onClick={() => actions.assignKarigar(job, karigars.find(k => k.id === karigarId), rate)}>Assign</Btn>
                </div>
              )}
              {job.handwork?.karigarId && (
                <div className="bg-slate-50 rounded-lg px-3 py-2 space-y-0.5">
                  <div>{job.handwork.karigarName} @ ₹{Number(job.handwork.rate).toFixed(2)}/tag</div>
                  {job.handwork.status === 'done' ? (
                    <div className={job.handwork.overLimit ? 'text-rose-700 font-semibold' : ''}>
                      {job.handwork.tagsMade.toLocaleString('en-IN')} tags made · payout ₹{job.handwork.payout.toFixed(2)}
                      {job.handwork.overLimit && ` · above limit of ${tagLimit(job).toLocaleString('en-IN')}`}
                    </div>
                  ) : <div className="text-slate-500">In progress</div>}
                </div>
              )}
            </div>

            {/* Dispatch */}
            {(stage === 'dispatch' || stage === 'completed') && (
              <div className="space-y-2">
                <h4 className="font-bold text-slate-900 text-[11px] uppercase tracking-wide">Dispatch</h4>
                {stage === 'dispatch' ? (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input list="ubms-carriers" placeholder="Courier / transport" value={carrier} onChange={e => setCarrier(e.target.value)} className={inputCls} />
                    <datalist id="ubms-carriers">
                      <option value="Hand delivery" /><option value="Own vehicle" /><option value="DTDC" /><option value="Blue Dart" /><option value="Delhivery" />
                    </datalist>
                    <input placeholder="Tracking no. (optional)" value={tracking} onChange={e => setTracking(e.target.value)} className={inputCls} />
                    <Btn kind="green" className="text-xs px-4 py-1.5 shrink-0" disabled={!carrier.trim()}
                      onClick={() => actions.dispatchJob(job, carrier.trim(), tracking.trim())}>Dispatch</Btn>
                  </div>
                ) : (
                  <div className="bg-emerald-50 rounded-lg px-3 py-2 text-emerald-800">
                    {job.dispatch.carrier}{job.dispatch.tracking ? ` · ${job.dispatch.tracking}` : ''} · {fmtTime(job.dispatch.at)}
                  </div>
                )}
              </div>
            )}

            {/* History */}
            <div className="space-y-1.5">
              <h4 className="font-bold text-slate-900 text-[11px] uppercase tracking-wide">History</h4>
              {[...(job.history || [])].reverse().map((h, i) => (
                <div key={i} className="flex gap-2 text-[11px]">
                  <span className="text-slate-400 w-28 shrink-0">{fmtTime(h.at)}</span>
                  <span className="text-slate-700">{h.text}{h.by ? <span className="text-slate-400"> — {h.by}</span> : null}</span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
              <Btn kind="light" className="text-xs px-3 py-1.5" onClick={() => printJobTicket(job)}>Print job ticket</Btn>
              {stage !== 'completed' && stage !== 'cancelled' && (
                <>
                  <Btn kind="light" className="text-xs px-3 py-1.5" disabled={!job.onHold && anyRunning}
                    title={anyRunning ? 'A pc is running; end it first' : ''}
                    onClick={() => actions.setHold(job, !job.onHold)}>{job.onHold ? 'Resume' : 'Put on hold'}</Btn>
                  <Btn kind="red" className="text-xs px-3 py-1.5" disabled={anyRunning} onClick={() => {
                    const reason = prompt(`Cancel ${job.id}? Enter a reason:`);
                    if (reason && reason.trim()) actions.cancelJob(job, reason.trim());
                  }}>Cancel job</Btn>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------- Manager board ----------

  function ManagerProduction(props) {
    const { production = [], orders = [], users, onOpenCreateJobs } = props;
    const actions = makeProductionActions(props);
    const [filter, setFilter] = React.useState('active');
    const [search, setSearch] = React.useState('');
    const [openJobId, setOpenJobId] = React.useState(null);
    useNow(60000);

    const jobs = production.filter(j => j && j.pcs); // ignore any legacy-shaped records

    const pcsAt = (st) => jobs.filter(j => j.status === 'active' && !j.onHold)
      .reduce((n, j) => n + j.pcs.filter(pc => pcStage(pc) === st).length, 0);

    const counts = {
      active: jobs.filter(j => !['completed', 'cancelled'].includes(jobStage(j))).length,
      assign: jobs.filter(j => jobStage(j) === 'assign').length,
      handwork: jobs.filter(j => jobStage(j) === 'handwork').length,
      dispatch: jobs.filter(j => jobStage(j) === 'dispatch').length,
      completed: jobs.filter(j => jobStage(j) === 'completed').length,
      hold: jobs.filter(j => j.onHold || j.status === 'cancelled').length
    };

    const FILTERS = [
      ['active', 'Active'],
      ['assign', 'Assign karigar'],
      ['handwork', 'Handwork'],
      ['dispatch', 'Ready to dispatch'],
      ['completed', 'Dispatched'],
      ['hold', 'On hold / cancelled']
    ];

    const q = search.trim().toLowerCase();
    const visible = jobs.filter(j => {
      const st = jobStage(j);
      if (filter === 'active' && ['completed', 'cancelled'].includes(st)) return false;
      if (filter === 'hold' && !(j.onHold || st === 'cancelled')) return false;
      if (!['active', 'hold'].includes(filter) && st !== filter) return false;
      if (q && ![j.id, j.partyName, j.itemName, j.customerOrderId, j.brandName].some(v => (v || '').toLowerCase().includes(q))) return false;
      return true;
    }).sort((a, b) => {
      if (filter === 'completed') return new Date(b.dispatch?.at) - new Date(a.dispatch?.at);
      return sortQueue({ job: a }, { job: b });
    });

    // Approved orders with items that still need job cards
    const waiting = orders.filter(o => ['approved', 'in_production'].includes(o.status) && (o.items || []).some((_, idx) =>
      !production.some(j => j.orderId === o.id && j.itemIndex === idx && j.status !== 'cancelled')));

    const openJob = jobs.find(j => j.id === openJobId);

    return (
      <div className="space-y-4 animate-fade-in">
        {/* Header + floor summary */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900 text-base">Production</h3>
              <p className="text-xs text-slate-500">Cutting → Printing → Punching per pc, then handwork and dispatch per item.</p>
            </div>
            <input type="search" placeholder="Search job, party, item, order" value={search}
              onChange={e => setSearch(e.target.value)} className={`${inputCls} sm:w-64 py-2`} />
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {[
              ['To cut', pcsAt('cutting'), 'pcs'],
              ['Printing', pcsAt('printing'), 'pcs'],
              ['Punching', pcsAt('punching'), 'pcs'],
              ['Assign karigar', counts.assign, 'items'],
              ['Handwork', counts.handwork, 'items'],
              ['Dispatch', counts.dispatch, 'items']
            ].map(([label, n, unit]) => (
              <div key={label} className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                <div className="text-[10px] text-slate-500 font-semibold">{label}</div>
                <div className="text-lg font-bold text-slate-900 leading-tight">{n} <span className="text-[10px] font-normal text-slate-400">{unit}</span></div>
              </div>
            ))}
          </div>
        </div>

        {/* Orders waiting for job cards */}
        {waiting.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
            <h4 className="text-xs font-bold text-slate-900">Approved orders waiting for job cards ({waiting.length})</h4>
            {waiting.map(o => (
              <div key={o.id} className="flex items-center justify-between gap-2 text-xs border-t border-slate-100 pt-2">
                <div className="min-w-0">
                  <span className="font-semibold text-slate-900">{o.customerCompany || o.customerName}</span>
                  <span className="text-slate-500"> · Order {o.customerOrderId || o.id} · {(o.items || []).length} item{(o.items || []).length === 1 ? '' : 's'}</span>
                </div>
                <Btn className="text-xs px-3 py-1.5 shrink-0" onClick={() => onOpenCreateJobs && onOpenCreateJobs([o])}>Create job cards</Btn>
              </div>
            ))}
          </div>
        )}

        {/* Job list */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="flex gap-1.5 p-3 border-b border-slate-100 overflow-x-auto">
            {FILTERS.map(([key, label]) => (
              <button key={key} type="button" onClick={() => setFilter(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${filter === key ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
                {label} <span className="opacity-60 font-mono">{counts[key]}</span>
              </button>
            ))}
          </div>

          <div className="hidden md:grid grid-cols-12 gap-3 px-4 py-2 text-[10px] uppercase font-semibold text-slate-500 border-b border-slate-100">
            <span className="col-span-2">Job</span>
            <span className="col-span-3">Party / item</span>
            <span className="col-span-1 text-right">Qty</span>
            <span className="col-span-4">Progress</span>
            <span className="col-span-2 text-right">Age</span>
          </div>

          {visible.length === 0 && (
            <div className="p-8 text-center text-xs text-slate-500">No job cards here.</div>
          )}

          {visible.map(j => {
            const st = jobStage(j);
            return (
              <button key={j.id} type="button" onClick={() => setOpenJobId(j.id)}
                className="w-full text-left grid grid-cols-2 md:grid-cols-12 gap-x-3 gap-y-1 px-4 py-3 border-b border-slate-100 hover:bg-slate-50 text-xs items-center">
                <span className="md:col-span-2 flex items-center gap-1.5 flex-wrap">
                  <span className="font-mono font-bold text-slate-900">{j.id}</span>
                  {j.priority === 'urgent' && <Pill tone="red">Urgent</Pill>}
                  {j.onHold && <Pill tone="amber">Hold</Pill>}
                </span>
                <span className="md:col-span-3 min-w-0 text-right md:text-left">
                  <span className="block font-semibold text-slate-900 truncate">{j.partyName}</span>
                  <span className="block text-slate-500 truncate">{j.itemName} · {j.customerOrderId}</span>
                </span>
                <span className="md:col-span-1 md:text-right font-mono text-slate-700">{j.orderQty.toLocaleString('en-IN')}</span>
                <span className="md:col-span-4 flex flex-wrap gap-1 justify-end md:justify-start">
                  {st === 'floor'
                    ? j.pcs.map(pc => <PcChip key={pc.no} pc={pc} />)
                    : <Pill tone={st === 'completed' ? 'green' : st === 'cancelled' ? 'red' : st === 'dispatch' ? 'green' : 'amber'}>
                      {STAGE_LABEL[st]}{st === 'handwork' ? ` · ${j.handwork.karigarName}` : ''}
                    </Pill>}
                </span>
                <span className="col-span-2 md:col-span-2 text-right text-slate-400">
                  {st === 'completed' ? fmtDate(j.dispatch?.at) : ageText(j.createdAt)}
                </span>
              </button>
            );
          })}
        </div>

        {openJob && <JobDrawer job={openJob} users={users} actions={actions} onClose={() => setOpenJobId(null)} />}
      </div>
    );
  }

  // ---------- Operator queue (phone-first) ----------

  function RunningTimer({ since }) {
    useNow(15000);
    return <span className="font-mono">{fmtMin(minutesBetween(since, new Date()))}</span>;
  }

  function SheetStageCard({ job, pc, stageKey, me, helpers, busyHelperIds, actions }) {
    const s = pc[stageKey] || {};
    const [picking, setPicking] = React.useState(false);
    const [chosen, setChosen] = React.useState([]);
    const [sheets, setSheets] = React.useState('');
    const inputSheets = stageKey === 'printing' ? pc.sheets : (pc.printing?.sheets ?? pc.sheets);
    const mine = s.status === 'running' && s.operatorId === me.id;
    const other = s.status === 'running' && s.operatorId !== me.id;

    const finish = () => {
      const n = Number(sheets);
      if (!(n > 0)) return alert('Enter the number of sheets.');
      if (n > inputSheets && !confirm(`${n} is more than the ${inputSheets} sheets received. Save anyway?`)) return;
      actions.endStage(job, pc, stageKey, n);
    };

    return (
      <OperatorCard job={job} pc={pc} extra={stageKey === 'punching' ? `Printed: ${inputSheets} sheets` : `Issued: ${pc.sheets} sheets`}>
        {other && <div className="text-sm text-sky-700 font-semibold">Running by {s.operatorName}</div>}

        {mine && (
          <div className="space-y-3">
            <div className="flex items-center justify-between bg-sky-50 border border-sky-200 rounded-xl px-3 py-2 text-sm">
              <span className="text-sky-800 font-semibold">Running · <RunningTimer since={s.startedAt} /></span>
              <span className="text-xs text-sky-700">{s.helpers?.length ? s.helpers.map(h => h.name).join(', ') : 'No helpers'}</span>
            </div>
            <div className="flex gap-2">
              <input type="number" inputMode="numeric" min="1" placeholder={`Sheets ${stageKey === 'printing' ? 'printed' : 'punched'}`}
                value={sheets} onChange={e => setSheets(e.target.value)}
                className="flex-1 min-w-0 border border-slate-300 rounded-xl px-3 py-3 text-base font-mono focus:outline-none focus:ring-2 focus:ring-slate-400" />
              <Btn kind="green" className="px-5 py-3 text-sm" onClick={finish}>End</Btn>
            </div>
          </div>
        )}

        {s.status !== 'running' && !picking && (
          <Btn className="w-full py-3 text-sm" onClick={() => setPicking(true)}>Start {stageKey}</Btn>
        )}

        {s.status !== 'running' && picking && (
          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-700">Helpers working with you</div>
            <div className="flex flex-wrap gap-2">
              {helpers.length === 0 && <span className="text-xs text-slate-500">No helpers in the team list.</span>}
              {helpers.map(h => {
                const busy = busyHelperIds[h.id];
                const on = chosen.includes(h.id);
                return (
                  <button key={h.id} type="button" disabled={!!busy}
                    onClick={() => setChosen(on ? chosen.filter(x => x !== h.id) : [...chosen, h.id])}
                    className={`px-3 py-2 rounded-xl border text-sm ${on ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-800 border-slate-300'} disabled:opacity-40`}>
                    {h.name}{busy ? ` · ${busy}` : ''}
                  </button>
                );
              })}
            </div>
            <div className="flex gap-2">
              <Btn kind="light" className="flex-1 py-3 text-sm" onClick={() => { setPicking(false); setChosen([]); }}>Back</Btn>
              <Btn className="flex-[2] py-3 text-sm" onClick={() => {
                actions.startStage(job, pc, stageKey, helpers.filter(h => chosen.includes(h.id)).map(h => ({ id: h.id, name: h.name })));
                setPicking(false);
              }}>Start now</Btn>
            </div>
          </div>
        )}
      </OperatorCard>
    );
  }

  function OperatorCard({ job, pc, extra, children }) {
    return (
      <div className={`bg-white border rounded-2xl p-4 space-y-3 ${job.priority === 'urgent' ? 'border-rose-300' : 'border-slate-200'}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono font-bold text-base text-slate-900">{job.id}{pc ? ` · P${pc.no}` : ''}</span>
              {job.priority === 'urgent' && <Pill tone="red">Urgent</Pill>}
            </div>
            <div className="text-sm text-slate-700 truncate">{job.partyName} — {job.itemName}</div>
          </div>
          {job.image && <img src={job.image} alt="" className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0" />}
        </div>
        {pc && (
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs bg-slate-50 rounded-xl p-3">
            <span className="text-slate-500">Part</span><span className="font-semibold">{pc.title}</span>
            <span className="text-slate-500">Paper</span><span className="font-semibold">{pc.paper}</span>
            <span className="text-slate-500">Size</span><span>{pc.size || '—'}</span>
            <span className="text-slate-500">Ups / colours</span><span>{pc.ups} ups · {pc.colours} col</span>
            {extra && <><span className="text-slate-500">Sheets</span><span className="font-bold">{extra}</span></>}
          </div>
        )}
        {job.note && <div className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-lg p-2">Note: {job.note}</div>}
        {children}
      </div>
    );
  }

  function KarigarCard({ job, actions }) {
    const [tags, setTags] = React.useState('');
    const limit = tagLimit(job);
    const submit = () => {
      const n = Number(tags);
      if (!(n > 0)) return alert('Enter the number of tags made.');
      if (n > limit && !confirm(`${n} is more than the limit of ${limit} tags. Save anyway?`)) return;
      actions.completeHandwork(job, n);
    };
    return (
      <OperatorCard job={job}>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs bg-slate-50 rounded-xl p-3">
          <span className="text-slate-500">Dori</span><span className="font-semibold">{job.dori}</span>
          <span className="text-slate-500">Plastic</span><span className="font-semibold">{job.plastic}</span>
          <span className="text-slate-500">Order qty</span><span className="font-semibold">{job.orderQty.toLocaleString('en-IN')} tags</span>
          <span className="text-slate-500">Rate</span><span>₹{Number(job.handwork.rate).toFixed(2)} / tag</span>
        </div>
        <div className="flex gap-2">
          <input type="number" inputMode="numeric" min="1" placeholder="Tags made" value={tags} onChange={e => setTags(e.target.value)}
            className="flex-1 min-w-0 border border-slate-300 rounded-xl px-3 py-3 text-base font-mono focus:outline-none focus:ring-2 focus:ring-slate-400" />
          <Btn kind="green" className="px-5 py-3 text-sm" onClick={submit}>Done</Btn>
        </div>
      </OperatorCard>
    );
  }

  function OperatorQueue(props) {
    const { production = [], users, currentMember } = props;
    const actions = makeProductionActions(props);
    const role = currentMember?.role;
    const me = { id: currentMember?.id, name: currentMember?.name };

    const live = production.filter(j => j && j.pcs && j.status === 'active' && !j.onHold);
    const pcItems = (pred) => {
      const out = [];
      live.forEach(job => job.pcs.forEach(pc => { if (pred(pc, job)) out.push({ job, pc }); }));
      return out.sort(sortQueue);
    };

    const helpers = (users?.team || []).filter(u => u.role === 'helper');
    const busyHelperIds = {};
    live.forEach(j => j.pcs.forEach(pc => ['printing', 'punching'].forEach(k => {
      if (pc[k]?.status === 'running') (pc[k].helpers || []).forEach(h => { busyHelperIds[h.id] = `${j.id} P${pc.no}`; });
    })));

    let content = null;
    let count = 0;

    if (role === 'cutting') {
      const list = pcItems(pc => pcStage(pc) === 'cutting');
      count = list.length;
      content = list.map(({ job, pc }) => (
        <OperatorCard key={`${job.id}-${pc.no}`} job={job} pc={pc} extra={`${pc.sheets} sheets to cut`}>
          <Btn className="w-full py-3 text-sm" onClick={() => {
            if (confirm(`Mark ${job.id} P${pc.no} as cut (${pc.sheets} sheets)?`)) actions.markCut(job, pc);
          }}>Mark cut</Btn>
        </OperatorCard>
      ));
    } else if (role === 'printing' || role === 'punching') {
      const list = pcItems(pc => pcStage(pc) === role);
      count = list.length;
      content = list.map(({ job, pc }) => (
        <SheetStageCard key={`${job.id}-${pc.no}`} job={job} pc={pc} stageKey={role} me={me}
          helpers={helpers} busyHelperIds={busyHelperIds} actions={actions} />
      ));
    } else if (role === 'helper') {
      const list = pcItems(pc => ['printing', 'punching'].some(k => pc[k]?.status === 'running' && (pc[k].helpers || []).some(h => h.id === me.id)));
      count = list.length;
      content = list.map(({ job, pc }) => {
        const k = pc.printing?.status === 'running' ? 'printing' : 'punching';
        return (
          <OperatorCard key={`${job.id}-${pc.no}`} job={job} pc={pc}>
            <div className="bg-sky-50 border border-sky-200 rounded-xl px-3 py-2 text-sm text-sky-800">
              <b className="capitalize">{k}</b> with {pc[k].operatorName} · <RunningTimer since={pc[k].startedAt} />
            </div>
          </OperatorCard>
        );
      });
    } else if (role === 'labourer') {
      const list = live.filter(j => jobStage(j) === 'handwork' && j.handwork.karigarId === me.id)
        .map(job => ({ job })).sort(sortQueue);
      count = list.length;
      content = list.map(({ job }) => <KarigarCard key={job.id} job={job} actions={actions} />);
    }

    return (
      <div className="space-y-3">
        <div className="flex items-baseline justify-between px-1">
          <h3 className="font-bold text-slate-900">{ROLE_LABEL[role] || 'My jobs'}</h3>
          <span className="text-xs text-slate-500">{count} job{count === 1 ? '' : 's'}</span>
        </div>
        {count === 0
          ? <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">Nothing waiting for you.</div>
          : content}
      </div>
    );
  }

  // ---------- Public components ----------

  function ProductionModule(props) {
    const role = props.currentMember?.role;
    if (OPERATOR_ROLES.includes(role)) {
      return <div className="max-w-md mx-auto"><OperatorQueue {...props} /></div>;
    }
    return <ManagerProduction {...props} />;
  }

  // Full-screen phone shell for shop-floor roles (no sidebar)
  function OperatorApp(props) {
    const { currentMember, users, onSwitchUser } = props;
    return (
      <div className="min-h-screen" style={{ backgroundColor: '#F4F2EC' }}>
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="font-bold text-slate-900 truncate">{currentMember.name}</div>
            <div className="text-[11px] text-slate-500">{ROLE_LABEL[currentMember.role]}</div>
          </div>
          <select value={currentMember.id} onChange={e => onSwitchUser(e.target.value)}
            className="text-xs border border-slate-300 rounded-lg px-2 py-1.5 bg-white max-w-[45%]">
            {(users?.team || []).map(u => <option key={u.id} value={u.id}>{u.name} ({u.roleLabel || u.role})</option>)}
          </select>
        </div>
        <div className="p-4 max-w-md mx-auto">
          <OperatorQueue {...props} />
        </div>
      </div>
    );
  }

  window.uBMS.prod.makeProductionActions = makeProductionActions;
  window.uBMS.ProductionModule = ProductionModule;
  window.uBMS.CreateJobModal = CreateJobModal;
  window.uBMS.OperatorApp = OperatorApp;
  window.uBMS.isOperatorRole = (role) => OPERATOR_ROLES.includes(role);
})();
