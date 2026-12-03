// Main uBMS App Component
window.uBMS = window.uBMS || {};

// TESTING ONLY: floating user switcher shown on every screen. Set to false to hide it.
const SHOW_TEST_USER_SWITCHER = true;

function TestUserSwitcher({ users, activePersona, setActivePersona, setPortal }) {
  if (!SHOW_TEST_USER_SWITCHER) return null;
  const value = `${activePersona.isCustomer ? 'c' : 't'}:${activePersona.id}`;
  const handleChange = (e) => {
    const [kind, id] = e.target.value.split(':');
    if (kind === 't') {
      const member = (users.team || []).find(u => u.id === id);
      if (!member) return;
      setPortal('admin');
      setActivePersona({ ...member, isCustomer: false });
    } else {
      const cust = (users.customers || []).find(c => c.id === id);
      if (!cust) return;
      setPortal('customer');
      setActivePersona({ ...cust, isCustomer: true });
    }
  };
  return (
    <div className="no-print fixed bottom-3 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-2 bg-amber-50 border border-amber-300 rounded-full pl-3 pr-1 py-1 shadow-lg">
      <span className="text-[10px] font-bold uppercase tracking-wide text-amber-800">Test user</span>
      <select
        value={value}
        onChange={handleChange}
        className="text-xs font-semibold bg-white border border-amber-300 rounded-full px-2 py-1 text-slate-900 max-w-[60vw]"
      >
        <optgroup label="Team & staff">
          {(users.team || []).map(u => (
            <option key={u.id} value={`t:${u.id}`}>{u.name} — {u.roleLabel || u.role}</option>
          ))}
        </optgroup>
        <optgroup label="Customers">
          {(users.customers || []).map(c => (
            <option key={c.id} value={`c:${c.id}`}>{c.name} — {c.company || 'Customer'}</option>
          ))}
        </optgroup>
      </select>
    </div>
  );
}

function App() {
  const [loading, setLoading] = React.useState(true);
  const [currentPortal, setPortal] = React.useState('customer'); // 'customer' or 'admin'
  const [customerTab, setCustomerTab] = React.useState('dashboard');
  const [adminTab, setAdminTab] = React.useState('dashboard');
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
  const [activePersona, setActivePersona] = React.useState(null);
  const [invoiceOrder, setInvoiceOrder] = React.useState(null);
  const [toasts, setToasts] = React.useState([]);

  const showToast = (message, type = 'info') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4000);
  };

  // Initial Load from DataService
  React.useEffect(() => {
    async function init() {
      try {
        const [
          loadedOrders,
          loadedUsers,
          loadedProducts,
          loadedEstimates,
          loadedInvoices,
          loadedPayments,
          loadedProduction,
          loadedPayroll,
          loadedMessages,
          loadedLabelTypes,
          loadedCatalogs,
          loadedInventory,
          loadedProductionCycles
        ] = await Promise.all([
          window.uBMS.DataService.fetchOrders(),
          window.uBMS.DataService.fetchUsers(),
          window.uBMS.DataService.fetchProducts(),
          window.uBMS.DataService.fetchEstimates(),
          window.uBMS.DataService.fetchInvoices(),
          window.uBMS.DataService.fetchPayments(),
          window.uBMS.DataService.fetchProduction(),
          window.uBMS.DataService.fetchPayroll(),
          window.uBMS.DataService.fetchMessages(),
          window.uBMS.DataService.fetchLabelTypes(),
          window.uBMS.DataService.fetchCatalogs(),
          window.uBMS.DataService.fetchInventory(),
          window.uBMS.DataService.fetchProductionCycles()
        ]);

        setOrders(loadedOrders);
        setUsers(loadedUsers);
        setProducts(loadedProducts);
        setEstimates(loadedEstimates);
        setInvoices(loadedInvoices);
        setPayments(loadedPayments);
        setProduction(loadedProduction);
        setPayroll(loadedPayroll);
        setMessages(loadedMessages);
        setLabelTypes(loadedLabelTypes);
        setCatalogs(loadedCatalogs || []);
        setInventory(loadedInventory || []);
        setProductionCycles(loadedProductionCycles || []);

        // Default Persona: First Customer
        if (loadedUsers.customers && loadedUsers.customers.length > 0) {
          setActivePersona({ ...loadedUsers.customers[0], isCustomer: true });
        } else if (loadedUsers.team && loadedUsers.team.length > 0) {
          setActivePersona({ ...loadedUsers.team[0], isCustomer: false });
        }
      } catch (err) {
        console.error('Failed to initialize uBMS data', err);
        showToast('Initialized with local memory dataset', 'warning');
      } finally {
        setLoading(false);
      }
    }
    init();
  }, []);

  // Update users (e.g. customer saved brands)
  const handleUpdateUsers = (updatedUsers) => {
    setUsers(updatedUsers);
    window.uBMS.DataService.saveUsers(updatedUsers);
  };

  // Save new order
  const handleSaveOrder = (newOrder) => {
    const updated = [newOrder, ...orders];
    setOrders(updated);
    window.uBMS.DataService.saveOrders(updated);
    showToast(`Order ${newOrder.id} confirmed!`, 'success');
  };

  // Update existing order
  // Functional update so several orders updated in one action don't overwrite each other
  const handleUpdateOrder = (updatedOrder) => {
    setOrders(prev => {
      const updated = prev.map(o => o.id === updatedOrder.id ? updatedOrder : o);
      window.uBMS.DataService.saveOrders(updated);
      return updated;
    });
    showToast(`Order ${updatedOrder.id} status updated (${updatedOrder.status})`, 'success');
  };

  // Save estimate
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
    const updated = [newInvoice, ...invoices];
    setInvoices(updated);
    window.uBMS.DataService.saveInvoices(updated);
    showToast(`Invoice ${newInvoice.id} generated!`, 'success');
  };

  // Save payment & update invoice balance if applicable
  const handleSavePayment = (newPayment, knockInvoiceId, amount) => {
    const updatedPayments = [newPayment, ...payments];
    setPayments(updatedPayments);
    window.uBMS.DataService.savePayments(updatedPayments);

    if (knockInvoiceId) {
      const updatedInvoices = invoices.map(inv => {
        if (inv.id === knockInvoiceId) {
          const newBal = Math.max(0, inv.balanceDue - amount);
          const newPaid = inv.paidAmount + amount;
          return {
            ...inv,
            paidAmount: newPaid,
            balanceDue: newBal,
            status: newBal <= 0 ? 'paid' : 'partial'
          };
        }
        return inv;
      });
      setInvoices(updatedInvoices);
      window.uBMS.DataService.saveInvoices(updatedInvoices);
    }
    showToast(`Payment receipt ${newPayment.id} recorded!`, 'success');
  };

  // Update Production Jobs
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

  if (loading || !activePersona) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center text-stone-800" style={{ backgroundColor: '#F9F8F5' }}>
        <div className="w-12 h-12 rounded-2xl bg-blue-600 animate-spin flex items-center justify-center font-bold text-lg mb-4 text-white shadow-md shadow-blue-500/20">
          Ω
        </div>
        <p className="text-sm font-semibold tracking-wide text-stone-600">Loading uBMS Enterprise Suite...</p>
      </div>
    );
  }

  // Shop-floor roles (cutting, printing, punching, helper, karigar) get a phone-first screen
  if (currentPortal === 'admin' && !activePersona.isCustomer && window.uBMS.isOperatorRole(activePersona.role)) {
    return (
      <>
      <window.uBMS.OperatorApp
        currentMember={activePersona}
        users={users}
        production={production}
        orders={orders}
        catalogs={catalogs}
        inventory={inventory}
        payroll={payroll}
        onUpdateProduction={handleUpdateProduction}
        onUpdateOrder={handleUpdateOrder}
        onUpdateCatalogs={handleUpdateCatalogs}
        onUpdateInventory={handleUpdateInventory}
        onUpdatePayroll={handleUpdatePayroll}
      />
      <TestUserSwitcher users={users} activePersona={activePersona} setActivePersona={setActivePersona} setPortal={setPortal} />
      </>
    );
  }

  const currentTab = currentPortal === 'customer' ? customerTab : adminTab;
  const isDashboardMode = (currentTab === 'dashboard' || currentTab === 'profile');

  return (
    <div className="min-h-screen flex text-stone-800 selection:bg-stone-900 selection:text-white" style={{ backgroundColor: '#ECEAE4' }}>
      {/* Floating White Sidebar Strip (from video reference Dashboard.mp4) */}
      <window.uBMS.LeftSidebarStrip
        currentPortal={currentPortal}
        setPortal={setPortal}
        currentTab={currentPortal === 'customer' ? customerTab : adminTab}
        onTabChange={(tab) => {
          if (currentPortal === 'customer') setCustomerTab(tab);
          else setAdminTab(tab);
        }}
        activePersona={activePersona}
        setActivePersona={setActivePersona}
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

      {/* Main OMS Header (shown on secondary enterprise pages) */}
      {!isDashboardMode && (
        <window.uBMS.Header
          currentPortal={currentPortal}
          setPortal={setPortal}
          activePersona={activePersona}
          setActivePersona={setActivePersona}
          users={users}
          orders={orders}
          onNewOrderClick={() => {
            setPortal('customer');
            setCustomerTab('place_order');
          }}
        />
      )}

      {/* Main View Area */}
      <main className={`flex-1 max-w-[1750px] w-full mx-auto px-4 sm:px-6 lg:px-8 ${isDashboardMode ? 'pt-3 pb-8' : 'py-6'}`}>
        {currentPortal === 'customer' ? (
          <window.uBMS.CustomerPortal
            customer={activePersona.isCustomer ? activePersona : users.customers[0]}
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
            currentMember={!activePersona.isCustomer ? activePersona : users.team[0]}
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

      <TestUserSwitcher users={users} activePersona={activePersona} setActivePersona={setActivePersona} setPortal={setPortal} />

      {/* Printable Invoice Modal */}
      {invoiceOrder && (
        <window.uBMS.InvoiceModal
          order={invoiceOrder}
          onClose={() => setInvoiceOrder(null)}
        />
      )}

      {/* Footer & Version Indicator */}
      {!isDashboardMode && (
      <footer className="no-print border-t border-[#e8e5de] bg-[#f4f2ec] py-4 px-4 sm:px-8 text-xs text-stone-600">
        <div className="max-w-[1750px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <span className="font-bold text-stone-800">uBMS Enterprise</span>
            <span>&bull;</span>
            <span>Tags &amp; Labels Manufacturing &amp; Accounting Suite</span>
          </div>

          <div className="flex items-center space-x-2.5 bg-white border border-[#e8e5de] px-3.5 py-1.5 rounded-full shadow-xs">
            <span className="flex h-2 w-2 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 font-mono font-bold text-[11px]">
              v2.7 beta
            </span>
            <span className="text-stone-500 text-[11px]">
              &bull; Warm Ivory Paper Theme
            </span>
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
