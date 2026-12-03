import React, { useEffect, useState } from 'react';
import { KeyRound, Lock, RefreshCw, ShieldAlert, ShieldCheck, Smartphone } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { BrandLogo } from './BrandLogo';

interface AuthStatusResponse {
  authorizedEmail: boolean;
  email: string;
  isEnvConfigured: boolean;
  hasTotpConfigured: boolean;
  needsFirstRunSetup: boolean;
  hasPasscodeSetup?: boolean;
}

export const AdminAuthGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, authReady, isAdmin, signInWithGoogle, logout, adminSessionToken, setAdminSessionToken, navigate } =
    useStore();

  const [statusInfo, setStatusInfo] = useState<AuthStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [statusRetryKey, setStatusRetryKey] = useState(0);
  const [sessionChecking, setSessionChecking] = useState(false);

  // First-run claim state
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [manualSecret, setManualSecret] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);

  // Login verify & Reset state
  const [passcode, setPasscode] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [resetMode, setResetMode] = useState(false);
  const [reset2fa, setReset2fa] = useState(false);
  const [resetSuccessMsg, setResetSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [googleErr, setGoogleErr] = useState('');
  const [googleLoading, setGoogleLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Validate persisted admin session token with server so stale/expired tokens don't stay unlocked
  useEffect(() => {
    if (!authReady || !user || !isAdmin || !adminSessionToken) {
      setSessionChecking(false);
      return;
    }

    let cancelled = false;
    setSessionChecking(true);
    fetch('/api/admin/auth/session-check', {
      method: 'POST',
      headers: { 'x-admin-session': adminSessionToken },
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as { valid?: boolean; email?: string };
        if (!cancelled) {
          if (!res.ok || !data.valid || (data.email && user.email && data.email.toLowerCase() !== user.email.toLowerCase())) {
            setAdminSessionToken(null);
          }
        }
      })
      .catch(() => {
        // Keep current token on transient network issue; user can still re-verify if API rejects
      })
      .finally(() => {
        if (!cancelled) setSessionChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user, isAdmin, adminSessionToken, setAdminSessionToken]);

  useEffect(() => {
    if (!authReady || !user || !isAdmin) {
      setStatusInfo(null);
      setStatusError('');
      return;
    }

    let cancelled = false;
    setStatusLoading(true);
    setStatusError('');
    user
      .getIdToken()
      .then((idToken) =>
        fetch('/api/admin/auth/status', {
          headers: { Authorization: `Bearer ${idToken}` },
        })
      )
      .then(async (r) => {
        const data = (await r.json().catch(() => ({}))) as AuthStatusResponse & { error?: string };
        if (!r.ok) {
          throw new Error(data.error || `Unable to check admin status (HTTP ${r.status}).`);
        }
        return data;
      })
      .then((data) => {
        if (!cancelled) {
          setStatusInfo(data);
          setStatusError('');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setStatusInfo(null);
          setStatusError(err instanceof Error ? err.message : 'Unable to reach admin security service.');
        }
      })
      .finally(() => {
        if (!cancelled) setStatusLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authReady, user, isAdmin, statusRetryKey]);

  const handleGoogleSignIn = async () => {
    setGoogleErr('');
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setGoogleErr(err instanceof Error ? err.message : 'Google sign-in popup was closed or blocked.');
    } finally {
      setGoogleLoading(false);
    }
  };

  if (adminSessionToken && user && isAdmin && !sessionChecking) {
    return <>{children}</>;
  }

  const handleFirstRunClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (newPasscode.length < 8) {
      setErrorMsg('Passcode must be at least 8 characters.');
      return;
    }
    if (newPasscode !== confirmPasscode) {
      setErrorMsg('Passcodes do not match.');
      return;
    }
    if (!user) return;
    setSubmitting(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/auth/bootstrap-claim', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ passcode: newPasscode }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        qrDataUrl?: string;
        manualSecret?: string;
        recoveryCodes?: string[];
      };
      if (!res.ok) throw new Error(data.error || 'Failed to initialize admin security.');
      setQrDataUrl(data.qrDataUrl || '');
      setManualSecret(data.manualSecret || '');
      setRecoveryCodes(data.recoveryCodes || []);
      setPasscode(newPasscode);
      setStatusInfo((prev) => (prev ? { ...prev, needsFirstRunSetup: false, hasTotpConfigured: true } : prev));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Initialization failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setResetSuccessMsg('');
    if (newPasscode.length < 8) {
      setErrorMsg('New passcode must be at least 8 characters.');
      return;
    }
    if (newPasscode !== confirmPasscode) {
      setErrorMsg('New passcodes do not match.');
      return;
    }
    if (!user) return;
    setSubmitting(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/auth/reset-passcode', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          newPasscode,
          totpCode,
          reset2fa,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        success?: boolean;
        regenerated2fa?: boolean;
        qrDataUrl?: string;
        manualSecret?: string;
        recoveryCodes?: string[];
      };
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Passcode reset failed.');
      }
      if (data.regenerated2fa && data.qrDataUrl) {
        setQrDataUrl(data.qrDataUrl);
        setManualSecret(data.manualSecret || '');
        setRecoveryCodes(data.recoveryCodes || []);
      }
      setPasscode(newPasscode);
      setNewPasscode('');
      setConfirmPasscode('');
      setTotpCode('');
      setResetMode(false);
      setResetSuccessMsg('Admin passcode has been reset. Enter your 6-digit authenticator code to unlock.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reset passcode.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!user) return;
    setSubmitting(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/auth/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ passcode, totpCode }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; verified?: boolean; sessionToken?: string };
      if (!res.ok || !data.verified || !data.sessionToken) {
        throw new Error(data.error || 'Verification failed.');
      }
      setAdminSessionToken(data.sessionToken);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to verify credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#141414] text-[#FAF8F4] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-[#1C1C1C] border border-[#2E2C27] rounded-2xl p-7 sm:p-8 space-y-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <BrandLogo variant="dark" />
          <button
            type="button"
            onClick={() => navigate('/')}
            className="text-xs text-[#A89F8D] hover:text-white"
          >
            Storefront
          </button>
        </div>

        <div className="border-t border-[#2E2C27] pt-5">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#C6A25A]">
            Protected Admin Console
          </p>
          <h1 className="font-display text-3xl font-semibold mt-1">
            {resetMode ? 'Reset Admin Passcode' : 'Owner Verification'}
          </h1>
        </div>

        {!authReady || sessionChecking ? (
          <p className="text-xs text-[#A89F8D]">
            {sessionChecking ? 'Verifying admin security session...' : 'Checking Firebase session...'}
          </p>
        ) : !user ? (
          <div className="space-y-4">
            <p className="text-sm text-[#CFC8BA] leading-relaxed">
              Sign in with your authorized owner Google account, followed by your Admin Passcode and
              Authenticator TOTP 2FA code.
            </p>
            {googleErr && (
              <div className="p-3 rounded-lg bg-red-950/50 border border-red-800/60 text-xs text-red-200">
                {googleErr}
              </div>
            )}
            <button
              type="button"
              disabled={googleLoading}
              onClick={handleGoogleSignIn}
              className="w-full py-3 px-5 bg-[#C6A25A] text-[#141414] text-xs font-bold uppercase tracking-[0.16em] rounded-lg hover:bg-[#D5B574] flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Lock className="w-4 h-4" />
              <span>{googleLoading ? 'Opening Google Sign-In...' : 'Sign In with Owner Google Account'}</span>
            </button>
          </div>
        ) : !isAdmin ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-red-950/50 border border-red-800/60 text-xs text-red-200 flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 shrink-0 text-red-400" />
              <div>
                <p className="font-semibold">Unauthorized Account ({user.email})</p>
                <p className="mt-1">
                  This account is not listed in the authorized JOY &amp; BITHI administrator registry.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => logout()}
              className="w-full py-2.5 bg-[#2A2823] text-white text-xs font-medium rounded-lg"
            >
              Switch Google Account
            </button>
          </div>
        ) : statusLoading ? (
          <p className="text-xs text-[#A89F8D]">Checking 2FA enrollment...</p>
        ) : statusError ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-red-950/50 border border-red-800/60 text-xs text-red-200 flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 shrink-0 text-red-400" />
              <div>
                <p className="font-semibold">Admin Security Check Failed</p>
                <p className="mt-1 leading-relaxed">{statusError}</p>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setStatusRetryKey((k) => k + 1)}
                className="flex-1 py-2.5 px-4 bg-[#C6A25A] text-[#141414] text-xs font-bold uppercase tracking-wider rounded-lg inline-flex items-center justify-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
              <button
                type="button"
                onClick={() => logout()}
                className="px-4 py-2.5 bg-[#2A2823] text-white text-xs rounded-lg"
              >
                Switch Account
              </button>
            </div>
          </div>
        ) : statusInfo?.needsFirstRunSetup && !qrDataUrl ? (
          <form onSubmit={handleFirstRunClaim} className="space-y-4">
            <div className="p-3.5 rounded-lg bg-[#25231E] border border-[#3B362B] text-xs text-[#E5DEC9]">
              <p className="font-semibold text-[#C6A25A]">First-Run Owner Security Setup</p>
              <p className="mt-1 leading-relaxed">
                Set your server-hashed admin passcode and enroll Authenticator-App TOTP 2FA. (In
                production, you can also configure <code>ADMIN_PASSCODE</code> and{' '}
                <code>ADMIN_TOTP_SECRET</code> in environment secrets.)
              </p>
            </div>
            <div>
              <label className="block text-xs text-[#CFC8BA] mb-1">Create Owner Passcode (min 8 chars)</label>
              <input
                type="password"
                required
                minLength={8}
                value={newPasscode}
                onChange={(e) => setNewPasscode(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#141414] border border-[#34322C] rounded-lg text-white focus:outline-none focus:border-[#C6A25A]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#CFC8BA] mb-1">Confirm Passcode</label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#141414] border border-[#34322C] rounded-lg text-white focus:outline-none focus:border-[#C6A25A]"
              />
            </div>
            {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 bg-[#C6A25A] text-[#141414] text-xs font-bold uppercase tracking-[0.16em] rounded-lg"
            >
              {submitting ? 'Generating 2FA Secret...' : 'Claim Passcode & Generate 2FA QR'}
            </button>
          </form>
        ) : resetMode ? (
          <form onSubmit={handleResetPasscode} className="space-y-4">
            <div className="p-3.5 rounded-lg bg-[#25231E] border border-[#3B362B] text-xs text-[#E5DEC9]">
              <p className="font-semibold text-[#C6A25A]">Owner Passcode Recovery ({user.email})</p>
              <p className="mt-1 leading-relaxed">
                Your verified Google Owner session authorizes you to set a new Admin Passcode.
                {statusInfo?.isEnvConfigured &&
                  ' Note: ADMIN_PASSCODE secret overrides runtime passcodes in production.'}
              </p>
            </div>
            <div>
              <label className="block text-xs text-[#CFC8BA] mb-1">New Admin Passcode (min 8 chars)</label>
              <input
                type="password"
                required
                minLength={8}
                value={newPasscode}
                onChange={(e) => setNewPasscode(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#141414] border border-[#34322C] rounded-lg text-white focus:outline-none focus:border-[#C6A25A]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#CFC8BA] mb-1">Confirm New Passcode</label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#141414] border border-[#34322C] rounded-lg text-white focus:outline-none focus:border-[#C6A25A]"
              />
            </div>
            {!reset2fa && statusInfo?.hasTotpConfigured && (
              <div>
                <label className="block text-xs text-[#CFC8BA] mb-1">
                  Current 6-Digit Authenticator Code (or Recovery Code)
                </label>
                <input
                  type="text"
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="123456"
                  className="w-full px-3.5 py-2.5 text-sm font-mono tracking-widest bg-[#141414] border border-[#34322C] rounded-lg text-white focus:outline-none focus:border-[#C6A25A]"
                />
              </div>
            )}
            <label className="flex items-center gap-2 text-xs text-[#CFC8BA] cursor-pointer">
              <input
                type="checkbox"
                checked={reset2fa}
                onChange={(e) => setReset2fa(e.target.checked)}
                className="accent-[#C6A25A]"
              />
              <span>Lost authenticator? Re-enroll a new 2FA QR code</span>
            </label>
            {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 py-3 bg-[#C6A25A] text-[#141414] text-xs font-bold uppercase tracking-[0.16em] rounded-lg"
              >
                {submitting ? 'Resetting...' : 'Reset Passcode'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setResetMode(false);
                  setErrorMsg('');
                }}
                className="px-4 py-3 bg-[#2A2823] text-white text-xs rounded-lg"
              >
                Back
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleVerify2FA} className="space-y-4">
            {qrDataUrl && (
              <div className="p-4 rounded-xl bg-white text-[#141414] space-y-3 text-center">
                <p className="text-xs font-semibold flex items-center justify-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-[#7A6332]" />
                  <span>Scan with Google Authenticator or Authy</span>
                </p>
                <img src={qrDataUrl} alt="TOTP 2FA QR Code" className="mx-auto w-44 h-44" />
                <p className="text-[11px] font-mono bg-[#FAF8F4] p-2 rounded border border-[#E5DEC9] break-all">
                  Secret: {manualSecret}
                </p>
                {recoveryCodes.length > 0 && (
                  <div className="text-left text-[11px] bg-[#FAF8F4] p-2.5 rounded border border-[#E5DEC9]">
                    <p className="font-semibold mb-1">One-Time Backup Recovery Codes (save safely):</p>
                    <div className="grid grid-cols-2 gap-1 font-mono">
                      {recoveryCodes.map((c) => (
                        <span key={c}>{c}</span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {resetSuccessMsg && (
              <p className="text-xs text-emerald-300 bg-emerald-950/50 border border-emerald-800/60 p-3 rounded-lg">
                {resetSuccessMsg}
              </p>
            )}

            <div className="text-xs text-[#B8B1A3] flex items-center justify-between">
              <span>Verified Google User: {user.email}</span>
              <button type="button" onClick={() => logout()} className="underline hover:text-white">
                Switch
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs text-[#CFC8BA]">Admin Passcode</label>
                <button
                  type="button"
                  onClick={() => {
                    setResetMode(true);
                    setErrorMsg('');
                    setNewPasscode('');
                    setConfirmPasscode('');
                  }}
                  className="text-[11px] text-[#C6A25A] hover:underline"
                >
                  Forgot / Reset Passcode?
                </button>
              </div>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#8A857B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter owner passcode"
                  className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#141414] border border-[#34322C] rounded-lg text-white focus:outline-none focus:border-[#C6A25A]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#CFC8BA] mb-1">
                6-Digit Authenticator Code (or Recovery Code)
              </label>
              <input
                type="text"
                required
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="123456"
                className="w-full px-3.5 py-2.5 text-sm font-mono tracking-widest bg-[#141414] border border-[#34322C] rounded-lg text-white focus:outline-none focus:border-[#C6A25A]"
              />
            </div>

            {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 bg-[#C6A25A] text-[#141414] text-xs font-bold uppercase tracking-[0.16em] rounded-lg hover:bg-[#D5B574] flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{submitting ? 'Verifying 2FA...' : 'Unlock Admin Dashboard'}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
