import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { BrandLogo } from './BrandLogo';

interface AuthStatusResponse {
  authorizedEmail: boolean;
  email: string;
  isEnvConfigured: boolean;
  isEnvPasscodeConfigured?: boolean;
  isEnvTotpConfigured?: boolean;
  isEnvTotpValid?: boolean;
  hasTotpConfigured: boolean;
  needsFirstRunSetup: boolean;
  needsEnvSetup?: boolean;
  hasPasscodeSetup?: boolean;
  runningOnVercel?: boolean;
  isSessionSecretConfigured?: boolean;
}

export const AdminAuthGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    authReady,
    isAdmin,
    signInWithGoogle,
    signInWithGoogleRedirect,
    authError,
    logout,
    adminSessionToken,
    setAdminSessionToken,
    settings,
    navigate,
  } = useStore();

  const [statusInfo, setStatusInfo] = useState<AuthStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [statusRetryKey, setStatusRetryKey] = useState(0);
  const [sessionChecking, setSessionChecking] = useState(false);
  const [sessionNotice, setSessionNotice] = useState('');

  // Track freshly issued token in this mount so we don't kick ourselves out on an immediate redundant check
  const verifiedTokenRef = useRef<string | null>(null);

  // First-run / TOTP generator state
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [manualSecret, setManualSecret] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [copiedSecret, setCopiedSecret] = useState(false);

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
  const [generatingTotp, setGeneratingTotp] = useState(false);

  // Validate pre-existing persisted admin session token with server on mount/refresh
  useEffect(() => {
    if (!authReady || !user || !isAdmin || !adminSessionToken) {
      setSessionChecking(false);
      return;
    }

    if (verifiedTokenRef.current === adminSessionToken) {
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
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          throw new Error('NON_JSON_API');
        }
        const data = (await res.json().catch(() => ({}))) as { valid?: boolean; email?: string };
        if (!cancelled) {
          if (
            !res.ok ||
            !data.valid ||
            (data.email && user.email && data.email.toLowerCase() !== user.email.toLowerCase())
          ) {
            setAdminSessionToken(null);
            setSessionNotice(
              'আগের অ্যাডমিন সেশনের মেয়াদ শেষ হয়েছে অথবা সার্ভার পুনরায় চালু হয়েছে। অনুগ্রহ করে পাসকোড ও ৬-ডিজিট কোড দিয়ে আবার আনলক করুন।'
            );
          } else {
            verifiedTokenRef.current = adminSessionToken;
          }
        }
      })
      .catch(() => {
        // On transient/non-JSON API issue, clear stale token and show clear gate form rather than hanging
        if (!cancelled) {
          setAdminSessionToken(null);
        }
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
        const contentType = r.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          throw new Error(
            'সার্ভার থেকে /api/admin/auth/status রেসপন্স পাওয়া যায়নি। Vercel ডিপ্লয়মেন্টে vercel.json এবং api/index.ts সিঙ্ক করে পুনরায় ডিপ্লয় করুন।'
          );
        }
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

  const handleGoogleRedirectSignIn = async () => {
    setGoogleErr('');
    setGoogleLoading(true);
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      setGoogleErr(err instanceof Error ? err.message : 'Unable to start Google redirect sign-in.');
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

  const handleGenerateTotpForEnv = async () => {
    setErrorMsg('');
    if (!user) return;
    if (!passcode.trim()) {
      setErrorMsg('প্রথমে আপনার নির্ধারিত ADMIN_PASSCODE বক্সে লিখুন, তারপর 2FA সিক্রেট তৈরি করুন।');
      return;
    }
    setGeneratingTotp(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/auth/generate-totp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ passcode }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        qrDataUrl?: string;
        manualSecret?: string;
      };
      if (!res.ok || !data.manualSecret) {
        throw new Error(data.error || 'Unable to generate TOTP secret.');
      }
      setQrDataUrl(data.qrDataUrl || '');
      setManualSecret(data.manualSecret);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate TOTP secret.');
    } finally {
      setGeneratingTotp(false);
    }
  };

  const handleCopySecret = async () => {
    if (!manualSecret) return;
    try {
      await navigator.clipboard.writeText(manualSecret);
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2500);
    } catch {
      // clipboard blocked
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
    setSessionNotice('');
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
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error('Server API returned an invalid response. Please ensure Vercel /api functions are deployed.');
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string; verified?: boolean; sessionToken?: string };
      if (!res.ok || !data.verified || !data.sessionToken) {
        throw new Error(data.error || 'Verification failed.');
      }
      verifiedTokenRef.current = data.sessionToken;
      setAdminSessionToken(data.sessionToken);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to verify credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const combinedGoogleErr = googleErr || authError;
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';

  return (
    <div className="min-h-screen bg-[#141414] text-[#FAF8F4] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-[#1C1C1C] border border-[#2E2C27] rounded-2xl p-7 sm:p-8 space-y-6 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <BrandLogo
            variant="dark"
            brandName={settings.brandName}
            tagline={settings.tagline}
            customLogoUrl={settings.logoDarkUrl}
          />
          <button
            type="button"
            onClick={() => navigate('/')}
            className="text-xs text-[#A89F8D] hover:text-white shrink-0"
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

        {sessionNotice && (
          <div className="p-3 rounded-lg bg-amber-950/50 border border-amber-700/60 text-xs text-amber-200 leading-relaxed">
            {sessionNotice}
          </div>
        )}

        {!authReady || sessionChecking ? (
          <p className="text-xs text-[#A89F8D]">
            {sessionChecking ? 'Verifying admin security session...' : 'Checking Firebase session...'}
          </p>
        ) : !user ? (
          <div className="space-y-4">
            <p className="text-sm text-[#CFC8BA] leading-relaxed">
              প্রথমে আপনার অনুমোদিত মালিকানাধীন Google অ্যাকাউন্ট দিয়ে সাইন-ইন করুন, এরপর Admin Passcode এবং
              Authenticator 2FA কোড দিন।
            </p>
            {combinedGoogleErr && (
              <div className="p-3.5 rounded-lg bg-red-950/50 border border-red-800/60 text-xs text-red-200 space-y-1.5 leading-relaxed">
                <p className="font-semibold text-red-100">সাইন-ইন ত্রুটি</p>
                <p>{combinedGoogleErr}</p>
                {currentHost && (
                  <p className="text-[11px] text-amber-200 font-mono pt-1">
                    Current Domain: {currentHost}
                  </p>
                )}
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
            <button
              type="button"
              disabled={googleLoading}
              onClick={handleGoogleRedirectSignIn}
              className="w-full py-2.5 px-4 bg-[#26241F] border border-[#3B372E] text-[#EAE4D7] text-xs font-medium rounded-lg hover:border-[#C6A25A] transition-colors disabled:opacity-60"
            >
              Popup কাজ না করলে Redirect দিয়ে Google Sign-In করুন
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
                production, configure <code>ADMIN_PASSCODE</code>, <code>ADMIN_TOTP_SECRET</code>, and{' '}
                <code>SESSION_SECRET</code> in Vercel environment variables.)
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
                {(statusInfo?.isEnvConfigured || statusInfo?.runningOnVercel)
                  ? 'আপনার পাসকোড ও TOTP সিক্রেট Vercel Environment Variables থেকে নিয়ন্ত্রিত হয়। পরিবর্তন করতে Vercel Settings -> Environment Variables-এ ADMIN_PASSCODE ও ADMIN_TOTP_SECRET আপডেট করে Redeploy করুন।'
                  : 'Your verified Google Owner session authorizes you to set a new Admin Passcode.'}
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
            {/* Live Vercel / Server Env Status Banner */}
            {statusInfo && (statusInfo.runningOnVercel || statusInfo.needsEnvSetup || !statusInfo.hasTotpConfigured) && (
              <div className="p-3.5 rounded-xl bg-[#25231E] border border-[#3B362B] text-[11px] text-[#E5DEC9] space-y-2">
                <p className="font-semibold text-[#C6A25A]">
                  {statusInfo.runningOnVercel ? 'Vercel Environment Sync Status' : 'Server Security Status'}
                </p>
                <div className="grid grid-cols-1 gap-1 font-mono">
                  <div className="flex items-center justify-between">
                    <span>ADMIN_PASSCODE</span>
                    <span className={statusInfo.isEnvPasscodeConfigured || statusInfo.hasPasscodeSetup ? 'text-emerald-400' : 'text-red-400'}>
                      {statusInfo.isEnvPasscodeConfigured ? 'Synced' : statusInfo.hasPasscodeSetup ? 'Local Claimed' : 'Missing'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>ADMIN_TOTP_SECRET</span>
                    <span
                      className={
                        statusInfo.isEnvTotpValid || statusInfo.hasTotpConfigured
                          ? 'text-emerald-400'
                          : statusInfo.isEnvTotpConfigured
                            ? 'text-amber-400'
                            : 'text-red-400'
                      }
                    >
                      {statusInfo.isEnvTotpValid
                        ? 'Synced & Valid'
                        : statusInfo.isEnvTotpConfigured
                          ? 'Invalid Base32'
                          : statusInfo.hasTotpConfigured
                            ? 'Local Claimed'
                            : 'Missing'}
                    </span>
                  </div>
                  {statusInfo.runningOnVercel && (
                    <div className="flex items-center justify-between">
                      <span>SESSION_SECRET</span>
                      <span className={statusInfo.isSessionSecretConfigured ? 'text-emerald-400' : 'text-amber-300'}>
                        {statusInfo.isSessionSecretConfigured ? 'Synced' : 'Recommended (Add in Vercel)'}
                      </span>
                    </div>
                  )}
                </div>
                {(!statusInfo.isEnvPasscodeConfigured || !statusInfo.isEnvTotpValid) && statusInfo.runningOnVercel && (
                  <p className="text-[#CFC8BA] leading-relaxed pt-1 border-t border-[#3B362B]">
                    Vercel ড্যাশবোর্ডে Settings -&gt; Environment Variables-এ এই ভেরিয়েবলগুলো যোগ করে অবশ্যই{' '}
                    <strong>Redeploy</strong> করুন।
                  </p>
                )}
              </div>
            )}

            {qrDataUrl && (
              <div className="p-4 rounded-xl bg-white text-[#141414] space-y-3 text-center">
                <p className="text-xs font-semibold flex items-center justify-center gap-1.5">
                  <Smartphone className="w-4 h-4 text-[#7A6332]" />
                  <span>Scan with Google Authenticator or Authy</span>
                </p>
                <img src={qrDataUrl} alt="TOTP 2FA QR Code" className="mx-auto w-44 h-44" />
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono bg-[#FAF8F4] p-2 rounded border border-[#E5DEC9]">
                  <span className="truncate">ADMIN_TOTP_SECRET: {manualSecret}</span>
                  <button
                    type="button"
                    onClick={handleCopySecret}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#141414] text-white shrink-0"
                  >
                    {copiedSecret ? <CheckCircle2 className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedSecret ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                {statusInfo?.runningOnVercel && (
                  <p className="text-[11px] text-[#524E46] text-left leading-relaxed">
                    উপরের <code>ADMIN_TOTP_SECRET</code> কপি করে Vercel Environment Variables-এ বসিয়ে Redeploy করলে
                    স্ক্যান করা কোড দিয়েই সবসময় লগইন করতে পারবেন।
                  </p>
                )}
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

            {statusInfo?.isEnvPasscodeConfigured && !statusInfo.hasTotpConfigured && (
              <div className="pt-1">
                <button
                  type="button"
                  disabled={generatingTotp}
                  onClick={handleGenerateTotpForEnv}
                  className="w-full py-2 px-3 bg-[#26241F] border border-[#C6A25A]/50 text-[#EAE4D7] text-xs rounded-lg hover:border-[#C6A25A]"
                >
                  {generatingTotp
                    ? 'Generating 2FA Secret...'
                    : 'Generate Valid ADMIN_TOTP_SECRET + QR Code for Vercel'}
                </button>
              </div>
            )}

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
