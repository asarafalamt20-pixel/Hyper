import React, { useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Lock, Mail, ShieldCheck, User, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch, setMemorySessionToken } from '../lib/api';
import { PasswordInput } from './PasswordInput';

export function AuthModal() {
  const { authModalOpen, authModalMode, closeAuthModal, refreshUser } = useAuth();
  const [mode, setMode] = useState<'login' | 'register' | 'add' | 'reset'>(authModalMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [channelName, setChannelName] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [issuedRecoveryCode, setIssuedRecoveryCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [adminBootstrap, setAdminBootstrap] = useState<{
    superAdminExists: boolean;
    superAdminEmail: string;
  } | null>(null);

  useEffect(() => {
    setMode(authModalMode);
    setError('');
    setIssuedRecoveryCode(null);
    if (authModalOpen) {
      apiFetch<{ superAdminExists: boolean; superAdminEmail: string }>(
        '/api/auth/admin-bootstrap-status'
      )
        .then(setAdminBootstrap)
        .catch(() => {});
    }
  }, [authModalMode, authModalOpen]);

  if (!authModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login' || mode === 'add') {
        const res = await apiFetch<{ sessionToken?: string }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        if (res.sessionToken) {
          setMemorySessionToken(res.sessionToken, true);
        }
        await refreshUser();
        closeAuthModal();
      } else if (mode === 'register') {
        if (password !== confirmPassword) {
          setError('Passwords do not match. Please enter the same password in both fields.');
          setBusy(false);
          return;
        }
        const res = await apiFetch<{ recoveryCode: string; sessionToken?: string }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            email,
            password,
            displayName,
            channelName: channelName || displayName,
            isPrivate,
          }),
        });
        if (res.sessionToken) {
          setMemorySessionToken(res.sessionToken, true);
        }
        await refreshUser();
        setIssuedRecoveryCode(res.recoveryCode);
      } else if (mode === 'reset') {
        if (newPassword !== confirmNewPassword) {
          setError('New passwords do not match. Please re-type the same password.');
          setBusy(false);
          return;
        }
        const res = await apiFetch<{ newRecoveryCode: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({
            email,
            recoveryCode: recoveryCodeInput,
            newPassword,
          }),
        });
        setIssuedRecoveryCode(res.newRecoveryCode);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyRecovery = async () => {
    if (!issuedRecoveryCode) return;
    await navigator.clipboard.writeText(issuedRecoveryCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <h2 id="auth-modal-title" className="text-lg font-bold tracking-tight">
              {issuedRecoveryCode
                ? 'Save Your Recovery Code'
                : mode === 'add'
                  ? 'Add Another Account'
                  : mode === 'register'
                    ? 'Create HYPER Account'
                    : mode === 'reset'
                      ? 'Reset Password'
                      : 'Sign in to HYPER'}
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {issuedRecoveryCode
                ? 'Store this code safely to reset your password later.'
                : 'Real account authentication and channel identity.'}
            </p>
          </div>
          <button
            onClick={closeAuthModal}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          {issuedRecoveryCode ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mb-2">
                  One-Time Recovery Backup Code
                </p>
                <div className="flex items-center justify-between gap-2">
                  <code className="font-mono text-sm font-semibold tracking-wider text-rose-600 dark:text-rose-400">
                    {issuedRecoveryCode}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyRecovery}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (mode === 'reset') {
                    setIssuedRecoveryCode(null);
                    setMode('login');
                  } else {
                    closeAuthModal();
                  }
                }}
                className="w-full h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm transition-colors"
              >
                {mode === 'reset' ? 'Continue to Sign In' : 'Continue to HYPER'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {adminBootstrap && !adminBootstrap.superAdminExists && mode === 'register' && (
                <div className="p-3 rounded-xl bg-zinc-100 dark:bg-zinc-800/70 text-xs text-zinc-700 dark:text-zinc-300 flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                  <span>
                    Super Admin setup: Registering with{' '}
                    <strong className="font-mono">{adminBootstrap.superAdminEmail}</strong> claims
                    the Super Admin role with your chosen password.
                  </span>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-400">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-11 pl-9 pr-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:border-rose-500"
                  />
                </div>
              </div>

              {mode === 'register' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                        Display Name
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          required
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Your name"
                          className="w-full h-11 pl-9 pr-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:border-rose-500"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                        Channel Name
                      </label>
                      <input
                        type="text"
                        value={channelName}
                        onChange={(e) => setChannelName(e.target.value)}
                        placeholder="Optional channel name"
                        className="w-full h-11 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:border-rose-500"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2.5 text-xs text-zinc-600 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isPrivate}
                      onChange={(e) => setIsPrivate(e.target.checked)}
                      className="rounded border-zinc-300 text-rose-600 focus:ring-rose-500"
                    />
                    Make this a private account (only subscribers can see your videos)
                  </label>
                </>
              )}

              {mode === 'reset' ? (
                <>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Recovery Backup Code
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={recoveryCodeInput}
                        onChange={(e) => setRecoveryCodeInput(e.target.value)}
                        placeholder="REC-XXXX-XXXX"
                        className="w-full h-11 pl-9 pr-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm font-mono focus:outline-none focus:border-rose-500"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      New Password (min 8 characters)
                    </label>
                    <PasswordInput
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter new password"
                      leftIcon={<Lock className="w-4 h-4" />}
                      className="w-full h-11 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:border-rose-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Confirm New Password
                    </label>
                    <PasswordInput
                      required
                      minLength={8}
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      leftIcon={<Lock className="w-4 h-4" />}
                      className="w-full h-11 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:border-rose-500"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Password
                    </label>
                    <PasswordInput
                      required
                      minLength={mode === 'register' ? 8 : 1}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'register' ? 'At least 8 characters' : 'Your password'}
                      leftIcon={<Lock className="w-4 h-4" />}
                      className="w-full h-11 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:border-rose-500"
                    />
                  </div>
                  {mode === 'register' && (
                    <div>
                      <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                        Confirm Password
                      </label>
                      <PasswordInput
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter your password"
                        leftIcon={<Lock className="w-4 h-4" />}
                        className="w-full h-11 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm focus:outline-none focus:border-rose-500"
                      />
                    </div>
                  )}
                </>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full h-11 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-semibold text-sm transition-colors whitespace-nowrap"
              >
                {busy
                  ? 'Please wait...'
                  : mode === 'register'
                    ? 'Create Account'
                    : mode === 'reset'
                      ? 'Reset Password'
                      : mode === 'add'
                        ? 'Sign In & Add Account'
                        : 'Sign In'}
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-zinc-500 dark:text-zinc-400">
                {mode !== 'register' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setMode('register');
                    }}
                    className="hover:text-zinc-900 dark:hover:text-zinc-100 underline underline-offset-4"
                  >
                    Create new account
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setMode('login');
                    }}
                    className="hover:text-zinc-900 dark:hover:text-zinc-100 underline underline-offset-4"
                  >
                    Already have an account? Sign in
                  </button>
                )}

                {mode !== 'reset' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setMode('reset');
                    }}
                    className="hover:text-zinc-900 dark:hover:text-zinc-100 underline underline-offset-4"
                  >
                    Forgot password?
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setMode('login');
                    }}
                    className="hover:text-zinc-900 dark:hover:text-zinc-100 underline underline-offset-4"
                  >
                    Back to Sign In
                  </button>
                )}
              </div>

              <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-[11px] text-zinc-500">
                <span>Administrator?</span>
                <button
                  type="button"
                  onClick={() => {
                    closeAuthModal();
                    window.dispatchEvent(new CustomEvent('hyper:navigate', { detail: 'admin' }));
                  }}
                  className="inline-flex items-center gap-1 text-rose-500 hover:underline font-medium"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {adminBootstrap && !adminBootstrap.superAdminExists
                    ? 'Super Admin First-Time Setup'
                    : 'Open Admin Login'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
