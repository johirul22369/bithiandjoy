import React, { useEffect, useState } from 'react';
import { Globe, KeyRound, Mail, ShieldCheck, Server } from 'lucide-react';

export const DeploymentGuidePage: React.FC = () => {
  const [status, setStatus] = useState<Record<string, { configured?: boolean; status?: string }> | null>(null);

  useEffect(() => {
    fetch('/api/payments/status')
      .then((r) => r.json())
      .then((d) => setStatus(d))
      .catch(() => setStatus(null));
  }, []);

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-8 py-12 space-y-8">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-[#7A6332]">JOY &amp; BITHI Operations</p>
        <h1 className="font-display text-4xl font-semibold text-[#141414] mt-1">
          Production Deployment &amp; Vercel Setup Guide
        </h1>
        <p className="text-sm text-[#524E46] mt-2 leading-relaxed">
          Honest checklist for running <strong>joyandbithi.com</strong> on Vercel or Cloud Run, syncing admin
          login secrets, and configuring Firebase Authorized Domains.
        </p>
      </div>

      {/* Vercel Admin Login Fix Checklist */}
      <section className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-3 text-sm text-[#3D3A35]">
        <h2 className="font-display text-2xl font-semibold text-[#141414] flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#C6A25A]" />
          <span>Vercel-এ অ্যাডমিন লগইন চালুর ৪টি ধাপ</span>
        </h2>
        <ol className="list-decimal pl-5 space-y-2 text-xs leading-relaxed">
          <li>
            <strong>Vercel Environment Variables যোগ করুন:</strong> Vercel Project -&gt; Settings -&gt; Environment
            Variables-এ নিচের ৩টি ভেরিয়েবল Production/Preview সব এনভায়রনমেন্টে যোগ করুন:{' '}
            <code>ADMIN_PASSCODE</code> (কমপক্ষে ৮ অক্ষর), <code>ADMIN_TOTP_SECRET</code> (Authenticator
            অ্যাপের Base32 সিক্রেট, কোনো স্পেস ছাড়া), এবং <code>SESSION_SECRET</code> (যেকোনো ৩২+ অক্ষরের র‍্যান্ডম কী)।
          </li>
          <li>
            <strong>Firebase Authorized Domains:</strong> Firebase Console -&gt; Authentication -&gt; Settings
            -&gt; Authorized Domains-এ গিয়ে আপনার Vercel ডোমেইন (যেমন <code>your-project.vercel.app</code>) এবং
            কাস্টম ডোমেইন <code>joyandbithi.com</code> যোগ করুন, নাহলে Google Sign-In পপ-আপ খুলতেই বন্ধ হয়ে যাবে।
          </li>
          <li>
            <strong>Redeploy করুন:</strong> Environment Variables সেভ করার পর Vercel-এ অবশ্যই সর্বশেষ কমিটটি
            নতুন করে <strong>Redeploy</strong> করুন (শুধু সেভ করলে পুরোনো বিল্ডে নতুন ভেরিয়েবল আসে না)।
          </li>
          <li>
            <strong>API যাচাই করুন:</strong> ব্রাউজারে <code>/api/health</code> খুললে{' '}
            <code>{`{"ok":true,"runtime":"vercel-serverless"}`}</code> দেখতে পাবেন।
          </li>
        </ol>
      </section>

      {/* Live Integration Readiness */}
      <section className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-4">
        <h2 className="font-display text-2xl font-semibold flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-[#C6A25A]" />
          <span>Integrations Requiring Merchant Credentials</span>
        </h2>
        <div className="divide-y divide-[#F2EDE2] text-sm">
          <div className="py-3 flex items-center justify-between">
            <span>Cash on Delivery (COD)</span>
            <span className="text-xs font-semibold text-[#166534]">Ready &amp; Active</span>
          </div>
          <div className="py-3 flex items-center justify-between">
            <span>bKash &amp; Nagad (01334643732 · AI TrxID Auto-Confirm)</span>
            <span className="text-xs font-semibold text-[#166534]">Ready &amp; Active</span>
          </div>
          {(['bkash', 'nagad', 'rocket', 'smtp'] as const).map((key) => {
            const ready = Boolean(status?.[key]?.configured);
            return (
              <div key={key} className="py-3 flex items-center justify-between">
                <span className="capitalize">
                  {key === 'smtp'
                    ? 'Email Notifications (asjoy22369@gmail.com)'
                    : `${key} Tokenized Redirect API (Optional)`}
                </span>
                <span className={`text-xs font-semibold ${ready ? 'text-[#166534]' : 'text-[#6B665C]'}`}>
                  {ready ? 'Configured' : 'Optional Env Keys Not Set'}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Custom Domain & DNS */}
      <section className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-3 text-sm text-[#3D3A35]">
        <h2 className="font-display text-2xl font-semibold text-[#141414] flex items-center gap-2">
          <Globe className="w-5 h-5 text-[#C6A25A]" />
          <span>Connecting Custom Domain: joyandbithi.com</span>
        </h2>
        <ol className="list-decimal pl-5 space-y-2 text-xs leading-relaxed">
          <li>Add <strong>joyandbithi.com</strong> and <strong>www.joyandbithi.com</strong> in Vercel Domains (or Cloud Run domain mapping).</li>
          <li>Add the issued <code>A</code> / <code>CNAME</code> records in your DNS registrar.</li>
          <li>Add <code>joyandbithi.com</code> to Firebase Authentication -&gt; Settings -&gt; Authorized Domains.</li>
        </ol>
      </section>

      {/* Environment Variables */}
      <section className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-3">
        <h2 className="font-display text-2xl font-semibold text-[#141414] flex items-center gap-2">
          <Server className="w-5 h-5 text-[#C6A25A]" />
          <span>Required Server Environment Variables</span>
        </h2>
        <pre className="p-4 rounded-lg bg-[#141414] text-[#EAE4D7] text-xs font-mono overflow-x-auto leading-relaxed">
{`ADMIN_PASSCODE=<strong-owner-passcode-min-8-chars>
ADMIN_TOTP_SECRET=<base32-authenticator-secret-no-spaces>
SESSION_SECRET=<random-64-char-hex-string-for-vercel-sessions>
GEMINI_API_KEY=<google-gemini-api-key>
BKASH_APP_KEY=<optional-bkash-merchant-app-key>
BKASH_APP_SECRET=<optional-bkash-merchant-app-secret>
BKASH_USERNAME=<optional-bkash-username>
BKASH_PASSWORD=<optional-bkash-password>
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=asjoy22369@gmail.com
SMTP_PASS=<gmail-app-password>`}
        </pre>
      </section>

      <section className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-2 text-xs text-[#4A463E]">
        <p className="flex items-center gap-2">
          <Mail className="w-4 h-4 text-[#C6A25A]" />
          Business alerts are configured to target <strong>asjoy22369@gmail.com</strong> once SMTP secrets are provided.
        </p>
        <p>
          Firestore Security Rules (<code>firestore.rules</code>) enforce server-timestamped writes, PII isolation, and owner/admin-only catalog &amp; order mutations.
        </p>
      </section>
    </main>
  );
};
