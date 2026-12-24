// Left Floating White Navigation Strip (Two-Tier Hierarchy: Level 1 Module Groups)
window.uBMS = window.uBMS || {};

function LeftSidebarStrip({
  currentPortal,
  me,
  onSignOut,
  onChangePassword,
  currentTab,
  onTabChange,
  activePersona,
  users,
  orders
}) {
  const [showPersonaPopover, setShowPersonaPopover] = React.useState(false);
  // Wide: icon and name side by side. Narrow (always on tablets): the name sits
  // under the icon, so no icon is ever without its name.
  const [narrow, setNarrow] = React.useState(() => { try { return localStorage.getItem('ubms-sidebar') === 'narrow'; } catch (e) { return false; } });
  const toggleNarrow = () => setNarrow(v => {
    try { localStorage.setItem('ubms-sidebar', v ? 'wide' : 'narrow'); } catch (e) {}
    return !v;
  });
  const row = narrow ? 'flex-col gap-1 px-1 py-1.5 text-center' : 'flex-col gap-1 px-1 py-1.5 text-center lg:flex-row lg:gap-3 lg:px-3 lg:py-2.5 lg:text-left';
  const nameSize = narrow ? 'text-[12px] leading-tight' : 'text-[12px] leading-tight lg:text-sm';

  // Determine active group ID from the current tab
  const activeGroupId = currentPortal === 'customer'
    ? (window.uBMS.getCustomerGroupForTab ? window.uBMS.getCustomerGroupForTab(currentTab) : 'orders')
    : (window.uBMS.getAdminGroupForTab ? window.uBMS.getAdminGroupForTab(currentTab) : 'orders');

  // Customer Group Items
  const customerNavGroups = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: (
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
        </svg>
      )
    },
    {
      id: 'orders',
      label: 'Orders',
      icon: (
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
          <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
          <path d="M9 12h6M9 16h4" />
        </svg>
      )
    },
    {
      id: 'billing',
      label: 'Billing & Ledgers',
      icon: (
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16l3-2 3 2 3-2 3 2 3-2 3 2V4a2 2 0 0 0-2-2z" />
          <path d="M9 9h6M9 13h4" />
        </svg>
      )
    },
    {
      id: 'support',
      label: 'Support & Chat',
      icon: (
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      )
    }
  ];

  // Admin Group Items
  const adminNavGroups = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: (
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
        </svg>
      )
    },
    {
      id: 'orders',
      label: 'Orders',
      icon: (
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
          <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
          <path d="M9 12h6M9 16h4" />
        </svg>
      )
    },
    {
      id: 'operations',
      label: 'Production & Ops',
      icon: (
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="12 2 2 7 12 12 22 7 12 2" />
          <polyline points="2 17 12 22 22 17" />
          <polyline points="2 12 12 17 22 12" />
        </svg>
      )
    },
    {
      id: 'attendance_payroll',
      label: 'Attendance & Payroll',
      icon: (
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <polyline points="16 11 18 13 22 9" />
        </svg>
      )
    },
    {
      id: 'billing',
      label: 'Billing & Finance',
      icon: (
        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16l3-2 3 2 3-2 3 2 3-2 3 2V4a2 2 0 0 0-2-2z" />
          <path d="M9 9h6M9 13h4" />
        </svg>
      )
    }
  ];

  const extraIcon = (d) => (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
  );
  const ICONS = Object.fromEntries(adminNavGroups.map(g => [g.id, g.icon]));
  ICONS.mywork = extraIcon(<><circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15 14" /></>);
  ICONS.handwork = extraIcon(<><path d="M18 11V6a2 2 0 0 0-4 0v5" /><path d="M14 10V4a2 2 0 0 0-4 0v6" /><path d="M10 10.5V6a2 2 0 0 0-4 0v8" /><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.4L3.4 16a2 2 0 0 1 2.8-2.8L8 15" /></>);
  ICONS.dispatch = extraIcon(<><rect x="1" y="3" width="15" height="13" /><polygon points="16 8 20 8 23 11 23 16 16 16 16 8" /><circle cx="5.5" cy="18.5" r="2.5" /><circle cx="18.5" cy="18.5" r="2.5" /></>);
  ICONS.accounting = extraIcon(<><line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></>);
  ICONS.settings = extraIcon(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></>);
  const permittedAdminGroups = (window.uBMS.ADMIN_NAV_GROUPS || []).map(g => ({ id: g.id, label: g.label, icon: ICONS[g.id] || ICONS.dashboard }));

  const currentGroupsList = currentPortal === 'customer' ? customerNavGroups : permittedAdminGroups;

  const handleGroupSelect = (groupId) => {
    const groups = currentPortal === 'customer'
      ? (window.uBMS.CUSTOMER_NAV_GROUPS || [])
      : (window.uBMS.ADMIN_NAV_GROUPS || []);
    const match = groups.find(g => g.id === groupId);
    if (!match) return;

    // Check if current tab is already within this group
    const isAlreadyInGroup = (match.tabs || []).some(t => t.key === currentTab);
    if (!isAlreadyInGroup) {
      onTabChange(match.defaultTab);
    }
  };

  return (
    <aside aria-label="Main menu" className={`hidden md:flex flex-col bg-white text-slate-800 my-4 ml-3 rounded-3xl py-3 px-2 w-24 ${narrow ? '' : 'lg:w-48'} border border-slate-200/80 shadow-[0_4px_24px_rgba(0,0,0,0.04)] z-40 sticky top-4 h-[calc(100vh-2rem)] shrink-0 select-none no-print`}>
      
      {/* Top: Compact Brand Asterisk */}
      <div className="flex flex-col items-center">
        <button
          type="button"
          onClick={() => onTabChange('dashboard')}
          className="w-8 h-8 flex items-center justify-center text-slate-800 hover:scale-105 active:scale-95 transition-all group relative cursor-pointer"
          title="uBMS Dashboard"
        >
          <svg className="w-5.5 h-5.5 text-slate-900" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="12" cy="12" r="2.2" />
            <path d="M12 2.5 C12.6 2.5, 13 3, 13 3.6 L13 6.5 C13 7.1, 12.6 7.5, 12 7.5 C11.4 7.5, 11 7.1, 11 6.5 L11 3.6 C11 3, 11.4 2.5, 12 2.5 Z" />
            <path d="M12 16.5 C12.6 16.5, 13 17, 13 17.5 L13 20.4 C13 21, 12.6 21.5, 12 21.5 C11.4 21.5, 11 21, 11 20.4 L11 17.5 C11 17, 11.4 16.5, 12 16.5 Z" />
            <path d="M2.5 12 C2.5 11.4, 3 11, 3.6 11 L6.5 11 C7.1 11, 7.5 11.4, 7.5 12 C7.5 12.6, 7.1 13, 6.5 13 L3.6 13 C3 13, 2.5 12.6, 2.5 12 Z" />
            <path d="M16.5 12 C16.5 11.4, 17 11, 17.5 11 L20.4 11 C21 11, 21.5 11.4, 21.5 12 C21.5 12.6, 21 13, 20.4 13 L17.5 13 C17 13, 16.5 12.6, 16.5 12 Z" />
            <path d="M5.3 5.3 C5.7 4.9, 6.4 4.9, 6.8 5.3 L8.9 7.4 C9.3 7.8, 9.3 8.4, 8.9 8.9 C8.4 9.3, 7.8 9.3, 7.4 8.9 L5.3 6.8 C4.9 6.4, 4.9 5.7, 5.3 5.3 Z" />
            <path d="M15.1 15.1 C15.5 14.7, 16.2 14.7, 16.6 15.1 L18.7 17.2 C19.1 17.6, 19.1 18.2, 18.7 18.7 C18.2 19.1, 17.6 19.1, 17.2 18.7 L15.1 16.6 C14.7 16.2, 14.7 15.5, 15.1 15.1 Z" />
            <path d="M18.7 5.3 C19.1 5.7, 19.1 6.4, 18.7 6.8 L16.6 8.9 C16.2 9.3, 15.5 9.3, 15.1 8.9 C14.7 8.4, 14.7 7.8, 15.1 7.4 L17.2 5.3 C17.6 4.9, 18.2 4.9, 18.7 5.3 Z" />
            <path d="M8.9 15.1 C9.3 15.5, 9.3 16.2, 8.9 16.6 L6.8 18.7 C6.4 19.1, 5.7 19.1, 5.3 18.7 C4.9 18.2, 4.9 17.6, 5.3 17.2 L7.4 15.1 C7.8 14.7, 8.4 14.7, 8.9 15.1 Z" />
          </svg>
        </button>
      </div>

      {/* Level 1 module groups */}
      <nav className="flex-1 min-h-0 overflow-y-auto space-y-1 py-3">
        {currentGroupsList.map((item) => {
          const isActive = activeGroupId === item.id && currentTab !== 'profile';
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleGroupSelect(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center rounded-xl transition-colors cursor-pointer ${row} ${
                isActive ? 'bg-brand-50 text-brand-800 ring-1 ring-inset ring-brand-300' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <span className="shrink-0" aria-hidden="true">{item.icon}</span>
              <span className={`font-semibold ${nameSize}`}>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom: width switch and account */}
      <div className="pt-2 border-t border-slate-100">
        <button
          type="button"
          onClick={toggleNarrow}
          aria-label={narrow ? 'Widen menu' : 'Narrow menu'}
          className="hidden lg:flex w-full items-center justify-center rounded-xl py-1.5 mb-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
        >
          <svg className={`w-4 h-4 ${narrow ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="11 17 6 12 11 7" /><polyline points="18 17 13 12 18 7" /></svg>
        </button>
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              onTabChange('profile');
              setShowPersonaPopover(prev => !prev);
            }}
            className={`w-full flex items-center rounded-xl cursor-pointer transition-colors ${row} ${
              currentTab === 'profile' ? 'bg-slate-100' : 'hover:bg-slate-100'
            }`}
          >
            <span className="w-8 h-8 shrink-0 rounded-full border border-slate-200 overflow-hidden flex items-center justify-center">
            {activePersona?.avatar ? (
              <span className="font-bold text-[12px] text-slate-700">{activePersona.avatar}</span>
            ) : (
              <svg className="w-full h-full text-slate-700 bg-slate-100 p-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            )}
            </span>
            <span className={`font-semibold text-slate-800 max-w-full truncate ${nameSize}`}>{activePersona?.name || 'Profile'}</span>
          </button>

          {/* Account menu */}
          {showPersonaPopover && (
            <div className="absolute left-full bottom-0 ml-3 w-60 bg-white border border-slate-200 rounded-2xl shadow-2xl p-3 z-50 text-slate-800 animate-fade-in">
              <div className="flex items-start justify-between pb-2 border-b border-slate-100 mb-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate">{me?.name}</div>
                  <div className="text-[12px] text-slate-500 truncate">{me?.roleLabel} &bull; {me?.username}</div>
                </div>
                <button type="button" onClick={(e) => { e.stopPropagation(); setShowPersonaPopover(false); }} className="text-slate-400 hover:text-slate-800 text-xs px-1" aria-label="Close">✕</button>
              </div>
              <button type="button" onClick={() => { setShowPersonaPopover(false); onChangePassword && onChangePassword(); }} className="w-full text-left px-2 py-1.5 rounded-lg text-xs text-slate-700 hover:bg-slate-100">Change password</button>
              <button type="button" onClick={() => { setShowPersonaPopover(false); onSignOut && onSignOut(); }} className="w-full text-left px-2 py-1.5 rounded-lg text-xs text-rose-700 hover:bg-rose-50 font-semibold">Sign out</button>
            </div>
          )}
        </div>
      </div>

    </aside>
  );
}

window.uBMS.LeftSidebarStrip = LeftSidebarStrip;
