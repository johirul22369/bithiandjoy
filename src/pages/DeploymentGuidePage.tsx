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
          Production Deployment &amp; Domain Guide
        </h1>
        <p className="text-sm text-[#524E46] mt-2">
          Honest checklist for connecting <strong>joyandbithi.com</strong>, configuring Bangladesh merchant
          payment credentials, and enabling business email notifications.
        </p>
      </div>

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
        <p className="text-xs text-[#6B665C]">
          Note: joyandbithi.com is not connected automatically in preview. Complete these DNS steps at your
          domain registrar after deploying to Cloud Run / Firebase App Hosting:
        </p>
        <ol className="list-decimal pl-5 space-y-2 text-xs leading-relaxed">
          <li>Build production bundle with <code>npm run build</code> and start server via <code>npm start</code>.</li>
          <li>Map <strong>joyandbithi.com</strong> and <strong>www.joyandbithi.com</strong> in your Cloud Run custom domain mapping panel.</li>
          <li>Add the issued <code>A</code> / <code>AAAA</code> records for apex <code>@</code> and <code>CNAME</code> for <code>www</code> in your DNS registrar.</li>
          <li>Wait for managed HTTPS/TLS certificate provisioning (15–30 minutes) and add <code>joyandbithi.com</code> to Firebase Authentication Authorized Domains.</li>
        </ol>
      </section>

      {/* Environment Variables */}
      <section className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-3">
        <h2 className="font-display text-2xl font-semibold text-[#141414] flex items-center gap-2">
          <Server className="w-5 h-5 text-[#C6A25A]" />
          <span>Required Server Environment Secrets</span>
        </h2>
        <pre className="p-4 rounded-lg bg-[#141414] text-[#EAE4D7] text-xs font-mono overflow-x-auto leading-relaxed">
{`ADMIN_PASSCODE=<strong-owner-passcode>
ADMIN_TOTP_SECRET=<base32-authenticator-secret>
BKASH_APP_KEY=<bkash-merchant-app-key>
BKASH_APP_SECRET=<bkash-merchant-app-secret>
BKASH_USERNAME=<bkash-username>
BKASH_PASSWORD=<bkash-password>
NAGAD_MERCHANT_ID=<nagad-merchant-id>
NAGAD_PRIVATE_KEY=<nagad-rsa-private-key>
ROCKET_MERCHANT_ID=<rocket-merchant-id>
ROCKET_SECRET_KEY=<rocket-secret-key>
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=asjoy22369@gmail.com
SMTP_PASS=<gmail-app-password>`}
        </pre>
      </section>

      <section className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-2 text-xs text-[#4A463E]">
        <h2 className="font-display text-xl font-semibold text-[#141414] flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#C6A25A]" />
          <span>Security &amp; Firestore Checklist</span>
        </h2>
        <p className="flex items-center gap-2">
          <Mail className="w-4 h-4 text-[#C6A25A]" />
          Business alerts are configured to target <strong>asjoy22369@gmail.com</strong> once SMTP secrets are provided.
        </p>
        <p>
          Firestore Security Rules (`firestore.rules`) are verified with `@firebase/eslint-plugin-security-rules` and enforce server-timestamped writes, PII isolation, and admin-only mutations.
        </p>
      </section>
    </main>
  );
};
