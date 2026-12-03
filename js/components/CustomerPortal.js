// Customer Portal: Tags & Labels Manufacturing Order System
window.uBMS = window.uBMS || {};
// uBMS Piece Selection Naming Helper
window.uBMS = window.uBMS || {};
window.uBMS.getTagPieceTitle = function(index, total) {
  if (total <= 1) return 'Single Tag';
  if (total === 2) {
    return index === 0 ? '1st Pc (Base Pc)' : '2nd Pc (Upper Pc)';
  }
  if (total === 3) {
    if (index === 0) return '1st Pc (Base Pc)';
    if (index === 1) return '2nd Pc (Middle Pc)';
    return '3rd Pc (Upper Pc)';
  }
  if (index === 0) return '1st Pc (Base Pc)';
  if (index === total - 1) return `${index + 1}th Pc (Upper Pc)`;
  return `${index + 1}th Pc (Middle Pc ${index})`;
};

// uBMS Searchable Paper Catalog Combobox
function PaperCatalogCombobox({ 
  selectedCatalogId, 
  onSelectCatalog, 
  availableCatalogs = [], 
  error, 
  placeholder = "Type paper catalog (e.g. Paper #01, Gloss, 250 GSM)..." 
}) {
  const [isFocused, setIsFocused] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState('');

  const currentCat = availableCatalogs.find(c => c.id === selectedCatalogId) || availableCatalogs[0];
  const currentLabel = currentCat 
    ? `${currentCat.code} - ${currentCat.name || ''} (${currentCat.gsm} GSM, ${currentCat.finish})`
    : '';

  const filteredCatalogs = React.useMemo(() => {
    if (!searchQuery.trim()) return availableCatalogs;
    const q = searchQuery.toLowerCase().trim();
    return availableCatalogs.filter(c => 
      (c.code || '').toLowerCase().includes(q) ||
      (c.name || '').toLowerCase().includes(q) ||
      (c.finish || '').toLowerCase().includes(q) ||
      String(c.gsm || '').includes(q)
    );
  }, [availableCatalogs, searchQuery]);

  return (
    <div className="relative">
      <div className="relative">
        <input
          type="text"
          placeholder={placeholder}
          value={isFocused ? searchQuery : currentLabel}
          onFocus={() => {
            setIsFocused(true);
            setSearchQuery('');
          }}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setIsFocused(true);
          }}
          onBlur={() => {
            setTimeout(() => {
              setIsFocused(false);
              setSearchQuery('');
            }, 250);
          }}
          className={`w-full bg-slate-50/70 hover:bg-white focus:bg-white border ${
            error ? 'border-rose-400 focus:ring-rose-200' : 'border-slate-200 focus:ring-slate-400'
          } rounded-xl px-3.5 py-2.5 pr-8 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 font-medium shadow-2xs transition-all`}
          autoComplete="off"
        />
        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400 text-xs">
          &#9662;
        </div>
      </div>

      {isFocused && (
        <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl z-50 py-1.5 max-h-56 overflow-y-auto">
          <div className="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100 flex items-center justify-between">
            <span>Paper Board Catalogs ({filteredCatalogs.length})</span>
            <span className="text-[9px] text-slate-400 font-normal">Select or type to filter</span>
          </div>
          {filteredCatalogs.length > 0 ? (
            filteredCatalogs.map(cat => {
              const isSelected = cat.id === selectedCatalogId;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onSelectCatalog(cat.id);
                    setIsFocused(false);
                    setSearchQuery('');
                  }}
                  className={`w-full text-left px-3.5 py-2 hover:bg-slate-50 flex items-center justify-between transition-colors cursor-pointer border-b border-slate-50 last:border-0 ${
                    isSelected ? 'bg-indigo-50/80 font-bold' : ''
                  }`}
                >
                  <div className="flex items-center space-x-2 truncate mr-2">
                    <span className="font-mono font-bold text-xs text-slate-900">{cat.code}</span>
                    <span className="text-slate-700 text-xs truncate">{cat.name}</span>
                    <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-mono font-medium shrink-0">
                      {cat.gsm} GSM
                    </span>
                    <span className="text-[10px] text-slate-500 shrink-0 font-medium">
                      ({cat.finish})
                    </span>
                  </div>
                  <div className="text-right shrink-0 flex items-center space-x-2">
                    <span className="text-[10px] font-mono font-semibold text-slate-600">
                      &#8377;{cat.sheetRate || cat.ratePerSheet || 0}/sht
                    </span>
                    {isSelected && (
                      <span className="text-[10px] text-brand-600 font-bold">&#10003;</span>
                    )}
                  </div>
                </button>
              );
            })
          ) : (
            <div className="p-3 text-center text-xs text-slate-500">
              No paper catalogs matching "{searchQuery}"
            </div>
          )}
        </div>
      )}
    </div>
  );
}
window.uBMS.PaperCatalogCombobox = PaperCatalogCombobox;

function CustomerPortal({ 
  customer, 
  orders, 
  invoices, 
  payments,
  estimates = [],
  labelTypes = [], 
  catalogs = [],
  messages, 
  users,
  onUpdateUsers,
  onSaveOrder, 
  onUpdateOrder,
  onSaveMessage, 
  onOpenInvoice, 
  defaultTab = 'dashboard',
  currentTab,
  onTabChange
}) {
  const [internalTab, setInternalTab] = React.useState(defaultTab);
  const activeTab = currentTab !== undefined ? currentTab : internalTab;
  const setActiveTab = (tab) => {
    setInternalTab(tab);
    if (onTabChange) onTabChange(tab);
  };
  const [previewArtworkUrl, setPreviewArtworkUrl] = React.useState(null);
  const [bannerMinimized, setBannerMinimized] = React.useState(activeTab !== 'dashboard');
  // Automatically minimize on non-dashboard tabs, expand on dashboard
  React.useEffect(() => {
    setBannerMinimized(activeTab !== 'dashboard');
  }, [activeTab]);
  // Edit Order State (Customer allowed to edit before admin approval)
  const [editingOrder, setEditingOrder] = React.useState(null);
  const [editBrandName, setEditBrandName] = React.useState('');
  const [editSelectedType, setEditSelectedType] = React.useState('Tag');
  const [editSelectedMaterial, setEditSelectedMaterial] = React.useState('');
  const [editIsMultiCard, setEditIsMultiCard] = React.useState(false);
  const [editSelectedCatalogId, setEditSelectedCatalogId] = React.useState('CAT-PAPER0');
  const [editSingleCardDimension, setEditSingleCardDimension] = React.useState('');
  const [editTagCards, setEditTagCards] = React.useState([
    { id: 1, title: '1st Pc (Base Pc)', catalogId: 'CAT-PAPER0', dimension: '' },
    { id: 2, title: '2nd Pc (Upper Pc)', catalogId: 'CAT-PAPER02', dimension: '' }
  ]);
  const [editPuOrigin, setEditPuOrigin] = React.useState('Indian');
  const [editPuThickness, setEditPuThickness] = React.useState('1.2');
  const [editDoriOption, setEditDoriOption] = React.useState('reg');
  const [editDoriCustom, setEditDoriCustom] = React.useState('');
  const [editPlasticOption, setEditPlasticOption] = React.useState('reg');
  const [editPlasticCustom, setEditPlasticCustom] = React.useState('');
  const [editQty, setEditQty] = React.useState(0);
  const [editRate, setEditRate] = React.useState(0);
  const [editOrderImage, setEditOrderImage] = React.useState('');
  const [editNotes, setEditNotes] = React.useState('');
  // Filter orders for this customer
  const customerOrders = React.useMemo(() => {
    return orders.filter(o => o.customerId === customer.id || o.customerEmail === customer.email);
  }, [orders, customer]);
  // Order Register Filter & Search states
  const [orderStatusFilter, setOrderStatusFilter] = React.useState('all');
  const [searchBrandSpecs, setSearchBrandSpecs] = React.useState('');
  const [searchDoriPlastic, setSearchDoriPlastic] = React.useState('');
  const [searchQty, setSearchQty] = React.useState('');
  const [searchRate, setSearchRate] = React.useState('');
  const filteredCustomerOrders = React.useMemo(() => {
    return customerOrders.filter(order => {
      // 1. Status Filter
      if (orderStatusFilter !== 'all') {
        const s = (order.status || '').toLowerCase();
        if (orderStatusFilter === 'pending') {
          if (s !== 'pending' && s !== 'placed') return false;
        } else if (orderStatusFilter === 'approved') {
          if (s !== 'approved' && s !== 'confirmed') return false;
        } else if (s !== orderStatusFilter.toLowerCase()) {
          return false;
        }
      }
      const items = order.items && order.items.length > 0 ? order.items : [{}];
      // 2. Individual Search: Brand & Item Specs
      if (searchBrandSpecs.trim()) {
        const query = searchBrandSpecs.trim().toLowerCase();
        const matchesSpecs = items.some(item => {
          const brand = (item.brandName || '').toLowerCase();
          const itemCode = (item.itemCode || item.name || '').toLowerCase();
          const type = (item.type || '').toLowerCase();
          const material = (item.material || '').toLowerCase();
          return brand.includes(query) || itemCode.includes(query) || type.includes(query) || material.includes(query);
        });
        if (!matchesSpecs) return false;
      }
      // 3. Individual Search: Dori & Plastic
      if (searchDoriPlastic.trim()) {
        const query = searchDoriPlastic.trim().toLowerCase();
        const matchesDoriPlastic = items.some(item => {
          const dori = (item.dori || '').toLowerCase();
          const plastic = (item.plastic || '').toLowerCase();
          return dori.includes(query) || plastic.includes(query);
        });
        if (!matchesDoriPlastic) return false;
      }
      // 4. Individual Search: Qty
      if (searchQty.trim()) {
        const query = searchQty.trim().replace(/,/g, '').toLowerCase();
        const matchesQty = items.some(item => {
          const qStr = String(item.quantity || '');
          const qFmt = Number(item.quantity || 0).toLocaleString().toLowerCase();
          return qStr.includes(query) || qFmt.includes(query);
        });
        if (!matchesQty) return false;
      }
      // 5. Individual Search: Rate
      if (searchRate.trim()) {
        const query = searchRate.trim().replace(/[\u20B9,\s]/g, '').toLowerCase();
        const matchesRate = items.some(item => {
          const rStr = String(item.unitPrice || '');
          const rFmt = (typeof formatCurrency === 'function' ? formatCurrency(item.unitPrice || 0) : '').toLowerCase();
          return rStr.includes(query) || rFmt.includes(query);
        });
        if (!matchesRate) return false;
      }
      return true;
    });
  }, [customerOrders, orderStatusFilter, searchBrandSpecs, searchDoriPlastic, searchQty, searchRate]);
  const customerInvoices = React.useMemo(() => {
    return invoices.filter(i => i.customerId === customer.id);
  }, [invoices, customer]);

  // Invoice List Search & Filter
  const [custInvListSearch, setCustInvListSearch] = React.useState('');
  const [custInvListStatusFilter, setCustInvListStatusFilter] = React.useState('all');

  const filteredCustomerInvoiceList = React.useMemo(() => {
    return customerInvoices.filter(inv => {
      if (custInvListStatusFilter === 'paid' && inv.status !== 'paid') return false;
      if (custInvListStatusFilter === 'unpaid' && (inv.status === 'paid' || (inv.paidAmount > 0 && inv.balanceDue > 0))) return false;
      if (custInvListStatusFilter === 'partial' && (inv.paidAmount <= 0 || inv.balanceDue <= 0)) return false;
      if (custInvListStatusFilter === 'overdue') {
        const isPastDue = inv.dueDate && new Date(inv.dueDate) < new Date();
        if (!isPastDue || inv.status === 'paid' || inv.balanceDue <= 0) return false;
      }
      if (custInvListSearch.trim()) {
        const q = custInvListSearch.toLowerCase().trim();
        const matchId = (inv.id || '').toLowerCase().includes(q);
        const matchOrd = (inv.orderId || '').toLowerCase().includes(q);
        if (!matchId && !matchOrd) return false;
      }
      return true;
    });
  }, [customerInvoices, custInvListStatusFilter, custInvListSearch]);

  // Invoice Register Per-Column Search
  const [custInvRegSearchId, setCustInvRegSearchId] = React.useState('');
  const [custInvRegSearchSpecs, setCustInvRegSearchSpecs] = React.useState('');
  const [custInvRegSearchDoriPlastic, setCustInvRegSearchDoriPlastic] = React.useState('');
  const [custInvRegSearchQty, setCustInvRegSearchQty] = React.useState('');
  const [custInvRegSearchRate, setCustInvRegSearchRate] = React.useState('');
  const [custInvRegStatusFilter, setCustInvRegStatusFilter] = React.useState('all');

  const flattenedCustInvoiceItems = React.useMemo(() => {
    const list = [];
    customerInvoices.forEach(inv => {
      const linkedOrder = orders.find(o => o.id === inv.orderId);
      const items = (inv.items && inv.items.length > 0) ? inv.items : (linkedOrder?.items || [{ name: 'Commercial Goods', quantity: 1, unitPrice: inv.total, total: inv.total }]);
      items.forEach((item, idx) => {
        list.push({
          rowKey: `${inv.id}_item_${idx}`,
          invoice: inv,
          item: item,
          itemIndex: idx,
          linkedOrder: linkedOrder
        });
      });
    });
    return list;
  }, [customerInvoices, orders]);

  const filteredCustInvoiceRegister = React.useMemo(() => {
    return flattenedCustInvoiceItems.filter(({ invoice: inv, item, linkedOrder }) => {
      if (custInvRegStatusFilter === 'paid' && inv.status !== 'paid') return false;
      if (custInvRegStatusFilter === 'unpaid' && (inv.status === 'paid' || (inv.paidAmount > 0 && inv.balanceDue > 0))) return false;
      if (custInvRegStatusFilter === 'partial' && (inv.paidAmount <= 0 || inv.balanceDue <= 0)) return false;
      if (custInvRegStatusFilter === 'overdue') {
        const isPastDue = inv.dueDate && new Date(inv.dueDate) < new Date();
        if (!isPastDue || inv.status === 'paid' || inv.balanceDue <= 0) return false;
      }
      if (custInvRegSearchId.trim()) {
        const q = custInvRegSearchId.toLowerCase().trim();
        const matchInvId = (inv.id || '').toLowerCase().includes(q);
        const matchOrdId = (inv.orderId || '').toLowerCase().includes(q);
        const matchCustOrdId = (linkedOrder?.customerOrderId || '').toLowerCase().includes(q);
        if (!matchInvId && !matchOrdId && !matchCustOrdId) return false;
      }
      if (custInvRegSearchSpecs.trim()) {
        const q = custInvRegSearchSpecs.toLowerCase().trim();
        const specsStr = `${item.name || ''}`.toLowerCase();
        if (!specsStr.includes(q)) return false;
      }
      if (custInvRegSearchDoriPlastic.trim()) {
        const q = custInvRegSearchDoriPlastic.toLowerCase().trim();
        const trimStr = `${item.dori || ''} ${item.plastic || ''}`.toLowerCase();
        if (!trimStr.includes(q)) return false;
      }
      if (custInvRegSearchQty.trim()) {
        const q = custInvRegSearchQty.trim();
        if (!String(item.quantity || '').includes(q)) return false;
      }
      if (custInvRegSearchRate.trim()) {
        const q = custInvRegSearchRate.trim();
        const matchRate = String(item.unitPrice || '').includes(q);
        const matchTotal = String(item.total || inv.total || '').includes(q);
        if (!matchRate && !matchTotal) return false;
      }
      return true;
    });
  }, [flattenedCustInvoiceItems, custInvRegStatusFilter, custInvRegSearchId, custInvRegSearchSpecs, custInvRegSearchDoriPlastic, custInvRegSearchQty, custInvRegSearchRate]);
  // Financial Ledgers
  const [outstandingTypeFilter, setOutstandingTypeFilter] = React.useState('all'); // 'all' | 'unpaid' | 'partial' | 'payment_on_account'
  const generalLedger = React.useMemo(() => {
    return window.uBMS.computeCustomerGeneralLedger(customer.id, customerInvoices, payments);
  }, [customer, customerInvoices, payments]);
  const outstandingLedger = React.useMemo(() => {
    return window.uBMS.computeOutstandingLedger(customer.id, customerInvoices, payments);
  }, [customer, customerInvoices, payments]);
  // Customer Dashboard KPI Metrics
  const customerStats = React.useMemo(() => {
    const totalOrders = customerOrders.length;
    const pendingOrders = customerOrders.filter(o => o.status === 'pending' || o.status === 'placed').length;
    const approvedOrders = customerOrders.filter(o => o.status === 'approved' || o.status === 'confirmed').length;
    const inProdOrders = customerOrders.filter(o => o.status === 'in_production').length;
    const readyOrders = customerOrders.filter(o => o.status === 'ready_dispatch').length;
    const shippedOrders = customerOrders.filter(o => o.status === 'shipped').length;
    const deliveredOrders = customerOrders.filter(o => o.status === 'delivered').length;
    const activeOrders = inProdOrders + readyOrders + shippedOrders;
    const totalSpend = customerOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const totalOutstanding = outstandingLedger?.totalOutstanding || 0;
    const unpaidInvoicesCount = (outstandingLedger?.bills || []).length;
    return {
      totalOrders,
      pendingOrders,
      approvedOrders,
      inProdOrders,
      readyOrders,
      shippedOrders,
      deliveredOrders,
      activeOrders,
      totalSpend,
      totalOutstanding,
      unpaidInvoicesCount
    };
  }, [customerOrders, outstandingLedger]);
  // Chat Thread
  const customerThread = React.useMemo(() => {
    const thread = messages.find(m => m.threadId === customer.id);
    return thread || { threadId: customer.id, customerName: customer.name, accountManager: 'Parth', messages: [] };
  }, [messages, customer]);
  const [chatInput, setChatInput] = React.useState('');
  // ---------------------------------------------------------------------------
  // Available Types & Paper Catalogs
  // ---------------------------------------------------------------------------
  const baseTypes = (labelTypes && labelTypes.length > 0) ? labelTypes : [
    { id: 'TYPE-TAG', name: 'Tag', materials: ['100 GSM', '200 GSM', '300 GSM'], defaultRate: 2.50 },
    { id: 'TYPE-PULABEL', name: 'PU Label', materials: ['1.2', '1.8', '2.2'], defaultRate: 14.00 }
  ];
  const availableTypes = baseTypes.some(t => t.name === 'Tag Kit') ? baseTypes : [
    ...baseTypes,
    { id: 'TYPE-TAGKIT', name: 'Tag Kit', materials: ['100 GSM', '200 GSM', '300 GSM'], defaultRate: 5.00 }
  ];
  const availableCatalogs = catalogs.length > 0 ? catalogs : [
    { id: 'CAT-PAPER0', code: 'Paper #01', name: 'Plastic', gsm: 250, finish: 'Gloss', sheetRate: 29.5, stockSheets: 350 },
    { id: 'CAT-PAPER02', code: 'Paper #02', name: 'Grey Velvet', gsm: 120, finish: 'Velvet', sheetRate: 59, stockSheets: 50 },
    { id: 'CAT-PAPER03', code: 'Paper #03', name: 'Al Grey Handmade', gsm: 250, finish: 'Matt', sheetRate: 29.5, stockSheets: 180 },
    { id: 'CAT-PAPER04', code: 'Paper #04', name: 'Sky Blue', gsm: 320, finish: 'Textured Chex', sheetRate: 30.7, stockSheets: 1050 },
    { id: 'CAT-PAPER05', code: 'Paper #05', name: 'Red Velvet', gsm: 280, finish: 'Velvet', sheetRate: 26, stockSheets: 2125 },
    { id: 'CAT-PAPER06', code: 'Paper #06', name: 'Al Greyish Green', gsm: 380, finish: 'Matt', sheetRate: 44, stockSheets: 2000 },
    { id: 'CAT-PAPER07', code: 'Paper #07', name: 'White Cloudy', gsm: 290, finish: 'Printed Matt', sheetRate: 26, stockSheets: 450 },
    { id: 'CAT-PAPER08', code: 'Paper #08', name: 'Al Light Green', gsm: 320, finish: 'Matt', sheetRate: 28.5, stockSheets: 2000 },
    { id: 'CAT-PAPER09', code: 'Paper #09', name: 'P Cream', gsm: 360, finish: 'Matt', sheetRate: 35.4, stockSheets: 30 },
    { id: 'CAT-PAPER10', code: 'Paper #10', name: 'Linning Cream', gsm: 220, finish: 'Linning', sheetRate: 26, stockSheets: 1000 },
    { id: 'CAT-PAPER11', code: 'Paper #11', name: 'Khakhi', gsm: 350, finish: 'Matt', sheetRate: 23.6, stockSheets: 700 },
    { id: 'CAT-PAPER12', code: 'Paper #12', name: 'Dark Blue (M.2094)', gsm: 350, finish: 'Matt', sheetRate: 33.1, stockSheets: 150 },
    { id: 'CAT-PAPER13', code: 'Paper #13', name: 'Al Brown', gsm: 290, finish: 'Matt', sheetRate: 24.8, stockSheets: 2400 },
    { id: 'CAT-PAPER14', code: 'Paper #14', name: 'BJ Green', gsm: 280, finish: 'Matt', sheetRate: 33.1, stockSheets: 0 },
    { id: 'CAT-PAPER15', code: 'Paper #15', name: 'Navy Blue', gsm: 300, finish: 'Matt', sheetRate: 25, stockSheets: 0 },
    { id: 'CAT-PAPER16', code: 'Paper #16', name: 'Burgandy', gsm: 290, finish: 'Matt', sheetRate: 29.5, stockSheets: 200 },
    { id: 'CAT-PAPER17', code: 'Paper #17', name: 'Grey Linning', gsm: 300, finish: 'Linnig', sheetRate: 35.4, stockSheets: 0 },
    { id: 'CAT-PAPER18', code: 'Paper #18', name: 'Light Grey', gsm: 320, finish: 'Matt', sheetRate: 37.8, stockSheets: 200 },
    { id: 'CAT-PAPER19', code: 'Paper #19', name: 'Dark Grey', gsm: 250, finish: 'Matt', sheetRate: 29.5, stockSheets: 130 },
    { id: 'CAT-PAPER20', code: 'Paper #20', name: 'SCM White Chex', gsm: 190, finish: 'Chex', sheetRate: 59, stockSheets: 100 },
    { id: 'CAT-PAPER21', code: 'Paper #21', name: 'Al White Chex', gsm: 230, finish: 'Self Chex', sheetRate: 13, stockSheets: 280 },
    { id: 'CAT-PAPER22', code: 'Paper #22', name: 'Al White Gloss', gsm: 220, finish: 'Gloss', sheetRate: 29.5, stockSheets: 450 },
    { id: 'CAT-PAPER23', code: 'Paper #23', name: 'SCM Black', gsm: 400, finish: 'Matt', sheetRate: 36, stockSheets: 0 },
    { id: 'CAT-PAPER24', code: 'Paper #24', name: 'Black Linning', gsm: 350, finish: 'Linning', sheetRate: 41.3, stockSheets: 100 },
    { id: 'CAT-PAPER25', code: 'Paper #25', name: 'SCM Black', gsm: 250, finish: 'Matt', sheetRate: 23.6, stockSheets: 0 },
    { id: 'CAT-PAPER26', code: 'Paper #26', name: 'Black Chex', gsm: 350, finish: 'Chex', sheetRate: 41.3, stockSheets: 900 },
    { id: 'CAT-PAPER27', code: 'Paper #27', name: 'Black Velvet', gsm: 220, finish: 'Velvet', sheetRate: 33.1, stockSheets: 0 },
    { id: 'CAT-PAPER28', code: 'Paper #28', name: 'Al Cream Handmade', gsm: 250, finish: 'Matt', sheetRate: 30.7, stockSheets: 700 },
    { id: 'CAT-PAPER29', code: 'Paper #29', name: 'Black Velvet', gsm: 540, finish: 'Velvet', sheetRate: 22, stockSheets: 3000 },
    { id: 'CAT-PAPER30', code: 'Paper #30', name: 'Fbb', gsm: 250, finish: 'Matt', sheetRate: 18.6, stockSheets: 3800 }
  ];
  // ---------------------------------------------------------------------------
  // Tags & Labels Order Creation State
  // ---------------------------------------------------------------------------
  const [orderImage, setOrderImage] = React.useState('');
  const [brandName, setBrandName] = React.useState('');
  const [brandInputFocused, setBrandInputFocused] = React.useState(false);
  const [selectedType, setSelectedType] = React.useState(availableTypes[0]?.name || 'Tag');
  
  const currentTypeObj = availableTypes.find(t => t.name === selectedType) || availableTypes[0];
  const [selectedMaterial, setSelectedMaterial] = React.useState(currentTypeObj?.materials[0] || '100 GSM');
  const [selectedCatalogId, setSelectedCatalogId] = React.useState(availableCatalogs[0]?.id || 'CAT-IV350');
  
  // Multi-Card Tag composition: A tag can have 2 or 3 separate cards
  const [isMultiCard, setIsMultiCard] = React.useState(false);
  const [singleCardDimension, setSingleCardDimension] = React.useState('');
  const [tagCards, setTagCards] = React.useState([
    { id: 1, title: '1st Pc (Base Pc)', catalogId: availableCatalogs[0]?.id || 'CAT-IV350', dimension: '' },
    { id: 2, title: '2nd Pc (Upper Pc)', catalogId: availableCatalogs[1]?.id || 'CAT-KF280', dimension: '' }
  ]);
  const [qty, setQty] = React.useState(0);
  const [rate, setRate] = React.useState(0);
  // Dori & Plastic States (Reg. vs Custom)
  const [doriOption, setDoriOption] = React.useState('reg'); // 'reg' or 'custom'
  const [doriCustom, setDoriCustom] = React.useState('');
  const [plasticOption, setPlasticOption] = React.useState('reg'); // 'none', 'reg', 'custom'
  const [plasticCustom, setPlasticCustom] = React.useState('');
  // Repeat Order State & PU Selection States
  const [repeatSelectedItemCode, setRepeatSelectedItemCode] = React.useState('');
  const [repeatSelectedItemName, setRepeatSelectedItemName] = React.useState('');
  const [repeatSearchQuery, setRepeatSearchQuery] = React.useState('');
  const [repeatInputFocused, setRepeatInputFocused] = React.useState(false);
  const [localSavedBrands, setLocalSavedBrands] = React.useState([]);
  // Collect all saved brands for this customer (from customer profile, past orders, and session)
  const customerSavedBrands = React.useMemo(() => {
    const brandSet = new Set();
    
    // Explicit brands saved on customer profile
    if (Array.isArray(customer?.brands)) {
      customer.brands.forEach(b => {
        if (b && typeof b === 'string' && b.trim()) brandSet.add(b.trim());
      });
    }
    // Dynamic session saved brands
    (localSavedBrands || []).forEach(b => {
      if (b && typeof b === 'string' && b.trim()) brandSet.add(b.trim());
    });
    // Default company name as brand
    if (customer?.company && typeof customer.company === 'string' && customer.company.trim()) {
      brandSet.add(customer.company.trim());
    }
    // Historical brand names from past customer orders
    (orders || []).forEach(o => {
      const isThisCust = (o.customerId && customer?.id && o.customerId === customer.id) ||
                         (o.customerEmail && customer?.email && o.customerEmail === customer.email) ||
                         (o.customerName && customer?.name && o.customerName === customer.name);
      if (isThisCust && Array.isArray(o.items)) {
        o.items.forEach(item => {
          if (item.brandName && typeof item.brandName === 'string' && item.brandName.trim()) {
            brandSet.add(item.brandName.trim());
          }
        });
      }
    });
    return Array.from(brandSet).sort();
  }, [customer, orders, localSavedBrands]);

  // Filtered brand suggestions matching user input in real-time
  const filteredBrandSuggestions = React.useMemo(() => {
    if (!customerSavedBrands || customerSavedBrands.length === 0) return [];
    const query = (brandName || '').trim().toLowerCase();
    if (!query) return customerSavedBrands;
    return customerSavedBrands.filter(b => b.toLowerCase().includes(query));
  }, [customerSavedBrands, brandName]);
  // Persist brand to customer profile and backend storage
  const saveCustomerBrand = async (brandToSave) => {
    if (!brandToSave || !brandToSave.trim() || !customer) return;
    const clean = brandToSave.trim();
    // Update in-memory customer object
    if (!Array.isArray(customer.brands)) {
      customer.brands = [];
    }
    const alreadySaved = customer.brands.some(b => b.toLowerCase() === clean.toLowerCase());
    if (!alreadySaved) {
      customer.brands.push(clean);
    }
    setLocalSavedBrands(prev => {
      if (!prev.some(b => b.toLowerCase() === clean.toLowerCase())) {
        return [...prev, clean];
      }
      return prev;
    });
    // Persist via DataService
    try {
      const usersData = await window.uBMS.DataService.fetchUsers();
      if (usersData && Array.isArray(usersData.customers)) {
        const idx = usersData.customers.findIndex(c => c.id === customer.id || c.email === customer.email);
        if (idx !== -1) {
          const custBrands = usersData.customers[idx].brands || [];
          if (!custBrands.some(b => b.toLowerCase() === clean.toLowerCase())) {
            usersData.customers[idx].brands = [...custBrands, clean];
            await window.uBMS.DataService.saveUsers(usersData);
            if (typeof onUpdateUsers === 'function') {
              onUpdateUsers(usersData);
            }
          }
        }
      }
    } catch (err) {
      console.warn('Could not persist brand to users storage:', err);
    }
  };
  const [puOrigin, setPuOrigin] = React.useState('Indian'); // 'Indian' or 'Imported'
  const [puThickness, setPuThickness] = React.useState('1.8'); // '1.2', '1.8', '2.2'
  // General Information States (Matching TagX online reference layout)
  const [transactionType, setTransactionType] = React.useState('Sales Order');
  const [orderType, setOrderType] = React.useState('New Order');
  const [gstNo, setGstNo] = React.useState(customer?.gstNo || '');
  // Order Flow Navigation & Validation States
  const [currentStep, setCurrentStep] = React.useState(1);
  const [stepValidationErrors, setStepValidationErrors] = React.useState({});
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [mobileSummaryOpen, setMobileSummaryOpen] = React.useState(false);
  // List of all previous items ordered by this customer for Repeat Order selection
  const customerPastItems = React.useMemo(() => {
    const list = [];
    const seen = new Set();
    (orders || []).forEach(o => {
      const isThisCust = (o.customerId && customer?.id && o.customerId === customer.id) ||
                         (o.customerEmail && customer?.email && o.customerEmail === customer.email) ||
                         (o.customerName && customer?.name && o.customerName === customer.name);
      if (isThisCust && Array.isArray(o.items)) {
        o.items.forEach(item => {
          const code = item.itemCode || item.name || item.id;
          if (code && !seen.has(code)) {
            seen.add(code);
            list.push({
              ...item,
              orderId: o.id,
              orderDate: o.createdAt
            });
          }
        });
      }
    });
    return list;
  }, [orders, customer]);
  // Filtered list of past items based on user search query
  const filteredRepeatItems = React.useMemo(() => {
    if (!customerPastItems || customerPastItems.length === 0) return [];
    const q = (repeatSearchQuery || '').trim().toLowerCase();
    if (!q) return customerPastItems;
    return customerPastItems.filter(item => {
      const code = (item.itemCode || '').toLowerCase();
      const name = (item.name || '').toLowerCase();
      const brand = (item.brandName || '').toLowerCase();
      const type = (item.type || '').toLowerCase();
      const mat = (item.material || '').toLowerCase();
      return code.includes(q) || name.includes(q) || brand.includes(q) || type.includes(q) || mat.includes(q);
    });
  }, [customerPastItems, repeatSearchQuery]);
  const handleSelectRepeatItem = (code) => {
    setRepeatSelectedItemCode(code);
    if (stepValidationErrors.repeatSelectedItemCode) {
      setStepValidationErrors(prev => ({ ...prev, repeatSelectedItemCode: null }));
    }
    const found = customerPastItems.find(i => (i.itemCode || i.name) === code);
    if (found) {
      const displayName = found.name || found.itemCode || code;
      const displayLabel = found.itemCode && found.name && found.itemCode !== found.name ? found.name + ' (' + found.itemCode + ')' : displayName;
      setRepeatSearchQuery(displayLabel);
      setRepeatSelectedItemName(displayName);
      if (found.brandName) setBrandName(found.brandName);
      if (found.type) {
        setSelectedType(found.type);
        const typeObj = availableTypes.find(t => t.name === found.type);
        if (typeObj && typeObj.materials) setSelectedMaterial(found.material || typeObj.materials[0]);
      }
      if (found.catalogId) setSelectedCatalogId(found.catalogId);
      if (found.material && found.material.includes('Indian PU')) {
        setPuOrigin('Indian');
        if (found.material.includes('1.2')) setPuThickness('1.2');
        else if (found.material.includes('2.2')) setPuThickness('2.2');
        else setPuThickness('1.8');
      } else if (found.material && (found.material.includes('Imported') || found.material.includes('PU'))) {
        setPuOrigin('Imported');
      }
      if (found.image) setOrderImage(found.image);
      if (found.unitPrice) setRate(found.unitPrice);
      if (found.quantity) setQty(found.quantity);
      if (found.dori) {
        if (found.dori === 'None') {
          setDoriOption('none');
          setDoriCustom('');
        } else if (found.dori.startsWith('Custom:')) {
          setDoriOption('custom');
          setDoriCustom(found.dori.replace('Custom:', '').trim());
        } else {
          setDoriOption('reg');
          setDoriCustom('');
        }
      }
      if (found.plastic) {
        if (found.plastic === 'None') {
          setPlasticOption('none');
          setPlasticCustom('');
        } else if (found.plastic.startsWith('Custom:')) {
          setPlasticOption('custom');
          setPlasticCustom(found.plastic.replace('Custom:', '').trim());
        } else {
          setPlasticOption('reg');
          setPlasticCustom('');
        }
      }
      if (found.isMultiCard && found.cards && found.cards.length > 0) {
        setIsMultiCard(true);
        setTagCards(found.cards);
      } else {
        setIsMultiCard(false);
      }
    }
  };
  // Update material when type changes
  const handleTypeChange = (newType) => {
    setSelectedType(newType);
    const typeObj = availableTypes.find(t => t.name === newType);
    if (typeObj) {
      setSelectedMaterial(typeObj.materials[0] || '');
      if (typeObj.defaultRate && (!rate || Number(rate) === 0)) {
        setRate(typeObj.defaultRate);
      }
    }
  };
  const handleUpdateCardCatalog = (cardIndex, newCatId) => {
    setTagCards(prev => prev.map((c, i) => i === cardIndex ? { ...c, catalogId: newCatId } : c));
  };
  const handleUpdateCardDimension = (cardIndex, newDim) => {
    setTagCards(prev => prev.map((c, i) => i === cardIndex ? { ...c, dimension: newDim } : c));
  };
  const handleAddThirdCard = () => {
    if (tagCards.length >= 3) return;
    setTagCards(prev => [
      { id: 1, title: '1st Pc (Base Pc)', catalogId: prev[0]?.catalogId || availableCatalogs[0]?.id, dimension: prev[0]?.dimension || '' },
      { id: 2, title: '2nd Pc (Middle Pc)', catalogId: prev[1]?.catalogId || availableCatalogs[1]?.id, dimension: prev[1]?.dimension || '' },
      { id: 3, title: '3rd Pc (Upper Pc)', catalogId: availableCatalogs[2]?.id || availableCatalogs[0]?.id, dimension: '' }
    ]);
  };
  const handleRemoveThirdCard = () => {
    setTagCards(prev => [
      { id: 1, title: '1st Pc (Base Pc)', catalogId: prev[0]?.catalogId || availableCatalogs[0]?.id, dimension: prev[0]?.dimension || '' },
      { id: 2, title: '2nd Pc (Upper Pc)', catalogId: prev[1]?.catalogId || availableCatalogs[1]?.id, dimension: prev[1]?.dimension || '' }
    ]);
  };
  // Image upload & cropping
  const [showCropModal, setShowCropModal] = React.useState(false);
  const [showFullImageModal, setShowFullImageModal] = React.useState(false);
  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setOrderImage(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };
  const handleSaveCroppedImage = (croppedUrl) => {
    setOrderImage(croppedUrl);
    setShowCropModal(false);
  };
  // Cart / Items in Current Order
  const [orderItems, setOrderItems] = React.useState([]);
  const [orderNotes, setOrderNotes] = React.useState('');
  const formatCurrency = window.uBMS.formatCurrency;
  const formatDate = window.uBMS.formatDate;
  // Auto-calculated unique Item Code for Customer (e.g. MGC01, MGC02)
  const customerPartyName = customer?.company || customer?.name || brandName;
  const customerAbbr = customer?.abbr || window.uBMS.generateCustomerAbbr(customerPartyName);
  const currentCustomerItemCode = window.uBMS.getNextItemCode(customerAbbr, orders, orderItems);
  const currentCustomerOrderId = window.uBMS.getNextCustomerOrderId(customer || customerPartyName, orders);
  const customerItemIndex = window.uBMS.getCustomerNextItemIndex(customer, orders, orderItems);
  const currentDraftItemName = window.uBMS.formatItemName(customerAbbr, selectedType, brandName, customerItemIndex);
  // Unified Form Validation (Matching modern single-view layout)
  const validateOrderForm = () => {
    const errors = {};
    if (orderType === "Repeat Order") {
      if (!repeatSelectedItemCode) {
        errors.repeatSelectedItemCode = "Please select a past manufactured item to repeat.";
      }
    } else {
      if (!brandName || !brandName.trim()) {
        errors.brandName = "Please enter a brand name.";
      }
    }
    if (!selectedType) {
      errors.selectedType = 'Please select a category.';
    }
    if (selectedType === 'Tag' || selectedType === 'Tag Kit') {
      if (!isMultiCard && !selectedCatalogId) {
        errors.selectedCatalogId = 'Please select a paper catalog.';
      }
    } else if (selectedType === 'PU Label' && !selectedMaterial) {
      errors.selectedMaterial = 'Please select a material gauge.';
    }
    if (doriOption === 'custom' && (!doriCustom || !doriCustom.trim())) {
      errors.doriCustom = 'Please specify custom dori details.';
    }
    if (plasticOption === 'custom' && (!plasticCustom || !plasticCustom.trim())) {
      errors.plasticCustom = 'Please specify custom plastic lock details.';
    }
    if (!qty || Number(qty) <= 0) {
      errors.qty = 'Please enter a valid quantity in pieces (greater than 0).';
    }
    if (!rate || Number(rate) <= 0) {
      errors.rate = 'Please enter a valid rate per piece (greater than 0).';
    }
    setStepValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };
  const handleDiscardDraft = () => {
    if (window.confirm('Discard current order draft and reset all inputs?')) {
      setBrandName('');
      setRepeatSelectedItemCode('');
      setRepeatSelectedItemName('');
      setRepeatSearchQuery('');
      setOrderImage('');
      setSingleCardDimension('');
      setQty(0);
      setRate(0);
      setDoriOption('reg');
      setDoriCustom('');
      setPlasticOption('reg');
      setPlasticCustom('');
      setOrderItems([]);
      setOrderNotes('');
      setStepValidationErrors({});
    }
  };
  // 4-Step Flow Validation
  const validateStep = (step) => {
    const errors = {};
    if (step === 1) {
      if (!orderType || !orderType.trim()) {
        errors.orderType = 'Please select an order type (New or Repeat).';
      }
      if (orderType === 'Repeat Order' && !repeatSelectedItemCode && customerPastItems.length > 0) {
        errors.repeatSelectedItemCode = 'Please select an existing item to reorder.';
      }
      if (!brandName || !brandName.trim()) {
        errors.brandName = 'Please enter a brand name.';
      }
      if (!selectedType) {
        errors.selectedType = 'Please select a manufacturing type.';
      }
    } else if (step === 2) {
      if (selectedType === 'Tag') {
        if (!isMultiCard && !selectedCatalogId) {
          errors.selectedCatalogId = 'Please select a paper catalog.';
        }
      } else if (selectedType !== 'Tag' && !selectedMaterial) {
        errors.selectedMaterial = 'Please select a material gauge.';
      }
      if (doriOption === 'custom' && (!doriCustom || !doriCustom.trim())) {
        errors.doriCustom = 'Please specify your custom dori details.';
      }
      if (plasticOption === 'custom' && (!plasticCustom || !plasticCustom.trim())) {
        errors.plasticCustom = 'Please specify your custom plastic lock details.';
      }
    } else if (step === 3) {
      if (!qty || Number(qty) <= 0) {
        errors.qty = 'Please enter a valid quantity in pieces (greater than 0).';
      }
      if (!rate || Number(rate) <= 0) {
        errors.rate = 'Please enter a valid rate per piece (greater than 0).';
      }
    }
    setStepValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };
  const handleContinue = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (validateStep(currentStep)) {
      setStepValidationErrors({});
      setCurrentStep(prev => Math.min(4, prev + 1));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };
  const handleBack = () => {
    setStepValidationErrors({});
    setCurrentStep(prev => Math.max(1, prev - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const handleGoToStep = (targetStep) => {
    if (targetStep < currentStep) {
      setStepValidationErrors({});
      setCurrentStep(targetStep);
    } else if (targetStep > currentStep) {
      let canProceed = true;
      for (let s = 1; s < targetStep; s++) {
        if (!validateStep(s)) {
          setCurrentStep(s);
          canProceed = false;
          break;
        }
      }
      if (canProceed) {
        setStepValidationErrors({});
        setCurrentStep(targetStep);
      }
    }
  };
  // Live Current Draft Item Object
  const currentDraftItem = React.useMemo(() => {
    let finalMaterial = selectedMaterial;
    let chosenCards = [];
    let primaryCatalogId = null;
    let primaryCatalogCode = null;
    if (selectedType === 'Tag' || selectedType === 'Tag Kit') {
      if (isMultiCard) {
        chosenCards = tagCards.map((c, i) => {
          const cat = availableCatalogs.find(x => x.id === c.catalogId) || availableCatalogs[0];
          return {
            cardIndex: i + 1,
            title: c.title,
            catalogId: cat.id,
            catalogCode: cat.code,
            name: cat.name,
            gsm: cat.gsm,
            finish: cat.finish,
            dimension: c.dimension || ''
          };
        });
        finalMaterial = `${tagCards.length}-Card Set: ` + chosenCards.map(c => c.catalogCode.split(' - ')[1] || c.catalogCode).join(' + ');
        primaryCatalogId = chosenCards[0]?.catalogId;
        primaryCatalogCode = chosenCards[0]?.catalogCode;
      } else {
        const cat = availableCatalogs.find(x => x.id === selectedCatalogId) || availableCatalogs[0];
        chosenCards = [{
          cardIndex: 1,
          title: 'Single Card Tag',
          catalogId: cat.id,
          catalogCode: cat.code,
          name: cat.name,
          gsm: cat.gsm,
          finish: cat.finish,
          dimension: singleCardDimension || ''
        }];
        finalMaterial = `${cat.code} (${cat.finish})`;
        primaryCatalogId = cat.id;
        primaryCatalogCode = cat.code;
      }
    }
    if (selectedType === 'PU Label') {
      if (puOrigin === 'Indian') {
        finalMaterial = `Indian PU - ${puThickness}`;
      } else {
        finalMaterial = 'Imported PU (Standard Quality)';
      }
    }
    const activeItemCode = (orderType === 'Repeat Order' && repeatSelectedItemCode)
      ? repeatSelectedItemCode
      : currentCustomerItemCode;
    const activeItemName = (orderType === 'Repeat Order' && repeatSelectedItemCode)
      ? (repeatSelectedItemName || repeatSelectedItemCode)
      : currentDraftItemName;
    const isTagKit = selectedType === 'Tag Kit';
    const doriValue = isTagKit
      ? 'None'
      : doriOption === 'custom'
        ? `Custom: ${doriCustom.trim()}`
        : doriOption === 'none'
          ? 'None'
          : 'Regular';
    const plasticValue = isTagKit
      ? 'None'
      : plasticOption === 'custom'
        ? `Custom: ${plasticCustom.trim()}`
        : plasticOption === 'none'
          ? 'None'
          : 'Regular';
    const quantityNum = Number(qty) || 0;
    const rateNum = Number(rate) || 0;
    const itemTotal = quantityNum * rateNum;
    return {
      id: 'ITEM-' + Date.now().toString().slice(-4),
      itemCode: activeItemCode,
      name: activeItemName,
      brandName: brandName.trim(),
      type: selectedType,
      isMultiCard: selectedType === 'Tag' ? isMultiCard : false,
      cards: chosenCards,
      catalogId: primaryCatalogId,
      catalogCode: primaryCatalogCode,
      material: finalMaterial,
      dori: doriValue,
      doriRate: selectedType === 'Tag Kit' || doriOption === 'none' ? 0 : (doriOption === 'custom' ? 0.40 : 0.20),
      plastic: plasticValue,
      plasticRate: selectedType === 'Tag Kit' || plasticOption === 'none' ? 0 : (plasticOption === 'custom' ? 0.15 : 0.10),
      image: orderImage || 'https://placehold.co/120x120/1e293b/ffffff?text=' + encodeURIComponent(selectedType),
      quantity: quantityNum,
      unitPrice: rateNum,
      total: itemTotal
    };
  }, [
    selectedType,
    selectedMaterial,
    selectedCatalogId,
    isMultiCard,
    tagCards,
    singleCardDimension,
    availableCatalogs,
    doriOption,
    doriCustom,
    plasticOption,
    plasticCustom,
    qty,
    rate,
    brandName,
    currentCustomerItemCode,
    orderImage
  ]);
  // Add Item to Staged Items (Optional for multi-item orders)
  const handleAddItemToOrder = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!validateOrderForm()) {
      return;
    }
    setOrderItems(prev => [...prev, currentDraftItem]);
    // Reset fields for the next item
    setBrandName('');
    setOrderImage('');
    setSingleCardDimension('');
    const defaultType = availableTypes[0];
    setSelectedType(defaultType?.name || 'Tag');
    setSelectedMaterial(defaultType?.materials[0] || '100 GSM');
    setSelectedCatalogId(availableCatalogs[0]?.id || 'CAT-IV350');
    setIsMultiCard(false);
    setTagCards([
      { id: 1, title: 'Tag 1 (Base Tag)', catalogId: availableCatalogs[0]?.id || 'CAT-IV350', dimension: '' },
      { id: 2, title: 'Tag 2 (Upper Tag)', catalogId: availableCatalogs[1]?.id || 'CAT-KF280', dimension: '' }
    ]);
    setQty(0);
    setRate(0);
    setDoriOption('reg');
    setDoriCustom('');
    setPlasticOption('reg');
    setPlasticCustom('');
    setCurrentStep(1);
    setStepValidationErrors({});
    const fileInput = document.getElementById('customer-file-upload');
    if (fileInput) fileInput.value = '';
  };
  const handleRemoveOrderItem = (id) => {
    setOrderItems(prev => prev.filter(i => i.id !== id));
  };
  // Duplicate rejected order into new order draft
  const handleDuplicateOrder = (rejectedOrder) => {
    if (!rejectedOrder || !rejectedOrder.items) return;
    const clonedItems = rejectedOrder.items.map((item, idx) => ({
      ...item,
      id: 'ITEM-' + Date.now().toString().slice(-4) + '-' + idx
    }));
    setOrderItems(clonedItems);
    const rejBrand = rejectedOrder.items[0]?.brandName;
    const isRejCust = rejBrand && (rejBrand.toLowerCase() === (customer?.company || '').toLowerCase() || rejBrand.toLowerCase() === (customer?.name || '').toLowerCase());
    setBrandName(rejBrand && !isRejCust ? rejBrand : '');
    setOrderNotes(`Re-order following rejected order #${rejectedOrder.id}`);
    const first = rejectedOrder.items[0];
    if (first) {
      setSelectedType(first.type || 'Tag');
      setSelectedMaterial(first.material || '');
      if (first.catalogId) setSelectedCatalogId(first.catalogId);
      setIsMultiCard(!!first.isMultiCard);
      if (first.cards && first.cards.length > 0) {
        setTagCards(first.cards.map((c, i) => ({
          id: i + 1,
          title: i === 0 ? 'Tag 1 (Base Tag)' : i === 1 ? 'Tag 2 (Upper Tag)' : (c.title || `Tag ${i + 1} (Overlay Tag)`),
          catalogId: c.catalogId,
          dimension: c.dimension || ''
        })));
      }
      if (first.dori && first.dori.startsWith('Custom:')) {
        setDoriOption('custom');
        setDoriCustom(first.dori.replace('Custom:', '').trim());
      } else {
        setDoriOption('reg');
        setDoriCustom('');
      }
      if (first.plastic && first.plastic.startsWith('Custom:')) {
        setPlasticOption('custom');
        setPlasticCustom(first.plastic.replace('Custom:', '').trim());
      } else {
        setPlasticOption('reg');
        setPlasticCustom('');
      }
      setQty(first.quantity || 0);
      setRate(first.unitPrice || 0);
      setOrderImage(first.image || '');
    }
    setCurrentStep(4);
    setActiveTab('place_order');
  };
  // Calculations (NO TAXES, Subtotal = Grand Total)
  const stagedTotal = orderItems.reduce((acc, i) => acc + i.total, 0);
  const draftTotal = (Number(qty) || 0) * (Number(rate) || 0);
  const grandTotal = stagedTotal + (orderItems.length > 0 && (!brandName.trim() || Number(qty) <= 0) ? 0 : draftTotal);
  // Submit Final Order (Prevent duplicates with isSubmitting)
  const handleSubmitFinalOrder = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (isSubmitting) return;
    if (!validateOrderForm()) {
      return;
    }
    let itemsToSubmit = [...orderItems];
    if (brandName.trim() && Number(qty) > 0 && Number(rate) > 0) {
      itemsToSubmit.push(currentDraftItem);
    }
    if (itemsToSubmit.length === 0) {
      setStepValidationErrors({ qty: 'Please specify quantity and rate before placing order.' });
      return;
    }
    setIsSubmitting(true);
    try {
      const orderId = window.uBMS.getNextAdminOrderId(customer, orders);
      const customerOrderId = window.uBMS.getNextCustomerOrderId(customer, orders);
      const nowIso = new Date().toISOString();
      const formattedDate = new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
      const orderGrandTotal = itemsToSubmit.reduce((acc, i) => acc + i.total, 0);
      const newOrder = {
        id: orderId,
        customerOrderId: customerOrderId,
        orderType: orderType || 'New Order',
        customerId: customer.id,
        customerName: customer.name,
        customerCompany: customer.company || itemsToSubmit[0]?.brandName || brandName.trim(),
        customerEmail: customer.email,
        customerPhone: customer.phone,
        status: 'pending',
        paymentStatus: 'pending',
        createdAt: nowIso,
        expectedDelivery: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
        assignedTo: 'Unassigned',
        items: itemsToSubmit.map(i => ({
          id: i.id || ('ITEM-' + Date.now().toString().slice(-4)),
          itemCode: i.itemCode || i.name,
          name: i.name || i.itemCode,
          brandName: i.brandName,
          type: i.type,
          isMultiCard: !!i.isMultiCard,
          cards: i.cards || [],
          catalogId: i.catalogId || null,
          catalogCode: i.catalogCode || null,
          material: i.material,
          dori: i.dori,
          doriRate: typeof i.doriRate === "number" ? i.doriRate : (i.dori === "None" ? 0 : ((i.dori || "").toLowerCase().includes("custom") ? 0.40 : 0.20)),
          plastic: i.plastic,
          plasticRate: typeof i.plasticRate === "number" ? i.plasticRate : (i.plastic === "None" ? 0 : ((i.plastic || "").toLowerCase().includes("custom") ? 0.15 : 0.10)),
          image: i.image,
          unitPrice: i.unitPrice,
          quantity: i.quantity,
          total: i.total
        })),
        subtotal: orderGrandTotal,
        tax: 0,
        shipping: 0,
        total: orderGrandTotal,
        tracking: {
          carrier: 'Courier Pending',
          trackingNumber: 'Awaiting Manufacturing Approval',
          status: 'Order Placed - Awaiting Confirmation',
          lastUpdate: formattedDate
        },
        timeline: [
          {
            stage: 'pending',
            title: 'Order Placed',
            description: `Manufacturing order booked by ${customer.name} (${itemsToSubmit.length} item(s)).`,
            timestamp: formattedDate,
            author: customer.name
          }
        ],
        internalNotes: [],
        customerNotes: orderNotes
      };
      let bookedOrder = null;
      if (window.uBMS.DataService && window.uBMS.DataService.createOrder) {
        bookedOrder = await window.uBMS.DataService.createOrder(newOrder);
      }
      onSaveOrder(bookedOrder || newOrder);
      
      // Reset state and transition instantly to Order Register
      setOrderItems([]);
      setOrderNotes("");
      setBrandName("");
      setOrderImage("");
      setSingleCardDimension("");
      setQty(0);
      setRate(0);
      setDoriOption("reg");
      setDoriCustom("");
      setPlasticOption("reg");
      setPlasticCustom("");
      setCurrentStep(1);
      setStepValidationErrors({});
      setActiveTab("order_register");
      
      // Persist brand name in background
      for (const item of itemsToSubmit) {
        if (item.brandName && item.brandName.trim()) {
          saveCustomerBrand(item.brandName.trim()).catch(() => {});
        }
      }
      if (brandName && brandName.trim()) {
        saveCustomerBrand(brandName.trim()).catch(() => {});
      }
    } catch (err) {
      console.error('Error placing order:', err);
      alert('An error occurred while placing your order. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };
  // Edit Order Card & Format Helpers
  const handleEditTypeChange = (newType) => {
    setEditSelectedType(newType);
    if (newType === 'Tag Kit') {
      setEditDoriOption('none');
      setEditDoriCustom('');
      setEditPlasticOption('none');
      setEditPlasticCustom('');
    }
    const tObj = availableTypes.find(t => t.name === newType);
    if (tObj && tObj.materials && tObj.materials.length > 0) {
      setEditSelectedMaterial(tObj.materials[0]);
    }
  };

  const handleEditFormatChange = (formatVal) => {
    if (formatVal === '1 PC') {
      setEditIsMultiCard(false);
    } else if (formatVal === '2 PC') {
      setEditIsMultiCard(true);
      if (editTagCards.length > 2) {
        handleEditRemoveThirdCard();
      } else {
        setEditTagCards(prev => [
          { id: 1, title: '1st Pc (Base Pc)', catalogId: prev[0]?.catalogId || availableCatalogs[0]?.id, dimension: prev[0]?.dimension || '' },
          { id: 2, title: '2nd Pc (Upper Pc)', catalogId: prev[1]?.catalogId || availableCatalogs[1]?.id, dimension: prev[1]?.dimension || '' }
        ]);
      }
    } else if (formatVal === '3 PC') {
      setEditIsMultiCard(true);
      if (editTagCards.length < 3) {
        handleEditAddThirdCard();
      } else {
        setEditTagCards(prev => [
          { id: 1, title: '1st Pc (Base Pc)', catalogId: prev[0]?.catalogId || availableCatalogs[0]?.id, dimension: prev[0]?.dimension || '' },
          { id: 2, title: '2nd Pc (Middle Pc)', catalogId: prev[1]?.catalogId || availableCatalogs[1]?.id, dimension: prev[1]?.dimension || '' },
          { id: 3, title: '3rd Pc (Upper Pc)', catalogId: prev[2]?.catalogId || availableCatalogs[2]?.id, dimension: prev[2]?.dimension || '' }
        ]);
      }
    }
  };

  const handleEditAddThirdCard = () => {
    setEditTagCards(prev => [
      { id: 1, title: '1st Pc (Base Pc)', catalogId: prev[0]?.catalogId || availableCatalogs[0]?.id, dimension: prev[0]?.dimension || '' },
      { id: 2, title: '2nd Pc (Middle Pc)', catalogId: prev[1]?.catalogId || availableCatalogs[1]?.id, dimension: prev[1]?.dimension || '' },
      { id: 3, title: '3rd Pc (Upper Pc)', catalogId: prev[2]?.catalogId || availableCatalogs[2]?.id || availableCatalogs[0]?.id, dimension: '' }
    ]);
  };

  const handleEditRemoveThirdCard = () => {
    setEditTagCards(prev => [
      { id: 1, title: '1st Pc (Base Pc)', catalogId: prev[0]?.catalogId || availableCatalogs[0]?.id, dimension: prev[0]?.dimension || '' },
      { id: 2, title: '2nd Pc (Upper Pc)', catalogId: prev[1]?.catalogId || availableCatalogs[1]?.id, dimension: prev[1]?.dimension || '' }
    ]);
  };

  const handleEditUpdateCardCatalog = (idx, newCatId) => {
    setEditTagCards(prev => {
      const copy = [...prev];
      if (copy[idx]) {
        copy[idx] = { ...copy[idx], catalogId: newCatId };
      }
      return copy;
    });
  };

  const handleEditUpdateCardDimension = (idx, newDim) => {
    setEditTagCards(prev => {
      const copy = [...prev];
      if (copy[idx]) {
        copy[idx] = { ...copy[idx], dimension: newDim };
      }
      return copy;
    });
  };

  // Open Edit Order Modal (Allowed before admin approval)
  const handleOpenEditModal = (order) => {
    setEditingOrder(order);
    const item = (order.items && order.items[0]) ? order.items[0] : {};
    const itemBrand = item.brandName || order.customerCompany || '';
    setEditBrandName(itemBrand);

    const itemType = item.type || 'Tag';
    setEditSelectedType(itemType);
    setEditSelectedMaterial(item.material || '100 GSM');

    // Multi-piece vs single piece setup
    const isMulti = Boolean(item.isMultiCard || (item.cards && item.cards.length > 1));
    setEditIsMultiCard(isMulti);

    if (item.cards && item.cards.length > 0) {
      if (isMulti) {
        setEditTagCards(item.cards.map((c, idx) => ({
          id: idx + 1,
          title: window.uBMS.getTagPieceTitle ? window.uBMS.getTagPieceTitle(idx, item.cards.length) : (c.title || `Piece #${idx + 1}`),
          catalogId: c.catalogId || availableCatalogs[idx % availableCatalogs.length]?.id,
          dimension: c.dimension || ''
        })));
        setEditSelectedCatalogId(item.cards[0]?.catalogId || availableCatalogs[0]?.id);
        setEditSingleCardDimension(item.cards[0]?.dimension || '');
      } else {
        const singleCard = item.cards[0];
        const cardCatId = singleCard.catalogId || item.catalogId || availableCatalogs[0]?.id;
        const cardDim = singleCard.dimension || item.dimension || '';
        setEditSelectedCatalogId(cardCatId);
        setEditSingleCardDimension(cardDim);
        setEditTagCards([
          { id: 1, title: '1st Pc (Base Pc)', catalogId: cardCatId, dimension: cardDim },
          { id: 2, title: '2nd Pc (Upper Pc)', catalogId: availableCatalogs[1]?.id, dimension: '' }
        ]);
      }
    } else {
      const matchedCat = availableCatalogs.find(c => 
        (item.catalogId && c.id === item.catalogId) || 
        (item.catalogCode && c.code === item.catalogCode) || 
        (item.material && item.material.includes(c.code))
      ) || availableCatalogs[0];

      const catId = matchedCat?.id || availableCatalogs[0]?.id;
      const dim = item.dimension || '';
      setEditSelectedCatalogId(catId);
      setEditSingleCardDimension(dim);
      setEditTagCards([
        { id: 1, title: '1st Pc (Base Pc)', catalogId: catId, dimension: dim },
        { id: 2, title: '2nd Pc (Upper Pc)', catalogId: availableCatalogs[1]?.id, dimension: '' }
      ]);
    }

    // PU Label
    if (itemType === 'PU Label') {
      const mat = item.material || '';
      if (mat.toLowerCase().includes('imported')) {
        setEditPuOrigin('Imported');
      } else {
        setEditPuOrigin('Indian');
        if (mat.includes('1.8')) setEditPuThickness('1.8');
        else if (mat.includes('2.2')) setEditPuThickness('2.2');
        else setEditPuThickness('1.2');
      }
      setEditSingleCardDimension(item.dimension || (item.cards && item.cards[0]?.dimension) || '');
    } else {
      setEditPuOrigin('Indian');
      setEditPuThickness('1.2');
    }

    // Dori
    const doriStr = (item.dori || '').trim();
    if (!doriStr || doriStr.toLowerCase() === 'none') {
      setEditDoriOption('none');
      setEditDoriCustom('');
    } else if (doriStr.toLowerCase().startsWith('custom:') || doriStr.toLowerCase().startsWith('custom')) {
      setEditDoriOption('custom');
      setEditDoriCustom(doriStr.replace(/^custom:?/i, '').trim());
    } else if (doriStr.toLowerCase() === 'regular' || doriStr.toLowerCase() === 'reg.' || doriStr.toLowerCase() === 'reg') {
      setEditDoriOption('reg');
      setEditDoriCustom('');
    } else {
      setEditDoriOption('custom');
      setEditDoriCustom(doriStr);
    }

    // Plastic
    const plasticStr = (item.plastic || '').trim();
    if (!plasticStr || plasticStr.toLowerCase() === 'none') {
      setEditPlasticOption('none');
      setEditPlasticCustom('');
    } else if (plasticStr.toLowerCase().startsWith('custom:') || plasticStr.toLowerCase().startsWith('custom')) {
      setEditPlasticOption('custom');
      setEditPlasticCustom(plasticStr.replace(/^custom:?/i, '').trim());
    } else if (plasticStr.toLowerCase() === 'regular' || plasticStr.toLowerCase() === 'reg.' || plasticStr.toLowerCase() === 'reg') {
      setEditPlasticOption('reg');
      setEditPlasticCustom('');
    } else {
      setEditPlasticOption('custom');
      setEditPlasticCustom(plasticStr);
    }

    setEditQty(item.quantity || 0);
    setEditRate(item.unitPrice || 0);
    setEditOrderImage(item.image || '');
    setEditNotes(order.customerNotes || '');
  };

  const handleEditImageUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => setEditOrderImage(reader.result);
      reader.readAsDataURL(file);
    }
  };

  const handleSaveOrderEdits = (e) => {
    e.preventDefault();
    if (!editingOrder) return;
    if (!editBrandName.trim()) return alert('Please enter Brand Name.');
    if (!editQty || Number(editQty) <= 0) return alert('Please enter a valid quantity.');
    if (!editRate || Number(editRate) <= 0) return alert('Please enter a valid rate.');
    if (editDoriOption === 'custom' && !editDoriCustom.trim()) return alert('Please enter the custom Dori specification.');
    if (editPlasticOption === 'custom' && !editPlasticCustom.trim()) return alert('Please enter the custom Barcode Plastic specification.');

    let finalMaterial = editSelectedMaterial;
    let chosenCards = [];
    let primaryCatalogId = null;
    let primaryCatalogCode = null;

    if (editSelectedType === 'Tag' || editSelectedType === 'Tag Kit') {
      if (editIsMultiCard) {
        chosenCards = editTagCards.map((c, i) => {
          const cat = availableCatalogs.find(x => x.id === c.catalogId) || availableCatalogs[0];
          return {
            cardIndex: i + 1,
            title: c.title || (window.uBMS.getTagPieceTitle ? window.uBMS.getTagPieceTitle(i, editTagCards.length) : `Piece #${i + 1}`),
            catalogId: cat.id,
            catalogCode: cat.code,
            name: cat.name,
            gsm: cat.gsm,
            finish: cat.finish,
            dimension: c.dimension || ''
          };
        });
        finalMaterial = `${editTagCards.length}-Card Set: ` + chosenCards.map(c => c.catalogCode.split(' - ')[1] || c.catalogCode).join(' + ');
        primaryCatalogId = chosenCards[0]?.catalogId;
        primaryCatalogCode = chosenCards[0]?.catalogCode;
      } else {
        const cat = availableCatalogs.find(x => x.id === editSelectedCatalogId) || availableCatalogs[0];
        chosenCards = [{
          cardIndex: 1,
          title: 'Single Card Tag',
          catalogId: cat.id,
          catalogCode: cat.code,
          name: cat.name,
          gsm: cat.gsm,
          finish: cat.finish,
          dimension: editSingleCardDimension || ''
        }];
        finalMaterial = `${cat.code} (${cat.finish})`;
        primaryCatalogId = cat.id;
        primaryCatalogCode = cat.code;
      }
    } else if (editSelectedType === 'PU Label') {
      if (editPuOrigin === 'Indian') {
        finalMaterial = `Indian PU - ${editPuThickness}`;
      } else {
        finalMaterial = 'Imported PU (Standard Quality)';
      }
      chosenCards = [{
        cardIndex: 1,
        title: 'PU Patch',
        dimension: editSingleCardDimension || ''
      }];
    }

    const isTagKit = editSelectedType === 'Tag Kit';
    const doriValue = isTagKit
      ? 'None'
      : editDoriOption === 'custom'
        ? `Custom: ${editDoriCustom.trim()}`
        : editDoriOption === 'none'
          ? 'None'
          : 'Regular';
    const doriRate = (isTagKit || editDoriOption === 'none') ? 0 : (editDoriOption === 'custom' ? 0.40 : 0.20);

    const plasticValue = isTagKit
      ? 'None'
      : editPlasticOption === 'custom'
        ? `Custom: ${editPlasticCustom.trim()}`
        : editPlasticOption === 'none'
          ? 'None'
          : 'Regular';
    const plasticRate = (isTagKit || editPlasticOption === 'none') ? 0 : (editPlasticOption === 'custom' ? 0.15 : 0.10);

    const itemTotal = Number(editQty) * Number(editRate);
    const prevItem = (editingOrder.items && editingOrder.items[0]) || {};
    const existingCode = prevItem.itemCode || prevItem.name || currentCustomerItemCode;

    const updatedItem = {
      id: prevItem.id || ('ITEM-' + Date.now().toString().slice(-4)),
      itemCode: existingCode,
      name: existingCode,
      brandName: editBrandName.trim(),
      type: editSelectedType,
      isMultiCard: editSelectedType === 'Tag' ? editIsMultiCard : false,
      cards: chosenCards,
      catalogId: primaryCatalogId,
      catalogCode: primaryCatalogCode,
      dimension: editIsMultiCard ? (chosenCards[0]?.dimension || '') : (editSingleCardDimension || ''),
      material: finalMaterial,
      dori: doriValue,
      // keep a rate the factory already set unless the fastener was changed
      doriRate: (prevItem.dori === doriValue && typeof prevItem.doriRate === 'number') ? prevItem.doriRate : doriRate,
      plastic: plasticValue,
      plasticRate: (prevItem.plastic === plasticValue && typeof prevItem.plasticRate === 'number') ? prevItem.plasticRate : plasticRate,
      image: editOrderImage || prevItem.image || '',
      quantity: Number(editQty),
      unitPrice: Number(editRate),
      total: itemTotal
    };

    const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
    const newItems = [updatedItem, ...(editingOrder.items || []).slice(1)];
    const oldSubtotal = Number(editingOrder.subtotal) || (editingOrder.items || []).reduce((a, it) => a + (Number(it.total) || 0), 0);
    const orderDiscount = Number(editingOrder.discount) || 0;
    const orderShipping = Number(editingOrder.shipping) || 0;
    const orderTaxRate = editingOrder.taxRate !== undefined && editingOrder.taxRate !== null
      ? Number(editingOrder.taxRate) || 0
      : (Number(editingOrder.tax) > 0 && oldSubtotal - orderDiscount > 0 ? Number(editingOrder.tax) / (oldSubtotal - orderDiscount) * 100 : 0);
    const newSubtotal = r2(newItems.reduce((a, it) => a + (Number(it.total) || 0), 0));
    const taxable = Math.max(0, newSubtotal - orderDiscount);
    const newTax = r2(taxable * orderTaxRate / 100);
    const newTotal = r2(taxable + newTax + orderShipping);

    const formattedDate = new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    const updatedOrder = {
      ...editingOrder,
      customerCompany: editingOrder.customerCompany || customer.company || editBrandName.trim(),
      customerNotes: editNotes,
      // only item 1 is edited here; the order's other items stay as they are
      items: newItems,
      subtotal: newSubtotal,
      tax: newTax,
      total: newTotal,
      timeline: [
        ...(editingOrder.timeline || []),
        {
          stage: editingOrder.status,
          title: 'Order Edited by Customer',
          description: `Updated by ${customer.name} (Qty: ${Number(editQty).toLocaleString()}, Rate: \u20B9${Number(editRate).toFixed(2)}).`,
          timestamp: formattedDate,
          author: customer.name
        }
      ]
    };

    if (onUpdateOrder) {
      onUpdateOrder(updatedOrder);
    }
    setEditingOrder(null);
    alert(`Order ${editingOrder.customerOrderId || (window.uBMS.getCustomerFacingOrderId ? window.uBMS.getCustomerFacingOrderId(editingOrder.id) : editingOrder.id)} updated successfully!`);
  };
  // Chat message send
  const handleSendMessage = (e) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const formattedTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    const newMsg = {
      id: 'MSG-' + Date.now().toString().slice(-4),
      sender: customer.name,
      text: chatInput.trim(),
      timestamp: formattedTime,
      isCustomer: true
    };
    const updatedThread = {
      ...customerThread,
      messages: [...(customerThread.messages || []), newMsg]
    };
    onSaveMessage(updatedThread);
    setChatInput('');
  };
  // Two-Tier Navigation: Active Group & its Sub-Tabs
  const currentGroupId = window.uBMS.getCustomerGroupForTab ? window.uBMS.getCustomerGroupForTab(activeTab) : 'orders';
  const activeGroup = (window.uBMS.CUSTOMER_NAV_GROUPS || []).find(g => g.id === currentGroupId) || (window.uBMS.CUSTOMER_NAV_GROUPS && window.uBMS.CUSTOMER_NAV_GROUPS[1]);
  const groupTabs = activeGroup?.tabs || [];
  return (
    <div className="space-y-6">
      
      {/* Top Banner: Minimized Compact Bar (hidden on AI dashboard) */}
      {activeTab !== 'dashboard' && (bannerMinimized ? (
        <div className="bg-white rounded-2xl px-4 py-2.5 text-slate-800 shadow-xs border border-slate-200 flex flex-wrap items-center justify-between gap-3 animate-fade-in sticky top-16 z-30">
          {/* Navigation Sub-Tabs for Active Group */}
          <div className="flex items-center space-x-2 overflow-x-auto py-0.5 scrollbar-none flex-1 min-w-[280px]">
            <span className="text-xs font-bold text-slate-800 bg-slate-100 border border-slate-200/80 px-2.5 py-1 rounded-lg shrink-0">
              {activeGroup?.label || 'Orders'}
            </span>
            <span className="text-slate-300 text-xs">/</span>
            {groupTabs.map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  activeTab === tab.key
                    ? 'bg-slate-900 text-white shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-medium'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          {/* Right: Balance & expand toggle */}
          <div className="flex items-center space-x-2 shrink-0">
            {outstandingLedger.netOutstanding > 0 ? (
              <span className="text-[11px] bg-rose-50 text-rose-800 border border-rose-200 px-2.5 py-0.5 rounded-lg font-mono font-semibold hidden sm:inline">
                Due: {formatCurrency(outstandingLedger.netOutstanding)}
              </span>
            ) : outstandingLedger.netOutstanding < 0 ? (
              <span className="text-[11px] bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-0.5 rounded-lg font-mono font-semibold hidden sm:inline">
                Advance: {formatCurrency(Math.abs(outstandingLedger.netOutstanding))} (Cr)
              </span>
            ) : (
              <span className="text-[11px] bg-slate-100 text-slate-800 border border-slate-200 px-2 py-0.5 rounded-lg font-mono font-semibold hidden sm:inline">
                Due: ₹0.00
              </span>
            )}
            {activeTab !== 'place_order' && (
              <button
                onClick={() => setActiveTab('place_order')}
                className="bg-slate-900 hover:bg-slate-800 text-white px-3 py-1 rounded-lg text-xs font-semibold shadow-xs transition-all"
              >
                + Place Order
              </button>
            )}
            <button
              onClick={() => setBannerMinimized(false)}
              className="bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 px-2.5 py-1 rounded-lg text-xs font-medium border border-slate-200 transition-all"
              title="Expand full customer banner"
            >
              Expand
            </button>
          </div>
        </div>
      ) : (
        /* Full Hero Banner (on Dashboard or when manually expanded) */
        <div className="bg-white rounded-2xl p-6 text-slate-800 shadow-xs border border-slate-200 relative animate-fade-in">
          {/* Minimize Toggle in Top Right */}
          <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
            <button
              onClick={() => setBannerMinimized(true)}
              className="bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 px-2.5 py-1 rounded-lg text-xs font-medium border border-slate-200 transition-all"
              title="Minimize header banner to save screen space"
            >
              Minimize
            </button>
          </div>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pr-16 sm:pr-24">
            <div>
              <div className="text-[11px] font-semibold tracking-wider uppercase text-slate-400 mb-1">
                Client Portal
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                {customer.company}
              </h1>
              <p className="text-slate-500 text-xs sm:text-sm mt-1">
                Client: {customer.name} &bull; Account Manager: <span className="text-slate-800 font-semibold">{customerThread.accountManager}</span>
              </p>
            </div>
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-right">
              <span className="text-[10px] text-slate-500 block uppercase font-semibold">Net Outstanding Balance</span>
              <span className={`text-lg font-bold font-mono ${outstandingLedger.netOutstanding < 0 ? 'text-emerald-700' : outstandingLedger.netOutstanding > 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                {outstandingLedger.netOutstanding < 0
                  ? `${formatCurrency(Math.abs(outstandingLedger.netOutstanding))} (Cr)`
                  : formatCurrency(outstandingLedger.netOutstanding)}
              </span>
            </div>
          </div>
          {/* Modular Sub-Navigation Bar */}
          <div className="flex items-center space-x-2 mt-5 pt-4 border-t border-slate-100 overflow-x-auto">
            <span className="text-xs font-bold text-slate-800 bg-slate-100 border border-slate-200/80 px-2.5 py-1 rounded-lg shrink-0">
              {activeGroup?.label || 'Orders'}
            </span>
            <span className="text-slate-300 text-xs">/</span>
            {groupTabs.map(tab => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  activeTab === tab.key
                    ? 'bg-slate-900 text-white shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 font-medium'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      ))}
      {/* MODULE 0: DASHBOARD V18 & PROFILE (Exact Replica of Video UI) */}
      {(activeTab === 'dashboard' || activeTab === 'profile') && (
        <window.uBMS.DashboardV18
          activeTab={activeTab}
          portalType="customer"
          persona={customer}
          orders={customerOrders}
          invoices={customerInvoices}
          payments={payments}
          estimates={estimates}
          messages={messages}
          users={users}
          onNavigateTab={setActiveTab}
          onOpenInvoice={onOpenInvoice}
        />
      )}

      {/* MODULE 1: PRODUCTION ORDER STUDIO (BESPOKE UBMS DESIGN) */}
      {activeTab === 'place_order' && (
        <div className="max-w-7xl mx-auto space-y-6 animate-fade-in pb-16">
          
          {/* Studio Top Header: Refined, Distinctive uBMS Branding */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-200/80">
            <div>
              <div className="flex items-center space-x-2.5">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                  Place Order
                </h1>
                <span className="text-xs bg-slate-900 text-white font-mono font-bold px-2.5 py-1 rounded-md shadow-xs" title="Your sequential Order ID">
                  {currentCustomerOrderId}
                </span>
              </div>
            </div>
            
            <div className="flex items-center space-x-3">
              <button
                type="button"
                onClick={handleSubmitFinalOrder}
                disabled={isSubmitting}
                className="bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white px-6 py-2.5 rounded-xl text-xs font-semibold shadow-xs transition-all flex items-center space-x-2 cursor-pointer"
              >
                {isSubmitting ? (
                  <span>Booking Order...</span>
                ) : (
                  <>
                    <span>Confirm &amp; Book Order</span>
                    <span className="font-bold">&rarr;</span>
                  </>
                )}
              </button>
            </div>
          </div>
          {/* Main Studio Workspace: 2-Column Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
            
            {/* LEFT COLUMN (7 cols): The Production Specification Sheet */}
            <div className="lg:col-span-7 space-y-5">
              
              {/* SECTION 1: Production Run Type (New vs Repeat) */}
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block">
                      Production Run Type
                    </label>
                  </div>
                </div>
                {/* Elegant Segmented Switcher */}
                <div className="grid grid-cols-2 gap-2 bg-slate-100/80 p-1 rounded-xl border border-slate-200/60">
                  <button
                    type="button"
                    onClick={() => {
                      setOrderType('New Order');
                      setRepeatSelectedItemCode('');
                      setRepeatSelectedItemName('');
                      setRepeatSearchQuery('');
                      if (stepValidationErrors.orderType) {
                        setStepValidationErrors(prev => ({ ...prev, orderType: null }));
                      }
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all flex items-center justify-center space-x-2 cursor-pointer ${
                      orderType === 'New Order'
                        ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>+ New Design Order</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOrderType('Repeat Order');
                      if (stepValidationErrors.orderType) {
                        setStepValidationErrors(prev => ({ ...prev, orderType: null }));
                      }
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all flex items-center justify-center space-x-2 cursor-pointer ${
                      orderType === 'Repeat Order'
                        ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>&#8635; Repeat Past Item</span>
                  </button>
                </div>
                {/* IF REPEAT ORDER: Searchable Autocomplete Picker */}
                {orderType === 'Repeat Order' && (
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-semibold text-slate-700">
                        Select Item to Repeat <span className="text-rose-500">*</span>
                      </label>
                      {repeatSelectedItemCode && (
                        <div className="flex items-center space-x-2">
                          <span className="text-[10px] font-mono font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                            &#10003; {repeatSelectedItemCode} Loaded
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setRepeatSelectedItemCode('');
                              setRepeatSelectedItemName('');
                              setRepeatSearchQuery('');
                            }}
                            className="text-[10px] text-slate-400 hover:text-rose-600 underline font-medium cursor-pointer"
                          >
                            Clear
                          </button>
                        </div>
                      )}
                    </div>
                    {customerPastItems.length > 0 ? (
                      <div className="relative">
                        <div className="relative">
                          <input
                            type="text"
                            name="ubms_repeat_item_search_input"
                            placeholder="Type to search past items by code, brand, or name..."
                            value={repeatSearchQuery}
                            onFocus={() => setRepeatInputFocused(true)}
                            onChange={(e) => {
                              setRepeatSearchQuery(e.target.value);
                              setRepeatInputFocused(true);
                              if (!e.target.value.trim()) {
                                setRepeatSelectedItemCode('');
                                setRepeatSelectedItemName('');
                              }
                              if (stepValidationErrors.repeatSelectedItemCode) {
                                setStepValidationErrors(prev => ({ ...prev, repeatSelectedItemCode: null }));
                              }
                            }}
                            onBlur={() => {
                              setTimeout(() => setRepeatInputFocused(false), 200);
                            }}
                            className={`w-full bg-slate-50/70 hover:bg-white focus:bg-white border ${stepValidationErrors.repeatSelectedItemCode ? 'border-rose-400 focus:ring-rose-200' : 'border-slate-200 focus:ring-slate-400'} rounded-xl px-3.5 py-2.5 pr-8 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 font-medium shadow-2xs transition-all`}
                            autoComplete="off"
                            autoCorrect="off"
                            autoCapitalize="off"
                            spellCheck="false"
                            data-lpignore="true"
                            data-form-type="other"
                          />
                          {repeatSearchQuery && (
                            <button
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setRepeatSearchQuery('');
                                setRepeatSelectedItemCode('');
                                setRepeatSelectedItemName('');
                              }}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs px-1 cursor-pointer"
                              title="Clear search"
                            >
                              &times;
                            </button>
                          )}
                        </div>
                        {/* Floating Suggestion Cards */}
                        {repeatInputFocused && (
                          <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg z-30 py-1.5 max-h-60 overflow-y-auto">
                            <div className="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100 flex items-center justify-between">
                              <span>Previously Manufactured Items</span>
                              <span>{filteredRepeatItems.length} found</span>
                            </div>
                            {filteredRepeatItems.length > 0 ? (
                              filteredRepeatItems.map((item, idx) => {
                                const code = item.itemCode || item.name;
                                const isSelected = repeatSelectedItemCode === code;
                                return (
                                  <button
                                    key={idx}
                                    type="button"
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      handleSelectRepeatItem(code);
                                      setRepeatInputFocused(false);
                                    }}
                                    className={`w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-center justify-between transition-colors cursor-pointer border-b border-slate-50 last:border-0 ${
                                      isSelected ? 'bg-indigo-50/70' : ''
                                    }`}
                                  >
                                    <div className="flex items-center space-x-3 overflow-hidden">
                                      {item.image ? (
                                        <img
                                          src={item.image}
                                          alt={item.name || code}
                                          className="w-9 h-9 rounded-lg object-contain bg-slate-100 border border-slate-200 shrink-0"
                                        />
                                      ) : (
                                        <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-[10px] font-bold text-slate-400 shrink-0">
                                          {(item.type || 'TAG').slice(0, 3).toUpperCase()}
                                        </div>
                                      )}
                                      <div className="min-w-0">
                                        <div className="flex items-center space-x-2">
                                          <span className="font-mono font-bold text-xs text-slate-900 truncate">{code}</span>
                                          <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.2 rounded font-medium">{item.type || 'Tag'}</span>
                                        </div>
                                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                                          {item.brandName ? <strong className="text-slate-700 font-semibold">{item.brandName}</strong> : 'Item'} &bull; {item.material || 'Standard Board'}
                                        </div>
                                      </div>
                                    </div>
                                    <div className="text-right shrink-0 ml-3">
                                      <div className="text-xs font-mono font-bold text-slate-900">{formatCurrency(item.unitPrice || 0)}</div>
                                      <span className="text-[10px] text-brand-600 font-semibold">{isSelected ? '\u2713 Loaded' : 'Select \u2192'}</span>
                                    </div>
                                  </button>
                                );
                              })
                            ) : (
                              <div className="p-4 text-center text-xs text-slate-500">
                                No previous items matching "{repeatSearchQuery}"
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="text-xs text-slate-500 bg-slate-50 p-3 rounded-xl border border-slate-200/70">
                        No previous manufactured orders found. Switch to <strong>+ New Design Order</strong> to create your first article.
                      </div>
                    )}
                    {stepValidationErrors.repeatSelectedItemCode && (
                      <p className="text-[11px] text-rose-600 font-medium">
                        &#9888; {stepValidationErrors.repeatSelectedItemCode}
                      </p>
                    )}
                  </div>
                )}
                {/* IF NEW ORDER: Brand Name & Automatic Article Identification */}
                {orderType === 'New Order' && (
                  <div className="pt-2 border-t border-slate-100 space-y-3">
                    <div>
                      <div className="mb-1.5">
                        <label className="text-[11px] font-semibold text-slate-700">
                          Brand / Client Label <span className="text-rose-500">*</span>
                        </label>
                      </div>
                      <div className="relative">
                        <input
                          type="text"
                          name="ubms_brand_input_field"
                          placeholder="Type brand name (e.g. Urban Stitch / Denim Club)..."
                          value={brandName}
                          onFocus={() => setBrandInputFocused(true)}
                          onChange={(e) => {
                            setBrandName(e.target.value);
                            setBrandInputFocused(true);
                            if (stepValidationErrors.brandName) {
                              setStepValidationErrors(prev => ({ ...prev, brandName: null }));
                            }
                          }}
                          onBlur={() => {
                            setTimeout(() => setBrandInputFocused(false), 200);
                          }}
                          className={`w-full bg-slate-50/70 hover:bg-white focus:bg-white border ${stepValidationErrors.brandName ? 'border-rose-400 focus:ring-rose-200' : 'border-slate-200 focus:ring-slate-400'} rounded-xl px-3.5 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 font-medium shadow-2xs transition-all`}
                          autoComplete="off"
                          autoCorrect="off"
                          autoCapitalize="off"
                          spellCheck="false"
                          data-lpignore="true"
                          data-form-type="other"
                        />
                        {/* Floating Brand Suggestions */}
                        {brandInputFocused && filteredBrandSuggestions.length > 0 && (
                          <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg z-30 py-1.5 max-h-48 overflow-y-auto">
                            <div className="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100">
                              Saved Brands
                            </div>
                            {filteredBrandSuggestions.map((sb, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  setBrandName(sb);
                                  setBrandInputFocused(false);
                                  if (stepValidationErrors.brandName) {
                                    setStepValidationErrors(prev => ({ ...prev, brandName: null }));
                                  }
                                }}
                                className="w-full text-left px-3.5 py-2 text-xs text-slate-800 hover:bg-slate-50 flex items-center justify-between transition-colors cursor-pointer"
                              >
                                <span>{sb}</span>
                                <span className="text-[10px] text-slate-400">Select &rarr;</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                      {stepValidationErrors.brandName && (
                        <p className="text-[11px] text-rose-600 font-medium mt-1">
                          &#9888; {stepValidationErrors.brandName}
                        </p>
                      )}
                    </div>
                    {/* Auto-Assigned Article Reference */}
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/70 flex items-center justify-between text-xs">
                      <div>
                        <span className="text-slate-500 font-medium">Assigned Production Reference:</span>
                        <span className="font-mono font-bold text-slate-900 ml-2">{currentDraftItemName}</span>
                      </div>
                      <span className="text-[10px] bg-white border border-slate-200 px-2 py-0.5 rounded text-slate-600 font-medium">
                        Standardized Naming
                      </span>
                    </div>
                  </div>
                )}
              </div>
              {/* SECTION 2: Product Category & Structural Specifications */}
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-4">
                <div>
                  <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block">
                    Product Architecture &amp; Specifications
                  </label>
                </div>
                {/* Category & Piece Format Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Category */}
                  <div>
                    <label className="text-[11px] font-semibold text-slate-700 block mb-1.5">
                      Product Category <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={selectedType}
                      onChange={(e) => handleTypeChange(e.target.value)}
                      className="w-full bg-slate-50/70 hover:bg-white focus:bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-400 font-medium shadow-2xs transition-all"
                    >
                      {availableTypes.map(t => (
                        <option key={t.id} value={t.name}>{t.name}</option>
                      ))}
                    </select>
                  </div>
                  {/* Format / Pieces (For Hangtags & Tag Kits) */}
                  {(selectedType === 'Tag' || selectedType === 'Tag Kit') ? (
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1.5">
                        Piece Composition / Format
                      </label>
                      <select
                        value={isMultiCard ? (tagCards.length === 3 ? '3 PC' : '2 PC') : '1 PC'}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === '1 PC') {
                            setIsMultiCard(false);
                          } else if (val === '2 PC') {
                            setIsMultiCard(true);
                            if (tagCards.length > 2) {
                              handleRemoveThirdCard();
                            } else {
                              setTagCards(prev => [
                                { id: 1, title: '1st Pc (Base Pc)', catalogId: prev[0]?.catalogId || availableCatalogs[0]?.id, dimension: prev[0]?.dimension || '' },
                                { id: 2, title: '2nd Pc (Upper Pc)', catalogId: prev[1]?.catalogId || availableCatalogs[1]?.id, dimension: prev[1]?.dimension || '' }
                              ]);
                            }
                          } else if (val === '3 PC') {
                            setIsMultiCard(true);
                            if (tagCards.length < 3) {
                              handleAddThirdCard();
                            } else {
                              setTagCards(prev => [
                                { id: 1, title: '1st Pc (Base Pc)', catalogId: prev[0]?.catalogId || availableCatalogs[0]?.id, dimension: prev[0]?.dimension || '' },
                                { id: 2, title: '2nd Pc (Middle Pc)', catalogId: prev[1]?.catalogId || availableCatalogs[1]?.id, dimension: prev[1]?.dimension || '' },
                                { id: 3, title: '3rd Pc (Upper Pc)', catalogId: prev[2]?.catalogId || availableCatalogs[2]?.id, dimension: prev[2]?.dimension || '' }
                              ]);
                            }
                          }
                        }}
                        className="w-full bg-slate-50/70 hover:bg-white focus:bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-400 font-medium shadow-2xs transition-all"
                      >
                        <option value="1 PC">Single Tag (1 Pc)</option>
                        <option value="2 PC">2-Piece Tag (Base + Upper)</option>
                        <option value="3 PC">3-Piece Tag (Base + Middle + Upper)</option>
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1.5">
                        Format
                      </label>
                      <input
                        type="text"
                        readOnly
                        value="Single Unit Patch"
                        className="w-full bg-slate-100/70 border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-600 font-medium cursor-not-allowed"
                      />
                    </div>
                  )}
                </div>
                {/* MATERIAL ENGINEERING: Hangtag / Tag Kit vs PU Label */}
                <div className="pt-2 border-t border-slate-100">
                  {(selectedType === 'Tag' || selectedType === 'Tag Kit') ? (
                    /* Hangtag / Tag Kit Paper Board Selection */
                    <div className="space-y-3">
                      {!isMultiCard ? (
                        /* Single Card Tag */
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="text-[11px] font-semibold text-slate-700 block mb-1.5">
                              Paper Catalog Board <span className="text-rose-500">*</span>
                            </label>
                            <PaperCatalogCombobox
                              selectedCatalogId={selectedCatalogId}
                              onSelectCatalog={(catId) => {
                                setSelectedCatalogId(catId);
                                if (stepValidationErrors.selectedCatalogId) {
                                  setStepValidationErrors(prev => ({ ...prev, selectedCatalogId: null }));
                                }
                              }}
                              availableCatalogs={availableCatalogs}
                              error={stepValidationErrors.selectedCatalogId}
                            />
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold text-slate-700 block mb-1.5">
                              Product Size
                            </label>
                            <input
                              type="text"
                              placeholder="e.g. 50 x 90 mm or 55 x 110 mm"
                              value={singleCardDimension}
                              onChange={(e) => setSingleCardDimension(e.target.value)}
                              className="w-full bg-slate-50/70 hover:bg-white focus:bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-400 font-medium shadow-2xs transition-all"
                            />
                          </div>
                        </div>
                      ) : (
                        /* Multi-Card Tag Configuration */
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-800">
                              Multi-Piece Layer Configuration ({tagCards.length} Pieces)
                            </span>
                            {tagCards.length < 3 && (
                              <button
                                type="button"
                                onClick={handleAddThirdCard}
                                className="text-[11px] font-semibold text-brand-600 hover:text-brand-700 cursor-pointer"
                              >
                                + Add 3rd Piece
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-1 gap-3">
                            {tagCards.map((card, idx) => (
                              <div key={card.id} className="bg-slate-50/70 border border-slate-200 rounded-xl p-3 space-y-2.5">
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-bold text-slate-800">
                                    {window.uBMS.getTagPieceTitle(idx, tagCards.length)}
                                  </span>
                                  {idx === 2 && (
                                    <button
                                      type="button"
                                      onClick={handleRemoveThirdCard}
                                      className="text-rose-600 hover:text-rose-700 text-xs font-semibold cursor-pointer"
                                    >
                                      &times; Remove
                                    </button>
                                  )}
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <div>
                                    <label className="text-[10px] font-semibold text-slate-500 block mb-1">
                                      Paper Board Quality
                                    </label>
                                    <PaperCatalogCombobox
                                      selectedCatalogId={card.catalogId}
                                      onSelectCatalog={(newCatId) => handleUpdateCardCatalog(idx, newCatId)}
                                      availableCatalogs={availableCatalogs}
                                      placeholder="Select paper board..."
                                    />
                                  </div>
                                  <div>
                                    <label className="text-[10px] font-semibold text-slate-500 block mb-1">
                                      Product Size
                                    </label>
                                    <input
                                      type="text"
                                      placeholder={idx === 0 ? "e.g. 55 x 110 mm" : "e.g. 45 x 90 mm"}
                                      value={card.dimension}
                                      onChange={(e) => handleUpdateCardDimension(idx, e.target.value)}
                                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder-slate-400 font-medium shadow-2xs"
                                    />
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    /* PU Label Leather Material Options */
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="text-[11px] font-semibold text-slate-700 block mb-1.5">
                            PU Leather Origin
                          </label>
                          <div className="grid grid-cols-2 gap-2 bg-slate-100/80 p-1 rounded-xl border border-slate-200/60">
                            <button
                              type="button"
                              onClick={() => setPuOrigin('Indian')}
                              className={`py-1.5 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                puOrigin === 'Indian'
                                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              Indian PU
                            </button>
                            <button
                              type="button"
                              onClick={() => setPuOrigin('Imported')}
                              className={`py-1.5 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                puOrigin === 'Imported'
                                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              Imported PU
                            </button>
                          </div>
                        </div>
                        {puOrigin === 'Indian' ? (
                          <div>
                            <label className="text-[11px] font-semibold text-slate-700 block mb-1.5">
                              Thickness Gauge
                            </label>
                            <select
                              value={puThickness}
                              onChange={(e) => setPuThickness(e.target.value)}
                              className="w-full bg-slate-50/70 hover:bg-white focus:bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-900 font-medium shadow-2xs"
                            >
                              <option value="1.2">1.2 mm (Standard)</option>
                              <option value="1.8">1.8 mm (Medium Heavy)</option>
                              <option value="2.2">2.2 mm (Ultra Heavy Duty)</option>
                            </select>
                          </div>
                        ) : (
                          <div>
                            <label className="text-[11px] font-semibold text-slate-700 block mb-1.5">
                              Imported Grade
                            </label>
                            <input
                              type="text"
                              readOnly
                              value="Premium Imported Synthetic Grain"
                              className="w-full bg-slate-100/70 border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-600 font-medium cursor-not-allowed"
                            />
                          </div>
                        )}
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-700 block mb-1.5">
                          Patch Finished Size (L x B)
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. 45 x 70 mm or 50 x 85 mm"
                          value={singleCardDimension}
                          onChange={(e) => setSingleCardDimension(e.target.value)}
                          className="w-full bg-slate-50/70 hover:bg-white focus:bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-900 placeholder-slate-400 font-medium shadow-2xs"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
              {/* SECTION 3: Handwork Fasteners & Attachments (Only for Standard Hangtags) */}
              {selectedType !== 'Tag Kit' && (
                <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-4">
                  <div>
                    <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block">
                      Handwork Fasteners &amp; Attachments
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Dori (Cord/String) */}
                    <div className="bg-slate-50/70 border border-slate-200/80 rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800">Dori (String)</span>
                        <span className="text-[11px] font-mono text-slate-500 font-semibold">
                          {doriOption === 'none' ? 'None' : doriOption === 'reg' ? 'Regular' : 'Custom'}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 bg-slate-200/60 p-1.5 rounded-xl">
                        <button
                          type="button"
                          onClick={() => {
                            setDoriOption('none');
                            setDoriCustom('');
                          }}
                          className={`py-2 px-2.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center cursor-pointer ${
                            doriOption === 'none'
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'text-slate-700 hover:text-slate-900 bg-white/70 hover:bg-white'
                          }`}
                        >
                          None
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDoriOption('reg');
                            setDoriCustom('');
                          }}
                          className={`py-2 px-2.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center cursor-pointer ${
                            doriOption === 'reg'
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'text-slate-700 hover:text-slate-900 bg-white/70 hover:bg-white'
                          }`}
                        >
                          Regular
                        </button>
                        <button
                          type="button"
                          onClick={() => setDoriOption('custom')}
                          className={`py-2 px-2.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center cursor-pointer ${
                            doriOption === 'custom'
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'text-slate-700 hover:text-slate-900 bg-white/70 hover:bg-white'
                          }`}
                        >
                          Custom
                        </button>
                      </div>
                      {doriOption === 'custom' && (
                        <input
                          type="text"
                          placeholder="Specify custom dori (e.g. Waxed Cotton / Satin cord)"
                          value={doriCustom}
                          onChange={(e) => setDoriCustom(e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 placeholder-slate-400 font-medium focus:outline-none focus:ring-1 focus:ring-slate-400"
                        />
                      )}
                    </div>
                    {/* Barcode Plastic */}
                    <div className="bg-slate-50/70 border border-slate-200/80 rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800">Barcode Plastic</span>
                        <span className="text-[11px] font-mono text-slate-500 font-semibold">
                          {plasticOption === 'none' ? 'None' : plasticOption === 'reg' ? 'Regular' : 'Custom'}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 bg-slate-200/60 p-1.5 rounded-xl">
                        <button
                          type="button"
                          onClick={() => {
                            setPlasticOption('none');
                            setPlasticCustom('');
                          }}
                          className={`py-2 px-2.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center cursor-pointer ${
                            plasticOption === 'none'
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'text-slate-700 hover:text-slate-900 bg-white/70 hover:bg-white'
                          }`}
                        >
                          None
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPlasticOption('reg');
                            setPlasticCustom('');
                          }}
                          className={`py-2 px-2.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center cursor-pointer ${
                            plasticOption === 'reg'
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'text-slate-700 hover:text-slate-900 bg-white/70 hover:bg-white'
                          }`}
                        >
                          Regular
                        </button>
                        <button
                          type="button"
                          onClick={() => setPlasticOption('custom')}
                          className={`py-2 px-2.5 rounded-lg text-xs font-semibold transition-all flex items-center justify-center cursor-pointer ${
                            plasticOption === 'custom'
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'text-slate-700 hover:text-slate-900 bg-white/70 hover:bg-white'
                          }`}
                        >
                          Custom
                        </button>
                      </div>
                      {plasticOption === 'custom' && (
                        <input
                          type="text"
                          placeholder="Specify custom barcode plastic (e.g. Embossed Square Seal)"
                          value={plasticCustom}
                          onChange={(e) => setPlasticCustom(e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 placeholder-slate-400 font-medium focus:outline-none focus:ring-1 focus:ring-slate-400"
                        />
                      )}
                    </div>
                  </div>
                </div>
              )}
              {/* SECTION 4: Commercials */}
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-4">
                <div>
                  <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block">
                    Commercials
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
                  {/* Quantity Input */}
                  <div className="sm:col-span-6 space-y-1.5">
                    <label className="text-[11px] font-semibold text-slate-700 block">
                      Order Quantity (Pcs) <span className="text-rose-500">*</span>
                    </label>
                    <input type="number"
                      name="ubms_order_qty_input"
                      placeholder="e.g. 5000"
                      value={qty || ''}
                      onChange={(e) => {
                        setQty(e.target.value);
                        if (stepValidationErrors.qty) setStepValidationErrors(prev => ({ ...prev, qty: null }));
                      }}
                      className={`w-full bg-slate-50/70 hover:bg-white focus:bg-white border ${stepValidationErrors.qty ? 'border-rose-400' : 'border-slate-200'} rounded-xl px-3.5 py-2 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-400`}
                    />
                    {stepValidationErrors.qty && (
                      <p className="text-[11px] text-rose-600 font-medium">&#9888; {stepValidationErrors.qty}</p>
                    )}
                  </div>
                  {/* Rate Input */}
                  <div className="sm:col-span-6 space-y-1.5">
                    <label className="text-[11px] font-semibold text-slate-700 block">
                      Agreed Unit Rate (&#8377;/pc) <span className="text-rose-500">*</span>
                    </label>
                    <input type="number" step="0.05"
                      name="ubms_order_rate_input"
                      placeholder="e.g. 3.50"
                      value={rate || ''}
                      onChange={(e) => {
                        setRate(e.target.value);
                        if (stepValidationErrors.rate) setStepValidationErrors(prev => ({ ...prev, rate: null }));
                      }}
                      className={`w-full bg-slate-50/70 hover:bg-white focus:bg-white border ${stepValidationErrors.rate ? 'border-rose-400' : 'border-slate-200'} rounded-xl px-3.5 py-2 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-400`}
                    />
                    {stepValidationErrors.rate && (
                      <p className="text-[11px] text-rose-600 font-medium">&#9888; {stepValidationErrors.rate}</p>
                    )}
                  </div>
                </div>
                {/* Packaging Instructions */}
                <div className="pt-2 border-t border-slate-100">
                  <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                    Packaging Instructions / Special Production Notes (Optional)
                  </label>
                  <textarea
                    rows="2"
                    placeholder="e.g. Bundle packaging in 100s, urgent dispatch deadline, shrink wrap rolls..."
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                    className="w-full bg-slate-50/70 hover:bg-white focus:bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-400 font-medium shadow-2xs"
                  />
                </div>
                {/* Staged Additional Items Table (if any) */}
                {orderItems.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Staged Batch Items ({orderItems.length})
                    </h4>
                    <div className="border border-slate-200 rounded-xl overflow-hidden bg-white text-xs">
                      {orderItems.map((item, idx) => (
                        <div key={idx} className="p-3 border-b border-slate-100 last:border-0 flex items-center justify-between">
                          <div>
                            <span className="font-mono font-bold text-slate-900 mr-2">{item.itemCode || item.name}</span>
                            <span className="font-semibold text-slate-800 mr-2">{item.brandName}</span>
                            <span className="text-slate-500 font-mono">({item.quantity} pcs @ {formatCurrency(item.unitPrice)})</span>
                          </div>
                          <div className="flex items-center space-x-3">
                            <span className="font-mono font-bold text-slate-900">{formatCurrency(item.total)}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveOrderItem(item.id)}
                              className="text-rose-600 hover:text-rose-800 text-xs font-bold cursor-pointer"
                            >
                              &times;
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {/* Batch Item Button */}
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={handleAddItemToOrder}
                    className="text-xs text-slate-700 hover:text-slate-900 font-semibold flex items-center space-x-1.5 bg-slate-100 hover:bg-slate-200 border border-slate-200 px-3.5 py-2 rounded-xl transition-colors cursor-pointer"
                  >
                    <span>+ Add Another Article to this Order Batch</span>
                  </button>

                </div>
              </div>
            </div>
            {/* RIGHT COLUMN (5 cols): Visual Artwork Proof Canvas & Production Job Ticket */}
            <div className="lg:col-span-5 space-y-6 sticky top-20">
              
              {/* COMPONENT 1: Interactive Artwork Proof Canvas */}
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">Artwork &amp; Prepress Proof</h3>
                  </div>
                  {orderImage && (
                    <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                      &#10003; Print File Ready
                    </span>
                  )}
                </div>
                {/* Artwork Framing Area */}
                {!orderImage ? (
                  /* Upload Dropzone Styled Like Hangtag Blueprint */
                  <div className="bg-slate-50/70 hover:bg-white border-2 border-dashed border-slate-300 hover:border-slate-400 rounded-2xl p-7 min-h-[240px] flex flex-col items-center justify-center text-center relative group transition-all cursor-pointer">
                    <input
                      id="customer-file-upload"
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                    
                    {/* Simulated Hangtag Silhouette */}
                    <div className="w-16 h-24 rounded-xl border-2 border-slate-300 group-hover:border-slate-500 bg-white shadow-2xs flex flex-col items-center justify-between p-2 mb-3 transition-colors">
                      <div className="w-2 h-2 rounded-full border border-slate-300 bg-slate-100"></div>
                      <div className="text-xl font-light text-slate-400 group-hover:text-slate-800 transition-colors">+</div>
                      <div className="w-8 h-1 rounded bg-slate-100"></div>
                    </div>
                    <div className="text-xs font-bold text-slate-800">
                      Upload Production Artwork
                    </div>
                    <p className="text-[11px] text-slate-500 max-w-xs mt-1 leading-relaxed">
                      Drag &amp; drop your logo or tag artwork file (JPG, PNG, WEBP up to 25MB).
                    </p>

                  </div>
                ) : (
                  /* Visual Tag Mockup Proof Preview */
                  <div className="space-y-3">
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex flex-col items-center justify-center min-h-[220px]">
                      {/* Realistic Hangtag Frame */}
                      <div className="relative group w-40 h-56 bg-white rounded-2xl border-2 border-slate-300/80 shadow-md flex flex-col items-center justify-between p-3 overflow-hidden">
                        {/* Simulated Tag Hole Punch Guide */}
                        <div className="w-3 h-3 rounded-full border border-slate-300 bg-slate-200/70 shrink-0 z-10" title="Drill Hole Guide (3mm)"></div>
                        
                        {/* Artwork Preview Image */}
                        <div 
                          onClick={() => setShowFullImageModal(true)}
                          className="w-full flex-1 flex items-center justify-center overflow-hidden cursor-pointer py-1"
                          title="Click to view full image in lightbox"
                        >
                          <img
                            src={orderImage}
                            alt="Order Artwork Proof"
                            className="w-full h-full object-contain"
                          />
                        </div>
                        {/* Tag Dimensions Badge */}
                        <div className="text-[9px] font-mono text-slate-400 uppercase tracking-widest shrink-0">
                          {singleCardDimension || '50 x 90 mm'}
                        </div>
                      </div>
                    </div>
                    {/* Prepress Toolstrip */}
                    <div className="flex items-center justify-between pt-1 text-xs">
                      <div className="flex items-center space-x-2">
                        <button
                          type="button"
                          onClick={() => setShowCropModal(true)}
                          className="bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded-lg font-semibold text-xs transition-colors flex items-center space-x-1 cursor-pointer"
                        >
                          <span>Crop &amp; Frame</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowFullImageModal(true)}
                          className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-lg font-semibold text-xs transition-colors cursor-pointer"
                        >
                          Inspect Lightbox
                        </button>
                      </div>
                      <div className="flex items-center space-x-2">
                        <label className="text-slate-600 hover:text-slate-900 underline text-xs cursor-pointer font-medium">
                          Replace
                          <input
                            type="file"
                            accept="image/*"
                            onChange={handleImageUpload}
                            className="hidden"
                          />
                        </label>
                        <span className="text-slate-300">&bull;</span>
                        <button
                          type="button"
                          onClick={() => setOrderImage('')}
                          className="text-rose-600 hover:text-rose-700 text-xs font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
              {/* COMPONENT 2: Production Job Ticket (Manufacturing Order Summary) */}
              <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-2xs space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center space-x-2">
                    <span className="text-sm text-slate-400 font-bold">#</span>
                    <h3 className="font-bold text-slate-900 text-sm">Production Job Ticket</h3>
                  </div>
                  <div>
                    <span className="text-[10px] bg-slate-900 text-white px-2.5 py-1 rounded font-mono font-bold" title="Order ID">
                      {currentCustomerOrderId}
                    </span>
                  </div>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between items-start gap-2">
                    <span className="text-slate-500 text-[11px]">Brand:</span>
                    <span className="font-semibold text-slate-900 text-right">{brandName || '-'}</span>
                  </div>
                  <div className="flex justify-between items-start gap-2">
                    <span className="text-slate-500 text-[11px]">Product:</span>
                    <span className="font-semibold text-slate-900 text-right">{selectedType}</span>
                  </div>
                  <div className="flex justify-between items-start gap-2">
                    <span className="text-slate-500 text-[11px]">Composition:</span>
                    <span className="font-semibold text-slate-900 text-right">
                      {selectedType === 'Tag' || selectedType === 'Tag Kit' ? (isMultiCard ? (tagCards.length === 2 ? '2-Piece Tag (Base + Upper)' : tagCards.length === 3 ? '3-Piece Tag (Base + Middle + Upper)' : `${tagCards.length}-Piece Set`) : 'Single Tag (1 Pc)') : 'Standard Unit'}
                    </span>
                  </div>

                  <div className="flex justify-between items-start gap-2">
                    <span className="text-slate-500 text-[11px]">Volume:</span>
                    <span className="font-semibold font-mono text-slate-900 text-right">{Number(qty || 0).toLocaleString()} pcs</span>
                  </div>
                  <div className="flex justify-between items-start gap-2">
                    <span className="text-slate-500 text-[11px]">Unit Rate:</span>
                    <span className="font-semibold font-mono text-slate-900 text-right">{formatCurrency(Number(rate || 0))}/pc</span>
                  </div>
                  
                  {selectedType !== 'Tag Kit' && (
                    <div className="flex justify-between items-start gap-2">
                      <span className="text-slate-500 text-[11px]">Handwork Attachments:</span>
                      <span className="text-[11px] text-slate-600 text-right">
                        Dori: {doriOption === 'custom' ? 'Custom' : doriOption === 'none' ? 'None' : 'Regular'} | Plastic: {plasticOption === 'custom' ? 'Custom' : plasticOption === 'none' ? 'None' : 'Regular'}
                      </span>
                    </div>
                  )}
                  <div className="pt-3 border-t border-slate-100 flex justify-between items-baseline">
                    <span className="font-bold text-slate-900 text-xs uppercase tracking-wider">Estimated Total:</span>
                    <span className="text-xl font-bold font-mono text-slate-900">
                      {formatCurrency(grandTotal)}
                    </span>
                  </div>
                </div>
                {/* Primary Booking Action */}
                <button
                  type="button"
                  onClick={handleSubmitFinalOrder}
                  disabled={isSubmitting}
                  className="w-full bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed text-white py-3.5 rounded-xl text-xs font-bold transition-all shadow-md flex items-center justify-center space-x-2 cursor-pointer"
                >
                  {isSubmitting ? (
                    <span>Booking Manufacturing Order...</span>
                  ) : (
                    <>
                      <span>Confirm &amp; Book Order</span>
                      <span className="font-bold">&rarr;</span>
                    </>
                  )}
                </button>

              </div>
            </div>
          </div>
        </div>
      )}
      {/* MODULE 2: ORDER REGISTER */}
      {activeTab === 'order_register' && (
        <div className="space-y-4 animate-fade-in">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs text-slate-800">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center pb-4 border-b border-slate-100 gap-3">
              <div>
                <h3 className="font-extrabold text-slate-900 text-base">Customer Order Register</h3>
                <p className="text-xs text-slate-500">Complete registry of manufacturing orders. Orders can be edited until approved by admin.</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {/* Filter option for order status */}
                <div className="flex items-center space-x-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
                  <span className="text-xs text-slate-500 font-medium whitespace-nowrap">Status:</span>
                  <select
                    value={orderStatusFilter}
                    onChange={(e) => setOrderStatusFilter(e.target.value)}
                    className="bg-transparent text-xs text-slate-800 font-semibold outline-none cursor-pointer pr-1"
                  >
                    <option value="all" className="bg-white text-slate-800">All Statuses ({customerOrders.length})</option>
                    <option value="pending" className="bg-white text-slate-800">Pending Approval ({customerOrders.filter(o => o.status === 'pending' || o.status === 'placed').length})</option>
                    <option value="approved" className="bg-white text-slate-800">Approved ({customerOrders.filter(o => o.status === 'approved' || o.status === 'confirmed').length})</option>
                    <option value="in_production" className="bg-white text-slate-800">In Production ({customerOrders.filter(o => o.status === 'in_production').length})</option>
                    <option value="ready_dispatch" className="bg-white text-slate-800">Ready / QC ({customerOrders.filter(o => o.status === 'ready_dispatch').length})</option>
                    <option value="shipped" className="bg-white text-slate-800">Dispatched ({customerOrders.filter(o => o.status === 'shipped').length})</option>
                    <option value="delivered" className="bg-white text-slate-800">Delivered ({customerOrders.filter(o => o.status === 'delivered').length})</option>
                    <option value="rejected" className="bg-white text-slate-800">Rejected ({customerOrders.filter(o => o.status === 'rejected').length})</option>
                  </select>
                </div>
                {(orderStatusFilter !== 'all' || searchBrandSpecs || searchDoriPlastic || searchQty || searchRate) && (
                  <button
                    onClick={() => {
                      setOrderStatusFilter('all');
                      setSearchBrandSpecs('');
                      setSearchDoriPlastic('');
                      setSearchQty('');
                      setSearchRate('');
                    }}
                    className="text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-xl border border-slate-200 transition-colors font-medium flex items-center space-x-1"
                    title="Reset all search and status filters"
                  >
                    <span>Clear Filters</span>
                  </button>
                )}
                <span className="text-xs text-slate-700 font-mono bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-xl font-medium">
                  {filteredCustomerOrders.length} of {customerOrders.length} Order(s)
                </span>
              </div>
            </div>
            <div className="overflow-x-auto mt-4 rounded-xl border border-slate-200 bg-white">
              <table className="w-full table-fixed min-w-[1100px] text-left text-xs text-slate-700">
                <colgroup>
                  <col style={{ width: '130px' }} />
                  <col style={{ width: '84px' }} />
                  <col style={{ width: 'auto' }} />
                  <col style={{ width: '150px' }} />
                  <col style={{ width: '95px' }} />
                  <col style={{ width: '100px' }} />
                  <col style={{ width: '110px' }} />
                  <col style={{ width: '160px' }} />
                </colgroup>
                <thead className="text-[11px] uppercase tracking-wider text-slate-500 bg-slate-50 border-y border-slate-200 rounded-xl font-bold">
                  <tr>
                    <th style={{ width: '130px' }} className="py-3 px-4 font-semibold">Order ID</th>
                    <th style={{ width: '84px' }} className="py-3 px-4 text-center font-semibold">Artwork</th>
                    <th className="py-3 px-4 font-semibold">Brand &amp; Item Specs</th>
                    <th style={{ width: '150px' }} className="py-3 px-4 font-semibold">Dori &amp; Plastic</th>
                    <th style={{ width: '95px' }} className="py-3 px-4 text-right font-semibold">Qty</th>
                    <th style={{ width: '100px' }} className="py-3 px-4 text-right font-semibold">Rate</th>
                    <th style={{ width: '110px' }} className="py-3 px-4 text-right font-semibold">Amt</th>
                    <th style={{ width: '160px' }} className="py-3 px-4 text-center font-semibold">Status</th>
                  </tr>
                  {/* Individual search bar below brand and item spec | dori plastic | qty | rate */}
                  <tr className="bg-slate-50/70 border-b border-slate-200">
                    <th className="py-2.5 px-4 font-normal"></th>
                    <th className="py-2.5 px-4 font-normal"></th>
                    {/* Search: Brand & Item Specs */}
                    <th className="py-2.5 px-4 font-normal">
                      <div className="relative">
                        <input
                          type="text"
                          value={searchBrandSpecs}
                          onChange={(e) => setSearchBrandSpecs(e.target.value)}
                          placeholder="Search specs..."
                          className="w-full bg-white border border-slate-300 focus:border-slate-400 rounded-lg px-2.5 py-1 text-xs text-slate-800 placeholder-slate-400 outline-none transition-colors normal-case font-normal"
                        />
                        {searchBrandSpecs && (
                          <button
                            onClick={() => setSearchBrandSpecs('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                            title="Clear"
                          >
                            &times;
                          </button>
                        )}
                      </div>
                    </th>
                    {/* Search: Dori Plastic */}
                    <th className="py-2.5 px-4 font-normal">
                      <div className="relative">
                        <input
                          type="text"
                          value={searchDoriPlastic}
                          onChange={(e) => setSearchDoriPlastic(e.target.value)}
                          placeholder="Search dori / plastic..."
                          className="w-full bg-white border border-slate-300 focus:border-slate-400 rounded-lg px-2.5 py-1 text-xs text-slate-800 placeholder-slate-400 outline-none transition-colors normal-case font-normal"
                        />
                        {searchDoriPlastic && (
                          <button
                            onClick={() => setSearchDoriPlastic('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                            title="Clear"
                          >
                            &times;
                          </button>
                        )}
                      </div>
                    </th>
                    {/* Search: Qty */}
                    <th className="py-2.5 px-4 font-normal">
                      <div className="relative">
                        <input
                          type="text"
                          value={searchQty}
                          onChange={(e) => setSearchQty(e.target.value)}
                          placeholder="Filter qty..."
                          className="w-full bg-white border border-slate-300 focus:border-slate-400 rounded-lg px-2.5 py-1 text-xs text-slate-800 placeholder-slate-400 outline-none transition-colors normal-case font-normal"
                        />
                        {searchQty && (
                          <button
                            onClick={() => setSearchQty('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                            title="Clear"
                          >
                            &times;
                          </button>
                        )}
                      </div>
                    </th>
                    {/* Search: Rate */}
                    <th className="py-2.5 px-4 font-normal">
                      <div className="relative">
                        <input
                          type="text"
                          value={searchRate}
                          onChange={(e) => setSearchRate(e.target.value)}
                          placeholder="Filter rate..."
                          className="w-full bg-white border border-slate-300 focus:border-slate-400 rounded-lg px-2.5 py-1 text-xs text-slate-800 placeholder-slate-400 outline-none transition-colors normal-case font-normal"
                        />
                        {searchRate && (
                          <button
                            onClick={() => setSearchRate('')}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                            title="Clear"
                          >
                            &times;
                          </button>
                        )}
                      </div>
                    </th>
                    <th className="py-2.5 px-4 font-normal"></th>
                    <th className="py-2.5 px-4 text-center font-normal">
                      {(searchBrandSpecs || searchDoriPlastic || searchQty || searchRate) && (
                        <button
                          onClick={() => {
                            setSearchBrandSpecs('');
                            setSearchDoriPlastic('');
                            setSearchQty('');
                            setSearchRate('');
                          }}
                          className="text-[11px] text-slate-700 hover:text-slate-900 font-semibold underline"
                          title="Reset search fields"
                        >
                          Clear
                        </button>
                      )}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCustomerOrders.map(order => {
                    const firstItem = order.items[0] || {};
                    const isApproved = order.status === 'approved' || 
                                       order.status === 'confirmed' || 
                                       order.status === 'in_production' || 
                                       order.status === 'ready_dispatch' || 
                                       order.status === 'shipped' || 
                                       order.status === 'delivered';
                    const isCustIdentity = (val) => {
                      if (!val || typeof val !== 'string') return true;
                      const v = val.trim().toLowerCase();
                      return (
                        v === (order.customerCompany || '').trim().toLowerCase() ||
                        v === (order.customerName || '').trim().toLowerCase() ||
                        v === (customer?.company || '').trim().toLowerCase() ||
                        v === (customer?.name || '').trim().toLowerCase()
                      );
                    };
                    const distinctBrand = firstItem.brandName && !isCustIdentity(firstItem.brandName) ? firstItem.brandName.trim() : null;
                    return (
                      <tr key={order.id} className="hover:bg-slate-50/70 transition-colors">
                        {/* 1. ORDER ID (CUSTOMER-FACING NUMBER) */}
                        <td className="py-4 px-4 align-top">
                          <div className="font-mono font-bold text-slate-900 text-sm" title={`Order ${order.customerOrderId || (window.uBMS.getCustomerFacingOrderId ? window.uBMS.getCustomerFacingOrderId(order.id) : order.id)}`}>
                            {order.customerOrderId || (order.id.includes('-') ? order.id.split('-').pop() : order.id)}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">{formatDate(order.createdAt)}</div>
                        </td>
                        {/* 2. ARTWORK (LARGER SIZE WITH CLICK TO ENLARGE) */}
                        <td className="py-4 px-4 align-top">
                          {firstItem.image ? (
                            <div 
                              onClick={() => setPreviewArtworkUrl(firstItem.image)}
                              className="relative group cursor-pointer inline-block"
                              title="Click to view large artwork"
                            >
                              <img 
                                src={firstItem.image} 
                                alt="Artwork" 
                                className="w-16 h-16 object-cover rounded-xl border border-slate-200 shadow-xs group-hover:border-slate-400 transition-all bg-slate-50" 
                              />
                              <div className="absolute inset-0 bg-slate-900/40 rounded-xl opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-xs font-medium transition-opacity">
                                Zoom
                              </div>
                            </div>
                          ) : (
                            <div className="w-16 h-16 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-xs text-slate-400">
                              No Art
                            </div>
                          )}
                        </td>
                        {/* 3. BRAND AND ITEM SPECS */}
                        <td className="py-4 px-4 align-top">
                          <div className="flex items-center space-x-2">
                            <span className="font-mono font-semibold text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                              {firstItem.itemCode || firstItem.name || 'ITEM'}
                            </span>
                            {distinctBrand && (
                              <span className="font-bold text-slate-900 text-sm">
                                {distinctBrand}
                              </span>
                            )}
                          </div>
                          <div className="mt-1.5 flex flex-wrap gap-1.5 items-center">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-200 font-medium text-[11px]">
                              {firstItem.type || 'Tag'}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-slate-50 text-slate-700 border border-slate-200 text-[11px] font-medium">
                              {firstItem.material || 'Standard'}
                            </span>
                          </div>
                          {firstItem.isMultiCard && firstItem.cards && firstItem.cards.length > 0 && (
                            <div className="mt-2 bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1">
                              <span className="text-[10px] font-semibold text-slate-800 bg-white border border-slate-200 px-1.5 py-0.5 rounded inline-block">
                                {firstItem.cards.length}-Card Set
                              </span>
                              <div className="text-[11px] text-slate-600 space-y-0.5">
                                {firstItem.cards.map((c, ci) => (
                                  <div key={ci} className="flex items-center space-x-1">
                                    <span className="text-slate-900 font-medium">&bull; {c.title}:</span>
                                    <span className="text-slate-700">{c.catalogCode || c.name} ({c.gsm} GSM)</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                          {order.status === 'rejected' && (
                            <div className="mt-2 bg-rose-50 border border-rose-200 rounded-xl p-2.5 text-rose-800 text-xs">
                              <span className="font-bold text-rose-700">Rejection Reason:</span> {order.rejectionReason || 'Please place a fresh order with revised specifications.'}
                            </div>
                          )}
                          {order.items.length > 1 && (
                            <span className="inline-block mt-1 text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded-md border border-slate-200 font-medium">
                              + {order.items.length - 1} more item(s)
                            </span>
                          )}
                        </td>
                        {/* 4. DORI PLASTIC */}
                        <td className="py-4 px-4 align-top text-xs space-y-1">
                          <div className="bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700">
                            Dori: <strong>{firstItem.dori || 'Reg.'}</strong>
                          </div>
                          <div className="bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700">
                            Plastic: <strong>{firstItem.plastic || 'Reg.'}</strong>
                          </div>
                        </td>
                        {/* 5. QTY */}
                        <td className="py-4 px-4 align-top">
                          <div className="font-mono font-bold text-slate-900 text-sm">
                            {Number(firstItem.quantity || 0).toLocaleString()}
                          </div>
                          <span className="text-[11px] text-slate-400">pcs</span>
                        </td>
                        {/* 6. RATE */}
                        <td className="py-4 px-4 align-top font-mono font-medium text-slate-700 text-sm whitespace-nowrap">
                          {formatCurrency(firstItem.unitPrice || 0)}
                        </td>
                        {/* 7. AMT */}
                        <td className="py-4 px-4 align-top text-right">
                          <span className="font-bold text-slate-900 text-base font-mono whitespace-nowrap">
                            {formatCurrency(order.total)}
                          </span>
                        </td>
                        {/* 8. STATUS & ACTIONS */}
                        <td className="py-4 px-4 align-top text-center">
                          <div className="flex flex-col items-center justify-center gap-1.5">
                            <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-semibold uppercase inline-flex items-center justify-center space-x-1 whitespace-nowrap ${
                              order.status === 'approved' || order.status === 'confirmed' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                              order.status === 'rejected' ? 'bg-rose-50 text-rose-700 border border-rose-200' :
                              order.status === 'in_production' ? 'bg-slate-100 text-slate-700 border border-slate-200' :
                              order.status === 'ready_dispatch' ? 'bg-purple-50 text-purple-700 border border-purple-200' :
                              order.status === 'shipped' ? 'bg-indigo-50 text-indigo-700 border border-indigo-200' :
                              order.status === 'delivered' ? 'bg-emerald-50 text-emerald-800 border border-emerald-300' :
                              'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}>
                              <span>
                                {order.status === 'pending' || order.status === 'placed' ? 'Pending' :
                                 order.status === 'approved' || order.status === 'confirmed' ? 'Approved' :
                                 order.status === 'rejected' ? 'Rejected' :
                                 (order.status || 'Pending').replace(/_/g, ' ')}
                              </span>
                            </span>
                            {window.uBMS.OrderTracker && !['pending', 'placed', 'rejected', 'cancelled'].includes(order.status) && (
                              <window.uBMS.OrderTracker order={order} compact />
                            )}
                            {!isApproved && (
                              <button
                                onClick={() => handleOpenEditModal(order)}
                                className="w-full bg-slate-900 hover:bg-slate-800 text-white px-2.5 py-1 rounded-xl text-xs font-medium transition-colors shadow-xs flex items-center justify-center space-x-1"
                                title="Edit order specifications"
                              >
                                <span>Edit</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredCustomerOrders.length === 0 && (
                    <tr>
                      <td colSpan="8" className="py-12 text-center text-slate-400">
                        <div className="font-medium text-slate-700">No orders match your filter criteria</div>
                        <p className="text-xs text-slate-400 mt-1">Try clearing or adjusting the search bars or status filter.</p>
                        <button
                          onClick={() => {
                            setOrderStatusFilter('all');
                            setSearchBrandSpecs('');
                            setSearchDoriPlastic('');
                            setSearchQty('');
                            setSearchRate('');
                          }}
                          className="mt-3 inline-block px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium rounded-xl border border-slate-200"
                        >
                          Clear all filters
                        </button>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      {/* MODULE 3A: CUSTOMER INVOICE LIST */}
      {activeTab === 'invoice_list' && (
        <div className="space-y-5 animate-fade-in pb-12">
          {/* Header */}
          <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs text-slate-800 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="font-extrabold text-slate-900 text-base">Commercial Invoice List</h3>
                <span className="text-xs bg-slate-100 text-slate-800 font-mono font-bold px-2 py-0.5 rounded-md border border-slate-200">
                  {customerInvoices.length} Invoices
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Summary of all commercial bills issued for manufactured orders.
              </p>
            </div>

            <div className="flex items-center space-x-2">
              <span className="text-xs font-mono font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-xl">
                Billed To: {customer.company}
              </span>
            </div>
          </div>

          {/* KPI Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
              <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider block">Total Billed</span>
              <span className="text-lg font-black text-slate-900 font-mono mt-0.5 block">
                {formatCurrency(customerInvoices.reduce((acc, i) => acc + (Number(i.total) || 0), 0))}
              </span>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
              <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider block">Total Paid</span>
              <span className="text-lg font-black text-emerald-600 font-mono mt-0.5 block">
                {formatCurrency(customerInvoices.reduce((acc, i) => acc + (Number(i.paidAmount) || 0), 0))}
              </span>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
              <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider block">Balance Outstanding</span>
              <span className="text-lg font-black text-amber-700 font-mono mt-0.5 block">
                {formatCurrency(customerInvoices.reduce((acc, i) => acc + (Number(i.balanceDue) || 0), 0))}
              </span>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs">
              <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider block">Unsettled Bills</span>
              <span className="text-lg font-black text-rose-600 font-mono mt-0.5 block">
                {customerInvoices.filter(i => i.status !== 'paid' && Number(i.balanceDue) > 0).length}
              </span>
            </div>
          </div>

          {/* Search & Status Filters */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[240px]">
                <input
                  type="text"
                  value={custInvListSearch}
                  onChange={(e) => setCustInvListSearch(e.target.value)}
                  placeholder="Search Invoice # or Order Ref..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none"
                />
                {custInvListSearch && (
                  <button
                    onClick={() => setCustInvListSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs font-bold"
                  >
                    &times;
                  </button>
                )}
              </div>

              <div className="flex items-center space-x-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
                {[
                  { key: 'all', label: `All (${customerInvoices.length})` },
                  { key: 'paid', label: `Paid (${customerInvoices.filter(i => i.status === 'paid').length})` },
                  { key: 'unpaid', label: `Unpaid (${customerInvoices.filter(i => i.status === 'unpaid').length})` },
                  { key: 'partial', label: `Partial (${customerInvoices.filter(i => i.paidAmount > 0 && i.balanceDue > 0).length})` }
                ].map(tab => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setCustInvListStatusFilter(tab.key)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      custInvListStatusFilter === tab.key
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {(custInvListSearch || custInvListStatusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setCustInvListSearch('');
                    setCustInvListStatusFilter('all');
                  }}
                  className="text-xs text-slate-600 hover:text-slate-900 underline font-semibold px-2 py-1 cursor-pointer"
                >
                  Clear Filters
                </button>
              )}
            </div>

            <span className="text-xs font-mono font-medium text-slate-600 bg-slate-50 border border-slate-200 px-3 py-1 rounded-lg">
              Showing {filteredCustomerInvoiceList.length} of {customerInvoices.length} Invoice(s)
            </span>
          </div>

          {/* Table */}
          <div className="bg-white border border-slate-200 rounded-3xl shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="text-[11px] uppercase tracking-wider text-slate-600 bg-slate-50 border-y border-slate-200 font-bold">
                  <tr>
                    <th className="py-3 px-4 font-bold">Invoice No</th>
                    <th className="py-3 px-4 font-bold">Order Ref</th>
                    <th className="py-3 px-4 font-bold">Issue Date</th>
                    <th className="py-3 px-4 font-bold">Due Date</th>
                    <th className="py-3 px-4 font-bold">Total Amount</th>
                    <th className="py-3 px-4 font-bold">Paid</th>
                    <th className="py-3 px-4 font-bold">Balance Due</th>
                    <th className="py-3 px-4 font-bold text-center">Status</th>
                    <th className="py-3 px-4 text-right font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredCustomerInvoiceList.length === 0 ? (
                    <tr>
                      <td colSpan="9" className="py-12 text-center text-slate-400 text-xs">
                        {customerInvoices.length === 0 ? 'No billing invoices issued yet.' : 'No invoices match your filter criteria.'}
                      </td>
                    </tr>
                  ) : (
                    filteredCustomerInvoiceList.map(inv => {
                      const linked = orders.find(o => o.id === inv.orderId);
                      const isOverdue = inv.dueDate && new Date(inv.dueDate) < new Date() && inv.status !== 'paid' && inv.balanceDue > 0;

                      return (
                        <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3.5 px-4 font-mono font-bold text-slate-900">{inv.id}</td>
                          <td className="py-3.5 px-4 font-mono font-semibold text-slate-700">
                            <div>{linked?.customerOrderId || (inv.orderId && inv.orderId.includes('-') ? inv.orderId.split('-').pop() : inv.orderId)}</div>
                            <span className="text-[10px] text-slate-400 font-mono">Order Ref: {window.uBMS.getCustomerFacingOrderId ? window.uBMS.getCustomerFacingOrderId(inv.orderId || linked?.customerOrderId) : (linked?.customerOrderId || inv.orderId)}</span>
                          </td>
                          <td className="py-3.5 px-4 text-slate-600">{formatDate(inv.issueDate)}</td>
                          <td className="py-3.5 px-4 text-slate-600">
                            <div>{formatDate(inv.dueDate)}</div>
                            {isOverdue && (
                              <span className="text-[9px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.2 rounded-full inline-block mt-0.5">
                                Overdue
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 font-bold text-slate-900 font-mono">{formatCurrency(inv.total)}</td>
                          <td className="py-3.5 px-4 text-emerald-600 font-bold font-mono">{formatCurrency(inv.paidAmount || 0)}</td>
                          <td className="py-3.5 px-4 font-extrabold font-mono">
                            <span className={inv.balanceDue > 0 ? 'text-amber-700' : 'text-slate-400'}>
                              {formatCurrency(inv.balanceDue || 0)}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold uppercase inline-block ${
                              inv.status === 'paid' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                              (inv.paidAmount > 0 && inv.balanceDue > 0) ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                              'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}>
                              {inv.status === 'paid' ? 'PAID' : (inv.paidAmount > 0 ? 'PARTIAL' : 'UNPAID')}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              onClick={() => {
                                const linkedOrder = orders.find(o => o.id === inv.orderId) || { ...inv, priority: 'standard' };
                                onOpenInvoice(inv);
                              }}
                              className="bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-1.5 rounded-xl text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                            >
                              Print / PDF
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODULE 3B: CUSTOMER INVOICE REGISTER (DETAILED WITH PER-COLUMN SEARCH) */}
      {activeTab === 'invoice_register' && (
        <div className="space-y-4 animate-fade-in pb-12">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs text-slate-800 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="font-extrabold text-slate-900 text-base">Customer Invoice Register</h3>
                <span className="text-xs bg-slate-100 text-slate-800 font-mono font-bold px-2 py-0.5 rounded-md border border-slate-200">
                  Item Specs &amp; Tax Breakdown
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">Comprehensive item-level sales register with artwork inspection and specs breakdown.</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center space-x-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
                <span className="text-xs text-slate-500 font-medium whitespace-nowrap">Status:</span>
                <select
                  value={custInvRegStatusFilter}
                  onChange={(e) => setCustInvRegStatusFilter(e.target.value)}
                  className="bg-transparent text-xs text-slate-800 font-semibold outline-none cursor-pointer"
                >
                  <option value="all">All ({customerInvoices.length})</option>
                  <option value="paid">Paid</option>
                  <option value="partial">Partial</option>
                  <option value="unpaid">Unpaid</option>
                </select>
              </div>

              {(custInvRegStatusFilter !== 'all' || custInvRegSearchId || custInvRegSearchSpecs || custInvRegSearchDoriPlastic || custInvRegSearchQty || custInvRegSearchRate) && (
                <button
                  onClick={() => {
                    setCustInvRegStatusFilter('all');
                    setCustInvRegSearchId('');
                    setCustInvRegSearchSpecs('');
                    setCustInvRegSearchDoriPlastic('');
                    setCustInvRegSearchQty('');
                    setCustInvRegSearchRate('');
                  }}
                  className="text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-xl border border-slate-200 font-medium transition-colors cursor-pointer"
                >
                  Clear Filters
                </button>
              )}

              <span className="text-xs text-slate-700 font-mono bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-xl font-medium">
                {filteredCustInvoiceRegister.length} of {flattenedCustInvoiceItems.length} Item(s)
              </span>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
            <table className="w-full table-fixed min-w-[1100px] text-left text-xs text-slate-700">
              <colgroup>
                <col style={{ width: '130px' }} />
                <col style={{ width: '80px' }} />
                <col style={{ width: 'auto' }} />
                <col style={{ width: '150px' }} />
                <col style={{ width: '90px' }} />
                <col style={{ width: '100px' }} />
                <col style={{ width: '110px' }} />
                <col style={{ width: '120px' }} />
                <col style={{ width: '110px' }} />
              </colgroup>
              <thead className="text-[11px] uppercase tracking-wider text-slate-500 bg-slate-50 border-b border-slate-200 font-bold">
                <tr>
                  <th className="py-3 px-3 font-semibold">Invoice &amp; Order</th>
                  <th className="py-3 px-3 text-center font-semibold">Artwork</th>
                  <th className="py-3 px-4 font-semibold">Brand &amp; Item Specs</th>
                  <th className="py-3 px-3 font-semibold">Dori &amp; Plastic</th>
                  <th className="py-3 px-3 text-right font-semibold">Qty</th>
                  <th className="py-3 px-3 text-right font-semibold">Rate</th>
                  <th className="py-3 px-3 text-right font-semibold">Total</th>
                  <th className="py-3 px-3 text-center font-semibold">Status</th>
                  <th className="py-3 px-4 text-right font-semibold">Action</th>
                </tr>
                {/* Search Row */}
                <tr className="bg-slate-50/70 border-b border-slate-200">
                  <th className="py-2 px-3 font-normal">
                    <input
                      type="text"
                      value={custInvRegSearchId}
                      onChange={(e) => setCustInvRegSearchId(e.target.value)}
                      placeholder="Search ID..."
                      className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs text-slate-800 placeholder-slate-400 outline-none font-mono"
                    />
                  </th>
                  <th className="py-2 px-3 font-normal"></th>
                  <th className="py-2 px-4 font-normal">
                    <input
                      type="text"
                      value={custInvRegSearchSpecs}
                      onChange={(e) => setCustInvRegSearchSpecs(e.target.value)}
                      placeholder="Search specs, brand..."
                      className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs text-slate-800 placeholder-slate-400 outline-none"
                    />
                  </th>
                  <th className="py-2 px-3 font-normal">
                    <input
                      type="text"
                      value={custInvRegSearchDoriPlastic}
                      onChange={(e) => setCustInvRegSearchDoriPlastic(e.target.value)}
                      placeholder="Search trims..."
                      className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs text-slate-800 placeholder-slate-400 outline-none"
                    />
                  </th>
                  <th className="py-2 px-3 font-normal">
                    <input
                      type="text"
                      value={custInvRegSearchQty}
                      onChange={(e) => setCustInvRegSearchQty(e.target.value)}
                      placeholder="Qty..."
                      className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs text-slate-800 placeholder-slate-400 outline-none text-right font-mono"
                    />
                  </th>
                  <th className="py-2 px-3 font-normal">
                    <input
                      type="text"
                      value={custInvRegSearchRate}
                      onChange={(e) => setCustInvRegSearchRate(e.target.value)}
                      placeholder="Rate..."
                      className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs text-slate-800 placeholder-slate-400 outline-none text-right font-mono"
                    />
                  </th>
                  <th className="py-2 px-3 font-normal"></th>
                  <th className="py-2 px-3 font-normal"></th>
                  <th className="py-2 px-4 text-right font-normal">
                    {(custInvRegStatusFilter !== 'all' || custInvRegSearchId || custInvRegSearchSpecs || custInvRegSearchDoriPlastic || custInvRegSearchQty || custInvRegSearchRate) && (
                      <button
                        onClick={() => {
                          setCustInvRegStatusFilter('all');
                          setCustInvRegSearchId('');
                          setCustInvRegSearchSpecs('');
                          setCustInvRegSearchDoriPlastic('');
                          setCustInvRegSearchQty('');
                          setCustInvRegSearchRate('');
                        }}
                        className="text-[11px] text-slate-700 hover:text-slate-900 font-semibold underline cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredCustInvoiceRegister.length === 0 ? (
                  <tr>
                    <td colSpan="9" className="py-12 text-center text-slate-400 text-xs">
                      {customerInvoices.length === 0 ? 'No billing invoices issued yet.' : 'No invoices match your filter criteria.'}
                    </td>
                  </tr>
                ) : (
                  filteredCustInvoiceRegister.map(({ rowKey, invoice: inv, item, linkedOrder }) => {
                    const artworkImg = item.image || linkedOrder?.items?.[0]?.image;

                    return (
                      <tr key={rowKey} className="hover:bg-slate-50 transition-colors">
                        <td className="py-4 px-3 align-top font-mono">
                          <div className="font-bold text-slate-900 text-xs">{inv.id}</div>
                          <div className="text-[10px] text-slate-500 mt-0.5">{window.uBMS.getCustomerFacingOrderId ? window.uBMS.getCustomerFacingOrderId(inv.orderId || linkedOrder?.customerOrderId) : (linkedOrder?.customerOrderId || inv.orderId)}</div>
                          {linkedOrder?.customerOrderId && (
                            <span className="text-[9px] font-mono font-bold text-brand-700 bg-brand-50 border border-brand-200 px-1 rounded inline-block mt-1">
                              {linkedOrder.customerOrderId}
                            </span>
                          )}
                        </td>
                        <td className="py-4 px-3 align-top text-center">
                          {artworkImg ? (
                            <div
                              onClick={() => setPreviewArtworkUrl(artworkImg)}
                              className="relative group cursor-pointer inline-block"
                              title="Click to zoom artwork"
                            >
                              <img
                                src={artworkImg}
                                alt="Artwork"
                                className="w-14 h-14 object-contain rounded-xl border border-slate-200 bg-white shadow-2xs group-hover:scale-105 transition-all"
                              />
                            </div>
                          ) : (
                            <div className="w-14 h-14 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-[10px] font-bold text-slate-400 mx-auto">
                              TAG
                            </div>
                          )}
                        </td>
                        <td className="py-4 px-4 align-top">
                          <div className="flex items-center space-x-2">
                            <span className="font-mono font-bold text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-900 border border-slate-200">
                              {item.itemCode || item.name || 'ITEM'}
                            </span>
                            <span className="font-bold text-slate-900 text-sm">
                              {item.brandName || customer.company}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1 items-center">
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-medium">
                              {item.type || 'Tag'}
                            </span>
                            {item.material && (
                              <span className="px-2 py-0.5 rounded-md bg-slate-50 text-slate-600 border border-slate-200 text-[11px]">
                                {item.material}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-4 px-3 align-top text-xs space-y-1">
                          {item.dori ? <div className="text-slate-700">Dori: <strong>{item.dori}</strong></div> : <span className="text-slate-400 text-[11px]">No Dori</span>}
                          {item.plastic && <div className="text-slate-700">Seal: <strong>{item.plastic}</strong></div>}
                        </td>
                        <td className="py-4 px-3 align-top text-right font-mono font-bold text-slate-900">
                          {Number(item.quantity || 0).toLocaleString()}
                          <span className="text-[10px] text-slate-400 block font-normal">pcs</span>
                        </td>
                        <td className="py-4 px-3 align-top text-right font-mono text-slate-700">
                          {formatCurrency(item.unitPrice || 0)}
                        </td>
                        <td className="py-4 px-3 align-top text-right font-mono font-bold text-slate-900">
                          {formatCurrency(item.total || Number(item.quantity || 0) * Number(item.unitPrice || 0))}
                        </td>
                        <td className="py-4 px-3 align-top text-center">
                          <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold uppercase inline-block ${
                            inv.status === 'paid' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                            (inv.paidAmount > 0 && inv.balanceDue > 0) ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                            'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}>
                            {inv.status === 'paid' ? 'PAID' : (inv.paidAmount > 0 ? 'PARTIAL' : 'UNPAID')}
                          </span>
                        </td>
                        <td className="py-4 px-4 align-top text-right">
                          <button
                            onClick={() => {
                              const linkedOrder = orders.find(o => o.id === inv.orderId) || { ...inv, priority: 'standard' };
                              onOpenInvoice(inv);
                            }}
                            className="bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded-xl text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                          >
                            Print
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}


      {/* MODULE 4: OUTSTANDING LEDGER */}
      {activeTab === 'outstanding_ledger' && (() => {
        const allItems = outstandingLedger.breakdownItems || [];
        const displayedItems = allItems.filter(it => {
          if (outstandingTypeFilter === 'unpaid') return it.itemKind === 'bill' && it.billType === 'unpaid';
          if (outstandingTypeFilter === 'partial') return it.itemKind === 'bill' && it.billType === 'partial';
          if (outstandingTypeFilter === 'payment_on_account') return it.itemKind === 'payment';
          return true;
        });

        return (
          <div className="space-y-6 animate-fade-in">
            {/* Aging & Outstanding KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Card 1: Net Outstanding */}
              <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 text-xs font-bold uppercase block tracking-wider">Net Outstanding</span>
                  {outstandingLedger.netOutstanding < 0 ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Credit Balance
                    </span>
                  ) : outstandingLedger.netOutstanding > 0 ? (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                      Payment Due
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                      Settled
                    </span>
                  )}
                </div>
                <div className={`text-2xl font-black mt-2 font-mono ${
                  outstandingLedger.netOutstanding < 0 
                    ? 'text-emerald-600' 
                    : outstandingLedger.netOutstanding > 0 
                      ? 'text-rose-600' 
                      : 'text-slate-900'
                }`}>
                  {outstandingLedger.netOutstanding < 0
                    ? `${formatCurrency(Math.abs(outstandingLedger.netOutstanding))} (Cr)`
                    : formatCurrency(outstandingLedger.netOutstanding)}
                </div>
                <div className="text-[11px] text-slate-500 mt-2 pt-2 border-t border-slate-100 font-medium flex items-center justify-between">
                  <span>Gross Bills: <strong className="text-slate-800 font-mono">{formatCurrency(outstandingLedger.totalBillsDue)}</strong></span>
                  <span>Advance: <strong className="text-emerald-700 font-mono">{formatCurrency(outstandingLedger.totalPaymentOnAccount)}</strong></span>
                </div>
              </div>

              {/* Card 2: Unpaid & Partial Bills */}
              <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 text-xs font-bold uppercase block tracking-wider">Unpaid Bills Due</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-mono">
                    {outstandingLedger.bills.length} Bill(s)
                  </span>
                </div>
                <div className="text-2xl font-black text-rose-600 mt-2 font-mono">
                  {formatCurrency(outstandingLedger.totalBillsDue)}
                </div>
                <div className="text-[11px] text-slate-500 mt-2 pt-2 border-t border-slate-100 font-medium">
                  <span className="font-semibold text-rose-600">{outstandingLedger.unpaidBills.length} Unpaid</span> &bull; <span className="font-semibold text-sky-700">{outstandingLedger.partialBills.length} Partial Paid</span>
                </div>
              </div>

              {/* Card 3: Payment on Account */}
              <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 text-xs font-bold uppercase block tracking-wider">Payment on Account</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Advance Credit
                  </span>
                </div>
                <div className="text-2xl font-black text-emerald-600 mt-2 font-mono">
                  {formatCurrency(outstandingLedger.totalPaymentOnAccount)}
                </div>
                <div className="text-[11px] text-slate-500 mt-2 pt-2 border-t border-slate-100 font-medium">
                  {outstandingLedger.paymentsOnAccount.length > 0 
                    ? `${outstandingLedger.paymentsOnAccount.length} unallocated receipt(s)` 
                    : 'No unallocated receipts'}
                </div>
              </div>

              {/* Card 4: Aging */}
              <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 text-xs font-bold uppercase block tracking-wider">0 - 30 Days Aging</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                    Current
                  </span>
                </div>
                <div className="text-2xl font-black text-slate-800 mt-2 font-mono">
                  {formatCurrency(outstandingLedger.aging0to30)}
                </div>
                <div className="text-[11px] text-slate-500 mt-2 pt-2 border-t border-slate-100 font-medium">
                  Overdue (31d+): <span className={`font-mono font-bold ${(outstandingLedger.aging31to60 + outstandingLedger.aging60Plus) > 0 ? 'text-rose-600' : 'text-slate-600'}`}>{formatCurrency(outstandingLedger.aging31to60 + outstandingLedger.aging60Plus)}</span>
                </div>
              </div>
            </div>

            {/* Breakdown Table Card */}
            <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs text-slate-800 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base">
                    Unpaid Dues &amp; Payment on Account Breakdown
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Statement of all unpaid bills, partially paid bills, and unallocated advance payments on account.
                  </p>
                </div>
                {/* Filter Pills */}
                <div className="flex flex-wrap items-center gap-1.5 bg-slate-100/80 p-1 rounded-2xl border border-slate-200/80 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setOutstandingTypeFilter('all')}
                    className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                      outstandingTypeFilter === 'all'
                        ? 'bg-slate-900 text-white shadow-xs font-bold'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                    }`}
                  >
                    All ({outstandingLedger.breakdownItems.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setOutstandingTypeFilter('unpaid')}
                    className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                      outstandingTypeFilter === 'unpaid'
                        ? 'bg-slate-900 text-white shadow-xs font-bold'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                    }`}
                  >
                    Unpaid Bills ({outstandingLedger.unpaidBills.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setOutstandingTypeFilter('partial')}
                    className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                      outstandingTypeFilter === 'partial'
                        ? 'bg-slate-900 text-white shadow-xs font-bold'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                    }`}
                  >
                    Partial Paid ({outstandingLedger.partialBills.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setOutstandingTypeFilter('payment_on_account')}
                    className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer ${
                      outstandingTypeFilter === 'payment_on_account'
                        ? 'bg-slate-900 text-white shadow-xs font-bold'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                    }`}
                  >
                    Payment on Account ({outstandingLedger.paymentsOnAccount.length})
                  </button>
                </div>
              </div>

              {/* Table */}
              <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="text-[11px] uppercase tracking-wider text-slate-600 bg-slate-50/90 border-b border-slate-200 font-bold">
                    <tr>
                      <th className="py-3 px-4">Doc / Ref No</th>
                      <th className="py-3 px-4">Type &amp; Status</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Due Date</th>
                      <th className="py-3 px-4 text-right">Total Amount</th>
                      <th className="py-3 px-4 text-right">Paid / Adjusted</th>
                      <th className="py-3 px-4 text-right">Balance Due / (Credit)</th>
                      <th className="py-3 px-4 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {displayedItems.length === 0 ? (
                      <tr>
                        <td colSpan="8" className="py-12 text-center text-slate-400">
                          <div className="font-bold text-slate-600 text-sm">No items found matching the selected filter</div>
                          <p className="text-xs text-slate-400 mt-1">Try selecting 'All' to view all dues and payments.</p>
                        </td>
                      </tr>
                    ) : (
                      displayedItems.map(item => {
                        const isBill = item.itemKind === 'bill';
                        return (
                          <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                            {/* Doc No */}
                            <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                              <div className="flex items-center space-x-1.5">
                                <span>{item.id}</span>
                              </div>
                              {item.orderId && item.orderId !== 'N/A' && (
                                <span className="text-[10px] text-slate-500 font-normal font-sans block">
                                  Ref: {item.orderId}
                                </span>
                              )}
                            </td>

                            {/* Type & Status */}
                            <td className="py-3.5 px-4">
                              {isBill ? (
                                item.billType === 'partial' ? (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                                    Partial Paid Bill
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                    Unpaid Bill
                                  </span>
                                )
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  Payment on Account
                                </span>
                              )}
                            </td>

                            {/* Date */}
                            <td className="py-3.5 px-4 text-slate-600 whitespace-nowrap">
                              {formatDate(item.date || item.issueDate)}
                            </td>

                            {/* Due Date */}
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              {isBill ? (
                                <div>
                                  <span className="text-slate-700">{formatDate(item.dueDate)}</span>
                                  {item.isOverdue ? (
                                    <span className="text-[9px] block text-rose-600 font-bold">
                                      {item.overdueDays}d overdue
                                    </span>
                                  ) : (
                                    <span className="text-[9px] block text-emerald-600 font-medium">
                                      Current
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-400 italic text-[11px]">— On Account</span>
                              )}
                            </td>

                            {/* Total Amount */}
                            <td className="py-3.5 px-4 text-right font-bold text-slate-900 font-mono">
                              {formatCurrency(item.total)}
                            </td>

                            {/* Paid / Adjusted */}
                            <td className="py-3.5 px-4 text-right font-mono text-slate-600">
                              {isBill ? (
                                item.paidAmount > 0 ? (
                                  <span className="text-emerald-700 font-semibold">{formatCurrency(item.paidAmount)}</span>
                                ) : (
                                  <span className="text-slate-400">₹0.00</span>
                                )
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>

                            {/* Balance Due / Effect */}
                            <td className="py-3.5 px-4 text-right font-mono font-bold text-sm">
                              {isBill ? (
                                <span className="text-rose-600">
                                  {formatCurrency(item.balanceDue)}
                                </span>
                              ) : (
                                <span className="text-emerald-600">
                                  -{formatCurrency(item.amount)}
                                  <span className="text-[10px] font-normal ml-1 text-emerald-700 font-sans">(Credit)</span>
                                </span>
                              )}
                            </td>

                            {/* Action */}
                            <td className="py-3.5 px-4 text-center">
                              {isBill ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenInvoice && onOpenInvoice(item.raw || item)}
                                  className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 transition-colors cursor-pointer"
                                >
                                  View Bill
                                </button>
                              ) : (
                                <span className="text-[11px] font-mono text-slate-600 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                                  {item.paymentMode || 'Receipt'}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>

                  {/* Summary Footer */}
                  <tfoot className="bg-slate-50 font-semibold border-t-2 border-slate-200 text-xs">
                    <tr>
                      <td colSpan="4" className="py-3.5 px-4 text-slate-700 font-bold">
                        Net Outstanding Settlement Summary
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-slate-900 font-bold">
                        {formatCurrency(outstandingLedger.totalBillsDue)}
                        <span className="block text-[9px] font-normal text-slate-500">Gross Bills Due</span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-emerald-700 font-bold">
                        {outstandingLedger.totalPaymentOnAccount > 0 ? `-${formatCurrency(outstandingLedger.totalPaymentOnAccount)}` : '₹0.00'}
                        <span className="block text-[9px] font-normal text-slate-500">On Account Credit</span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-black text-sm">
                        <span className={outstandingLedger.netOutstanding < 0 ? 'text-emerald-700' : outstandingLedger.netOutstanding > 0 ? 'text-rose-600' : 'text-slate-800'}>
                          {outstandingLedger.netOutstanding < 0
                            ? `${formatCurrency(Math.abs(outstandingLedger.netOutstanding))} (Cr)`
                            : formatCurrency(outstandingLedger.netOutstanding)}
                        </span>
                        <span className="block text-[9px] font-normal text-slate-500">
                          {outstandingLedger.netOutstanding < 0 ? 'In Advance (Credit)' : 'Net Amount Payable'}
                        </span>
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        );
      })()}
      {/* MODULE 5: GENERAL LEDGER */}
      {activeTab === 'general_ledger' && (
        <div className="space-y-6 animate-fade-in">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs">
              <span className="text-slate-500 text-xs font-bold uppercase block">Total Debited (Invoices)</span>
              <div className="text-xl font-black text-slate-900 mt-1">{formatCurrency(generalLedger.totalDebited)}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs">
              <span className="text-slate-500 text-xs font-bold uppercase block">Total Credited (Payments)</span>
              <div className="text-xl font-black text-emerald-600 mt-1">{formatCurrency(generalLedger.totalCredited)}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs">
              <span className="text-slate-500 text-xs font-bold uppercase block">Closing Ledger Balance</span>
              <div className="text-xl font-black text-amber-700 mt-1">{formatCurrency(generalLedger.closingBalance)}</div>
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs text-slate-800">
            <h3 className="font-extrabold text-slate-900 text-base mb-1">Statement of Account (General Ledger)</h3>
            <table className="w-full text-left text-xs text-slate-700 mt-3">
              <thead className="text-[11px] uppercase tracking-wider text-slate-600 bg-slate-50 border-y border-slate-200 rounded-xl">
                <tr>
                  <th className="py-3 px-4 font-bold">Date</th>
                  <th className="py-3 px-4 font-bold">Particulars</th>
                  <th className="py-3 px-4 font-bold">Ref No</th>
                  <th className="py-3 px-4 text-right font-bold">Debit (&#8377;)</th>
                  <th className="py-3 px-4 text-right font-bold">Credit (&#8377;)</th>
                  <th className="py-3 px-4 text-right font-bold">Balance (&#8377;)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {generalLedger.journal.map((j, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 text-slate-500">{formatDate(j.date)}</td>
                    <td className="py-3 px-4 font-bold text-slate-900">{j.particulars}</td>
                    <td className="py-3 px-4 font-mono text-slate-700">{j.refNo}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-800">{j.debit > 0 ? formatCurrency(j.debit) : '-'}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-emerald-600">{j.credit > 0 ? formatCurrency(j.credit) : '-'}</td>
                    <td className="py-3 px-4 text-right font-mono font-black text-amber-700">{formatCurrency(j.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {/* MODULE 6: CHAT WITH ACCOUNT MANAGER */}
      {activeTab === 'chat' && (
        <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs text-slate-800 animate-fade-in max-w-4xl mx-auto flex flex-col h-[650px]">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center font-bold text-white shadow-xs">
                PS
              </div>
              <div>
                <h3 className="font-extrabold text-slate-900 text-sm">{customerThread.accountManager}</h3>
                <span className="text-[11px] text-emerald-600 flex items-center space-x-1 font-semibold">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>
                  <span>Assigned Account Manager &bull; Online</span>
                </span>
              </div>
            </div>
            <span className="text-xs text-slate-400 font-mono">Thread: {customer.id}</span>
          </div>
          <div className="flex-1 overflow-y-auto py-4 space-y-3 pr-2">
            {customerThread.messages.map(msg => (
              <div key={msg.id} className={`flex flex-col ${msg.isCustomer ? 'items-end' : 'items-start'}`}>
                <div className={`max-w-md p-3.5 rounded-2xl text-xs leading-relaxed ${
                  msg.isCustomer
                    ? 'bg-slate-900 text-white rounded-br-none shadow-xs'
                    : 'bg-slate-100 text-slate-800 border border-slate-200 rounded-bl-none shadow-xs'
                }`}>
                  <p>{msg.text}</p>
                </div>
                <span className="text-[10px] text-slate-400 mt-1 px-1">{msg.sender} &bull; {msg.timestamp}</span>
              </div>
            ))}
          </div>
          <form onSubmit={handleSendMessage} className="pt-3 border-t border-slate-100 flex gap-2">
            <input
              type="text"
              placeholder={`Message ${customerThread.accountManager}...`}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              className="flex-1 bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-slate-400 focus:ring-1 focus:ring-slate-400 focus:bg-white"
            />
            <button
              type="submit"
              className="bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs px-5 py-2.5 rounded-xl shadow-xs transition-colors"
            >
              Send &rarr;
            </button>
          </form>
        </div>
      )}
      {/* CUSTOMER EDIT ORDER MODAL */}
      {editingOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-4xl max-h-[92vh] overflow-y-auto shadow-2xl p-6 sm:p-8 space-y-5 text-slate-800">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-lg font-black text-slate-900 flex items-center space-x-2">
                  <span>Edit Manufacturing Order</span>
                  <span className="font-mono text-slate-600 text-sm ml-2">({editingOrder.customerOrderId || (window.uBMS.getCustomerFacingOrderId ? window.uBMS.getCustomerFacingOrderId(editingOrder.id) : editingOrder.id)})</span>
                </h3>
                <p className="text-xs text-slate-500">Order is awaiting admin approval. You can modify any specifications below.</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center text-sm font-bold cursor-pointer transition-colors"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleSaveOrderEdits} className="space-y-4">
              {/* SECTION 1: Brand & Category */}
              <div className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Brand / Client Label <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Cotton Craft"
                      value={editBrandName}
                      onChange={(e) => setEditBrandName(e.target.value)}
                      className="w-full bg-white border border-slate-300 focus:border-slate-400 focus:ring-1 focus:ring-slate-400 rounded-xl px-3 py-2 text-xs text-slate-800 outline-none"
                    />
                    {customerSavedBrands && customerSavedBrands.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {customerSavedBrands.slice(0, 3).map((b, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => setEditBrandName(b)}
                            className="text-[10px] bg-white border border-slate-200 hover:border-slate-400 text-slate-600 px-1.5 py-0.5 rounded cursor-pointer transition-colors"
                          >
                            {b}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Product Category <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={editSelectedType}
                      onChange={(e) => handleEditTypeChange(e.target.value)}
                      className="w-full bg-white border border-slate-300 focus:border-slate-400 focus:ring-1 focus:ring-slate-400 rounded-xl px-3 py-2 text-xs text-slate-800 outline-none"
                    >
                      {availableTypes.map(t => (
                        <option key={t.id} value={t.name}>{t.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Piece Composition / Format
                    </label>
                    {(editSelectedType === 'Tag' || editSelectedType === 'Tag Kit') ? (
                      <select
                        value={editIsMultiCard ? (editTagCards.length === 3 ? '3 PC' : '2 PC') : '1 PC'}
                        onChange={(e) => handleEditFormatChange(e.target.value)}
                        className="w-full bg-white border border-slate-300 focus:border-slate-400 focus:ring-1 focus:ring-slate-400 rounded-xl px-3 py-2 text-xs text-slate-800 outline-none"
                      >
                        <option value="1 PC">Single Tag (1 Pc)</option>
                        <option value="2 PC">2-Piece Tag (Base + Upper)</option>
                        <option value="3 PC">3-Piece Tag (Base + Middle + Upper)</option>
                      </select>
                    ) : (
                      <input
                        type="text"
                        readOnly
                        value={editSelectedType === 'PU Label' ? 'Single Unit Patch' : 'Standard Format'}
                        className="w-full bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-500 cursor-not-allowed"
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* SECTION 2: Material Architecture & Specifications */}
              <div className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-4 space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block">
                    Material Architecture &amp; Specifications
                  </label>
                </div>
                {(editSelectedType === 'Tag' || editSelectedType === 'Tag Kit') ? (
                  <div>
                    {!editIsMultiCard ? (
                      /* Single Card Tag */
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-xs font-bold text-slate-700 block mb-1">
                            Paper Catalog Board <span className="text-rose-500">*</span>
                          </label>
                          <PaperCatalogCombobox
                            selectedCatalogId={editSelectedCatalogId}
                            onSelectCatalog={(catId) => setEditSelectedCatalogId(catId)}
                            availableCatalogs={availableCatalogs}
                          />
                        </div>
                        <div>
                          <label className="text-xs font-bold text-slate-700 block mb-1">
                            Product Size
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. 50 x 90 mm or 55 x 110 mm"
                            value={editSingleCardDimension}
                            onChange={(e) => setEditSingleCardDimension(e.target.value)}
                            className="w-full bg-white border border-slate-300 focus:border-slate-400 focus:ring-1 focus:ring-slate-400 rounded-xl px-3 py-2.5 text-xs text-slate-800 outline-none"
                          />
                        </div>
                      </div>
                    ) : (
                      /* Multi-Piece Layer Configuration */
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-800">
                            Multi-Piece Layer Configuration ({editTagCards.length} Pieces)
                          </span>
                          {editTagCards.length < 3 && (
                            <button
                              type="button"
                              onClick={handleEditAddThirdCard}
                              className="text-xs font-bold text-slate-900 hover:text-slate-700 cursor-pointer flex items-center space-x-1"
                            >
                              <span>+ Add 3rd Piece</span>
                            </button>
                          )}
                        </div>
                        <div className="space-y-2.5">
                          {editTagCards.map((card, idx) => (
                            <div key={card.id || idx} className="bg-white border border-slate-200 rounded-xl p-3 space-y-2 shadow-2xs">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-slate-800">
                                  {window.uBMS.getTagPieceTitle(idx, editTagCards.length)}
                                </span>
                                {idx === 2 && (
                                  <button
                                    type="button"
                                    onClick={handleEditRemoveThirdCard}
                                    className="text-rose-600 hover:text-rose-700 text-xs font-semibold cursor-pointer"
                                  >
                                    &times; Remove
                                  </button>
                                )}
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label className="text-[10px] font-semibold text-slate-500 block mb-1">
                                    Paper Board Quality
                                  </label>
                                  <PaperCatalogCombobox
                                    selectedCatalogId={card.catalogId}
                                    onSelectCatalog={(newCatId) => handleEditUpdateCardCatalog(idx, newCatId)}
                                    availableCatalogs={availableCatalogs}
                                    placeholder="Select paper board..."
                                  />
                                </div>
                                <div>
                                  <label className="text-[10px] font-semibold text-slate-500 block mb-1">
                                    Product Size
                                  </label>
                                  <input
                                    type="text"
                                    placeholder={idx === 0 ? "e.g. 55 x 110 mm" : "e.g. 45 x 90 mm"}
                                    value={card.dimension}
                                    onChange={(e) => handleEditUpdateCardDimension(idx, e.target.value)}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:bg-white focus:border-slate-400 focus:ring-1 focus:ring-slate-400 outline-none"
                                  />
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : editSelectedType === 'PU Label' ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-bold text-slate-700 block mb-1.5">PU Leather Origin</label>
                        <div className="grid grid-cols-2 gap-2 bg-slate-200/60 p-1 rounded-xl">
                          <button
                            type="button"
                            onClick={() => setEditPuOrigin('Indian')}
                            className={`py-1.5 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                              editPuOrigin === 'Indian' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-700 hover:text-slate-900'
                            }`}
                          >
                            Indian PU
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditPuOrigin('Imported')}
                            className={`py-1.5 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                              editPuOrigin === 'Imported' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-700 hover:text-slate-900'
                            }`}
                          >
                            Imported PU
                          </button>
                        </div>
                      </div>
                      {editPuOrigin === 'Indian' ? (
                        <div>
                          <label className="text-xs font-bold text-slate-700 block mb-1.5">Thickness Gauge</label>
                          <select
                            value={editPuThickness}
                            onChange={(e) => setEditPuThickness(e.target.value)}
                            className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800 outline-none"
                          >
                            <option value="1.2">1.2 mm (Standard)</option>
                            <option value="1.8">1.8 mm (Medium Heavy)</option>
                            <option value="2.2">2.2 mm (Ultra Heavy Duty)</option>
                          </select>
                        </div>
                      ) : (
                        <div>
                          <label className="text-xs font-bold text-slate-700 block mb-1.5">Imported Grade</label>
                          <input
                            type="text"
                            readOnly
                            value="Premium Imported Synthetic Grain"
                            className="w-full bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-500 cursor-not-allowed"
                          />
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">Patch Finished Size (L x B)</label>
                      <input
                        type="text"
                        placeholder="e.g. 45 x 70 mm or 50 x 85 mm"
                        value={editSingleCardDimension}
                        onChange={(e) => setEditSingleCardDimension(e.target.value)}
                        className="w-full bg-white border border-slate-300 focus:border-slate-400 focus:ring-1 focus:ring-slate-400 rounded-xl px-3 py-2 text-xs text-slate-800 outline-none"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">Material *</label>
                      <select
                        value={editSelectedMaterial}
                        onChange={(e) => setEditSelectedMaterial(e.target.value)}
                        className="w-full bg-white border border-slate-300 focus:border-slate-400 focus:ring-1 focus:ring-slate-400 rounded-xl px-3 py-2 text-xs text-slate-800 outline-none"
                      >
                        {(availableTypes.find(t => t.name === editSelectedType)?.materials || []).map((m, idx) => (
                          <option key={idx} value={m}>{m}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-700 block mb-1">Product Size</label>
                      <input
                        type="text"
                        placeholder="e.g. Standard or 8 x 10 in"
                        value={editSingleCardDimension}
                        onChange={(e) => setEditSingleCardDimension(e.target.value)}
                        className="w-full bg-white border border-slate-300 focus:border-slate-400 focus:ring-1 focus:ring-slate-400 rounded-xl px-3 py-2 text-xs text-slate-800 outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* SECTION 3: Handwork Fasteners & Attachments */}
              {editSelectedType !== 'Tag Kit' && (
                <div className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-4 space-y-3">
                  <div>
                    <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block">
                      Handwork Fasteners &amp; Attachments
                    </label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Dori */}
                    <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800">Dori (String)</span>
                        <span className="text-[11px] font-mono text-slate-500 font-semibold">
                          {editDoriOption === 'none' ? 'None' : editDoriOption === 'reg' ? 'Regular' : 'Custom'}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 bg-slate-100 p-1 rounded-xl">
                        <button
                          type="button"
                          onClick={() => { setEditDoriOption('none'); setEditDoriCustom(''); }}
                          className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            editDoriOption === 'none' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-700 hover:text-slate-900'
                          }`}
                        >
                          None
                        </button>
                        <button
                          type="button"
                          onClick={() => { setEditDoriOption('reg'); setEditDoriCustom(''); }}
                          className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            editDoriOption === 'reg' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-700 hover:text-slate-900'
                          }`}
                        >
                          Regular
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditDoriOption('custom')}
                          className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            editDoriOption === 'custom' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-700 hover:text-slate-900'
                          }`}
                        >
                          Custom
                        </button>
                      </div>
                      {editDoriOption === 'custom' && (
                        <input
                          type="text"
                          required
                          placeholder="Specify custom dori (e.g. Waxed Cotton / Satin cord)"
                          value={editDoriCustom}
                          onChange={(e) => setEditDoriCustom(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 focus:bg-white focus:border-slate-400 focus:ring-1 focus:ring-slate-400 outline-none"
                        />
                      )}
                    </div>

                    {/* Barcode Plastic */}
                    <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800">Barcode Plastic</span>
                        <span className="text-[11px] font-mono text-slate-500 font-semibold">
                          {editPlasticOption === 'none' ? 'None' : editPlasticOption === 'reg' ? 'Regular' : 'Custom'}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 bg-slate-100 p-1 rounded-xl">
                        <button
                          type="button"
                          onClick={() => { setEditPlasticOption('none'); setEditPlasticCustom(''); }}
                          className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            editPlasticOption === 'none' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-700 hover:text-slate-900'
                          }`}
                        >
                          None
                        </button>
                        <button
                          type="button"
                          onClick={() => { setEditPlasticOption('reg'); setEditPlasticCustom(''); }}
                          className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            editPlasticOption === 'reg' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-700 hover:text-slate-900'
                          }`}
                        >
                          Regular
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditPlasticOption('custom')}
                          className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            editPlasticOption === 'custom' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-700 hover:text-slate-900'
                          }`}
                        >
                          Custom
                        </button>
                      </div>
                      {editPlasticOption === 'custom' && (
                        <input
                          type="text"
                          required
                          placeholder="Specify custom barcode plastic (e.g. Embossed Square Seal)"
                          value={editPlasticCustom}
                          onChange={(e) => setEditPlasticCustom(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 focus:bg-white focus:border-slate-400 focus:ring-1 focus:ring-slate-400 outline-none"
                        />
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* SECTION 4: Artwork & Proof */}
              <div className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-4 space-y-3">
                <label className="text-xs font-bold text-slate-700 block">Artwork Image</label>
                <div className="flex items-center space-x-3">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleEditImageUpload}
                    className="text-[11px] text-slate-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-[11px] file:font-semibold file:bg-slate-900 file:text-white cursor-pointer"
                  />
                  {editOrderImage && (
                    <div className="flex items-center space-x-2">
                      <img src={editOrderImage} alt="Artwork" className="w-10 h-10 rounded-lg object-cover border border-slate-200 shadow-2xs" />
                      <button
                        type="button"
                        onClick={() => setEditOrderImage('')}
                        className="text-xs text-rose-600 hover:text-rose-800 font-medium cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* SECTION 5: Commercials & Packaging Instructions */}
              <div className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-4 space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate-900 uppercase tracking-wider block">
                    Commercials
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Order Quantity (Pcs) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={editQty || ''}
                      onChange={(e) => setEditQty(e.target.value)}
                      className="w-full bg-white border border-slate-300 focus:border-slate-400 focus:ring-1 focus:ring-slate-400 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-800 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 block mb-1">
                      Agreed Unit Rate (&#8377;/pc) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={editRate || ''}
                      onChange={(e) => setEditRate(e.target.value)}
                      className="w-full bg-white border border-slate-300 focus:border-slate-400 focus:ring-1 focus:ring-slate-400 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-800 outline-none"
                    />
                  </div>
                  <div className="bg-emerald-50 px-3.5 py-2.5 rounded-xl border border-emerald-200 flex flex-col justify-center">
                    <span className="text-[10px] text-emerald-700 font-bold uppercase">Order Total</span>
                    <span className="text-emerald-700 font-black text-sm">
                      {formatCurrency((Number(editQty) || 0) * (Number(editRate) || 0))}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">
                    Packaging Instructions / Special Production Notes (Optional)
                  </label>
                  <textarea
                    rows="2"
                    placeholder="e.g. Bundle packaging in 100s, urgent dispatch deadline, shrink wrap rolls..."
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="w-full bg-white border border-slate-300 focus:border-slate-400 focus:ring-1 focus:ring-slate-400 rounded-xl px-3 py-2 text-xs text-slate-800 outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingOrder(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white shadow-xs transition-colors cursor-pointer"
                >
                  Save Order Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ARTWORK LIGHTBOX MODAL */}
      {previewArtworkUrl && (
        <div 
          onClick={() => setPreviewArtworkUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/75 backdrop-blur-md animate-fade-in cursor-zoom-out"
        >
          <div className="relative max-w-3xl max-h-[85vh] bg-white border border-slate-200 rounded-3xl p-5 shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-3">
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">High-Resolution Artwork Preview</span>
              <button
                type="button"
                onClick={() => setPreviewArtworkUrl(null)}
                className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold flex items-center justify-center"
              >
                &times;
              </button>
            </div>
            <img 
              src={previewArtworkUrl} 
              alt="High Resolution Artwork" 
              className="max-h-[70vh] w-auto max-w-full object-contain rounded-2xl mx-auto shadow-xs border border-slate-200" 
            />
          </div>
        </div>
      )}
      {/* CROP MODAL FOR PLACE ORDER ARTWORK */}
      {showCropModal && orderImage && (
        <window.uBMS.ImageCropModal
          imageSrc={orderImage}
          onSave={handleSaveCroppedImage}
          onClose={() => setShowCropModal(false)}
        />
      )}
      {/* FULL IMAGE MODAL FOR CURRENT ARTWORK */}
      {showFullImageModal && orderImage && (
        <div 
          onClick={() => setShowFullImageModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in cursor-zoom-out"
        >
          <div className="relative max-w-2xl max-h-[85vh] bg-white border border-slate-200 rounded-3xl p-5 shadow-2xl space-y-3" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <span className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">Artwork Preview</span>
              <button
                type="button"
                onClick={() => setShowFullImageModal(false)}
                className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold flex items-center justify-center"
              >
                &times;
              </button>
            </div>
            <div className="flex items-center justify-center bg-slate-50 rounded-2xl p-2 max-h-[60vh] overflow-hidden">
              <img 
                src={orderImage} 
                alt="Artwork" 
                className="max-h-[55vh] w-auto max-w-full object-contain rounded-xl mx-auto shadow-xs border border-slate-200" 
              />
            </div>
            <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => { setShowFullImageModal(false); setShowCropModal(true); }}
                className="bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-xs flex items-center space-x-1.5 transition-colors"
              >
                <span>Crop Artwork</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
window.uBMS.CustomerPortal = CustomerPortal;
