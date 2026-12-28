// Shared building blocks for the new modules + module router + order tracker
window.uBMS = window.uBMS || {};

// Wrapped so names here cannot clash with other script files (all share one global scope).
(function () {

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
// (object rest syntax is avoided in these browser-compiled files: Babel emits a
// shared top-level helper name that clashes between script files)
const omit = (obj, keys) => { const o = Object.assign({}, obj); keys.forEach(k => delete o[k]); return o; };
const inr = (n, digits = 2) => `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
const num = (n, digits = 0) => (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: digits });
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const fmtTime = (d) => (d ? new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '—');
const fmtDateTime = (d) => (d ? `${fmtDate(d)}, ${fmtTime(d)}` : '—');
const localInput = (d = new Date()) => {
  const x = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return x.toISOString().slice(0, 16);
};
const today = () => localInput().slice(0, 10);

function useApi(url, deps = []) {
  const [state, setState] = React.useState({ data: null, error: null, loading: true });
  const load = React.useCallback(async (silent) => {
    if (!silent) setState(s => ({ ...s, loading: true }));
    try {
      const data = await window.uBMS.api('GET', url);
      setState({ data, error: null, loading: false });
    } catch (e) {
      setState({ data: null, error: e.message, loading: false });
    }
  }, [url]);
  React.useEffect(() => { load(); }, [load, ...deps]);
  // refresh when anyone saves anything
  React.useEffect(() => {
    const h = () => load(true);
    window.addEventListener('ubms:data-changed', h);
    return () => window.removeEventListener('ubms:data-changed', h);
  }, [load]);
  return { ...state, reload: load };
}

function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4">
      <div>
        <h2 className="text-xl font-bold text-slate-900 tracking-tight">{title}</h2>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5 max-w-3xl">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

function Card({ children, className = '', title, actions }) {
  return (
    <section className={`bg-white border border-slate-200 rounded-2xl shadow-xs ${className}`}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-2">
          {title && <h3 className="text-sm font-bold text-slate-900">{title}</h3>}
          {actions}
        </div>
      )}
      <div className={title || actions ? 'px-4 pb-4' : 'p-4'}>{children}</div>
    </section>
  );
}

function Stat({ label, value, sub, tone }) {
  const color = tone === 'good' ? 'text-emerald-700' : tone === 'bad' ? 'text-rose-700' : tone === 'warn' ? 'text-amber-700' : 'text-slate-900';
  return (
    <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 shadow-xs">
      <div className="text-[12px] font-semibold text-slate-500">{label}</div>
      <div className={`text-lg font-bold mt-0.5 tabular-nums ${color}`}>{value}</div>
      {sub && <div className="text-[12px] text-slate-500 mt-0.5">{sub}</div>}
    </div>
  );
}

function Badge({ children, tone = 'slate' }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
    green: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    amber: 'bg-amber-50 text-amber-800 border-amber-200',
    red: 'bg-rose-50 text-rose-700 border-rose-200',
    blue: 'bg-brand-50 text-brand-700 border-brand-200',
    purple: 'bg-brand-50 text-brand-700 border-brand-200'
  };
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[12px] font-semibold whitespace-nowrap ${tones[tone] || tones.slate}`}>{children}</span>;
}

// The ⋯ button of a list row: actions that are not the row's next step.
// items: [{ label, run, danger }]
function RowMenu({ items, label }) {
  const [at, setAt] = React.useState(null);
  React.useEffect(() => {
    if (!at) return;
    const close = () => setAt(null);
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const events = [['keydown', onKey], ['scroll', close, true], ['resize', close], ['popstate', close]];
    events.forEach(([n, f, c]) => window.addEventListener(n, f, c));
    return () => events.forEach(([n, f, c]) => window.removeEventListener(n, f, c));
  }, [at]);
  const toggle = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const height = items.length * 34 + 10;
    setAt({ left: Math.max(8, r.right - 200), top: r.bottom + height + 8 > window.innerHeight ? r.top - height - 4 : r.bottom + 4 });
  };
  if (!items.length) return null;
  return (
    <>
      <button type="button" onClick={toggle} aria-haspopup="menu" aria-expanded={!!at} aria-label={`More actions for ${label}`} title="More" className="w-8 h-8 shrink-0 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 font-bold cursor-pointer">&#8943;</button>
      {at && ReactDOM.createPortal(
        <div className="fixed inset-0 z-50" onClick={(e) => { e.stopPropagation(); setAt(null); }}>
          <div role="menu" style={{ left: at.left, top: at.top, width: 200 }} className="fixed bg-white border border-slate-200 rounded-xl shadow-lg p-1">
            {items.map((s, i) => (
              <button key={s.label} type="button" role="menuitem" autoFocus={i === 0} onClick={s.run} className={`block w-full text-left px-3 py-2 rounded-lg text-xs font-medium cursor-pointer focus:outline-none ${s.danger ? 'text-rose-700 hover:bg-rose-50 focus:bg-rose-50' : 'text-slate-800 hover:bg-slate-50 focus:bg-slate-50'}`}>{s.label}</button>
            ))}
          </div>
        </div>, document.body)}
    </>
  );
}

function Btn(all) {
  const { children, kind = 'primary', className = '' } = all;
  const props = omit(all, ['children', 'kind', 'className']);
  const kinds = {
    primary: 'bg-brand-700 hover:bg-brand-800 text-white',
    secondary: 'bg-white hover:bg-slate-50 text-slate-800 border border-slate-300',
    danger: 'bg-white hover:bg-rose-50 text-rose-700 border border-rose-200',
    good: 'bg-brand-700 hover:bg-brand-800 text-white'
  };
  return (
    <button type="button" {...props} className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${kinds[kind]} ${className}`}>
      {children}
    </button>
  );
}

function Input(all) {
  const { label, hint, className = '' } = all;
  const props = omit(all, ['label', 'hint', 'className']);
  return (
    <label className={`block ${className}`}>
      {label && <span className="block text-[12px] font-semibold text-slate-600 mb-1">{label}</span>}
      <input {...props} className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-brand-600" />
      {hint && <span className="block text-[12px] text-slate-500 mt-0.5">{hint}</span>}
    </label>
  );
}

// Pick a person by typing part of their name (instead of a long dropdown).
// people: [{ id, name, role? }]; value: chosen id ('' when none).
// allLabel: when given, '' means everyone and the list starts with that choice.
function StaffSearch({ label = 'Staff', people, value, onChange, placeholder, allLabel, className = '' }) {
  placeholder = placeholder || allLabel || 'Type a name';
  const chosen = people.find(p => p.id === value);
  const [q, setQ] = React.useState(chosen ? chosen.name : '');
  const [open, setOpen] = React.useState(false);
  const [hi, setHi] = React.useState(0);
  const chosenRef = React.useRef(chosen);
  chosenRef.current = chosen;
  React.useEffect(() => { setQ(chosen ? chosen.name : ''); }, [value]);
  const term = chosen && q === chosen.name ? '' : q.trim().toLowerCase();
  const found = people.filter(p => !term || `${p.name} ${p.role || ''}`.toLowerCase().includes(term)).slice(0, 8);
  const matches = allLabel && !term ? [{ id: '', name: allLabel }, ...found] : found;
  const pick = (p) => { onChange(p.id); setQ(p.id ? p.name : ''); setOpen(false); };
  return (
    <div className={`relative ${className}`}>
      {label && <span className="block text-[12px] font-semibold text-slate-600 mb-1">{label}</span>}
      <input
        value={q} placeholder={placeholder} role="combobox" aria-expanded={open} aria-label={label || placeholder} autoComplete="off"
        onFocus={(e) => { setOpen(true); e.target.select(); }}
        onBlur={() => setTimeout(() => { setOpen(false); setQ(chosenRef.current ? chosenRef.current.name : ''); }, 150)}
        onChange={e => { setQ(e.target.value); setOpen(true); setHi(0); if (value && !allLabel) onChange(''); }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi(h => Math.min(h + 1, matches.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(h - 1, 0)); }
          else if (e.key === 'Enter' && open && matches[hi]) { e.preventDefault(); pick(matches[hi]); }
          else if (e.key === 'Escape') setOpen(false);
        }}
        className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-brand-600"
      />
      {open && (
        <ul role="listbox" className="absolute z-50 left-0 right-0 mt-1 max-h-64 overflow-auto bg-white border border-slate-200 rounded-xl shadow-lg p-1">
          {matches.map((p, i) => (
            <li key={p.id || '_all'} role="option" aria-selected={p.id === value}
              onMouseDown={(e) => { e.preventDefault(); pick(p); }} onMouseEnter={() => setHi(i)}
              className={`px-3 py-1.5 rounded-lg text-sm cursor-pointer flex justify-between gap-3 ${i === hi ? 'bg-slate-100' : ''}`}>
              <span className={p.id ? 'text-slate-900' : 'text-slate-500'}>{p.name}</span>{p.role && <span className="text-xs text-slate-500">{p.role}</span>}
            </li>
          ))}
          {!matches.length && <li className="px-3 py-1.5 text-sm text-slate-500">Nobody matches "{q}"</li>}
        </ul>
      )}
    </div>
  );
}

function Select(all) {
  const { label, children, className = '' } = all;
  const props = omit(all, ['label', 'children', 'className']);
  return (
    <label className={`block ${className}`}>
      {label && <span className="block text-[12px] font-semibold text-slate-600 mb-1">{label}</span>}
      <select {...props} className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-brand-600">
        {children}
      </select>
    </label>
  );
}

function Modal({ title, onClose, children, wide }) {
  React.useEffect(() => {
    const h = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  // Rendered into <body>: an animated parent would otherwise trap the overlay.
  return ReactDOM.createPortal(
    <div className="fixed inset-0 z-[60] bg-slate-900/40 flex items-start sm:items-center justify-center p-2 sm:p-6 overflow-y-auto" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" className={`bg-white rounded-2xl shadow-2xl w-full ${wide ? 'max-w-4xl' : 'max-w-lg'} my-4`}>
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-900 text-xl leading-none px-1" aria-label="Close">&times;</button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>,
    document.body
  );
}

function Empty({ children }) {
  return <div className="text-center text-xs text-slate-500 py-10">{children}</div>;
}

function Loading({ error }) {
  if (error) return <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">{error}</div>;
  return <div className="text-xs text-slate-500 py-10 text-center">Loading…</div>;
}

function Table({ head, children, empty }) {
  return (
    <div className="overflow-x-auto -mx-4 px-4">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-[12px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
            {head.map((h, i) => <th key={i} className={`py-2 pr-3 font-semibold whitespace-nowrap ${h && h.right ? 'text-right' : ''}`}>{h && h.label !== undefined ? h.label : h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
      {empty}
    </div>
  );
}

async function post(url, body, toast, okMsg) {
  try {
    const out = await window.uBMS.api('POST', url, body);
    if (okMsg && toast) toast(okMsg, 'success');
    // ask the app to reload; it then tells every open module to refresh
    window.dispatchEvent(new CustomEvent('ubms:saved', { detail: { endpoint: url } }));
    return out;
  } catch (e) {
    if (toast) toast(e.message, 'warning'); else alert(e.message);
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Order stage tracker (what customers see)
// ---------------------------------------------------------------------------
const STAGE_LABELS = window.uBMS.STAGE_LABELS; // js/data.js

function needsHandwork(item) {
  const yes = (v) => v && !/^\s*(none|no|-|n\/a)\s*$/i.test(String(v));
  return yes(item.dori) || yes(item.plastic) || Number(item.doriRate) > 0 || Number(item.plasticRate) > 0;
}

function orderProgress(order) {
  const stage = window.uBMS.orderStage(order);
  const hw = (order.items || []).some(needsHandwork);
  const keys = ['pending', 'approved', 'cutting', 'printing', 'punching', ...(hw ? ['handwork'] : []), 'ready_dispatch', 'dispatched', 'delivered'];
  const at = keys.indexOf(stage);
  return { stage, label: STAGE_LABELS[stage] || stage, keys, at, closed: stage === 'rejected' || stage === 'cancelled' };
}

function OrderTracker({ order, compact }) {
  const p = orderProgress(order);
  if (p.closed) return <Badge tone="red">{p.label}</Badge>;
  if (compact) {
    return (
      <div className="w-full min-w-[120px]" title={`Now: ${p.label}`}>
        <div className="flex gap-0.5" aria-hidden="true">
          {p.keys.map((k, i) => (
            <span key={k} className={`h-1.5 flex-1 rounded-full ${i < p.at ? 'bg-emerald-500' : i === p.at ? 'bg-brand-700' : 'bg-slate-200'}`} />
          ))}
        </div>
        <div className="sr-only">Step {p.at + 1} of {p.keys.length}</div>
      </div>
    );
  }
  return (
    <ol className="flex flex-wrap items-center gap-y-2">
      {p.keys.map((k, i) => (
        <li key={k} className="flex items-center">
          <span className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[12px] font-semibold ${i < p.at ? 'text-emerald-700' : i === p.at ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-300' : 'text-slate-400'}`}>
            <span className={`w-4 h-4 rounded-full text-[12px] flex items-center justify-center ${i < p.at ? 'bg-emerald-100' : i === p.at ? 'bg-white text-slate-900' : 'bg-slate-100'}`}>{i < p.at ? '✓' : i + 1}</span>
            {STAGE_LABELS[k]}
          </span>
          {i < p.keys.length - 1 && <span className="text-slate-300 mx-0.5">›</span>}
        </li>
      ))}
    </ol>
  );
}

// ---------------------------------------------------------------------------
// Live pipeline: every open order and where it is now
// ---------------------------------------------------------------------------
function OrderPipeline({ orders }) {
  const cols = ['pending', 'approved', 'cutting', 'printing', 'punching', 'handwork', 'ready_dispatch', 'dispatched'];
  const open = (orders || []).filter(o => !['delivered', 'rejected', 'cancelled'].includes(o.status));
  const by = (k) => open.filter(o => orderProgress(o).stage === k);
  return (
    <div>
      <PageHeader title="Live Order Pipeline" subtitle="Orders move between columns automatically as approval, production, handwork and dispatch entries are recorded." />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8 gap-3">
        {cols.map(k => (
          <div key={k} className="bg-slate-50 border border-slate-200 rounded-2xl p-2 min-h-[120px]">
            <div className="flex items-center justify-between px-1 pb-2">
              <span className="text-[12px] font-bold text-slate-700">{STAGE_LABELS[k]}</span>
              <Badge>{by(k).length}</Badge>
            </div>
            <div className="space-y-2">
              {by(k).map(o => (
                <div key={o.id} className="bg-white border border-slate-200 rounded-xl p-2 text-[12px]">
                  <div className="font-bold text-slate-900">{o.customerOrderId || o.id}</div>
                  <div className="text-slate-500 truncate">{o.customerCompany}</div>
                  <div className="text-slate-500">{(o.items || []).length} item(s) • {num((o.items || []).reduce((a, i) => a + (Number(i.quantity) || 0), 0))} pcs</div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Router for the new module tabs (used inside AdminPortal)
// ---------------------------------------------------------------------------
window.uBMS.MODULES = window.uBMS.MODULES || {};
window.uBMS.MODULES.order_pipeline = (p) => <OrderPipeline orders={p.orders} />;
// Each entry is a function (props) => element; it is wrapped in a component
// keyed by tab so every module keeps its own hooks.

function isModuleTab(tab) {
  return !!window.uBMS.MODULES[tab];
}

const moduleComponents = {};
function componentFor(tab) {
  if (!moduleComponents[tab]) {
    const render = window.uBMS.MODULES[tab];
    const C = (props) => render(props);
    C.displayName = `Module_${tab}`;
    moduleComponents[tab] = C;
  }
  return moduleComponents[tab];
}

function ModuleRouter(props) {
  if (!window.uBMS.MODULES[props.tab]) return null;
  const C = componentFor(props.tab);
  return <div className="animate-fade-in"><C key={props.tab} {...props} /></div>;
}

Object.assign(window.uBMS, {
  ui: { inr, num, fmtDate, fmtTime, fmtDateTime, localInput, today, useApi, PageHeader, Card, Stat, Badge, Btn, RowMenu, Input, Select, StaffSearch, Modal, Empty, Loading, Table, post },
  OrderTracker, orderProgress, isModuleTab, ModuleRouter
});

})();
