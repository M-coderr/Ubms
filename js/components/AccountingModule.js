// Accounting: overview & P&L, expenses, purchases & vendors, cash/bank book, profit per order, GST
window.uBMS = window.uBMS || {};

(function () {
  const { inr, num, fmtDate, today, useApi, PageHeader, Card, Stat, Badge, Btn, Input, Select, Modal, Empty, Loading, Table, post } = window.uBMS.ui;
  const can = (me, ...p) => !!(me && p.some(x => (me.permissions || []).includes(x)));

  function monthStart() { return today().slice(0, 8) + '01'; }
  function fyStart() {
    const d = new Date();
    const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; // Indian FY starts 1 April
    return `${y}-04-01`;
  }

  function RangePicker({ range, setRange }) {
    return (
      <div className="flex flex-wrap items-end gap-2">
        <Input label="From" type="date" value={range.from} onChange={e => setRange(r => ({ ...r, from: e.target.value }))} />
        <Input label="To" type="date" value={range.to} onChange={e => setRange(r => ({ ...r, to: e.target.value }))} />
        <Btn kind="secondary" onClick={() => setRange({ from: monthStart(), to: today() })}>This month</Btn>
        <Btn kind="secondary" onClick={() => setRange({ from: fyStart(), to: today() })}>This FY</Btn>
      </div>
    );
  }
  const qs = (r) => `from=${r.from || ''}&to=${r.to || ''}`;

  // -------------------------------------------------------------------------
  function Overview() {
    const [range, setRange] = React.useState({ from: monthStart(), to: today() });
    const { data, error, loading } = useApi(`/api/accounting/overview?${qs(range)}`);
    return (
      <div>
        <PageHeader title="Accounts Overview" subtitle="Profit & loss for the chosen period, money in hand and in the bank, what customers owe and what you owe suppliers." actions={<RangePicker range={range} setRange={setRange} />} />
        {loading || error ? <Loading error={error} /> : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
              <Stat label="Sales (before GST)" value={inr(data.pnl.income.sales, 0)} sub={`${data.pnl.income.invoices} bill(s)`} />
              <Stat label="Net profit" value={inr(data.pnl.netProfit, 0)} sub={`${data.pnl.margin}% of sales`} tone={data.pnl.netProfit >= 0 ? 'good' : 'bad'} />
              <Stat label="Cash + bank now" value={inr(data.cash + data.bank, 0)} sub={`Cash ${inr(data.cash, 0)} • Bank ${inr(data.bank, 0)}`} />
              <Stat label="Customers owe you" value={inr(data.receivables, 0)} tone="warn" />
              <Stat label="You owe suppliers" value={inr(data.payables, 0)} tone={data.payables > 0 ? 'warn' : undefined} />
            </div>
            {data.draftInvoices > 0 && <div className="text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-3 py-2 mb-4">{data.draftInvoices} auto bill(s) are waiting for review and are not counted in sales yet.</div>}
            <Card title="Profit & Loss">
              <table className="w-full text-sm max-w-xl">
                <tbody className="divide-y divide-slate-100">
                  <tr><td className="py-1.5">Sales</td><td className="py-1.5 text-right tabular-nums">{inr(data.pnl.income.sales)}</td></tr>
                  <tr><td className="py-1.5 text-slate-600">Less: purchases (paper, ink, material)</td><td className="py-1.5 text-right tabular-nums">− {inr(data.pnl.directCosts.purchases)}</td></tr>
                  <tr className="font-semibold"><td className="py-1.5">Gross profit</td><td className="py-1.5 text-right tabular-nums">{inr(data.pnl.grossProfit)}</td></tr>
                  {Object.entries(data.pnl.expenses.byCategory).map(([k, v]) => (
                    <tr key={k}><td className="py-1.5 text-slate-600">Less: {k}</td><td className="py-1.5 text-right tabular-nums">− {inr(v)}</td></tr>
                  ))}
                  <tr><td className="py-1.5 text-slate-600">Less: salaries paid</td><td className="py-1.5 text-right tabular-nums">− {inr(data.pnl.expenses.salaries)}</td></tr>
                  <tr><td className="py-1.5 text-slate-600">Less: handwork piece wages</td><td className="py-1.5 text-right tabular-nums">− {inr(data.pnl.directCosts.handworkLabour)}</td></tr>
                  <tr className={`font-bold ${data.pnl.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}><td className="py-2">Net profit</td><td className="py-2 text-right tabular-nums">{inr(data.pnl.netProfit)}</td></tr>
                </tbody>
              </table>
              <p className="text-[12px] text-slate-500 mt-2">{data.pnl.note}</p>
            </Card>
          </>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  function Expenses({ me, showToast }) {
    const meta = useApi('/api/accounting/meta');
    const list = useApi('/api/expenses');
    const [form, setForm] = React.useState({ date: today(), category: '', amount: '', mode: 'Cash', paidTo: '', billNo: '', notes: '' });
    const [range, setRange] = React.useState({ from: monthStart(), to: today() });
    const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
    if (meta.loading || list.loading) return <Loading error={meta.error || list.error} />;
    if (list.error) return <Loading error={list.error} />;
    const rows = list.data.filter(e => (!range.from || e.date >= range.from) && (!range.to || e.date <= range.to));
    const byCat = rows.reduce((a, e) => ({ ...a, [e.category]: (a[e.category] || 0) + e.amount }), {});
    const canEdit = can(me, 'accounting.manage');
    return (
      <div>
        <PageHeader title="Expenses" subtitle="Electricity, rent, repairs, transport and other running costs." actions={<RangePicker range={range} setRange={setRange} />} />
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          {canEdit && (
            <Card title="Add expense">
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <Input label="Date" type="date" value={form.date} onChange={e => set('date', e.target.value)} />
                  <Input label="Amount ₹" type="number" inputMode="decimal" value={form.amount} onChange={e => set('amount', e.target.value)} />
                </div>
                <Select label="Category" value={form.category} onChange={e => set('category', e.target.value)}>
                  <option value="">Choose…</option>
                  {meta.data.expenseCategories.map(c => <option key={c}>{c}</option>)}
                </Select>
                <div className="grid grid-cols-2 gap-2">
                  <Select label="Paid by" value={form.mode} onChange={e => set('mode', e.target.value)}>
                    {meta.data.payModes.map(m => <option key={m}>{m}</option>)}
                  </Select>
                  <Input label="Bill no." value={form.billNo} onChange={e => set('billNo', e.target.value)} />
                </div>
                <Input label="Paid to" value={form.paidTo} onChange={e => set('paidTo', e.target.value)} />
                <Input label="Notes" value={form.notes} onChange={e => set('notes', e.target.value)} />
                <Btn disabled={!form.amount || !form.category} onClick={async () => {
                  await post('/api/accounting/expenses', form, showToast, 'Expense saved');
                  setForm(f => ({ ...f, amount: '', paidTo: '', billNo: '', notes: '' }));
                  list.reload(true);
                }}>Save expense</Btn>
              </div>
            </Card>
          )}
          <Card title={`Expenses (${inr(rows.reduce((a, e) => a + e.amount, 0), 0)})`} className={canEdit ? 'xl:col-span-2' : 'xl:col-span-3'}>
            <div className="flex flex-wrap gap-1.5 mb-3">{Object.entries(byCat).map(([k, v]) => <Badge key={k}>{k}: {inr(v, 0)}</Badge>)}</div>
            <Table head={['Date', 'Category', 'Paid to', 'Mode', { label: 'Amount', right: true }, 'By', '']} empty={!rows.length && <Empty>No expenses in this period.</Empty>}>
              {rows.map(e => (
                <tr key={e.id}>
                  <td className="py-2 pr-3 whitespace-nowrap">{fmtDate(e.date)}</td>
                  <td className="py-2 pr-3">{e.category}{e.notes && <div className="text-slate-500">{e.notes}</div>}</td>
                  <td className="py-2 pr-3">{e.paidTo}{e.billNo && <div className="text-slate-500">Bill {e.billNo}</div>}</td>
                  <td className="py-2 pr-3">{e.mode}</td>
                  <td className="py-2 pr-3 text-right tabular-nums font-semibold">{inr(e.amount)}</td>
                  <td className="py-2 pr-3">{e.enteredBy}</td>
                  <td className="py-2 pr-3">{canEdit && <button className="text-rose-600 text-xs" onClick={async () => {
                    if (!confirm('Delete this expense?')) return;
                    await window.uBMS.api('DELETE', `/api/accounting/expenses/${encodeURIComponent(e.id)}`); list.reload(true);
                  }}>Delete</button>}</td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  function PurchaseModal({ vendors, catalogs, payModes, onClose, showToast }) {
    const [form, setForm] = React.useState({ vendorId: vendors[0] ? vendors[0].id : '', billNo: '', date: today(), taxRate: 18, otherCharges: 0, paidAmount: '', paymentMode: 'Bank Transfer', notes: '', updateRates: false });
    const [items, setItems] = React.useState([{ name: '', category: 'Paper & Board', catalogId: '', qty: '', unit: 'Sheets', rate: '' }]);
    const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
    const setItem = (i, k, v) => setItems(list => list.map((x, j) => {
      if (j !== i) return x;
      const next = { ...x, [k]: v };
      if (k === 'catalogId' && v) { const c = catalogs.find(c => c.id === v); if (c) { next.name = `${c.code} ${c.name} ${c.gsm || ''}GSM`.trim(); next.unit = 'Sheets'; next.rate = next.rate || c.sheetRate; } }
      return next;
    }));
    const sub = items.reduce((a, i) => a + (Number(i.qty) || 0) * (Number(i.rate) || 0), 0);
    const tax = sub * (Number(form.taxRate) || 0) / 100;
    return (
      <Modal title="Enter supplier bill" onClose={() => onClose(false)} wide>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Select label="Vendor" value={form.vendorId} onChange={e => set('vendorId', e.target.value)}>{vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</Select>
          <Input label="Bill no." value={form.billNo} onChange={e => set('billNo', e.target.value)} />
          <Input label="Bill date" type="date" value={form.date} onChange={e => set('date', e.target.value)} />
          <Input label="GST %" type="number" value={form.taxRate} onChange={e => set('taxRate', e.target.value)} />
        </div>
        <div className="mt-4 space-y-2">
          {items.map((it, i) => (
            <div key={i} className="grid grid-cols-12 gap-2 items-end">
              <Select className="col-span-12 md:col-span-3" label={i === 0 ? 'Paper catalog (adds stock)' : ''} value={it.catalogId} onChange={e => setItem(i, 'catalogId', e.target.value)}>
                <option value="">— not a paper sheet —</option>
                {catalogs.map(c => <option key={c.id} value={c.id}>{c.code} • {c.name} {c.gsm}GSM</option>)}
              </Select>
              <Input className="col-span-12 md:col-span-3" label={i === 0 ? 'Item' : ''} value={it.name} onChange={e => setItem(i, 'name', e.target.value)} />
              <Input className="col-span-4 md:col-span-2" label={i === 0 ? 'Qty' : ''} type="number" value={it.qty} onChange={e => setItem(i, 'qty', e.target.value)} />
              <Input className="col-span-3 md:col-span-1" label={i === 0 ? 'Unit' : ''} value={it.unit} onChange={e => setItem(i, 'unit', e.target.value)} />
              <Input className="col-span-4 md:col-span-2" label={i === 0 ? 'Rate ₹' : ''} type="number" step="0.01" value={it.rate} onChange={e => setItem(i, 'rate', e.target.value)} />
              <button className="col-span-1 text-rose-600 text-xs pb-2" onClick={() => setItems(l => l.filter((_, j) => j !== i))} aria-label="Remove line">✕</button>
            </div>
          ))}
          <Btn kind="secondary" onClick={() => setItems(l => [...l, { name: '', category: 'Raw Material', catalogId: '', qty: '', unit: 'Nos', rate: '' }])}>+ Add line</Btn>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
          <Input label="Freight / other ₹" type="number" value={form.otherCharges} onChange={e => set('otherCharges', e.target.value)} />
          <Input label="Paid now ₹" type="number" value={form.paidAmount} onChange={e => set('paidAmount', e.target.value)} />
          <Select label="Paid by" value={form.paymentMode} onChange={e => set('paymentMode', e.target.value)}>{payModes.map(m => <option key={m}>{m}</option>)}</Select>
          <Input label="Notes" value={form.notes} onChange={e => set('notes', e.target.value)} />
        </div>
        <label className="flex items-center gap-2 text-xs mt-3"><input type="checkbox" checked={form.updateRates} onChange={e => set('updateRates', e.target.checked)} /> Update the paper catalog sheet rate to this bill's rate (used for job costing)</label>
        <div className="text-right text-sm mt-3 tabular-nums">Subtotal {inr(sub)} • GST {inr(tax)} • <strong>Total {inr(sub + tax + (Number(form.otherCharges) || 0))}</strong></div>
        <div className="flex justify-end gap-2 mt-4">
          <Btn kind="secondary" onClick={() => onClose(false)}>Cancel</Btn>
          <Btn onClick={async () => { await post('/api/accounting/purchases', { ...form, items }, showToast, 'Purchase saved'); onClose(true); }}>Save bill</Btn>
        </div>
      </Modal>
    );
  }

  function Purchases({ me, catalogs, showToast }) {
    const meta = useApi('/api/accounting/meta');
    const vendors = useApi('/api/vendors');
    const purchases = useApi('/api/purchases');
    const [showNew, setShowNew] = React.useState(false);
    const [vendor, setVendor] = React.useState({ name: '', phone: '', gstin: '', address: '' });
    const [payFor, setPayFor] = React.useState(null);
    const [pay, setPay] = React.useState({ amount: '', mode: 'Bank Transfer', date: today(), ref: '' });
    if (meta.loading || vendors.loading || purchases.loading) return <Loading error={meta.error || vendors.error || purchases.error} />;
    if (vendors.error || purchases.error) return <Loading error={vendors.error || purchases.error} />;
    const canEdit = can(me, 'accounting.manage');
    const owed = purchases.data.reduce((a, p) => a + (p.balance || 0), 0);
    return (
      <div>
        <PageHeader title="Purchases & Vendors" subtitle="Supplier bills. Paper lines linked to a catalog add sheets to stock automatically."
          actions={canEdit && <Btn disabled={!vendors.data.length} onClick={() => setShowNew(true)}>+ Enter supplier bill</Btn>} />
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <Card title={`Supplier bills • you owe ${inr(owed, 0)}`} className="xl:col-span-2">
            <Table head={['Date', 'Vendor', 'Bill', 'Items', { label: 'Total', right: true }, { label: 'Balance', right: true }, 'Status', '']} empty={!purchases.data.length && <Empty>No supplier bills yet.</Empty>}>
              {purchases.data.map(p => (
                <tr key={p.id} className="align-top">
                  <td className="py-2 pr-3 whitespace-nowrap">{fmtDate(p.date)}</td>
                  <td className="py-2 pr-3">{p.vendorName}</td>
                  <td className="py-2 pr-3">{p.billNo || '—'}</td>
                  <td className="py-2 pr-3">{p.items.map(i => `${i.name} × ${num(i.qty)}`).join(', ')}{p.stockAdded && <div><Badge tone="green">stock added</Badge></div>}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{inr(p.total)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{inr(p.balance)}</td>
                  <td className="py-2 pr-3"><Badge tone={p.status === 'paid' ? 'green' : p.status === 'partial' ? 'amber' : 'red'}>{p.status}</Badge></td>
                  <td className="py-2 pr-3 whitespace-nowrap">{canEdit && p.balance > 0 && <button className="text-xs underline" onClick={() => { setPayFor(p); setPay({ amount: p.balance, mode: 'Bank Transfer', date: today(), ref: '' }); }}>Pay</button>}</td>
                </tr>
              ))}
            </Table>
          </Card>
          <Card title="Vendors">
            {canEdit && (
              <div className="space-y-2 mb-3">
                <Input label="Name" value={vendor.name} onChange={e => setVendor(v => ({ ...v, name: e.target.value }))} />
                <div className="grid grid-cols-2 gap-2">
                  <Input label="Phone" value={vendor.phone} onChange={e => setVendor(v => ({ ...v, phone: e.target.value }))} />
                  <Input label="GSTIN" value={vendor.gstin} onChange={e => setVendor(v => ({ ...v, gstin: e.target.value }))} />
                </div>
                <Input label="Address" value={vendor.address} onChange={e => setVendor(v => ({ ...v, address: e.target.value }))} />
                <Btn disabled={!vendor.name} onClick={async () => { await post('/api/accounting/vendors', vendor, showToast, 'Vendor saved'); setVendor({ name: '', phone: '', gstin: '', address: '' }); vendors.reload(true); }}>Add vendor</Btn>
              </div>
            )}
            <div className="divide-y divide-slate-100 text-xs">
              {vendors.data.map(v => <div key={v.id} className="py-2"><div className="font-semibold">{v.name}</div><div className="text-slate-500">{v.phone} {v.gstin && `• ${v.gstin}`}</div></div>)}
              {!vendors.data.length && <Empty>Add your paper and ink suppliers first.</Empty>}
            </div>
          </Card>
        </div>
        {showNew && <PurchaseModal vendors={vendors.data} catalogs={catalogs || []} payModes={meta.data.payModes} showToast={showToast} onClose={(s) => { setShowNew(false); if (s) purchases.reload(true); }} />}
        {payFor && (
          <Modal title={`Pay ${payFor.vendorName}`} onClose={() => setPayFor(null)}>
            <div className="space-y-3">
              <Input label="Amount ₹" type="number" value={pay.amount} onChange={e => setPay(p => ({ ...p, amount: e.target.value }))} />
              <Select label="Mode" value={pay.mode} onChange={e => setPay(p => ({ ...p, mode: e.target.value }))}>{meta.data.payModes.map(m => <option key={m}>{m}</option>)}</Select>
              <Input label="Date" type="date" value={pay.date} onChange={e => setPay(p => ({ ...p, date: e.target.value }))} />
              <Input label="Reference / UTR / cheque no." value={pay.ref} onChange={e => setPay(p => ({ ...p, ref: e.target.value }))} />
              <Btn onClick={async () => { await post(`/api/accounting/purchases/${encodeURIComponent(payFor.id)}/pay`, pay, showToast, 'Payment saved'); setPayFor(null); purchases.reload(true); }}>Save payment</Btn>
            </div>
          </Modal>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  function CashBook({ me, showToast }) {
    const [range, setRange] = React.useState({ from: monthStart(), to: today() });
    const [acc, setAcc] = React.useState('cash');
    const { data, error, loading, reload } = useApi(`/api/accounting/cashbook?${qs(range)}`);
    const meta = useApi('/api/accounting/meta');
    const [form, setForm] = React.useState({ date: today(), type: 'in', amount: '', narration: '' });
    const [opening, setOpening] = React.useState(null);
    if (loading || error || meta.loading) return <Loading error={error} />;
    const book = data[acc];
    const canEdit = can(me, 'accounting.manage');
    return (
      <div>
        <PageHeader title="Cash & Bank Book" subtitle="Every receipt and payment in one place: customer receipts, expenses, supplier payments, salaries and manual entries." actions={<RangePicker range={range} setRange={setRange} />} />
        <div className="flex gap-2 mb-3">
          {['cash', 'bank'].map(a => <button key={a} onClick={() => setAcc(a)} className={`px-4 py-1.5 rounded-xl text-xs font-semibold ${acc === a ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-300' : 'bg-white border border-slate-200'}`}>{a === 'cash' ? 'Cash book' : 'Bank book'}</button>)}
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <Stat label="Opening" value={inr(book.opening, 0)} />
          <Stat label="Money in" value={inr(book.totalIn, 0)} tone="good" />
          <Stat label="Money out" value={inr(book.totalOut, 0)} tone="bad" />
          <Stat label="Closing" value={inr(book.closing, 0)} />
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
          <Card className="xl:col-span-3">
            <Table head={['Date', 'Particulars', 'Source', { label: 'In', right: true }, { label: 'Out', right: true }, { label: 'Balance', right: true }, '']} empty={!book.entries.length && <Empty>No entries in this period.</Empty>}>
              {book.entries.map((r, i) => (
                <tr key={i}>
                  <td className="py-1.5 pr-3 whitespace-nowrap">{fmtDate(r.date)}</td>
                  <td className="py-1.5 pr-3">{r.narration}</td>
                  <td className="py-1.5 pr-3 text-slate-500">{r.source}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums text-emerald-700">{r.type === 'in' ? inr(r.amount) : ''}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums text-rose-700">{r.type === 'out' ? inr(r.amount) : ''}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums font-semibold">{inr(r.balance)}</td>
                  <td className="py-1.5 pr-3">{canEdit && r.manual && <button className="text-rose-600 text-xs" onClick={async () => { if (!confirm('Delete entry?')) return; await window.uBMS.api('DELETE', `/api/accounting/cash_book/${encodeURIComponent(r.ref)}`); reload(true); }}>Delete</button>}</td>
                </tr>
              ))}
            </Table>
          </Card>
          {canEdit && (
            <div className="space-y-4">
              <Card title={`Manual ${acc} entry`}>
                <div className="space-y-2">
                  <Select label="Type" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}><option value="in">Money in</option><option value="out">Money out</option></Select>
                  <Input label="Date" type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} />
                  <Input label="Amount ₹" type="number" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} />
                  <Input label="Narration" placeholder="e.g. Cash deposited in bank" value={form.narration} onChange={e => setForm(f => ({ ...f, narration: e.target.value }))} />
                  <Btn disabled={!form.amount} onClick={async () => { await post('/api/accounting/cashbook', { ...form, account: acc }, showToast, 'Entry saved'); setForm(f => ({ ...f, amount: '', narration: '' })); reload(true); }}>Save</Btn>
                </div>
              </Card>
              <Card title="Opening balances">
                {opening === null ? (
                  <Btn kind="secondary" onClick={() => setOpening({ openingCash: meta.data.opening.openingCash || 0, openingBank: meta.data.opening.openingBank || 0 })}>Set opening balances</Btn>
                ) : (
                  <div className="space-y-2">
                    <Input label="Cash ₹" type="number" value={opening.openingCash} onChange={e => setOpening(o => ({ ...o, openingCash: Number(e.target.value) }))} />
                    <Input label="Bank ₹" type="number" value={opening.openingBank} onChange={e => setOpening(o => ({ ...o, openingBank: Number(e.target.value) }))} />
                    <Btn onClick={async () => { await post('/api/settings/accounts_opening', opening, showToast, 'Opening balances saved'); setOpening(null); reload(true); meta.reload(true); }}>Save</Btn>
                  </div>
                )}
              </Card>
            </div>
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  function OrderProfit() {
    const { data, error, loading } = useApi('/api/accounting/order-profit');
    if (loading || error) return <Loading error={error} />;
    const rows = data.orders;
    const sum = (k) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
    return (
      <div>
        <PageHeader title="Profit per Order" subtitle="Billed value (or order value until billed) minus production cost (paper + material + labour) and handwork cost."
          actions={<Btn kind="secondary" onClick={() => window.uBMS.downloadCsv('profit-per-order.csv', [['Order', 'Customer', 'Status', 'Revenue', 'Basis', 'Paper', 'Material', 'Labour', 'Handwork', 'Total cost', 'Profit', 'Margin %'],
            ...rows.map(r => [r.customerOrderId, r.customer, r.status, r.revenue, r.revenueBasis, r.paper, r.material, r.labour, r.handworkCost, r.totalCost, r.profit, r.margin])])}>Export CSV</Btn>} />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <Stat label="Revenue" value={inr(sum('revenue'), 0)} />
          <Stat label="Production cost" value={inr(sum('productionCost'), 0)} />
          <Stat label="Handwork cost" value={inr(sum('handworkCost'), 0)} />
          <Stat label="Profit" value={inr(sum('profit'), 0)} tone={sum('profit') >= 0 ? 'good' : 'bad'} />
        </div>
        <Card>
          <Table head={['Order', 'Customer', 'Status', { label: 'Revenue', right: true }, { label: 'Paper', right: true }, { label: 'Material', right: true }, { label: 'Labour', right: true }, { label: 'Handwork', right: true }, { label: 'Profit', right: true }, { label: 'Margin', right: true }]}
            empty={!rows.length && <Empty>No orders in production yet.</Empty>}>
            {rows.map(r => (
              <tr key={r.orderId}>
                <td className="py-2 pr-3 font-semibold">{r.customerOrderId}</td>
                <td className="py-2 pr-3">{r.customer}</td>
                <td className="py-2 pr-3">{window.uBMS.orderStageLabel(r)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{inr(r.revenue)}<div className="text-[12px] text-slate-500">{r.revenueBasis}</div></td>
                <td className="py-2 pr-3 text-right tabular-nums">{inr(r.paper)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{inr(r.material)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{inr(r.labour)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{inr(r.handworkCost)}</td>
                <td className={`py-2 pr-3 text-right tabular-nums font-bold ${r.profit < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{inr(r.profit)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{r.margin}%</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    );
  }

  function Gst() {
    const [range, setRange] = React.useState({ from: monthStart(), to: today() });
    const { data, error, loading } = useApi(`/api/accounting/gst?${qs(range)}`);
    return (
      <div>
        <PageHeader title="GST Summary" subtitle="Output GST on finalized bills minus input GST on supplier bills. Use it to cross-check before filing; it is not a GSTR return." actions={<RangePicker range={range} setRange={setRange} />} />
        {loading || error ? <Loading error={error} /> : (
          <>
            <div className="grid grid-cols-3 gap-3 mb-4">
              <Stat label="Output GST (sales)" value={inr(data.outputTax)} />
              <Stat label="Input GST (purchases)" value={inr(data.inputTax)} />
              <Stat label="Net GST payable" value={inr(data.netPayable)} tone={data.netPayable > 0 ? 'warn' : 'good'} />
            </div>
            <Card title="Sales by GST rate">
              <Table head={['Rate', { label: 'Bills', right: true }, { label: 'Taxable value', right: true }, { label: 'GST', right: true }]} empty={!Object.keys(data.salesByRate).length && <Empty>No bills in this period.</Empty>}>
                {Object.entries(data.salesByRate).map(([k, v]) => (
                  <tr key={k}><td className="py-2 pr-3">{k}</td><td className="py-2 pr-3 text-right">{v.invoices}</td><td className="py-2 pr-3 text-right tabular-nums">{inr(v.taxable)}</td><td className="py-2 pr-3 text-right tabular-nums">{inr(v.tax)}</td></tr>
                ))}
              </Table>
            </Card>
          </>
        )}
      </div>
    );
  }

  window.uBMS.MODULES.acc_overview = (p) => <Overview {...p} />;
  window.uBMS.MODULES.acc_expenses = (p) => <Expenses {...p} />;
  window.uBMS.MODULES.acc_purchases = (p) => <Purchases {...p} />;
  window.uBMS.MODULES.acc_cashbook = (p) => <CashBook {...p} />;
  window.uBMS.MODULES.acc_order_profit = (p) => <OrderProfit {...p} />;
  window.uBMS.MODULES.acc_gst = (p) => <Gst {...p} />;
})();
