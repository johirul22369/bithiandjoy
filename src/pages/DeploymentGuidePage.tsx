import React from 'react';
import { Globe, Mail, ShieldCheck, Wallet } from 'lucide-react';

export const DeploymentGuidePage: React.FC = () => {
  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-8 py-12 space-y-8">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-[#7A6332]">JOY &amp; BITHI Operations</p>
        <h1 className="font-display text-4xl font-semibold text-[#141414] mt-1">
          Production Deployment &amp; Vercel Setup Guide
        </h1>
        <p className="text-sm text-[#524E46] mt-2 leading-relaxed">
          Checklist for running <strong>joyandbithi.com</strong> on Vercel or Cloud Run and configuring Firebase
          Authorized Domains for Owner Google Sign-In.
        </p>
      </div>

      <section className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-3 text-sm text-[#3D3A35]">
        <h2 className="font-display text-2xl font-semibold text-[#141414] flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#C6A25A]" />
          <span>Vercel-এ অ্যাডমিন লগইন চালুর সহজ ধাপ</span>
        </h2>
        <ol className="list-decimal pl-5 space-y-2 text-xs leading-relaxed">
          <li>
            <strong>Firebase Authorized Domains:</strong> Firebase Console -&gt; Authentication -&gt; Settings
            -&gt; Authorized Domains-এ গিয়ে আপনার Vercel ডোমেইন (যেমন <code>bithiandjoy.vercel.app</code>) এবং
            কাস্টম ডোমেইন <code>joyandbithi.com</code> যোগ করুন।
          </li>
          <li>
            <strong>সরাসরি Google Sign-In:</strong> <code>/admin</code> পেজে সরাসরি মালিকের অনুমোদিত Google
            অ্যাকাউন্ট দিয়ে লগইন করা যাবে।
          </li>
          <li>
            <strong>API যাচাই করুন:</strong> ব্রাউজারে <code>/api/health</code> খুললে{' '}
            <code>{`{"ok":true,"runtime":"vercel-serverless"}`}</code> দেখতে পাবেন।
          </li>
        </ol>
      </section>

      <section className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-4">
        <h2 className="font-display text-2xl font-semibold flex items-center gap-2">
          <Wallet className="w-5 h-5 text-[#C6A25A]" />
          <span>Payment Methods (No Merchant Account Needed)</span>
        </h2>
        <div className="divide-y divide-[#F2EDE2] text-sm">
          <div className="py-3 flex items-center justify-between">
            <span>Cash on Delivery (COD · All Bangladesh)</span>
            <span className="text-xs font-semibold text-[#166534]">Ready &amp; Active</span>
          </div>
          <div className="py-3 flex items-center justify-between">
            <span>bKash &amp; Nagad (01334643732 · Personal Send Money)</span>
            <span className="text-xs font-semibold text-[#166534]">Ready &amp; Active</span>
          </div>
        </div>
        <p className="text-xs text-[#524E46]">
          পার্সোনাল বিকাশ বা নগদ নম্বরে (Send Money) পেমেন্ট গ্রহণের জন্য কোনো মার্চেন্ট অ্যাকাউন্টের প্রয়োজন নেই।
        </p>
      </section>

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

      <section className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-2 text-xs text-[#4A463E]">
        <p className="flex items-center gap-2">
          <Mail className="w-4 h-4 text-[#C6A25A]" />
          Business notifications target <strong>asjoy22369@gmail.com</strong>.
        </p>
        <p>
          Firestore Security Rules (<code>firestore.rules</code>) enforce server-timestamped writes, PII isolation, and owner/admin-only catalog &amp; order mutations.
        </p>
      </section>
    </main>
  );
};
