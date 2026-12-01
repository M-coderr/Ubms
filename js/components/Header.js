// Top header: brand, account menu, and the module menu on phones
window.uBMS = window.uBMS || {};

function Header({
  currentPortal,
  me,
  activePersona,
  onSignOut,
  onChangePassword,
  onNavigate,
  canPlaceOrder,
  onNewOrderClick,
  mobileOnly
}) {
  const [showMenu, setShowMenu] = React.useState(false);
  const [showNav, setShowNav] = React.useState(false);

  const groups = currentPortal === 'customer'
    ? (window.uBMS.CUSTOMER_NAV_GROUPS || [])
    : (window.uBMS.ADMIN_NAV_GROUPS || []);

  return (
    <header className={`bg-white border-b border-slate-200 text-slate-800 sticky top-0 z-40 shadow-xs no-print ${mobileOnly ? 'md:hidden' : ''}`}>
      <div className="max-w-[1750px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-14 sm:h-16">
          <div className="flex items-center space-x-3">
            <button
              type="button"
              onClick={() => setShowNav(v => !v)}
              className="md:hidden w-9 h-9 rounded-xl border border-slate-200 flex items-center justify-center text-slate-700"
              aria-label="Open menu"
              aria-expanded={showNav}
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="4" y1="7" x2="20" y2="7" /><line x1="4" y1="12" x2="20" y2="12" /><line x1="4" y1="17" x2="20" y2="17" /></svg>
            </button>
            <div className="w-9 h-9 rounded-xl bg-slate-900 hidden sm:flex items-center justify-center font-bold text-white text-base">Ω</div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-extrabold text-base tracking-tight text-slate-900">uBMS</span>
                <span className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium border border-slate-200 hidden sm:inline">
                  {currentPortal === 'customer' ? 'Customer Portal' : 'Business Suite'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-3">
            {canPlaceOrder && (
              <button
                onClick={onNewOrderClick}
                className="hidden md:flex items-center space-x-1.5 bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-1.5 rounded-xl text-xs font-semibold shadow-xs transition-all"
              >
                <span>+ Place Order</span>
              </button>
            )}

            <div className="relative">
              <button
                onClick={() => setShowMenu(!showMenu)}
                className="flex items-center space-x-2.5 bg-white hover:bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200 transition-all text-left shadow-xs"
                aria-expanded={showMenu}
              >
                <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 flex items-center justify-center text-xs font-bold">
                  {activePersona.avatar}
                </div>
                <div className="hidden lg:block text-xs leading-tight">
                  <div className="font-semibold text-slate-900">{me.name}</div>
                  <div className="text-[10px] text-slate-500 font-normal">{me.roleLabel}</div>
                </div>
                <span className="text-slate-400 text-xs">▼</span>
              </button>

              {showMenu && (
                <div className="absolute right-0 mt-2 w-64 bg-white border border-slate-200 rounded-2xl shadow-2xl py-2 z-50 animate-fade-in text-slate-800">
                  <div className="px-3.5 py-2 border-b border-slate-100">
                    <p className="text-xs font-bold text-slate-900">{me.name}</p>
                    <p className="text-[11px] text-slate-500">{me.roleLabel} &bull; {me.username}</p>
                  </div>
                  <button onClick={() => { setShowMenu(false); onChangePassword(); }} className="w-full text-left px-3.5 py-2 text-xs hover:bg-slate-50">Change password</button>
                  {currentPortal !== 'customer' && (
                    <a href="/staff" className="block px-3.5 py-2 text-xs hover:bg-slate-50">Open mobile staff app</a>
                  )}
                  <button onClick={() => { setShowMenu(false); onSignOut(); }} className="w-full text-left px-3.5 py-2 text-xs text-rose-700 hover:bg-rose-50 font-semibold">Sign out</button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Phone menu: every module this person may open */}
        {showNav && (
          <nav className="md:hidden pb-3 max-h-[70vh] overflow-y-auto">
            {groups.map(g => (
              <div key={g.id} className="py-1.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">{g.label}</div>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {g.tabs.map(t => (
                    <button
                      key={t.key}
                      onClick={() => { setShowNav(false); onNavigate(t.key); }}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 text-xs"
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </nav>
        )}
      </div>
    </header>
  );
}

window.uBMS.Header = Header;
