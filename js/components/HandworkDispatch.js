// Handwork batches + costing, dispatch queue, and automatic bills to review
window.uBMS = window.uBMS || {};

(function () {
  const { inr, num, fmtDate, fmtDateTime, today, useApi, PageHeader, Card, Stat, Badge, Btn, Input, Select, Modal, Empty, Loading, Table, post } = window.uBMS.ui;
  const can = (me, ...p) => !!(me && p.some(x => (me.permissions || []).includes(x)));

  // -------------------------------------------------------------------------
  // Handwork
  // -------------------------------------------------------------------------
  function HandworkEntryModal({ batch, board, me, onClose, showToast }) {
    const people = board.karigars.length ? board.karigars : board.allStaff;
    const [form, setForm] = React.useState({ karigarId: batch.karigarId || (people[0] ? people[0].id : ''), pieces: '', date: today(), notes: '', rate: '' });
    const [showAll, setShowAll] = React.useState(!board.karigars.length);
    const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
    const left = Math.max(0, batch.requiredQty - (batch.completedQty || 0));
    const list = showAll ? board.allStaff : board.karigars;
    return (
      <Modal title={`Handwork entry — ${batch.itemName}`} onClose={() => onClose(false)}>
        <div className="text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 mb-3">
          Order {batch.customerOrderId} • {batch.customerCompany}<br />
          Dori: <strong>{batch.dori || 'None'}</strong> • Plastic: <strong>{batch.plastic || 'None'}</strong><br />
          Done {num(batch.completedQty)} of {num(batch.requiredQty)} • <strong>{num(left)} left</strong>
          {batch.limitQty ? <> • alert above {num(batch.limitQty)}</> : null}
        </div>
        <div className="space-y-3">
          {batch.karigarId ? (
            <div className="text-xs">Karigar: <strong>{batch.karigarName}</strong> (assigned)</div>
          ) : (
            <Select label="Karigar" value={form.karigarId} onChange={e => set('karigarId', e.target.value)}>
              {list.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}
            </Select>
          )}
          {!batch.karigarId && board.karigars.length > 0 && (
            <label className="flex items-center gap-2 text-[11px] text-slate-600"><input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} /> Show all staff</label>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Input label="Finished pieces" type="number" min="1" inputMode="numeric" value={form.pieces} onChange={e => set('pieces', e.target.value)} />
            <Input label="Date" type="date" value={form.date} onChange={e => set('date', e.target.value)} />
          </div>
          {can(me, 'handwork.costing') && (
            <Input label={`Piece rate ₹ (default ${inr(batch.labourRatePerPiece)})`} type="number" step="0.01" value={form.rate} onChange={e => set('rate', e.target.value)} hint="Leave empty to use the default rate" />
          )}
          <Input label="Notes" value={form.notes} onChange={e => set('notes', e.target.value)} />
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Btn kind="secondary" onClick={() => onClose(false)}>Cancel</Btn>
          <Btn disabled={!form.pieces || !form.karigarId} onClick={async () => {
            await post('/api/handwork/entry', { batchId: batch.id, ...form, pieces: Number(form.pieces) }, showToast, 'Handwork recorded');
            onClose(true);
          }}>Save</Btn>
        </div>
      </Modal>
    );
  }

  function AssignModal({ batch, board, me, onClose, showToast }) {
    const [showAll, setShowAll] = React.useState(!board.karigars.length);
    const list = showAll ? board.allStaff : board.karigars;
    const [karigarId, setKarigarId] = React.useState(batch.karigarId || (list[0] ? list[0].id : ''));
    const [rate, setRate] = React.useState('');
    return (
      <Modal title={`Assign karigar — ${batch.itemName}`} onClose={() => onClose(false)}>
        <div className="text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 mb-3">
          Order {batch.customerOrderId} • {batch.customerCompany}<br />
          {num(batch.requiredQty)} tags • the biller is alerted above {num(batch.limitQty || batch.requiredQty)}
        </div>
        <div className="space-y-3">
          <Select label="Karigar (one per item)" value={karigarId} onChange={e => setKarigarId(e.target.value)}>
            {list.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}
          </Select>
          {board.karigars.length > 0 && (
            <label className="flex items-center gap-2 text-[11px] text-slate-600"><input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} /> Show all staff</label>
          )}
          {can(me, 'handwork.costing') && (
            <Input label={`Piece rate ₹ (default ${inr(batch.labourRatePerPiece)})`} type="number" step="0.01" value={rate} onChange={e => setRate(e.target.value)} hint="Leave empty to keep the default rate" />
          )}
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Btn kind="secondary" onClick={() => onClose(false)}>Cancel</Btn>
          <Btn disabled={!karigarId} onClick={async () => {
            await post('/api/handwork/assign', { batchId: batch.id, karigarId, ...(rate !== '' ? { rate: Number(rate) } : {}) }, showToast, 'Karigar assigned — it is on their phone now');
            onClose(true);
          }}>Assign</Btn>
        </div>
      </Modal>
    );
  }

  function HandworkBoard({ me, showToast }) {
    const { data, error, loading, reload } = useApi('/api/handwork/board');
    const [filter, setFilter] = React.useState('open');
    const [entry, setEntry] = React.useState(null);
    const [assign, setAssign] = React.useState(null);
    if (loading || error) return <Loading error={error} />;
    const canAssign = can(me, 'handwork.update', 'production.plan');
    const batches = data.batches.filter(b => (filter === 'open' ? b.status !== 'completed' : filter === 'done' ? b.status === 'completed' : true));
    const canEdit = can(me, 'handwork.update');
    return (
      <div>
        <PageHeader
          title="Handwork"
          subtitle="An item appears here when all its pcs are punched. Assign one karigar per item; the karigar enters the tags made on their phone. Billing and handwork costing use that number."
          actions={<Btn kind="secondary" onClick={() => reload()}>Refresh</Btn>}
        />
        <div className="flex gap-2 mb-4">
          {[['open', 'Open'], ['done', 'Completed'], ['all', 'All']].map(([k, l]) => (
            <button key={k} onClick={() => setFilter(k)} className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${filter === k ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200'}`}>{l}</button>
          ))}
        </div>
        {!batches.length && <Card><Empty>No handwork batches here.</Empty></Card>}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {batches.map(b => {
            const pct = b.requiredQty ? Math.min(100, Math.round((b.completedQty || 0) / b.requiredQty * 100)) : 0;
            return (
              <Card key={b.id}>
                <div className="flex gap-3">
                  {b.image ? <img src={b.image} alt="" className="w-14 h-14 rounded-xl object-cover border border-slate-200" /> : <div className="w-14 h-14 rounded-xl bg-slate-100" />}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-slate-900">{b.itemName}</span>
                      <Badge tone={b.status === 'completed' ? 'green' : b.status === 'in_progress' ? 'blue' : 'amber'}>{b.status.replace('_', ' ')}</Badge>
                    </div>
                    <div className="text-xs text-slate-600">Order {b.customerOrderId} • {b.customerCompany}</div>
                    <div className="text-xs text-slate-600">Dori: {b.dori || 'None'} • Plastic: {b.plastic || 'None'}</div>
                    <div className="text-xs mt-0.5">{b.karigarName ? <>Karigar: <strong>{b.karigarName}</strong></> : <span className="text-amber-700 font-semibold">No karigar assigned</span>}
                      {b.overLimit && <> <Badge tone="red">over {num(b.limitQty)}</Badge></>}</div>
                  </div>
                </div>
                <div className="mt-3">
                  <div className="flex justify-between text-[11px] text-slate-600 mb-1"><span>{num(b.completedQty)} / {num(b.requiredQty)} pcs</span><span>{pct}%</span></div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden"><div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
                </div>
                {b.entries.length > 0 && (
                  <div className="mt-2 text-[11px] text-slate-600">
                    {b.entries.slice(0, 4).map(e => <div key={e.id}>{fmtDate(e.date)} — {e.karigarName}: {num(e.pieces)} pcs{e.amount !== undefined ? ` (${inr(e.amount)})` : ''}</div>)}
                    {b.entries.length > 4 && <div>+ {b.entries.length - 4} more</div>}
                  </div>
                )}
                {(canEdit || canAssign) && b.status !== 'completed' && (
                  <div className="flex flex-wrap gap-2 mt-3">
                    {canAssign && <Btn kind={b.karigarId ? 'secondary' : 'primary'} onClick={() => setAssign(b)}>{b.karigarId ? 'Change karigar' : 'Assign karigar'}</Btn>}
                    {canEdit && b.karigarId && <Btn kind="secondary" onClick={() => setEntry(b)}>Record tags</Btn>}
                    {canEdit && <Btn kind="secondary" onClick={async () => {
                      const note = prompt(`Close this batch with ${num(b.completedQty)} of ${num(b.requiredQty)} pieces? Reason:`);
                      if (note === null) return;
                      await post('/api/handwork/complete', { batchId: b.id, note }, showToast, 'Batch closed');
                      reload(true);
                    }}>Close batch</Btn>}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
        {assign && <AssignModal batch={assign} board={data} me={me} showToast={showToast} onClose={(s) => { setAssign(null); if (s) reload(true); }} />}
        {entry && <HandworkEntryModal batch={entry} board={data} me={me} showToast={showToast} onClose={(s) => { setEntry(null); if (s) reload(true); }} />}
      </div>
    );
  }

  function HandworkCosting() {
    const { data, error, loading } = useApi('/api/handwork/costing');
    if (loading || error) return <Loading error={error} />;
    const rows = data.batches;
    const sum = (k) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
    return (
      <div>
        <PageHeader title="Handwork Costing Register" subtitle="Kept apart from production cost. Labour = finished pieces × piece rate paid to the karigar. Charged = dori + plastic rate billed to the customer for the finished pieces."
          actions={<Btn kind="secondary" onClick={() => window.uBMS.downloadCsv('handwork-costing.csv', [['Batch', 'Order', 'Party', 'Item', 'Required', 'Done', 'Karigars', 'Labour', 'Material', 'Total', 'Per pc', 'Charged', 'Margin'],
            ...rows.map(r => [r.id, r.customerOrderId, r.customerCompany, r.itemName, r.requiredQty, r.completedQty, r.karigars.join(' / '), r.labourCost, r.materialCost, r.totalCost, r.costPerPiece, r.chargedToCustomer, r.margin])])}>Export CSV</Btn>} />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <Stat label="Pieces finished" value={num(sum('completedQty'))} />
          <Stat label="Handwork labour" value={inr(sum('labourCost'), 0)} />
          <Stat label="Charged to customers" value={inr(sum('chargedToCustomer'), 0)} />
          <Stat label="Handwork margin" value={inr(sum('margin'), 0)} tone={sum('margin') >= 0 ? 'good' : 'bad'} />
        </div>
        <Card>
          <Table head={['Order', 'Item', 'Status', { label: 'Done / req', right: true }, 'Karigars', { label: 'Labour', right: true }, { label: 'Material', right: true }, { label: 'Per pc', right: true }, { label: 'Charged', right: true }, { label: 'Margin', right: true }]}
            empty={!rows.length && <Empty>No handwork yet.</Empty>}>
            {rows.map(r => (
              <tr key={r.id}>
                <td className="py-2 pr-3">{r.customerOrderId}<div className="text-slate-500">{r.customerCompany}</div></td>
                <td className="py-2 pr-3">{r.itemName}<div className="text-slate-500">{r.dori || '—'} / {r.plastic || '—'}</div></td>
                <td className="py-2 pr-3"><Badge tone={r.status === 'completed' ? 'green' : 'amber'}>{r.status}</Badge></td>
                <td className="py-2 pr-3 text-right tabular-nums">{num(r.completedQty)} / {num(r.requiredQty)}</td>
                <td className="py-2 pr-3">{r.karigars.join(', ') || '—'}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{inr(r.labourCost)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{inr(r.materialCost)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{inr(r.costPerPiece, 4)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{inr(r.chargedToCustomer)}</td>
                <td className={`py-2 pr-3 text-right tabular-nums font-semibold ${r.margin < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{inr(r.margin)}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Dispatch
  // -------------------------------------------------------------------------
  function DispatchModal({ group, onClose, showToast }) {
    const [form, setForm] = React.useState({ carrier: '', trackingNumber: '', packages: 1, vehicleNo: '', notes: '' });
    const [pick, setPick] = React.useState(() => Object.fromEntries(group.items.map(r => [r.itemIndex, { on: true, qty: r.qty }])));
    const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
    const setRow = (i, k, v) => setPick(p => ({ ...p, [i]: { ...p[i], [k]: v } }));
    const chosen = group.items.filter(r => pick[r.itemIndex].on);
    return (
      <Modal title={`Dispatch ${group.customerOrderId || group.orderId}`} onClose={() => onClose(false)} wide>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-3">
            <Input label="Carrier / transporter" placeholder="e.g. Shree Maruti Courier, Self" value={form.carrier} onChange={e => set('carrier', e.target.value)} />
            <div className="grid grid-cols-2 gap-3">
              <Input label="LR / tracking no." value={form.trackingNumber} onChange={e => set('trackingNumber', e.target.value)} />
              <Input label="Packages" type="number" min="1" value={form.packages} onChange={e => set('packages', e.target.value)} />
            </div>
            <Input label="Vehicle no." value={form.vehicleNo} onChange={e => set('vehicleNo', e.target.value)} />
            <Input label="Notes" value={form.notes} onChange={e => set('notes', e.target.value)} />
          </div>
          <div>
            <div className="text-[11px] font-semibold text-slate-600 mb-1">Finished items — tick what goes now (qty goes on the bill)</div>
            <div className="space-y-2">
              {group.items.map(r => {
                const v = pick[r.itemIndex];
                const over = Number(v.qty) > r.limitQty;
                return (
                  <div key={r.itemIndex} className={`flex items-center gap-3 border rounded-xl p-2 ${over && v.on ? 'border-rose-300 bg-rose-50' : 'border-slate-200'}`}>
                    <input type="checkbox" checked={v.on} onChange={e => setRow(r.itemIndex, 'on', e.target.checked)} aria-label={`Send ${r.name}`} />
                    {r.image ? <img src={r.image} alt="" className="w-10 h-10 rounded-lg object-cover" /> : <div className="w-10 h-10 rounded-lg bg-slate-100" />}
                    <div className="flex-1 min-w-0 text-xs">
                      <div className="font-semibold truncate">{r.name}</div>
                      <div className="text-slate-500">Ordered {num(r.orderedQty)}{r.madeQty !== null ? ` • made ${num(r.madeQty)}` : ''}</div>
                      {over && <div className="text-rose-700 font-semibold">More than {num(r.limitQty)} (order + wastage)</div>}
                    </div>
                    <input type="number" min="0" value={v.qty} disabled={!v.on} onChange={e => setRow(r.itemIndex, 'qty', e.target.value)} className="w-24 border border-slate-300 rounded-lg px-2 py-1 text-sm text-right" aria-label={`Quantity sent for ${r.name}`} />
                  </div>
                );
              })}
            </div>
            {group.pending > 0 && <p className="text-[11px] text-slate-500 mt-2">{group.pending} other item(s) of this order are still in production and can be sent later.</p>}
          </div>
        </div>
        <p className="text-[11px] text-slate-500 mt-4">A draft bill is created for the items sent, in Billing → Auto Bills to Review. The order shows Dispatched once every item has gone.</p>
        <div className="flex justify-end gap-2 mt-3">
          <Btn kind="secondary" onClick={() => onClose(false)}>Cancel</Btn>
          <Btn disabled={!chosen.length} onClick={async () => {
            const res = await post('/api/dispatch', {
              orderId: group.orderId, ...form,
              itemIndexes: chosen.map(r => r.itemIndex),
              items: chosen.map(r => ({ itemIndex: r.itemIndex, qty: Number(pick[r.itemIndex].qty) })),
            }, showToast, 'Dispatched');
            if (res && res.invoice) showToast(`Draft bill ${res.invoice.id} created${res.invoice.qtyAlert ? ' — check the over-quantity alert' : ''}`, res.invoice.qtyAlert ? 'warning' : 'success');
            onClose(true);
          }}>Dispatch {chosen.length} item{chosen.length === 1 ? '' : 's'}</Btn>
        </div>
      </Modal>
    );
  }

  function DispatchQueue({ showToast }) {
    const { data, error, loading, reload } = useApi('/api/dispatch/queue');
    const [open, setOpen] = React.useState(null);
    if (loading || error) return <Loading error={error} />;
    const groups = Object.values((data.readyItems || []).reduce((acc, r) => {
      const g = acc[r.orderId] || (acc[r.orderId] = { orderId: r.orderId, customerOrderId: r.customerOrderId, customerCompany: r.customerCompany, items: [] });
      g.items.push(r);
      return acc;
    }, {})).map(g => {
      const o = data.ready.find(x => x.id === g.orderId);
      g.pending = o ? (o.items || []).filter((it, i) => !it.dispatched && !g.items.some(r => r.itemIndex === i)).length : 0;
      return g;
    });
    return (
      <div>
        <PageHeader title="Dispatch" subtitle="Each item appears here as soon as it is finished (production + handwork). Items of the same order can go separately." actions={<Btn kind="secondary" onClick={() => reload()}>Refresh</Btn>} />
        <Card title={`Ready to dispatch (${groups.length})`} className="mb-4">
          {!groups.length && <Empty>Nothing is waiting for dispatch.</Empty>}
          <div className="divide-y divide-slate-100">
            {groups.map(g => (
              <div key={g.orderId} className="py-3 flex flex-wrap items-center gap-3">
                <div className="flex -space-x-2">{g.items.slice(0, 3).map((it, i) => it.image ? <img key={i} src={it.image} alt="" className="w-10 h-10 rounded-lg border-2 border-white object-cover" /> : null)}</div>
                <div className="flex-1 min-w-[200px] text-xs">
                  <div className="font-bold text-slate-900">{g.customerOrderId} • {g.customerCompany}</div>
                  <div className="text-slate-500">{g.items.map(i => `${i.name} (${num(i.qty)})`).join(', ')}{g.pending ? ` • ${g.pending} still in production` : ''}</div>
                  {g.items.some(i => i.overLimit) && <div className="text-rose-700 font-semibold">Tags made exceed order + wastage</div>}
                </div>
                <Btn onClick={() => setOpen(g)}>Dispatch</Btn>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Recent dispatches">
          <Table head={['No.', 'Date', 'Order', 'Party', 'Items', 'Carrier', 'LR / tracking', { label: 'Pkgs', right: true }, 'By', '']} empty={!data.recent.length && <Empty>No dispatches yet.</Empty>}>
            {data.recent.map(d => (
              <tr key={d.id}>
                <td className="py-2 pr-3 font-semibold">{d.id}</td>
                <td className="py-2 pr-3 whitespace-nowrap">{fmtDateTime(d.date)}</td>
                <td className="py-2 pr-3">{d.customerOrderId}</td>
                <td className="py-2 pr-3">{d.customerCompany}</td>
                <td className="py-2 pr-3">{(d.items || []).map(i => i.name).join(', ')}</td>
                <td className="py-2 pr-3">{d.carrier}</td>
                <td className="py-2 pr-3">{d.trackingNumber || '—'}</td>
                <td className="py-2 pr-3 text-right">{d.packages}</td>
                <td className="py-2 pr-3">{d.by}</td>
                <td className="py-2 pr-3"><button className="text-xs underline" onClick={async () => { await post(`/api/orders/${encodeURIComponent(d.orderId)}/mark-delivered`, {}, showToast, 'Marked delivered'); reload(true); }}>Mark delivered</button></td>
              </tr>
            ))}
          </Table>
        </Card>
        {open && <DispatchModal group={open} showToast={showToast} onClose={(s) => { setOpen(null); if (s) reload(true); }} />}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Auto bills to review (draft invoices created on dispatch)
  // -------------------------------------------------------------------------
  function DraftEditor({ inv, onClose, showToast, onOpenInvoice }) {
    const [items, setItems] = React.useState(inv.items.map(i => ({ ...i })));
    const [taxRate, setTaxRate] = React.useState(inv.taxRate || 0);
    const [shipping, setShipping] = React.useState(inv.shipping || 0);
    const [discount, setDiscount] = React.useState(inv.discount || 0);
    const [notes, setNotes] = React.useState(inv.notes || '');
    const sub = items.reduce((a, i) => a + (Number(i.quantity) || 0) * (Number(i.unitPrice) || 0), 0);
    const disc = Math.min(sub, Math.max(0, Number(discount) || 0));
    const tax = (sub - disc) * (Number(taxRate) || 0) / 100;
    const set = (idx, k, v) => setItems(list => list.map((x, j) => (j === idx ? { ...x, [k]: v } : x)));
    return (
      <Modal title={`Review bill ${inv.id}`} onClose={() => onClose(false)} wide>
        <div className="text-xs text-slate-600 mb-3">{inv.customerCompany} • Order {inv.orderId} • Dispatch {inv.dispatchId}</div>
        {items.some(it => it.limitQty && Number(it.quantity) > it.limitQty) && (
          <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl p-2 mb-3">
            Quantity is more than order + wastage on: {items.filter(it => it.limitQty && Number(it.quantity) > it.limitQty).map(it => `${it.name} (${num(it.quantity)} > ${num(it.limitQty)})`).join(', ')}. Confirm with production before finalizing.
          </div>
        )}
        <div className="space-y-2">
          {items.map((it, i) => (
            <div key={i} className="flex flex-wrap items-center gap-3 border border-slate-200 rounded-xl p-2">
              {it.image ? <img src={it.image} alt="" className="w-14 h-14 rounded-lg object-cover" /> : <div className="w-14 h-14 rounded-lg bg-slate-100" />}
              <div className="flex-1 min-w-[160px] text-xs"><div className="font-semibold">{it.name}</div><div className="text-slate-500">{it.brandName} • {it.itemCode} • HSN {it.hsn}</div>{it.madeQty !== undefined && it.madeQty !== null && <div className="text-slate-500">Tags made {num(it.madeQty)} • limit {num(it.limitQty)}</div>}</div>
              <Input className="w-24" label="Qty" type="number" value={it.quantity} onChange={e => set(i, 'quantity', e.target.value)} />
              <Input className="w-24" label="Rate ₹" type="number" step="0.01" value={it.unitPrice} onChange={e => set(i, 'unitPrice', e.target.value)} />
              <div className="w-28 text-right text-sm font-semibold tabular-nums">{inr((Number(it.quantity) || 0) * (Number(it.unitPrice) || 0))}</div>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mt-4">
          <Input label="Discount ₹" type="number" step="0.01" value={discount} onChange={e => setDiscount(e.target.value)} />
          <Input label="GST %" type="number" value={taxRate} onChange={e => setTaxRate(e.target.value)} />
          <Input label="Freight / other ₹" type="number" value={shipping} onChange={e => setShipping(e.target.value)} />
          <Input label="Notes on bill" value={notes} onChange={e => setNotes(e.target.value)} />
        </div>
        <div className="text-right text-sm mt-3 space-y-0.5 tabular-nums">
          <div>Subtotal {inr(sub)}</div>{disc > 0 && <div>Discount −{inr(disc)}</div>}<div>GST {inr(tax)}</div><div className="font-bold text-base">Total {inr(sub - disc + tax + (Number(shipping) || 0))}</div>
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Btn kind="secondary" onClick={() => onClose(false)}>Cancel</Btn>
          <Btn kind="good" onClick={async () => {
            const res = await post(`/api/invoices/${encodeURIComponent(inv.id)}/finalize`, { items, taxRate, shipping, discount, notes }, showToast, `Bill ${inv.id} finalized`);
            onClose(true);
            if (res && res.invoice && onOpenInvoice) onOpenInvoice(res.invoice);
          }}>Finalize &amp; print</Btn>
        </div>
      </Modal>
    );
  }

  function BillDrafts({ invoices, showToast, onOpenInvoice }) {
    const [open, setOpen] = React.useState(null);
    const drafts = (invoices || []).filter(i => i.status === 'draft');
    return (
      <div>
        <PageHeader title="Auto Bills to Review" subtitle="A draft bill is created automatically every time an order is dispatched, with the dispatched quantity, the order rate and the item image. Check it, adjust if needed and finalize. Customers see a bill only after it is finalized." />
        <Card>
          {!drafts.length && <Empty>No bills waiting. They appear here when orders are dispatched.</Empty>}
          <div className="divide-y divide-slate-100">
            {drafts.map(inv => (
              <div key={inv.id} className="py-3 flex flex-wrap items-center gap-3">
                <div className="flex -space-x-2">{(inv.items || []).slice(0, 3).map((it, i) => it.image ? <img key={i} src={it.image} alt="" className="w-10 h-10 rounded-lg border-2 border-white object-cover" /> : null)}</div>
                <div className="flex-1 min-w-[200px] text-xs">
                  <div className="font-bold text-slate-900">{inv.id} • {inv.customerCompany} {inv.qtyAlert && <Badge tone="red">qty above order + wastage</Badge>}</div>
                  <div className="text-slate-500">Order {inv.orderId} • {fmtDate(inv.issueDate)} • {(inv.items || []).length} item(s)</div>
                </div>
                <div className="text-sm font-bold tabular-nums">{inr(inv.total)}</div>
                <Btn onClick={() => setOpen(inv)}>Review</Btn>
              </div>
            ))}
          </div>
        </Card>
        {open && <DraftEditor inv={open} showToast={showToast} onOpenInvoice={onOpenInvoice} onClose={() => setOpen(null)} />}
      </div>
    );
  }

  window.uBMS.MODULES.hw_board = (p) => <HandworkBoard {...p} />;
  window.uBMS.MODULES.hw_costing = (p) => <HandworkCosting {...p} />;
  window.uBMS.MODULES.dispatch_queue = (p) => <DispatchQueue {...p} />;
  window.uBMS.MODULES.bill_drafts = (p) => <BillDrafts {...p} />;
})();
