import React, { useEffect, useState } from 'react';
import { KeyRound, ShieldCheck, Smartphone, Loader2, Terminal } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { apiRequest } from '../lib/api.js';

export function LoginPage() {
  const { login } = useAuth();
  const { showToast } = useToast();
  const [code, setCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState({ configured: true, label: 'Vaibhav Verma' });

  useEffect(() => {
    apiRequest('/auth/status')
      .then((res) => setStatus(res))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await login(code.trim());
      if (res.usedRecoveryCode) {
        showToast(
          `Signed in with recovery code (${res.remainingRecoveryCodes} remaining).`,
          'info'
        );
      } else {
        showToast('Signed in with Google Authenticator', 'success');
      }
    } catch (err) {
      showToast(err.message || 'Authentication failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-100 via-indigo-50/40 to-slate-100 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-xl bg-brand-600 text-white flex items-center justify-center font-bold text-lg shadow-sm">
            CP
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">CareerPilot AI</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Single-Admin Authenticator Login ({status.label})
            </p>
          </div>
        </div>

        {!status.configured && (
          <div className="mb-5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold">
              <Terminal className="w-4 h-4 shrink-0" />
              <span>Authenticator Setup Required</span>
            </div>
            <p>
              Run <code className="font-mono font-semibold">npm run setup-admin</code> in your
              terminal and scan the QR code with Google Authenticator.
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {useRecovery ? 'Offline One-Time Recovery Code' : 'Google Authenticator 6-Digit Code'}
            </label>
            <div className="relative">
              {useRecovery ? (
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              ) : (
                <Smartphone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              )}
              <input
                type="text"
                required
                autoFocus
                autoComplete="one-time-code"
                inputMode={useRecovery ? 'text' : 'numeric'}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder={useRecovery ? 'XXXX-XXXX' : '123456'}
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tracking-widest font-mono focus:outline-none focus:ring-2 focus:ring-brand-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || !code.trim()}
            className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white font-medium text-sm flex items-center justify-center gap-2 transition-colors"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{submitting ? 'Verifying...' : 'Verify & Sign In'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setUseRecovery((v) => !v);
              setCode('');
            }}
            className="w-full text-xs text-brand-600 dark:text-brand-400 hover:underline text-center pt-1"
          >
            {useRecovery
              ? 'Use Google Authenticator 6-digit code instead'
              : 'Lost access to phone? Use an offline recovery code'}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Passwordless TOTP single-admin access • Manual approval always enforced</span>
        </div>
      </div>
    </div>
  );
}
