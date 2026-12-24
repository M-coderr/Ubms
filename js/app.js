// Main uBMS App Component
window.uBMS = window.uBMS || {};

function App() {
  const [me, setMe] = React.useState(null);
  // is the server program as new as these screens? (an old server has no /api/version)
  const [ver, setVer] = React.useState(null);
  React.useEffect(() => {
    fetch('/api/version', { headers: { 'X-Ubms': '1' } })
      .then(r => (r.ok ? r.json() : { restartNeeded: true, running: null }))
      .then(setVer).catch(() => {});
  }, []);
  const [authChecked, setAuthChecked] = React.useState(false);
  const [changingPassword, setChangingPassword] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [customerTab, setCustomerTabRaw] = React.useState('dashboard');
  const [adminTab, setAdminTabRaw] = React.useState('dashboard');
  const [orders, setOrders] = React.useState([]);
  const [users, setUsers] = React.useState({ team: [], customers: [] });
  const [products, setProducts] = React.useState([]);
  const [estimates, setEstimates] = React.useState([]);
  const [invoices, setInvoices] = React.useState([]);
  const [payments, setPayments] = React.useState([]);
  const [production, setProduction] = React.useState([]);
  const [payroll, setPayroll] = React.useState({ staffSummary: [], dailyAttendance: [] });
  const [messages, setMessages] = React.useState([]);
  const [labelTypes, setLabelTypes] = React.useState([]);
  const [catalogs, setCatalogs] = React.useState([]);
  const [inventory, setInventory] = React.useState([]);
  const [productionCycles, setProductionCycles] = React.useState([]);
  const [invoiceOrder, setInvoiceOrder] = React.useState(null);
  const [toasts, setToasts] = React.useState([]);
  const lastRev = React.useRef(null);
  // Latest lists, so several saves in a row (bulk approve, bulk job cards, a
  // payment plus its invoice) each build on the previous one instead of on the
  // list as it was when the screen last rendered.
  const ordersRef = React.useRef(orders);
  const invoicesRef = React.useRef(invoices);
  const paymentsRef = React.useRef(payments);
  ordersRef.current = orders;
  invoicesRef.current = invoices;
  paymentsRef.current = payments;

  const isCustomer = !!(me && me.kind === 'customer');
  const currentPortal = isCustomer ? 'customer' : 'admin';
  const canDo = (...perms) => !!(me && perms.some(p => me.permissions.includes(p)));

  // The signed-in person is the only "persona"; there is no switching.
  const activePersona = React.useMemo(() => {
    if (!me) return null;
    const p = me.profile || {};
    return {
      ...p,
      id: me.profileId,
      name: p.name || me.name,
      avatar: p.avatar || String(me.name || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase(),
      role: me.role,
      roleLabel: me.roleLabel,
      permissions: me.permissions,
      isCustomer
    };
  }, [me, isCustomer]);

  // The open screen is kept in the address (#all_orders), so Refresh stays on
  // it and the browser's (and Android's) Back button goes to the screen before.
  const tabFromAddress = () => decodeURIComponent(location.hash.replace(/^#/, ''));
  const allowedAdminTab = (tab) => (
    window.uBMS.canSeeTab(tab) || tab === 'profile' ? tab : window.uBMS.firstAllowedTab()
  );
  const allowedCustomerTab = (tab) => (
    tab === 'profile' || window.uBMS.CUSTOMER_NAV_GROUPS.some(g => g.tabs.some(t => t.key === tab)) ? tab : 'dashboard'
  );
  const openTab = (tab, isCust) => {
    const next = isCust ? allowedCustomerTab(tab) : allowedAdminTab(tab);
    (isCust ? setCustomerTabRaw : setAdminTabRaw)(next);
    return next;
  };
  const goTo = (tab, isCust) => {
    const next = openTab(tab, isCust);
    if (tabFromAddress() !== next) {
      history.pushState(null, '', `#${next}`);
      window.scrollTo(0, 0);
    }
  };
  const setAdminTab = (tab) => goTo(tab, false);
  const setCustomerTab = (tab) => goTo(tab, true);

  const shownTab = isCustomer ? customerTab : adminTab;
  React.useEffect(() => {
    if (!me || me.mustChange) return;
    const onBack = () => {
      // a window (order review, payment ...) is open: stay, so nothing typed is lost
      const open = [...document.querySelectorAll('#root .fixed.inset-0')].some(el => el.getClientRects().length);
      if (open) {
        history.pushState(null, '', `#${shownTab}`);
        showToast('Close the open window first, then go back.');
        return;
      }
      openTab(tabFromAddress() || 'dashboard', isCustomer);
    };
    window.addEventListener('popstate', onBack);
    return () => window.removeEventListener('popstate', onBack);
  }, [me, isCustomer, shownTab]);

  const showToast = (message, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, type === 'warning' ? 7000 : 4000);
  };

  // In the uBMS Android app, shop-floor roles (only punches, pay and floor
  // entries) get the simpler phone screens instead of the office screens.
  React.useEffect(() => {
    if (!window.uBMSApp || !me || me.kind !== 'staff' || me.mustChange) return;
    const PHONE_ONLY = ['self.punch', 'self.payroll', 'production.view', 'production.update', 'handwork.view', 'handwork.update'];
    if ((me.permissions || []).every(p => PHONE_ONLY.includes(p))) location.replace('/staff');
  }, [me && me.accountId, me && me.mustChange]);

  // Who is signed in?
  React.useEffect(() => {
    window.uBMS.api('GET', '/api/auth/me')
      .then(r => setMe(r.me))
      .catch(() => setMe(null))
      .finally(() => setAuthChecked(true));
    const onSignedOut = () => setMe(null);
    const onRejected = (e) => {
      showToast(`Not saved: ${e.detail.message}`, 'warning');
      loadAll(true);
    };
    window.addEventListener('ubms:signed-out', onSignedOut);
    window.addEventListener('ubms:save-rejected', onRejected);
    return () => {
      window.removeEventListener('ubms:signed-out', onSignedOut);
      window.removeEventListener('ubms:save-rejected', onRejected);
    };
  }, []);

  async function loadAll(silent) {
    const DS = window.uBMS.DataService;
    if (!silent) setLoading(true);
    try {
      const { rev } = await window.uBMS.api('GET', '/api/rev');
      const [
        loadedOrders, loadedUsers, loadedProducts, loadedEstimates, loadedInvoices, loadedPayments,
        loadedProduction, loadedPayroll, loadedMessages, loadedLabelTypes, loadedCatalogs,
        loadedInventory, loadedProductionCycles
      ] = await Promise.all([
        DS.fetchOrders(), DS.fetchUsers(), DS.fetchProducts(), DS.fetchEstimates(), DS.fetchInvoices(),
        DS.fetchPayments(), DS.fetchProduction(), DS.fetchPayroll(), DS.fetchMessages(), DS.fetchLabelTypes(),
        DS.fetchCatalogs(), DS.fetchInventory(), DS.fetchProductionCycles()
      ]);
      lastRev.current = rev;
      setOrders(loadedOrders || []);
      setUsers(loadedUsers || { team: [], customers: [] });
      setProducts(loadedProducts || []);
      setEstimates(loadedEstimates || []);
      setInvoices(loadedInvoices || []);
      setPayments(loadedPayments || []);
      setProduction(loadedProduction || []);
      setPayroll(loadedPayroll || { shifts: [], staffSummary: [], dailyAttendance: [], pieceRateLedger: [], loans: [] });
      setMessages(loadedMessages || []);
      setLabelTypes(loadedLabelTypes || []);
      setCatalogs(loadedCatalogs || []);
      setInventory(loadedInventory || []);
      setProductionCycles(loadedProductionCycles || []);
      window.dispatchEvent(new CustomEvent('ubms:data-changed'));
    } catch (err) {
      console.error('Failed to load uBMS data', err);
      if (!silent) showToast(`Could not load data: ${err.message}`, 'warning');
    } finally {
      if (!silent) setLoading(false);
    }
  }

  // After sign-in: set up menus for this role and load data
  React.useEffect(() => {
    window.uBMS.me = me;
    if (window.uBMS.refreshTestSwitch) window.uBMS.refreshTestSwitch();
    if (!me || me.mustChange) return;
    // company name for printed reports
    window.uBMS.api('GET', '/api/settings').then(s => { window.uBMS.companyName = s.company && s.company.name; }).catch(() => {});
    if (me.kind !== 'customer') {
      window.uBMS.applyNavPermissions(me.permissions);
    }
    // after a refresh: the screen in the address, if this person may open it
    const first = openTab(tabFromAddress() || 'dashboard', me.kind === 'customer');
    history.replaceState(null, '', `#${first}`);
    loadAll(false);
  }, [me && me.accountId, me && me.mustChange]);

  // Pick up changes made by other people (checks every 8 seconds)
  React.useEffect(() => {
    if (!me || me.mustChange) return;
    const timer = setInterval(async () => {
      if (document.hidden) return;
      try {
        const { rev } = await window.uBMS.api('GET', '/api/rev');
        if (lastRev.current !== null && rev !== lastRev.current) {
          lastRev.current = rev;
          loadAll(true);
        }
      } catch (e) {}
    }, 8000);
    const onSaved = () => setTimeout(() => loadAll(true), 300);
    window.addEventListener('ubms:saved', onSaved);
    return () => { clearInterval(timer); window.removeEventListener('ubms:saved', onSaved); };
  }, [me && me.accountId, me && me.mustChange]);

  const handleSignOut = async () => {
    try { await window.uBMS.api('POST', '/api/auth/logout', {}); } catch (e) {}
    setMe(null);
    history.replaceState(null, '', location.pathname); // the next person starts on their own first screen
    if (window.uBMS.refreshTestSwitch) window.uBMS.refreshTestSwitch();
    setOrders([]); setInvoices([]); setPayments([]); setProduction([]); setPayroll({ staffSummary: [], dailyAttendance: [] });
    setUsers({ team: [], customers: [] }); setMessages([]); setEstimates([]);
  };

  // Update users (e.g. customer saved brands)
  const handleUpdateUsers = (updatedUsers) => {
    setUsers(updatedUsers);
    window.uBMS.DataService.saveUsers(updatedUsers);
  };

  // Save new order
  const handleSaveOrder = (newOrder) => {
    const updated = [newOrder, ...ordersRef.current.filter(o => o.id !== newOrder.id)];
    ordersRef.current = updated;
    setOrders(updated);
    window.uBMS.DataService.saveOrders(updated);
    showToast(`Order ${newOrder.id} confirmed!`, 'success');
  };
  const handleUpdateOrder = (updatedOrder) => {
    const updated = ordersRef.current.map(o => o.id === updatedOrder.id ? updatedOrder : o);
    ordersRef.current = updated;
    setOrders(updated);
    window.uBMS.DataService.saveOrders(updated);
    showToast(`Order ${updatedOrder.customerOrderId || updatedOrder.id} updated (${window.uBMS.orderStageLabel(updatedOrder)})`, 'success');
  };
  const handleSaveEstimate = (newOrUpdatedEst) => {
    const exists = estimates.find(e => e.id === newOrUpdatedEst.id);
    const updated = exists 
      ? estimates.map(e => e.id === newOrUpdatedEst.id ? newOrUpdatedEst : e)
      : [newOrUpdatedEst, ...estimates];
    setEstimates(updated);
    window.uBMS.DataService.saveEstimates(updated);
    showToast(`Quotation ${newOrUpdatedEst.id} updated`, 'success');
  };

  // Save invoice
  const handleSaveInvoice = (newInvoice) => {
    const updated = [newInvoice, ...invoicesRef.current.filter(i => i.id !== newInvoice.id)];
    invoicesRef.current = updated;
    setInvoices(updated);
    window.uBMS.DataService.saveInvoices(updated);
    showToast(`Invoice ${newInvoice.id} generated!`, 'success');
  };
  // Record a receipt. With knockInvoiceId the amount is set off against that
  // bill; anything above its balance stays with the customer as payment on
  // account (a separate receipt), so no money is lost.
  const handleSavePayment = (newPayment, knockInvoiceId, amount) => {
    const amt = Math.round((Number(amount) || 0) * 100) / 100;
    const receipts = [];
    let updatedInvoices = null;
    const target = knockInvoiceId ? invoicesRef.current.find(inv => inv.id === knockInvoiceId) : null;
    if (target) {
      const due = Math.max(0, Number(target.balanceDue) || 0);
      const applied = Math.min(amt, due);
      const excess = Math.round((amt - applied) * 100) / 100;
      const newBal = Math.round((due - applied) * 100) / 100;
      const newPaid = Math.round(((Number(target.paidAmount) || 0) + applied) * 100) / 100;
      updatedInvoices = invoicesRef.current.map(inv => inv.id === knockInvoiceId ? {
        ...inv,
        paidAmount: newPaid,
        balanceDue: newBal,
        status: newBal <= 0 ? 'paid' : 'partial'
      } : inv);
      receipts.push({ ...newPayment, invoiceId: knockInvoiceId, amount: applied });
      if (excess > 0) {
        receipts.push({
          ...newPayment,
          id: window.uBMS.nextPaymentId([...receipts, ...paymentsRef.current]),
          invoiceId: 'General Account',
          amount: excess,
          notes: `Excess over ${knockInvoiceId} kept on account${newPayment.notes ? ` - ${newPayment.notes}` : ''}`
        });
      }
    } else {
      receipts.push({ ...newPayment, invoiceId: newPayment.invoiceId || 'General Account', amount: amt });
    }
    const updatedPayments = [...receipts.slice().reverse(), ...paymentsRef.current];
    paymentsRef.current = updatedPayments;
    setPayments(updatedPayments);
    window.uBMS.DataService.savePayments(updatedPayments);
    if (updatedInvoices) {
      invoicesRef.current = updatedInvoices;
      setInvoices(updatedInvoices);
      window.uBMS.DataService.saveInvoices(updatedInvoices);
    }
    showToast(receipts.length > 1
      ? `Receipt ${receipts[0].id} recorded; ${window.uBMS.formatCurrency(receipts[1].amount)} extra kept on account (${receipts[1].id})`
      : `Payment receipt ${receipts[0].id} recorded!`, 'success');
    return receipts;
  };
  const handleUpdateProduction = (updatedProd) => {
    setProduction(updatedProd);
    window.uBMS.DataService.saveProduction(updatedProd);
    showToast('Production workflow updated', 'success');
  };

  // Update Payroll
  const handleUpdatePayroll = (updatedPayroll) => {
    setPayroll(updatedPayroll);
    window.uBMS.DataService.savePayroll(updatedPayroll);
    showToast('Attendance & Payroll saved', 'success');
  };

  // Save Message in Chat
  const handleSaveMessage = (updatedThread) => {
    const exists = messages.find(m => m.threadId === updatedThread.threadId);
    const updated = exists
      ? messages.map(m => m.threadId === updatedThread.threadId ? updatedThread : m)
      : [...messages, updatedThread];
    setMessages(updated);
    window.uBMS.DataService.saveMessages(updated);
  };

  // Update Label Types & Materials
  const handleUpdateLabelTypes = (updatedTypes) => {
    setLabelTypes(updatedTypes);
    window.uBMS.DataService.saveLabelTypes(updatedTypes);
    showToast('Types & Materials catalog updated', 'success');
  };

  // Update Raw Material Inventory
  const handleUpdateInventory = (updatedInventory) => {
    setInventory(updatedInventory);
    window.uBMS.DataService.saveInventory(updatedInventory);
    showToast('Inventory stock levels updated', 'success');
  };

  // Update Paper Catalogs Master
  const handleUpdateCatalogs = (updatedCatalogs) => {
    setCatalogs(updatedCatalogs);
    window.uBMS.DataService.saveCatalogs(updatedCatalogs);
    showToast('Paper catalog master updated', 'success');
  };

  // Update Production Cycles
  const handleUpdateProductionCycles = (updatedCycles) => {
    setProductionCycles(updatedCycles);
    window.uBMS.DataService.saveProductionCycles(updatedCycles);
    showToast('Production cycles updated', 'success');
  };

  if (!authChecked) {
    return <div className="min-h-screen" style={{ backgroundColor: '#ECEAE4' }} />;
  }
  if (!me) {
    return <window.uBMS.LoginScreen onSignedIn={(m) => setMe(m)} />;
  }
  if (me.mustChange || changingPassword) {
    return (
      <window.uBMS.ChangePasswordScreen
        me={me}
        forced={me.mustChange}
        onDone={(m) => { setChangingPassword(false); setMe(m); showToast('Password saved', 'success'); }}
        onCancel={me.mustChange ? null : () => setChangingPassword(false)}
      />
    );
  }
  if (loading || !activePersona) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center text-stone-800" style={{ backgroundColor: '#F9F8F5' }}>
        <div className="w-12 h-12 rounded-2xl bg-slate-900 animate-pulse flex items-center justify-center font-bold text-lg mb-4 text-white">
          Ω
        </div>
        <p className="text-sm font-semibold tracking-wide text-stone-600">Loading uBMS…</p>
      </div>
    );
  }

  const currentTab = currentPortal === 'customer' ? customerTab : adminTab;
  const isDashboardMode = (currentTab === 'dashboard' || currentTab === 'profile');

  return (
    <div className="min-h-screen flex text-stone-800 selection:bg-stone-900 selection:text-white" style={{ backgroundColor: '#ECEAE4' }}>
      {/* Floating White Sidebar Strip (from video reference Dashboard.mp4) */}
      <window.uBMS.LeftSidebarStrip
        currentPortal={currentPortal}
        me={me}
        onSignOut={handleSignOut}
        onChangePassword={() => setChangingPassword(true)}
        currentTab={currentPortal === 'customer' ? customerTab : adminTab}
        onTabChange={(tab) => {
          if (currentPortal === 'customer') setCustomerTab(tab);
          else setAdminTab(tab);
        }}
        activePersona={activePersona}
        users={users}
        orders={orders}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
      
      {/* Toast Notification Container */}
      <div className="fixed bottom-5 right-5 z-50 space-y-2 pointer-events-none">
        {toasts.map(t => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center space-x-2 px-4 py-2.5 rounded-2xl shadow-2xl text-xs font-semibold text-white animate-fade-in ${
              t.type === 'success' ? 'bg-emerald-600 border border-emerald-500' :
              t.type === 'warning' ? 'bg-amber-600 border border-amber-500' :
              'bg-blue-600 border border-blue-500'
            }`}
          >
            <span>{t.type === 'success' ? '✓' : 'ℹ'}</span>
            <span>{t.message}</span>
          </div>
        ))}
      </div>

      {/* Main header (on the dashboard it is only shown on phones, for the menu) */}
      {(
        <window.uBMS.Header
          mobileOnly={isDashboardMode}
          currentPortal={currentPortal}
          me={me}
          activePersona={activePersona}
          onSignOut={handleSignOut}
          onChangePassword={() => setChangingPassword(true)}
          onNavigate={(tab) => (isCustomer ? setCustomerTab(tab) : setAdminTab(tab))}
        />
      )}

      {/* Main View Area */}
      <main className={`flex-1 max-w-[1750px] w-full mx-auto px-4 sm:px-6 lg:px-8 ${isDashboardMode ? 'pt-3 pb-8' : 'py-6'}`}>
        {currentPortal === 'customer' ? (
          <window.uBMS.CustomerPortal
            customer={activePersona}
            currentTab={customerTab}
            onTabChange={setCustomerTab}
            orders={orders}
            estimates={estimates}
            invoices={invoices}
            payments={payments}
            products={products}
            labelTypes={labelTypes}
            catalogs={catalogs}
            messages={messages}
            users={users}
            onUpdateUsers={handleUpdateUsers}
            onUpdateOrder={handleUpdateOrder}
            onSaveOrder={handleSaveOrder}
            onSaveEstimate={handleSaveEstimate}
            onSaveMessage={handleSaveMessage}
            onOpenInvoice={(o) => setInvoiceOrder(o)}
          />
        ) : (
          <window.uBMS.AdminPortal
            currentMember={activePersona}
            me={me}
            showToast={showToast}
            reload={() => loadAll(true)}
            currentTab={adminTab}
            onTabChange={setAdminTab}
            orders={orders}
            invoices={invoices}
            payments={payments}
            production={production}
            payroll={payroll}
            users={users}
            products={products}
            labelTypes={labelTypes}
            catalogs={catalogs}
            inventory={inventory}
            productionCycles={productionCycles}
            onUpdateLabelTypes={handleUpdateLabelTypes}
            onUpdateInventory={handleUpdateInventory}
            onUpdateCatalogs={handleUpdateCatalogs}
            onUpdateProductionCycles={handleUpdateProductionCycles}
            onUpdateOrder={handleUpdateOrder}
            onSaveOrder={handleSaveOrder}
            onSaveInvoice={handleSaveInvoice}
            onSavePayment={handleSavePayment}
            onUpdateProduction={handleUpdateProduction}
            onUpdatePayroll={handleUpdatePayroll}
            onUpdateUsers={handleUpdateUsers}
            onOpenInvoice={(o) => setInvoiceOrder(o)}
          />
        )}
      </main>

      {/* Printable Invoice Modal */}
      {invoiceOrder && (
        <window.uBMS.InvoiceModal
          order={invoiceOrder}
          onClose={() => setInvoiceOrder(null)}
        />
      )}

      {ver && ver.restartNeeded && (
        <div role="alert" className="no-print fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] max-w-xl w-[calc(100%-2rem)] bg-rose-600 text-white text-sm rounded-2xl shadow-xl px-4 py-3">
          <b>uBMS was updated, but the old server is still running.</b> New features will not save correctly until it is restarted:
          close the black uBMS window, then double-click <b>start-ubms.bat</b>.
        </div>
      )}

      {/* Footer & Version Indicator */}
      {!isDashboardMode && (
      <footer className="no-print max-w-[1750px] w-full mx-auto px-4 sm:px-6 lg:px-8 pb-6 text-xs text-stone-500">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-stone-300/60 pt-4">
          <div className="flex items-center space-x-2">
            <span className="font-semibold text-stone-800">uBMS</span>
            <span aria-hidden="true">&bull;</span>
            <span>Tags &amp; Labels Manufacturing &amp; Accounting Suite</span>
          </div>
          <div className="flex items-center space-x-2 bg-white border border-stone-200/80 pl-2 pr-3 py-1 rounded-full shadow-xs">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" aria-hidden="true"></span>
            <span className="font-mono font-semibold text-[12px] text-stone-800">v{(ver && ver.running) || '…'}</span>
            <span className="text-stone-400" aria-hidden="true">&bull;</span>
            <span className="text-[12px]">Signed in as {me.name} ({me.roleLabel})</span>
          </div>
        </div>
      </footer>
      )}

      </div>
    </div>
  );
}

window.uBMS.App = App;

// Bootstrap React Root
const rootElement = document.getElementById('root');
if (rootElement) {
  const root = ReactDOM.createRoot(rootElement);
  root.render(<App />);
}
