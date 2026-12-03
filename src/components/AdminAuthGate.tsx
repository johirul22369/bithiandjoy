import React, { useState } from 'react';
import { Lock, ShieldAlert } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { BrandLogo } from './BrandLogo';

export const AdminAuthGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    authReady,
    isAdmin,
    signInWithGoogle,
    signInWithGoogleRedirect,
    authError,
    logout,
    settings,
    navigate,
  } = useStore();

  const [googleErr, setGoogleErr] = useState('');
  const [googleLoading, setGoogleLoading] = useState(false);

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

  if (authReady && user && user.emailVerified && isAdmin) {
    return <>{children}</>;
  }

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
            Admin Console
          </p>
          <h1 className="font-display text-3xl font-semibold mt-1">
            Owner Sign-In
          </h1>
        </div>

        {!authReady ? (
          <p className="text-xs text-[#A89F8D]">অ্যাকাউন্ট যাচাই করা হচ্ছে...</p>
        ) : !user ? (
          <div className="space-y-4">
            <p className="text-sm text-[#CFC8BA] leading-relaxed">
              অ্যাডমিন প্যানেল খুলতে আপনার অনুমোদিত মালিকানাধীন Google অ্যাকাউন্ট দিয়ে সাইন-ইন করুন।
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
        ) : (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-red-950/50 border border-red-800/60 text-xs text-red-200 flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 shrink-0 text-red-400" />
              <div>
                <p className="font-semibold">অনুমোদিত নয় ({user.email})</p>
                <p className="mt-1 leading-relaxed">
                  এই Google অ্যাকাউন্টটি অ্যাডমিন হিসেবে অনুমোদিত নয়। অনুগ্রহ করে মালিকের অনুমোদিত Google অ্যাকাউন্ট দিয়ে সাইন-ইন করুন।
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => logout()}
              className="w-full py-2.5 bg-[#2A2823] text-white text-xs font-medium rounded-lg hover:bg-[#38352E]"
            >
              Switch Google Account
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
