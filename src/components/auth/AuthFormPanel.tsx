import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, KeyRound, Lock, Mail, ShieldAlert, UserPlus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

export const AuthFormPanel: React.FC = () => {
  const {
    isConfigured,
    authBusy,
    authError,
    authNotice,
    resetActionCode,
    clearAuthMessages,
    clearResetActionCode,
    loginWithEmail,
    register,
    loginWithGoogle,
    sendPasswordReset,
    confirmPasswordReset,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>(resetActionCode ? 'reset' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [workshopName, setWorkshopName] = useState('');
  const [localValidationError, setLocalValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (resetActionCode) {
      setMode('reset');
    }
  }, [resetActionCode]);

  const switchMode = (next: AuthMode) => {
    setLocalValidationError(null);
    clearAuthMessages();
    if (next !== 'reset' && resetActionCode) {
      clearResetActionCode();
    }
    setMode(next);
  };

  if (!isConfigured) {
    return (
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-6 dark:border-amber-800/70 dark:bg-amber-950/20">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
          <div className="space-y-2">
            <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
              Cloud Backend Configuration Required
            </h2>
            <p className="text-sm text-stone-700 dark:text-stone-300">
              Cloud synchronization is currently disabled because Firebase configuration credentials are missing from{' '}
              <code className="font-mono text-xs">firebase-applet-config.json</code>.
            </p>
            <div className="rounded-lg border border-amber-200 bg-white p-3 font-mono text-xs text-stone-700 dark:border-amber-900/60 dark:bg-[#181715] dark:text-stone-300">
              Required keys: projectId, appId, apiKey, authDomain, firestoreDatabaseId
            </div>
          </div>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalValidationError(null);
    clearAuthMessages();

    if (mode === 'login') {
      if (!email.trim() || !password) {
        setLocalValidationError('Please enter both your email address and password.');
        return;
      }
      await loginWithEmail(email, password);
      return;
    }

    if (mode === 'register') {
      if (!displayName.trim()) {
        setLocalValidationError('Please enter your full name.');
        return;
      }
      if (!email.trim() || !email.includes('@')) {
        setLocalValidationError('Please enter a valid email address.');
        return;
      }
      if (password.length < 6) {
        setLocalValidationError('Password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPass) {
        setLocalValidationError('Passwords do not match.');
        return;
      }
      await register({
        email,
        password,
        displayName: displayName.trim(),
        workshopName: workshopName.trim(),
      });
      return;
    }

    if (mode === 'forgot') {
      if (!email.trim() || !email.includes('@')) {
        setLocalValidationError('Please enter the email address associated with your account.');
        return;
      }
      await sendPasswordReset(email);
      return;
    }

    if (mode === 'reset') {
      if (password.length < 6) {
        setLocalValidationError('New password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPass) {
        setLocalValidationError('New passwords do not match.');
        return;
      }
      const ok = await confirmPasswordReset(password);
      if (ok) {
        setPassword('');
        setConfirmPass('');
        setMode('login');
      }
    }
  };

  const activeError = localValidationError || authError;

  return (
    <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-4 dark:border-stone-800">
        <div>
          <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
            {mode === 'login' && 'Sign In to Cloud Workshop'}
            {mode === 'register' && 'Create Workshop Account'}
            {mode === 'forgot' && 'Forgot Password'}
            {mode === 'reset' && 'Set New Password'}
          </h2>
          <p className="mt-0.5 text-sm text-stone-500 dark:text-stone-400">
            {mode === 'login' && 'Access your synced inventory across desktop, laptop, tablet, and phone.'}
            {mode === 'register' && 'Create a private account to back up and synchronize your workshop records.'}
            {mode === 'forgot' && 'Receive a password reset link at your registered email address.'}
            {mode === 'reset' && 'Choose a strong new password for your TimberStock account.'}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-medium">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`rounded-lg px-3 py-1.5 transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-[#9A5B25] text-white'
                : 'border border-stone-200 text-stone-600 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`rounded-lg px-3 py-1.5 transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-[#9A5B25] text-white'
                : 'border border-stone-200 text-stone-600 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800'
            }`}
          >
            Create Account
          </button>
        </div>
      </div>

      {activeError && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{activeError}</span>
        </div>
      )}

      {authNotice && (
        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{authNotice}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {mode === 'register' && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-stone-300">
                Full Name <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g., Robert Vance"
                maxLength={120}
                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-[#9A5B25] dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-stone-300">
                Workshop Name
              </label>
              <input
                type="text"
                value={workshopName}
                onChange={(e) => setWorkshopName(e.target.value)}
                placeholder="e.g., Vance Fine Joinery"
                maxLength={160}
                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-[#9A5B25] dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
            </div>
          </div>
        )}

        {mode !== 'reset' && (
          <div>
            <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-stone-300">
              Email Address <span className="text-red-600">*</span>
            </label>
            <div className="relative">
              <Mail
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                aria-hidden="true"
              />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="workshop@example.com"
                autoComplete="email"
                className="w-full rounded-lg border border-stone-300 bg-white py-2 pl-9 pr-3 text-sm text-stone-900 outline-none focus:border-[#9A5B25] dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
            </div>
          </div>
        )}

        {(mode === 'login' || mode === 'register' || mode === 'reset') && (
          <div className={mode === 'register' || mode === 'reset' ? 'grid grid-cols-1 gap-4 sm:grid-cols-2' : ''}>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-stone-300">
                {mode === 'reset' ? 'New Password' : 'Password'} <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                  aria-hidden="true"
                />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  className="w-full rounded-lg border border-stone-300 bg-white py-2 pl-9 pr-3 text-sm text-stone-900 outline-none focus:border-[#9A5B25] dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                />
              </div>
            </div>

            {(mode === 'register' || mode === 'reset') && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Confirm Password <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                    aria-hidden="true"
                  />
                  <input
                    type="password"
                    value={confirmPass}
                    onChange={(e) => setConfirmPass(e.target.value)}
                    placeholder="Re-enter password"
                    autoComplete="new-password"
                    className="w-full rounded-lg border border-stone-300 bg-white py-2 pl-9 pr-3 text-sm text-stone-900 outline-none focus:border-[#9A5B25] dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="submit"
            disabled={authBusy}
            className="inline-flex items-center gap-2 rounded-lg bg-[#9A5B25] px-4 py-2 text-sm font-medium text-white hover:bg-[#824B1D] disabled:opacity-60 cursor-pointer"
          >
            {mode === 'register' ? (
              <UserPlus className="h-4 w-4" aria-hidden="true" />
            ) : (
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {authBusy
                ? 'Please wait...'
                : mode === 'login'
                ? 'Sign In'
                : mode === 'register'
                ? 'Create Account'
                : mode === 'forgot'
                ? 'Send Reset Email'
                : 'Update Password'}
            </span>
          </button>

          {mode === 'login' && (
            <button
              type="button"
              onClick={() => switchMode('forgot')}
              className="text-xs font-medium text-[#9A5B25] hover:underline dark:text-amber-400 cursor-pointer"
            >
              Forgot your password?
            </button>
          )}
          {(mode === 'forgot' || mode === 'reset') && (
            <button
              type="button"
              onClick={() => switchMode('login')}
              className="text-xs font-medium text-stone-600 hover:underline dark:text-stone-400 cursor-pointer"
            >
              Back to Sign In
            </button>
          )}
        </div>
      </form>

      {(mode === 'login' || mode === 'register') && (
        <div className="mt-5 border-t border-stone-200 pt-4 dark:border-stone-800">
          <button
            type="button"
            disabled={authBusy}
            onClick={() => void loginWithGoogle()}
            className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-60 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>
        </div>
      )}
    </div>
  );
};
