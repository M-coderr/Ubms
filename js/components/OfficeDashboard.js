// Office dashboard: what needs attention, real figures and one search over
// orders, bills and customers. Every number comes from saved records; each
// block shows only to people whose role may open the screen behind it.
window.uBMS = window.uBMS || {};

(function () {
  const { useApi, Card } = window.uBMS.ui;
  const inr = (v) => '₹' + Math.round(Number(v) || 0).toLocaleString('en-IN');
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const time = (d) => { const t = new Date(d).getTime(); return isNaN(t) ? null : t; };
  const daysSince = (d) => { const t = time(d); return t === null ? 0 : Math.max(0, Math.floor((Date.now() - t) / 86400000)); };
  const monthKey = (d) => { const x = new Date(d); return isNaN(x.getTime()) ? '' : `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; };
  const lastMonths = (n) => {
    const now = new Date();
    return Array.from({ length: n }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (n - 1 - i), 1);
      return { key: monthKey(d), label: d.toLocaleDateString('en-IN', { month: 'short' }), full: d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) };
    });
  };
  const isOverdue = (i) => i.status !== 'paid' && Number(i.balanceDue) > 0 && !!i.dueDate && new Date(i.dueDate) < new Date();
  const compactInr = (v) => (v >= 1e7 ? `₹${+(v / 1e7).toFixed(1)}Cr` : v >= 1e5 ? `₹${+(v / 1e5).toFixed(1)}L` : v >= 1000 ? `₹${+(v / 1000).toFixed(1)}K` : `₹${v}`);

  // -------------------------------------------------------------------------
  // Search
  // -------------------------------------------------------------------------
  const norm = (v) => String(v === undefined || v === null ? '' : v).toLowerCase();
  // every typed word must be found somewhere in the record; exact numbers first
  function matchAll(rows, words, idsOf, textOf) {
    const q = words.join(' ');
    return rows.map(r => {
      const ids = idsOf(r).map(norm).filter(Boolean);
      const text = ids.concat(textOf(r).map(norm)).join(' | ');
      if (!words.every(w => text.includes(w))) return null;
      return { r, rank: ids.includes(q) ? 0 : ids.some(i => i.startsWith(q) || i.endsWith(q)) ? 1 : 2 };
    }).filter(Boolean).sort((a, b) => a.rank - b.rank).map(x => x.r);
  }

  function SearchBox({ orders, invoices, customers, can, onOrder, onInvoice, onCustomer }) {
    const [q, setQ] = React.useState('');
    const [open, setOpen] = React.useState(false);
    const [at, setAt] = React.useState(0);
    const box = React.useRef(null);
    const input = React.useRef(null);

    React.useEffect(() => {
      const key = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.current && input.current.focus(); setOpen(true); } };
      const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
      window.addEventListener('keydown', key);
      document.addEventListener('mousedown', away);
      return () => { window.removeEventListener('keydown', key); document.removeEventListener('mousedown', away); };
    }, []);

    const groups = React.useMemo(() => {
      const words = norm(q).replace(/#/g, '').trim().split(/\s+/).filter(Boolean);
      if (!words.length) return [];
      const U = window.uBMS;
      const out = [];
      if (can.orders) out.push({
        name: 'Orders',
        rows: matchAll(orders, words, o => [o.id, o.customerOrderId], o => [o.customerCompany, o.customerName, o.customerPhone, U.orderStageLabel(o), ...(o.items || []).flatMap(i => [i.brandName, i.itemCode, i.name, i.type])])
          .map(o => ({ key: 'o' + o.id, title: o.customerOrderId || o.id, sub: [o.customerCompany || o.customerName, (o.items || [])[0] && (o.items[0].brandName || o.items[0].name)].filter(Boolean).join(' · '), right: U.orderStageLabel(o), go: () => onOrder(o) })),
      });
      if (can.bills) out.push({
        name: 'Bills',
        rows: matchAll(invoices.filter(i => i.status !== 'draft' || can.drafts), words, i => [i.id], i => [i.orderId, i.customerCompany, i.customerName, i.customerPhone, U.invoiceStatusLabel(i)])
          .map(i => ({ key: 'i' + i.id, title: i.id, sub: `${i.customerCompany || i.customerName || ''} · ${inr(i.total)}`, right: U.invoiceStatusLabel(i), go: () => onInvoice(i) })),
      });
      out.push({
        name: 'Customers',
        rows: matchAll(customers, words, c => [c.id, c.abbr], c => [c.company, c.name, c.phone, c.email, c.gstin])
          .map(c => ({ key: 'c' + c.id, title: c.company || c.name, sub: [c.name, c.phone].filter(Boolean).join(' · '), right: can.bills ? 'Ledger' : 'Orders', go: () => onCustomer(c) })),
      });
      return out.filter(g => g.rows.length);
    }, [q, orders, invoices, customers, can.orders, can.bills, can.drafts]);

    const LIMIT = 5;
    const flat = groups.flatMap(g => g.rows.slice(0, LIMIT));
    const pick = (row) => { if (!row) return; setOpen(false); setQ(''); row.go(); };
    const onKey = (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); setAt(a => Math.min(a + 1, flat.length - 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(a => Math.max(a - 1, 0)); }
      else if (e.key === 'Enter') { e.preventDefault(); pick(flat[at]); }
      else if (e.key === 'Escape') { setOpen(false); }
    };
    const show = open && q.trim() !== '';
    let n = -1;
    return (
      <div ref={box} className="relative w-full md:w-80">
        <svg className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
        <input
          ref={input} type="text" value={q} role="combobox" aria-expanded={show} aria-controls="office-search-results" aria-activedescendant={show && flat[at] ? `office-hit-${at}` : undefined}
          aria-label="Search orders, bills and customers" placeholder={can.bills ? 'Search orders, bills, customers' : 'Search orders, customers'}
          onChange={e => { setQ(e.target.value); setAt(0); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKey}
          className="w-full bg-white border border-slate-300 rounded-xl pl-9 pr-3 py-2 text-sm text-slate-900 placeholder-slate-500 focus:outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
        />
        {show && (
          <div id="office-search-results" role="listbox" className="absolute left-0 w-[calc(100vw-2rem)] md:left-auto md:right-0 md:w-[26rem] top-full mt-1.5 bg-white border border-slate-200 rounded-2xl shadow-xl z-40 max-h-[70vh] overflow-y-auto p-2">
            {!flat.length && <p className="px-3 py-4 text-sm text-slate-600">Nothing found for “{q.trim()}”.</p>}
            {groups.map(g => (
              <div key={g.name} role="group" aria-label={g.name} className="mb-1 last:mb-0">
                <div className="px-3 pt-2 pb-1 text-xs font-semibold text-slate-500">{g.name} ({g.rows.length})</div>
                {g.rows.slice(0, LIMIT).map(row => {
                  n += 1; const i = n;
                  return (
                    <div key={row.key} id={`office-hit-${i}`} role="option" aria-selected={i === at} onMouseEnter={() => setAt(i)} onClick={() => pick(row)}
                      className={`px-3 py-2 rounded-xl flex items-center justify-between gap-3 cursor-pointer ${i === at ? 'bg-brand-50' : ''}`}>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">{row.title}</div>
                        <div className="text-xs text-slate-600 truncate">{row.sub}</div>
                      </div>
                      <span className="text-xs text-slate-600 whitespace-nowrap">{row.right}</span>
                    </div>
                  );
                })}
                {g.rows.length > LIMIT && <div className="px-3 py-1 text-xs text-slate-500">{g.rows.length - LIMIT} more. Type more to narrow it down.</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Blocks
  // -------------------------------------------------------------------------
  function Figure({ label, value, note, tone, onClick }) {
    return (
      <button type="button" onClick={onClick} className="text-left bg-white border border-slate-200 rounded-2xl p-4 hover:border-brand-400 transition-colors cursor-pointer">
        <div className="text-xs font-medium text-slate-600">{label}</div>
        <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{value}</div>
        <div className={`text-xs mt-1 ${tone === 'red' ? 'text-rose-700 font-semibold' : 'text-slate-600'}`}>{note}</div>
      </button>
    );
  }

  const TONES = {
    red: ['bg-rose-50 text-rose-700 border-rose-200', 'Late'],
    amber: ['bg-amber-50 text-amber-800 border-amber-200', 'Waiting'],
    blue: ['bg-brand-50 text-brand-700 border-brand-200', 'To do'],
  };

  function Attention({ items, failed }) {
    return (
      <Card title="Needs your attention" className="h-full">
        {failed && <p role="alert" className="mb-2 text-xs text-rose-700">Dispatch, overtime and leave could not be checked just now.</p>}
        {!items.length && !failed && <p className="text-sm text-slate-600 py-6 text-center">Nothing is waiting for you.</p>}
        <ul className="divide-y divide-slate-100">
          {items.map(it => (
            <li key={it.key}>
              <button type="button" onClick={it.go} className="w-full text-left py-2.5 px-1 flex items-center gap-3 rounded-lg hover:bg-slate-50 cursor-pointer">
                <span className={`shrink-0 w-16 text-center text-xs font-semibold border rounded-full py-0.5 ${TONES[it.tone][0]}`}>{TONES[it.tone][1]}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-semibold text-slate-900">{it.title}</span>
                  {it.note && <span className="block text-xs text-slate-600">{it.note}</span>}
                </span>
                <span className="text-slate-400" aria-hidden="true">›</span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
    );
  }

  // Validated pair on white: brand 600 and emerald 600
  const SERIES = [['billed', 'Billed', '#2563eb'], ['received', 'Received', '#059669']];
  function MoneyChart({ rows }) {
    const [at, setAt] = React.useState(null);
    const [table, setTable] = React.useState(false);
    const top = Math.max(0, ...rows.map(r => Math.max(r.billed, r.received)));
    const pow = Math.pow(10, Math.floor(Math.log10(top || 1)));
    const max = [1, 2, 4, 5, 10].map(m => m * pow).find(m => m >= top) || 1;
    const H = 150;
    const cur = at === null ? null : rows[at];
    return (
      <Card title="Billed and received, last 6 months" className="h-full" actions={<button type="button" onClick={() => setTable(t => !t)} className="text-xs font-semibold text-brand-700 hover:underline cursor-pointer">{table ? 'Show chart' : 'Show table'}</button>}>
        {top === 0 ? <p className="text-sm text-slate-600 py-6 text-center">No bills or payments in the last 6 months.</p> : table ? (
          <table className="w-full text-sm">
            <thead><tr className="text-xs text-slate-600 border-b border-slate-200"><th className="text-left py-1.5 font-semibold">Month</th><th className="text-right font-semibold">Billed</th><th className="text-right font-semibold">Received</th></tr></thead>
            <tbody>{rows.map(r => <tr key={r.key} className="border-b border-slate-100"><td className="py-1.5">{r.full}</td><td className="text-right tabular-nums">{inr(r.billed)}</td><td className="text-right tabular-nums">{inr(r.received)}</td></tr>)}</tbody>
          </table>
        ) : (
          <div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700 mb-3 min-h-[18px]">
              {SERIES.map(([k, l, c]) => <span key={k} className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: c }} />{l}{cur && <b className="tabular-nums">{inr(cur[k])}</b>}</span>)}
              {cur && <span className="text-slate-600">{cur.full}</span>}
            </div>
            <div className="flex">
              <div className="relative w-12 shrink-0 text-xs text-slate-500" style={{ height: H }} aria-hidden="true">
                {[1, 0.5, 0].map(f => <span key={f} className="absolute right-2 -translate-y-1/2 tabular-nums" style={{ top: (1 - f) * H }}>{compactInr(max * f)}</span>)}
              </div>
              <div className="relative flex-1 flex" onMouseLeave={() => setAt(null)}>
                {[0, 0.5, 1].map(f => <span key={f} className="absolute left-0 right-0 border-t border-slate-200 pointer-events-none" style={{ top: f * H }} />)}
                {rows.map((r, i) => (
                  <div key={r.key} tabIndex={0} role="img" aria-label={`${r.full}: billed ${inr(r.billed)}, received ${inr(r.received)}`}
                    onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} onClick={() => setAt(i)}
                    className={`relative flex-1 rounded-md focus:outline-none focus:ring-1 focus:ring-brand-600 ${at === i ? 'bg-slate-100/70' : ''}`}>
                    <div className="flex items-end justify-center gap-0.5" style={{ height: H }}>
                      {SERIES.map(([k, , c]) => <span key={k} style={{ width: 14, height: r[k] > 0 ? Math.max(2, (r[k] / max) * H) : 0, background: c, borderRadius: '4px 4px 0 0' }} />)}
                    </div>
                    <div className="text-center text-xs text-slate-600 pt-1.5">{r.label}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Card>
    );
  }

  function StageList({ orders, onStage }) {
    const steps = [['pending', 'Awaiting approval'], ['approved', 'Approved, not started'], ['in_production', 'In production'], ['ready_dispatch', 'Ready to dispatch'], ['shipped', 'Dispatched, not marked delivered']];
    const counts = steps.map(([k, l]) => [k, l, orders.filter(o => window.uBMS.orderGroup(o) === k).length]);
    const top = Math.max(1, ...counts.map(c => c[2]));
    return (
      <Card title="Open orders by step" className="h-full">
        <div className="space-y-1">
          {counts.map(([k, l, n]) => (
            <button key={k} type="button" onClick={() => onStage(k)} className="w-full text-left rounded-lg px-1 py-1.5 hover:bg-slate-50 cursor-pointer">
              <span className="flex justify-between text-sm text-slate-800"><span>{l}</span><b className="tabular-nums">{n}</b></span>
              <span className="block h-2 mt-1 bg-slate-100 rounded-full overflow-hidden"><span className="block h-full rounded-full bg-brand-600" style={{ width: `${(n / top) * 100}%` }} /></span>
            </button>
          ))}
        </div>
      </Card>
    );
  }

  function RecentOrders({ orders, onOrder, onAll }) {
    const recent = [...orders].sort((a, b) => (time(b.createdAt) || 0) - (time(a.createdAt) || 0)).slice(0, 5);
    return (
      <Card title="Newest orders" className="h-full" actions={<button type="button" onClick={onAll} className="text-xs font-semibold text-brand-700 hover:underline cursor-pointer">All orders</button>}>
        {!recent.length && <p className="text-sm text-slate-600 py-6 text-center">No orders yet.</p>}
        <ul className="divide-y divide-slate-100">
          {recent.map(o => (
            <li key={o.id}>
              <button type="button" onClick={() => onOrder(o)} className="w-full text-left px-1 py-2 flex items-center justify-between gap-3 rounded-lg hover:bg-slate-50 cursor-pointer">
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-900 truncate">{o.customerOrderId || o.id}</span>
                  <span className="block text-xs text-slate-600 truncate">{o.customerCompany || o.customerName} · {window.uBMS.formatDate(o.createdAt)}</span>
                </span>
                <span className={`shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full ${window.uBMS.orderStageTone(o)}`}>{window.uBMS.orderStageLabel(o)}</span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
    );
  }

  // -------------------------------------------------------------------------
  // Page
  // -------------------------------------------------------------------------
  function OfficeDashboard({ me, orders = [], invoices = [], payments = [], production = [], inventory = [], customers = [], onTab, onOrders, onInvoices, onLedger, onOpenInvoice }) {
    const has = (...p) => p.some(x => ((me && me.permissions) || []).includes(x));
    const seesBills = has('billing.view');
    const { data: more, error } = useApi('/api/dashboard');
    const group = window.uBMS.orderGroup;
    const by = (g) => orders.filter(o => group(o) === g);
    const pending = by('pending'), approved = by('approved'), working = by('in_production'), ready = by('ready_dispatch');

    const posted = invoices.filter(window.uBMS.isPostedInvoice);
    const drafts = invoices.filter(i => i.status === 'draft');
    const overdue = posted.filter(isOverdue);
    const due = posted.filter(i => Number(i.balanceDue) > 0);
    const sum = (rows, f) => rows.reduce((a, r) => a + (Number(f(r)) || 0), 0);

    const months = lastMonths(6);
    const thisMonth = months[5], lastMonth = months[4];
    const monthly = React.useMemo(() => months.map(m => ({
      ...m,
      billed: sum(posted.filter(i => monthKey(i.issueDate) === m.key), i => i.total),
      received: sum(payments.filter(p => monthKey(p.date) === m.key), p => p.amount),
    })), [invoices, payments, thisMonth.key]);
    const live = orders.filter(o => !['rejected', 'cancelled'].includes(group(o)));
    const ordersNow = live.filter(o => monthKey(o.createdAt) === thisMonth.key);
    const ordersBefore = live.filter(o => monthKey(o.createdAt) === lastMonth.key);

    const items = [];
    const add = (show, n, item) => { if (show && n > 0) items.push(item); };
    const oldest = (rows, f) => Math.max(...rows.map(r => daysSince(f(r))));
    const waited = (d) => (d === 0 ? 'oldest came today' : `oldest waiting ${count(d, 'day', 'days')}`);
    const urgent = pending.filter(o => o.priority === 'urgent').length;
    const onHold = new Set(production.filter(j => j.onHold && j.status !== 'cancelled' && j.stage !== 'done').map(j => j.jobNumber || j.jobId)).size;
    // same rule as the red "low" mark on Raw Materials & Stock
    const low = inventory.filter(i => (Number(i.currentStock) || 0) <= (Number(i.reorderLevel) || 1000));

    add(seesBills, overdue.length, { key: 'overdue', tone: 'red', title: `${count(overdue.length, 'bill is', 'bills are')} past the due date`, note: `${inr(sum(overdue, i => i.balanceDue))} to collect, oldest is ${count(Math.max(...overdue.map(i => daysSince(i.dueDate))), 'day', 'days')} late`, go: () => onInvoices('overdue') });
    add(has('orders.approve'), pending.length, { key: 'approve', tone: 'amber', title: `${count(pending.length, 'order', 'orders')} to approve`, note: [urgent ? `${urgent} urgent` : '', waited(oldest(pending, o => o.createdAt))].filter(Boolean).join(', '), go: () => onOrders({ status: 'pending' }) });
    add(has('billing.manage'), drafts.length, { key: 'drafts', tone: 'amber', title: `${count(drafts.length, 'draft bill', 'draft bills')} to check and send`, note: `${inr(sum(drafts, i => i.total))} in total`, go: () => onTab('bill_drafts') });
    if (more) {
      add(more.overtime !== undefined, more.overtime, { key: 'ot', tone: 'amber', title: `${count(more.overtime, 'overtime day', 'overtime days')} to approve`, note: 'This month', go: () => onTab('ot_approvals') });
      const asks = (more.leave || 0) + (more.corrections || 0);
      add(true, asks, { key: 'leave', tone: 'amber', title: `${count(asks, 'staff request', 'staff requests')} to answer`, note: [more.leave ? `${more.leave} leave` : '', more.corrections ? `${more.corrections} punch correction` : ''].filter(Boolean).join(', '), go: () => onTab('leave_requests') });
      add(true, more.readyItems, { key: 'dispatch', tone: 'blue', title: `${count(more.readyItems, 'item', 'items')} ready to dispatch`, note: `From ${count(more.readyOrders, 'order', 'orders')}`, go: () => onTab('dispatch_queue') });
    }
    add(has('production.plan'), approved.length, { key: 'plan', tone: 'blue', title: `${count(approved.length, 'approved order has', 'approved orders have')} no job card`, note: 'Create job cards to start production', go: () => onOrders({ status: 'approved' }) });
    add(has('production.plan'), onHold, { key: 'hold', tone: 'blue', title: `${count(onHold, 'job card is', 'job cards are')} on hold`, note: 'Resume or cancel them on the production floor', go: () => onTab('prod_floor') });
    add(has('inventory.view'), low.length, { key: 'stock', tone: 'blue', title: `${count(low.length, 'stock item is', 'stock items are')} at or below the reorder level`, note: low.slice(0, 2).map(i => i.name).join(', ') + (low.length > 2 ? ` and ${low.length - 2} more` : ''), go: () => onTab('inventory') });

    const openOrder = (o) => onOrders({ id: o.id });
    return (
      <div className="pb-16 animate-fade-in">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-5 pt-1">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">Welcome, {(me && me.name) || 'there'}</h1>
            <p className="text-sm text-slate-600">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
          </div>
          <div className="flex items-center gap-2">
            <SearchBox orders={orders} invoices={invoices} customers={customers} can={{ orders: has('orders.view'), bills: seesBills, drafts: has('billing.manage') }}
              onOrder={openOrder} onInvoice={(i) => (i.status === 'draft' ? onTab('bill_drafts') : onOpenInvoice(i))}
              onCustomer={(c) => (seesBills ? onLedger(c.id) : onOrders({ customer: c.company || c.name }))} />
            {has('orders.create') && <button type="button" onClick={() => onTab('place_order')} className="shrink-0 bg-brand-700 hover:bg-brand-800 text-white text-sm font-semibold px-4 py-2 rounded-xl cursor-pointer">+ New order</button>}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-4">
          <Figure label="Orders this month" value={ordersNow.length} note={`${ordersBefore.length} last month`} onClick={() => onOrders({})} />
          <Figure label="In production" value={working.length} note={`${ready.length} ready to dispatch`} onClick={() => onOrders({ status: 'in_production' })} />
          {seesBills ? (
            <React.Fragment>
              <Figure label="Billed this month" value={inr(monthly[5].billed)} note={`${inr(monthly[5].received)} received`} onClick={() => onInvoices('all')} />
              <Figure label="To collect" value={inr(sum(due, i => i.balanceDue))} tone={overdue.length ? 'red' : ''} note={overdue.length ? `${inr(sum(overdue, i => i.balanceDue))} is overdue` : `${count(due.length, 'open bill', 'open bills')}, none overdue`} onClick={() => onTab('outstanding_ledger')} />
            </React.Fragment>
          ) : (
            <React.Fragment>
              <Figure label="Awaiting approval" value={pending.length} note={urgent ? `${urgent} urgent` : 'None urgent'} onClick={() => onOrders({ status: 'pending' })} />
              <Figure label="Approved, not started" value={approved.length} note="No job card yet" onClick={() => onOrders({ status: 'approved' })} />
            </React.Fragment>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Attention items={items} failed={!!error} />
          <StageList orders={orders} onStage={(status) => onOrders({ status })} />
          {seesBills && <MoneyChart rows={monthly} />}
          <RecentOrders orders={orders} onOrder={openOrder} onAll={() => onOrders({})} />
        </div>
      </div>
    );
  }

  window.uBMS.OfficeDashboard = OfficeDashboard;
})();
