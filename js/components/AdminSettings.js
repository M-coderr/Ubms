// Settings: users & access, company / rates, QR punch setup; My Work (punch + payslip)
window.uBMS = window.uBMS || {};

(function () {
  const { inr, num, fmtDate, fmtDateTime, fmtTime, today, useApi, PageHeader, Card, Stat, Badge, Btn, Input, Select, Modal, Empty, Loading, Table, post } = window.uBMS.ui;
  const can = (me, ...p) => !!(me && p.some(x => (me.permissions || []).includes(x)));

  function PasswordNotice({ info, onClose }) {
    return (
      <Modal title="Login details" onClose={onClose}>
        <p className="text-xs text-slate-600 mb-3">Give these to {info.name}. This password is shown only once; they must change it when they first sign in.</p>
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 font-mono text-sm space-y-1">
          <div>Username: <strong>{info.username}</strong></div>
          <div>Password: <strong>{info.password}</strong></div>
          <div className="text-xs text-slate-500 pt-1">Sign in at {window.location.origin}</div>
        </div>
        <div className="flex justify-end mt-4"><Btn onClick={onClose}>Done</Btn></div>
      </Modal>
    );
  }

  // -------------------------------------------------------------------------
  // Users & access
  // -------------------------------------------------------------------------
  function UsersAccess({ me, showToast }) {
    const { data, error, loading, reload } = useApi('/api/admin/accounts');
    const [notice, setNotice] = React.useState(null);
    const [newLogin, setNewLogin] = React.useState(null);
    const [addStaff, setAddStaff] = React.useState(null);
    const [addCustomer, setAddCustomer] = React.useState(null);
    const [showRoles, setShowRoles] = React.useState(false);
    const shifts = useApi('/api/payroll');
    if (loading || error) return <Loading error={error} />;
    const roles = data.roles.filter(r => r.key !== 'customer');

    const update = async (acc, patch, msg) => {
      try {
        const out = await window.uBMS.api('POST', `/api/admin/accounts/${acc.id}`, patch);
        if (out.password) setNotice({ name: acc.display_name, username: out.account.username, password: out.password });
        else showToast(msg, 'success');
        reload(true);
      } catch (e) { showToast(e.message, 'warning'); }
    };

    return (
      <div>
        <PageHeader
          title="Users & Access"
          subtitle="Everyone signs in with their own username. What they can see and do depends on their role, and the server checks it on every request."
          actions={<>
            <Btn kind="secondary" onClick={() => setShowRoles(true)}>What each role can do</Btn>
            <Btn kind="secondary" onClick={() => setAddCustomer({ company: '', name: '', phone: '', email: '', gstin: '', address: '', username: '' })}>+ Customer</Btn>
            <Btn onClick={() => setAddStaff({ name: '', role: 'operator', department: '', phone: '', wageType: 'Monthly Basis', monthlySalary: '', dailyWage: '', shiftId: '', username: '' })}>+ Staff member</Btn>
          </>}
        />
        {(data.staffWithoutLogin.length > 0 || data.customersWithoutLogin.length > 0) && (
          <Card title="People without a login" className="mb-4">
            <div className="flex flex-wrap gap-2">
              {data.staffWithoutLogin.map(s => <Btn key={s.id} kind="secondary" onClick={() => setNewLogin({ profileId: s.id, kind: 'staff', name: s.name, username: s.name.split(' ')[0].toLowerCase(), role: 'staff' })}>{s.name} (staff)</Btn>)}
              {data.customersWithoutLogin.map(c => <Btn key={c.id} kind="secondary" onClick={() => setNewLogin({ profileId: c.id, kind: 'customer', name: c.company || c.name, username: (c.company || c.name).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12), role: 'customer' })}>{c.company || c.name} (customer)</Btn>)}
            </div>
          </Card>
        )}
        <Card>
          <Table head={['Name', 'Username', 'Type', 'Role', 'Status', 'Last sign-in', '']}>
            {data.accounts.map(a => (
              <tr key={a.id}>
                <td className="py-2 pr-3 font-semibold">{a.display_name}{a.must_change ? <div><Badge tone="amber">temporary password</Badge></div> : null}</td>
                <td className="py-2 pr-3 font-mono">{a.username}</td>
                <td className="py-2 pr-3">{a.kind}</td>
                <td className="py-2 pr-3">
                  {a.kind === 'customer' ? 'Customer' : (
                    <select value={a.role} disabled={a.id === me.accountId} onChange={e => update(a, { role: e.target.value }, 'Role changed')} className="border border-slate-300 rounded-lg px-2 py-1 text-xs">
                      {roles.map(r => <option key={r.key} value={r.key}>{r.label}</option>)}
                    </select>
                  )}
                </td>
                <td className="py-2 pr-3">{a.active ? <Badge tone="green">active</Badge> : <Badge tone="red">disabled</Badge>}</td>
                <td className="py-2 pr-3 whitespace-nowrap">{a.last_login ? fmtDateTime(a.last_login) : 'never'}</td>
                <td className="py-2 pr-3 whitespace-nowrap space-x-2">
                  <button className="text-xs underline" onClick={() => { if (confirm(`Reset password for ${a.display_name}?`)) update(a, { resetPassword: true }); }}>Reset password</button>
                  {a.id !== me.accountId && (
                    <button className={`text-xs underline ${a.active ? 'text-rose-700' : 'text-emerald-700'}`} onClick={() => update(a, { active: !a.active }, a.active ? 'Login disabled' : 'Login enabled')}>{a.active ? 'Disable' : 'Enable'}</button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        </Card>

        {newLogin && (
          <Modal title={`Create login for ${newLogin.name}`} onClose={() => setNewLogin(null)}>
            <div className="space-y-3">
              <Input label="Username" value={newLogin.username} onChange={e => setNewLogin(n => ({ ...n, username: e.target.value }))} />
              {newLogin.kind === 'staff' && (
                <Select label="Role" value={newLogin.role} onChange={e => setNewLogin(n => ({ ...n, role: e.target.value }))}>{roles.map(r => <option key={r.key} value={r.key}>{r.label}</option>)}</Select>
              )}
              <Btn onClick={async () => {
                const out = await post('/api/admin/accounts', newLogin, showToast);
                setNewLogin(null);
                setNotice({ name: newLogin.name, username: out.account.username, password: out.password });
                reload(true);
              }}>Create login</Btn>
            </div>
          </Modal>
        )}

        {addStaff && (
          <Modal title="Add staff member" onClose={() => setAddStaff(null)} wide>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Input label="Full name" value={addStaff.name} onChange={e => setAddStaff(s => ({ ...s, name: e.target.value, username: s.username || e.target.value.split(' ')[0].toLowerCase() }))} />
              <Select label="Role" value={addStaff.role} onChange={e => setAddStaff(s => ({ ...s, role: e.target.value }))}>{roles.map(r => <option key={r.key} value={r.key}>{r.label}</option>)}</Select>
              <Input label="Department" value={addStaff.department} onChange={e => setAddStaff(s => ({ ...s, department: e.target.value }))} />
              <Input label="Phone" value={addStaff.phone} onChange={e => setAddStaff(s => ({ ...s, phone: e.target.value }))} />
              <Select label="Wage basis" value={addStaff.wageType} onChange={e => setAddStaff(s => ({ ...s, wageType: e.target.value }))}>
                <option>Monthly Basis</option><option>Daily Basis</option><option>Piece-Rate Basis</option>
              </Select>
              {addStaff.wageType === 'Monthly Basis' && <Input label="Monthly salary ₹" type="number" value={addStaff.monthlySalary} onChange={e => setAddStaff(s => ({ ...s, monthlySalary: e.target.value }))} />}
              {addStaff.wageType === 'Daily Basis' && <Input label="Daily wage ₹" type="number" value={addStaff.dailyWage} onChange={e => setAddStaff(s => ({ ...s, dailyWage: e.target.value }))} />}
              <Select label="Shift" value={addStaff.shiftId} onChange={e => setAddStaff(s => ({ ...s, shiftId: e.target.value }))}>
                <option value="">Default</option>
                {((shifts.data && shifts.data.shifts) || []).map(s => <option key={s.shiftId} value={s.shiftId}>{s.name} ({s.startTime}–{s.endTime})</option>)}
              </Select>
              <Input label="Login username (leave empty for no login)" value={addStaff.username} onChange={e => setAddStaff(s => ({ ...s, username: e.target.value }))} />
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <Btn kind="secondary" onClick={() => setAddStaff(null)}>Cancel</Btn>
              <Btn disabled={!addStaff.name} onClick={async () => {
                const out = await post('/api/admin/staff', addStaff, showToast, `${addStaff.name} added`);
                setAddStaff(null);
                if (out.login) setNotice({ name: out.member.name, username: out.login.account.username, password: out.login.password });
                reload(true);
              }}>Add</Btn>
            </div>
          </Modal>
        )}

        {addCustomer && (
          <Modal title="Add customer" onClose={() => setAddCustomer(null)} wide>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <Input label="Company / firm" value={addCustomer.company} onChange={e => setAddCustomer(s => ({ ...s, company: e.target.value }))} />
              <Input label="Contact person" value={addCustomer.name} onChange={e => setAddCustomer(s => ({ ...s, name: e.target.value }))} />
              <Input label="Phone" value={addCustomer.phone} onChange={e => setAddCustomer(s => ({ ...s, phone: e.target.value }))} />
              <Input label="Email" value={addCustomer.email} onChange={e => setAddCustomer(s => ({ ...s, email: e.target.value }))} />
              <Input label="GSTIN" value={addCustomer.gstin} onChange={e => setAddCustomer(s => ({ ...s, gstin: e.target.value }))} />
              <Input label="Short code for order numbers (e.g. MGC)" value={addCustomer.abbr || ''} onChange={e => setAddCustomer(s => ({ ...s, abbr: e.target.value }))} />
              <Input className="md:col-span-2" label="Address" value={addCustomer.address} onChange={e => setAddCustomer(s => ({ ...s, address: e.target.value }))} />
              <Input label="Login username (leave empty for no login)" value={addCustomer.username} onChange={e => setAddCustomer(s => ({ ...s, username: e.target.value }))} />
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <Btn kind="secondary" onClick={() => setAddCustomer(null)}>Cancel</Btn>
              <Btn disabled={!addCustomer.company && !addCustomer.name} onClick={async () => {
                const out = await post('/api/admin/customers', addCustomer, showToast, 'Customer added');
                setAddCustomer(null);
                if (out.login) setNotice({ name: out.customer.company, username: out.login.account.username, password: out.login.password });
                reload(true);
              }}>Add</Btn>
            </div>
          </Modal>
        )}

        {showRoles && (
          <Modal title="Roles and what they can do" onClose={() => setShowRoles(false)} wide>
            <div className="space-y-3 text-xs">
              {data.roles.map(r => (
                <div key={r.key} className="border border-slate-200 rounded-xl p-3">
                  <div className="font-bold text-slate-900 mb-1">{r.label}</div>
                  <ul className="list-disc ml-4 text-slate-600 columns-1 md:columns-2">
                    {r.permissions.length ? r.permissions.map(p => <li key={p}>{data.permissions[p]}</li>) : <li>Own orders, bills and order status only</li>}
                  </ul>
                </div>
              ))}
            </div>
          </Modal>
        )}
        {notice && <PasswordNotice info={notice} onClose={() => setNotice(null)} />}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Company & rates
  // -------------------------------------------------------------------------
  function CompanySettings({ me, showToast }) {
    const { data, error, loading, reload } = useApi('/api/settings');
    const [company, setCompany] = React.useState(null);
    const [steps, setSteps] = React.useState(null);
    const [hw, setHw] = React.useState(null);
    React.useEffect(() => {
      if (data) { setCompany(data.company); setSteps(data.production_steps.steps); setHw(data.handwork_rates); }
    }, [data]);
    if (loading || error || !company) return <Loading error={error} />;
    return (
      <div>
        <PageHeader title="Company & Rates" subtitle="Details printed on bills, how many people each production step needs, and handwork piece rates." actions={<Btn kind="secondary" onClick={async () => { const r = await post('/api/admin/backup', {}, showToast); showToast(`Backup saved: ${r.file}`, 'success'); }}>Back up now</Btn>} />
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <Card title="Company">
            <div className="space-y-2">
              {[['name', 'Company name'], ['gstin', 'GSTIN'], ['phone', 'Phone'], ['email', 'Email'], ['address', 'Address']].map(([k, l]) => (
                <Input key={k} label={l} value={company[k] || ''} onChange={e => setCompany(c => ({ ...c, [k]: e.target.value }))} />
              ))}
              <div className="grid grid-cols-2 gap-2">
                <Input label="Default GST %" type="number" value={company.defaultTaxRate} onChange={e => setCompany(c => ({ ...c, defaultTaxRate: Number(e.target.value) }))} />
                <Input label="Payment terms (days)" type="number" value={company.paymentTermsDays} onChange={e => setCompany(c => ({ ...c, paymentTermsDays: Number(e.target.value) }))} />
              </div>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={company.autoInvoiceOnDispatch !== false} onChange={e => setCompany(c => ({ ...c, autoInvoiceOnDispatch: e.target.checked }))} /> Create a draft bill automatically on dispatch</label>
              <Btn onClick={async () => { await post('/api/settings/company', company, showToast, 'Saved'); reload(true); }}>Save</Btn>
            </div>
          </Card>
          <Card title="Production steps: minimum crew">
            <p className="text-xs text-slate-500 mb-2">An entry cannot be saved with fewer people unless a supervisor gives a reason.</p>
            <div className="space-y-2">
              {steps.map((s, i) => (
                <div key={s.key} className="grid grid-cols-3 gap-2 items-end">
                  <Input className="col-span-2" label={i === 0 ? 'Step' : ''} value={s.label} onChange={e => setSteps(l => l.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                  <Input label={i === 0 ? 'Min people' : ''} type="number" min="1" value={s.minStaff} onChange={e => setSteps(l => l.map((x, j) => (j === i ? { ...x, minStaff: Number(e.target.value) } : x)))} />
                </div>
              ))}
              <Btn onClick={async () => { await post('/api/settings/production_steps', { steps }, showToast, 'Saved'); reload(true); }}>Save</Btn>
            </div>
          </Card>
          <Card title="Handwork piece rates (paid to karigar)">
            <div className="space-y-2">
              <Input label="Dori, per piece ₹" type="number" step="0.01" value={hw.doriPerPiece} onChange={e => setHw(h => ({ ...h, doriPerPiece: Number(e.target.value) }))} />
              <Input label="Plastic, per piece ₹" type="number" step="0.01" value={hw.plasticPerPiece} onChange={e => setHw(h => ({ ...h, plasticPerPiece: Number(e.target.value) }))} />
              <p className="text-[11px] text-slate-500">Used for new handwork batches. A piece with both dori and plastic pays both.</p>
              <Btn onClick={async () => { await post('/api/settings/handwork_rates', hw, showToast, 'Saved'); reload(true); }}>Save</Btn>
            </div>
          </Card>
          {me && (me.role === 'owner' || (me.testSwitch && me.testSwitch.by)) && (
            <Card title="Testing">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={!(data.testing && data.testing.userSwitch === false)} onChange={async (e) => {
                  await post('/api/settings/testing', { userSwitch: e.target.checked }, showToast, e.target.checked ? 'Test user dropdown on' : 'Test user dropdown off');
                  reload(true);
                  if (window.uBMS.refreshTestSwitch) window.uBMS.refreshTestSwitch();
                }} />
                Show the "Test user" dropdown
              </label>
              <p className="text-[11px] text-slate-500 mt-2">Owner only. Lets you look at every screen as any staff member or customer, with exactly their rights, without their password. Turn it off before real use.</p>
            </Card>
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // QR punch setup
  // -------------------------------------------------------------------------
  function QrImage({ text, size = 220 }) {
    const ref = React.useRef(null);
    React.useEffect(() => {
      if (!ref.current || !window.qrcode || !text) return;
      const qr = window.qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      ref.current.innerHTML = qr.createSvgTag({ cellSize: Math.max(2, Math.floor(size / (qr.getModuleCount() + 8))), margin: 4, scalable: true });
      const svg = ref.current.querySelector('svg');
      if (svg) { svg.setAttribute('width', size); svg.setAttribute('height', size); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'QR code'); }
    }, [text, size]);
    return <div ref={ref} className="inline-block bg-white" />;
  }
  window.uBMS.QrImage = QrImage;

  function PunchSetup({ me, showToast }) {
    const { data, error, loading, reload } = useApi('/api/settings');
    const [punch, setPunch] = React.useState(null);
    const [printable, setPrintable] = React.useState(null);
    const isAdmin = can(me, 'settings.manage');
    React.useEffect(() => { if (data) setPunch(data.punch); }, [data]);
    if (loading || error || !punch) return <Loading error={error} />;
    const site = punch.sites[0] || {};
    const setSite = (k, v) => setPunch(p => ({ ...p, sites: p.sites.map((s, i) => (i === 0 ? { ...s, [k]: v } : s)) }));
    const useHere = () => {
      if (!navigator.geolocation) return showToast('This browser cannot read location', 'warning');
      navigator.geolocation.getCurrentPosition(
        (pos) => { setSite('lat', Number(pos.coords.latitude.toFixed(6))); setSite('lng', Number(pos.coords.longitude.toFixed(6))); showToast(`Location read (±${Math.round(pos.coords.accuracy)} m). Save to keep it.`, 'success'); },
        (err) => showToast(`Location error: ${err.message}`, 'warning'),
        { enableHighAccuracy: true, timeout: 15000 }
      );
    };
    return (
      <div>
        <PageHeader title="QR Punch In / Out" subtitle="Staff punch from their own phone by scanning the factory QR code. The phone's location is checked against the factory, so a photo of the code does not work from home." />
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          <Card title="1. Gate screen (recommended)">
            <p className="text-xs text-slate-600 mb-3">Open this page on a tablet or old phone at the gate, signed in as the owner or HR. The code changes every 30 seconds, so it cannot be shared.</p>
            <a href="/gate" target="_blank" rel="noopener" className="inline-block bg-slate-900 text-white text-xs font-semibold px-3 py-2 rounded-xl">Open gate screen</a>
          </Card>
          <Card title="2. Printed QR (backup)">
            <p className="text-xs text-slate-600 mb-3">A fixed code you can print and stick on the wall. Works only when the phone is inside the factory area.</p>
            {site.allowStatic ? (
              printable ? (
                <div className="text-center">
                  <QrImage text={printable} size={200} />
                  <div className="mt-2"><Btn kind="secondary" onClick={() => window.print()}>Print</Btn></div>
                </div>
              ) : <Btn kind="secondary" disabled={!isAdmin} onClick={async () => { const r = await window.uBMS.api('GET', `/api/punch/static-qr?site=${site.id}`); setPrintable(r.url); }}>Show printable QR</Btn>
            ) : <p className="text-xs text-amber-700">Printed QR is switched off below.</p>}
          </Card>
          <Card title="3. Factory location">
            {!isAdmin && <p className="text-xs text-slate-500 mb-2">Only the owner can change these.</p>}
            <div className="space-y-2">
              <Input label="Name shown to staff" value={site.name} disabled={!isAdmin} onChange={e => setSite('name', e.target.value)} />
              <div className="grid grid-cols-2 gap-2">
                <Input label="Latitude" value={site.lat === null ? '' : site.lat} disabled={!isAdmin} onChange={e => setSite('lat', e.target.value)} />
                <Input label="Longitude" value={site.lng === null ? '' : site.lng} disabled={!isAdmin} onChange={e => setSite('lng', e.target.value)} />
              </div>
              {isAdmin && <Btn kind="secondary" onClick={useHere}>Use my current location (stand at the factory)</Btn>}
              <Input label="Allowed distance (metres)" type="number" value={site.radiusM} disabled={!isAdmin} onChange={e => setSite('radiusM', e.target.value)} />
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" disabled={!isAdmin} checked={!!punch.requireGps} onChange={e => setPunch(p => ({ ...p, requireGps: e.target.checked }))} /> Require phone location inside this distance</label>
              <label className="flex items-center gap-2 text-xs"><input type="checkbox" disabled={!isAdmin} checked={!!site.allowStatic} onChange={e => setSite('allowStatic', e.target.checked)} /> Allow the printed QR</label>
              <Input label="Minutes between two punches" type="number" value={punch.minMinutesBetweenPunches} disabled={!isAdmin} onChange={e => setPunch(p => ({ ...p, minMinutesBetweenPunches: Number(e.target.value) }))} />
              {(site.lat === null || site.lat === '') && <p className="text-[11px] text-amber-700">No factory location yet: punches are accepted from anywhere until you set it.</p>}
              {isAdmin && (
                <div className="flex flex-wrap gap-2">
                  <Btn onClick={async () => { await post('/api/settings/punch', punch, showToast, 'Saved'); reload(true); }}>Save</Btn>
                  <Btn kind="danger" onClick={async () => {
                    if (!confirm('Make a new secret? Every printed QR stops working and must be printed again.')) return;
                    await post('/api/settings/punch', { ...punch, sites: punch.sites.map((s, i) => (i === 0 ? { ...s, regenerateSecret: true } : s)) }, showToast, 'New QR secret created');
                    setPrintable(null); reload(true);
                  }}>Replace QR secret</Btn>
                </div>
              )}
            </div>
          </Card>
        </div>
        <Card title="How staff punch" className="mt-4">
          <ol className="list-decimal ml-5 text-xs text-slate-700 space-y-1">
            <li>Each person signs in once on their phone at <strong>{window.location.origin}/staff</strong> and taps “Add to Home screen”.</li>
            <li>At the gate they scan the QR with the phone camera (or the Scan button in the staff app) and allow location.</li>
            <li>The first scan of the day is IN, the next is OUT. The attendance register and payroll update by themselves.</li>
            <li>Camera and location only work over the https:// tunnel address (or on this computer at localhost).</li>
          </ol>
        </Card>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // My work: punch + own attendance & pay (desktop view; phones use /staff)
  // -------------------------------------------------------------------------
  const DAY_LABEL = { present: 'Present', half: 'Half day', absent: 'Absent', off: 'Weekly off', holiday: 'Holiday', paid_leave: 'Paid leave', unpaid_leave: 'Unpaid leave', missed_out: 'Missed OUT punch', in_progress: 'At work', future: '', not_employed: '' };
  const hm = (min) => (min ? `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m` : '—');

  function Payslip({ month }) {
    const { data, error, loading } = useApi(`/api/me/payslip?month=${month}`);
    if (loading || error) return <Loading error={error} />;
    const p = data;
    const a = p.attendance;
    const days = p.days.filter(d => d.kind !== 'future' && d.kind !== 'not_employed');
    return (
      <Card title={`${new Date(month + '-01T12:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })} • ${p.status}`}>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
          <Stat label="Paid days" value={num(a.paidDays, 1)} sub={`${a.present} present • ${a.half} half • ${a.absent} absent`} />
          <Stat label="Late / early" value={`${a.lateMinutes + a.earlyMinutes} min`} sub={`${a.lateDays} late day(s)`} tone={a.lateMinutes ? 'warn' : undefined} />
          <Stat label="Overtime approved" value={hm(a.otApprovedMinutes)} sub={a.otPendingMinutes ? `${hm(a.otPendingMinutes)} waiting approval` : ''} />
          <Stat label="Net pay" value={inr(p.net, 0)} tone="good" />
        </div>
        {p.issues && p.issues.length > 0 && <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 mb-3">You forgot to punch OUT on {p.issues.map(i => fmtDate(i.date)).join(', ')}. Tell HR so it can be corrected.</p>}
        <table className="w-full text-xs max-w-md mb-3">
          <tbody className="divide-y divide-slate-100">
            <tr><td className="py-1">Basic ({inr(p.perDay)} / day × {num(a.paidDays, 1)})</td><td className="py-1 text-right tabular-nums">{inr(p.earnings.base)}</td></tr>
            <tr><td className="py-1">Overtime</td><td className="py-1 text-right tabular-nums">{inr(p.earnings.overtime)}</td></tr>
            <tr><td className="py-1">Piece work ({num(p.earnings.pieces)} pcs)</td><td className="py-1 text-right tabular-nums">{inr(p.earnings.pieceRate)}</td></tr>
            {p.earnings.bonus ? <tr><td className="py-1">Bonus</td><td className="py-1 text-right tabular-nums">{inr(p.earnings.bonus)}</td></tr> : null}
            <tr><td className="py-1">Late / early cut</td><td className="py-1 text-right tabular-nums">− {inr(p.deductions.lateCut + p.deductions.earlyCut)}</td></tr>
            <tr><td className="py-1">Advance recovered</td><td className="py-1 text-right tabular-nums">− {inr(p.deductions.advance)}</td></tr>
            <tr><td className="py-1">Loan EMI</td><td className="py-1 text-right tabular-nums">− {inr(p.deductions.emi)}</td></tr>
            {p.deductions.other ? <tr><td className="py-1">Other ({p.deductions.otherNote})</td><td className="py-1 text-right tabular-nums">− {inr(p.deductions.other)}</td></tr> : null}
            <tr className="font-bold"><td className="py-1.5">Net</td><td className="py-1.5 text-right tabular-nums">{inr(p.net)}</td></tr>
          </tbody>
        </table>
        <Table head={['Date', 'Day', 'In', 'Out', { label: 'Worked', right: true }, { label: 'Late', right: true }, { label: 'OT', right: true }]} empty={!days.length && <Empty>No attendance this month.</Empty>}>
          {days.map(d => (
            <tr key={d.date}><td className="py-1.5 pr-3">{fmtDate(d.date)}</td><td className="py-1.5 pr-3">{DAY_LABEL[d.kind]}{d.holiday ? ` (${d.holiday})` : ''}</td><td className="py-1.5 pr-3">{d.checkIn || '—'}</td><td className="py-1.5 pr-3">{d.checkOut || '—'}</td>
              <td className="py-1.5 pr-3 text-right">{d.workedMinutes ? hm(d.workedMinutes) : ''}</td><td className="py-1.5 pr-3 text-right">{d.lateMinutes ? `${d.lateMinutes} min` : ''}</td><td className="py-1.5 pr-3 text-right">{d.otMinutes ? `${hm(d.otMinutes)} ${d.otStatus}` : ''}</td></tr>
          ))}
        </Table>
      </Card>
    );
  }

  function MyPayslip() {
    const { data, error, loading } = useApi('/api/me/summary');
    const [month, setMonth] = React.useState(null);
    if (loading || error) return <Loading error={error} />;
    const m = month || data.months[0];
    return (
      <div>
        <PageHeader title="My Attendance & Pay" subtitle="Your attendance and pay for this month and last month." />
        <div className="flex gap-2 mb-3">
          {data.months.map((x, i) => <button key={x} onClick={() => setMonth(x)} className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${m === x ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200'}`}>{i === 0 ? 'This month' : 'Last month'}</button>)}
        </div>
        <Payslip key={m} month={m} />
      </div>
    );
  }

  function MyPunch() {
    const { data, error, loading } = useApi('/api/me/summary');
    if (loading || error) return <Loading error={error} />;
    return (
      <div>
        <PageHeader title="Punch In / Out" subtitle="Punching is done from your phone by scanning the factory QR code." />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card title="Today">
            {data.punches.length ? data.punches.map(p => (
              <div key={p.id} className="flex items-center justify-between py-1.5 text-sm border-b border-slate-100 last:border-0">
                <Badge tone={p.type === 'in' ? 'green' : 'slate'}>{p.type.toUpperCase()}</Badge>
                <span className="tabular-nums">{fmtTime(p.at)}</span>
                <span className="text-xs text-slate-500">{p.locationVerified ? 'inside factory' : p.distanceM !== null ? `${p.distanceM} m away` : 'no location'}</span>
              </div>
            )) : <Empty>No punches today.</Empty>}
            <p className="text-xs text-slate-600 mt-3">Next scan will punch you <strong>{data.nextPunch.toUpperCase()}</strong>.</p>
          </Card>
          <Card title="Use your phone">
            <p className="text-xs text-slate-600 mb-3">Scan this to open the staff app on your phone, sign in once, then add it to your home screen.</p>
            <QrImage text={`${window.location.origin}/staff`} size={180} />
          </Card>
        </div>
      </div>
    );
  }

  window.uBMS.MODULES.users_access = (p) => <UsersAccess {...p} />;
  window.uBMS.MODULES.company_settings = (p) => <CompanySettings {...p} />;
  window.uBMS.MODULES.punch_qr = (p) => <PunchSetup {...p} />;
  window.uBMS.MODULES.my_payslip = (p) => <MyPayslip {...p} />;
  window.uBMS.MODULES.my_punch = (p) => <MyPunch {...p} />;
})();
