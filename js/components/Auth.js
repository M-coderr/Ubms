// Sign-in and first-login password change screens
window.uBMS = window.uBMS || {};

// Wrapped so names here cannot clash with other script files (all share one global scope).
(function () {

function AuthShell({ title, subtitle, children }) {
  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10" style={{ backgroundColor: '#ECEAE4' }}>
      <div className="w-full max-w-sm">
        <div className="flex items-center space-x-3 mb-6 justify-center">
          <div className="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center font-bold text-white text-lg">Ω</div>
          <div>
            <div className="font-extrabold text-lg tracking-tight text-slate-900">uBMS</div>
            <div className="text-xs text-slate-500">Tags &amp; Labels Business Suite</div>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-6">
          <h1 className="text-lg font-bold text-slate-900">{title}</h1>
          {subtitle && <p className="text-xs text-slate-500 mt-1 mb-4">{subtitle}</p>}
          {children}
        </div>
      </div>
    </div>
  );
}

function Field(allProps) {
  const label = allProps.label;
  const props = Object.assign({}, allProps);
  delete props.label;
  return (
    <label className="block mb-3">
      <span className="block text-xs font-semibold text-slate-700 mb-1">{label}</span>
      <input
        {...props}
        className="w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900"
      />
    </label>
  );
}

function LoginScreen({ onSignedIn }) {
  const [username, setUsername] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { me } = await window.uBMS.api('POST', '/api/auth/login', { username: username.trim(), password });
      onSignedIn(me);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Sign in" subtitle="Use the username and password given to you by the office.">
      <form onSubmit={submit}>
        <Field label="Username" autoComplete="username" autoCapitalize="none" value={username} onChange={e => setUsername(e.target.value)} required autoFocus />
        <Field label="Password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required />
        {error && <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 mb-3" role="alert">{error}</p>}
        <button type="submit" disabled={busy} className="w-full bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-semibold rounded-xl py-2.5 text-sm">
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <p className="text-[11px] text-slate-400 mt-4">Forgot your password? Ask the owner to reset it from Settings → Users &amp; Access.</p>
    </AuthShell>
  );
}

function ChangePasswordScreen({ me, onDone, onCancel, forced }) {
  const [oldPassword, setOld] = React.useState('');
  const [newPassword, setNew] = React.useState('');
  const [confirm, setConfirm] = React.useState('');
  const [error, setError] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (newPassword !== confirm) return setError('The two new passwords do not match');
    if (newPassword.length < 6) return setError('Use at least 6 characters');
    setBusy(true);
    setError('');
    try {
      const res = await window.uBMS.api('POST', '/api/auth/change-password', { oldPassword, newPassword });
      onDone(res.me);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title={forced ? 'Set your own password' : 'Change password'}
      subtitle={forced ? `Welcome ${me.name}. Replace the temporary password before you continue.` : 'Other devices signed in with this account will be signed out.'}
    >
      <form onSubmit={submit}>
        <Field label={forced ? 'Temporary password' : 'Current password'} type="password" autoComplete="current-password" value={oldPassword} onChange={e => setOld(e.target.value)} required autoFocus />
        <Field label="New password" type="password" autoComplete="new-password" value={newPassword} onChange={e => setNew(e.target.value)} required />
        <Field label="Repeat new password" type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} required />
        {error && <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 mb-3" role="alert">{error}</p>}
        <button type="submit" disabled={busy} className="w-full bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-semibold rounded-xl py-2.5 text-sm">
          {busy ? 'Saving…' : 'Save password'}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="w-full mt-2 text-slate-600 hover:text-slate-900 text-sm py-2">Cancel</button>
        )}
      </form>
    </AuthShell>
  );
}

window.uBMS.LoginScreen = LoginScreen;
window.uBMS.ChangePasswordScreen = ChangePasswordScreen;

})();
