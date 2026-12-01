import React, { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { ROLE_LABELS, type Permission, type UserAccount, type UserRole } from '@kulo/shared';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';

export function LoginPage() {
  const navigate = useNavigate();
  const { setAuthenticatedSession } = useAppStore();

  const [mode, setMode] = useState<'LOGIN' | 'FORGOT' | 'ACTIVATE'>('LOGIN');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  const [tokenInput, setTokenInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const devAccountsQuery = useQuery({
    queryKey: ['dev-accounts'],
    queryFn: () =>
      apiFetch<{
        enabled: boolean;
        testPasswordHint?: string;
        accounts: Array<{
          id: string;
          name: string;
          email: string;
          role: UserRole;
          assignedCityId: string;
          assignedZoneLabel: string | null;
          assignedWardId: string | null;
          assignedBuildingId: string | null;
        }>;
      }>('/auth/dev-accounts'),
  });

  const loginMut = useMutation({
    mutationFn: (payload: { email: string; password: string; rememberMe: boolean }) =>
      apiFetch<{ user: UserAccount; permissions: Permission[]; defaultRoute: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      setErrorMsg(null);
      setAuthenticatedSession(res.user, res.permissions, true);
      navigate(res.defaultRoute, { replace: true });
    },
    onError: (err: Error) => {
      setErrorMsg(err.message);
    },
  });

  const forgotMut = useMutation({
    mutationFn: (targetEmail: string) =>
      apiFetch<{ requested: boolean; message: string; devResetToken?: string }>('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail }),
      }),
    onSuccess: (res) => {
      setErrorMsg(null);
      setStatusMsg(
        res.devResetToken
          ? `${res.message} Dev single-use token: ${res.devResetToken}`
          : res.message
      );
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const resetMut = useMutation({
    mutationFn: (payload: { token: string; newPassword: string }) =>
      apiFetch<{ reset: boolean }>('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setErrorMsg(null);
      setStatusMsg('Password updated. You may now sign in with your new password.');
      setMode('LOGIN');
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const activateMut = useMutation({
    mutationFn: (payload: { token: string; password: string }) =>
      apiFetch<{ activated: boolean }>('/auth/activate', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setErrorMsg(null);
      setStatusMsg('Account activated. Sign in with your email and new password.');
      setMode('LOGIN');
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const handleSubmitLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    loginMut.mutate({ email, password, rememberMe });
  };

  return (
    <div className="min-h-screen bg-[#071626] text-slate-100 flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-[#0B2239] border border-slate-700/80 rounded-sm shadow-2xl overflow-hidden">
        {/* Left: KULO Identity & Form */}
        <div className="lg:col-span-7 p-6 sm:p-8 bg-white text-slate-900 space-y-5">
          <div className="flex items-center justify-between">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="w-8 h-8 bg-[#0B2239] text-white rounded-sm flex items-center justify-center font-mono font-bold text-sm">
                K
              </div>
              <div>
                <div className="text-sm font-bold text-[#0B2239] tracking-tight">KULO CITY AIR INTELLIGENCE</div>
                <div className="text-[11px] text-slate-500">Authenticated Environmental Operations Portal</div>
              </div>
            </Link>
            <ShieldCheck className="w-5 h-5 text-teal-700" />
          </div>

          {errorMsg && (
            <div className="p-2.5 bg-red-50 border border-red-300 rounded-sm text-xs text-red-900 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {statusMsg && (
            <div className="p-2.5 bg-teal-50 border border-teal-300 rounded-sm text-xs text-teal-900 flex items-start gap-2 break-all">
              <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
              <span>{statusMsg}</span>
            </div>
          )}

          {mode === 'LOGIN' && (
            <form onSubmit={handleSubmitLogin} className="space-y-4">
              <div>
                <h1 className="text-lg font-bold text-[#0B2239]">Sign in to your scoped workspace</h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Your dashboard, GIS layers, and reports are dynamically restricted by your verified role and geographic assignment.
                </p>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">Registered Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@kulo-delhi.demo"
                  className="w-full border border-slate-300 rounded-sm px-3 py-2 text-xs focus:border-teal-600 outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full border border-slate-300 rounded-sm px-3 py-2 pr-9 text-xs focus:border-teal-600 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <label className="inline-flex items-center gap-1.5 text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="accent-teal-700"
                  />
                  <span>Keep session active (7 days, HttpOnly)</span>
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setStatusMsg(null);
                    setMode('FORGOT');
                  }}
                  className="text-teal-700 font-medium hover:underline"
                >
                  Forgot password?
                </button>
              </div>

              <button
                type="submit"
                disabled={loginMut.isPending}
                className="w-full py-2 bg-[#0B2239] hover:bg-[#0F2942] text-white font-semibold text-xs rounded-sm inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{loginMut.isPending ? 'Verifying Credentials...' : 'Sign In'}</span>
              </button>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setStatusMsg(null);
                    setMode('ACTIVATE');
                  }}
                  className="text-teal-700 font-medium hover:underline inline-flex items-center gap-1"
                >
                  <KeyRound className="w-3 h-3" />
                  <span>Activate invited account</span>
                </button>
                <Link to="/" className="hover:underline">Back to public overview</Link>
              </div>
            </form>
          )}

          {mode === 'FORGOT' && (
            <div className="space-y-4">
              <h1 className="text-base font-bold text-[#0B2239]">Password Reset</h1>
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-700 block">1. Request Single-Use Reset Token</label>
                <div className="flex gap-2">
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Account email"
                    className="flex-1 border border-slate-300 rounded-sm px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => forgotMut.mutate(email)}
                    className="px-3 py-1.5 bg-teal-700 text-white rounded-sm text-xs font-semibold"
                  >
                    Request
                  </button>
                </div>
              </div>
              <div className="space-y-2 border-t border-slate-200 pt-3">
                <label className="text-xs font-semibold text-slate-700 block">2. Apply Reset Token</label>
                <input
                  type="text"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="Paste single-use reset token"
                  className="w-full border border-slate-300 rounded-sm px-3 py-1.5 text-xs font-mono"
                />
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (min 8 chars)"
                  className="w-full border border-slate-300 rounded-sm px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => resetMut.mutate({ token: tokenInput, newPassword })}
                  className="w-full py-2 bg-[#0B2239] text-white rounded-sm text-xs font-semibold"
                >
                  Update Password
                </button>
              </div>
              <button type="button" onClick={() => setMode('LOGIN')} className="text-xs text-teal-700 hover:underline">
                ← Return to Sign In
              </button>
            </div>
          )}

          {mode === 'ACTIVATE' && (
            <div className="space-y-4">
              <h1 className="text-base font-bold text-[#0B2239]">Activate Organisation / User Account</h1>
              <input
                type="text"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Paste single-use activation token"
                className="w-full border border-slate-300 rounded-sm px-3 py-1.5 text-xs font-mono"
              />
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Choose password (min 8 chars)"
                className="w-full border border-slate-300 rounded-sm px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => activateMut.mutate({ token: tokenInput, password: newPassword })}
                className="w-full py-2 bg-teal-700 text-white rounded-sm text-xs font-semibold"
              >
                Activate Account
              </button>
              <button type="button" onClick={() => setMode('LOGIN')} className="text-xs text-teal-700 hover:underline">
                ← Return to Sign In
              </button>
            </div>
          )}
        </div>

        {/* Right: Development-Only Test Identities (hidden automatically in production) */}
        <div className="lg:col-span-5 bg-[#0B2239] p-6 space-y-3 border-t lg:border-t-0 lg:border-l border-slate-700/80">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-teal-300">
            <UserCheck className="w-4 h-4" />
            <span>RBAC &amp; Geographic Scope</span>
          </div>
          <p className="text-[11px] text-slate-300 leading-relaxed">
            Every account resolves server-side role permissions, organisation membership, and strict city/zone/ward/building/sensor isolation.
          </p>

          {devAccountsQuery.data?.enabled ? (
            <div className="space-y-2 pt-2 border-t border-slate-700">
              <div className="text-[10px] font-mono uppercase text-amber-300 font-bold">
                Dev Test Identities (Click to Fill · Pass: {devAccountsQuery.data.testPasswordHint})
              </div>
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {devAccountsQuery.data.accounts.map((acc) => (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => {
                      setMode('LOGIN');
                      setEmail(acc.email);
                      setPassword(devAccountsQuery.data?.testPasswordHint ?? '');
                    }}
                    className="w-full text-left p-2 rounded-sm bg-[#133252] hover:bg-slate-800 border border-slate-700 text-xs transition-colors"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-white truncate">{ROLE_LABELS[acc.role]}</span>
                      <span className="font-mono text-[9px] px-1 py-0.5 bg-teal-900/80 text-teal-200 rounded-sm">
                        {acc.assignedBuildingId ?? acc.assignedWardId ?? acc.assignedZoneLabel ?? acc.assignedCityId}
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-300 truncate">{acc.email}</div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="p-3 bg-slate-900/60 border border-slate-700 rounded-sm text-[11px] text-slate-400">
              Production authentication active. Contact your City Administrator or Platform Operator for account provisioning.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
