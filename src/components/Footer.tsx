import React from 'react';
import { MessageCircle, Send, Mail, MapPin, ShieldCheck } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { BrandLogo } from './BrandLogo';
import { toInternationalWhatsApp } from '../lib/formatters';

export const Footer: React.FC = () => {
  const { settings, categories, navigate } = useStore();
  const intlWa = toInternationalWhatsApp(settings.whatsappNumber || '01334643732').replace('+', '');

  return (
    <footer className="bg-[#141414] text-[#EAE4D7] border-t border-[#2A2823] no-print">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10 pb-12 border-b border-[#2A2823]">
          {/* Brand Column */}
          <div className="space-y-4">
            <BrandLogo
              variant="dark"
              brandName={settings.brandName}
              tagline={settings.tagline}
              customLogoUrl={settings.logoDarkUrl}
            />
            <p className="text-sm text-[#B8B1A3] leading-relaxed max-w-xs">
              Contemporary Bangladeshi fashion and winter outerwear crafted with timeless tailoring,
              honest fabrics, and nationwide doorstep delivery.
            </p>
            <div className="flex items-center gap-2 text-xs text-[#C6A25A]">
              <MapPin className="w-4 h-4 shrink-0" />
              <span>Dhaka, Bangladesh · joyandbithi.com</span>
            </div>
          </div>

          {/* Dynamic Categories */}
          <div>
            <h3 className="text-xs uppercase tracking-[0.2em] text-[#C6A25A] mb-4 font-semibold">
              Collections
            </h3>
            <ul className="space-y-2.5 text-sm text-[#CFC8BA]">
              {categories
                .filter((c) => c.isActive)
                .slice(0, 6)
                .map((cat) => (
                  <li key={cat.id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/shop?cat=${cat.id}`)}
                      className="hover:text-white transition-colors text-left"
                    >
                      {cat.name}
                    </button>
                  </li>
                ))}
            </ul>
          </div>

          {/* Customer Care */}
          <div>
            <h3 className="text-xs uppercase tracking-[0.2em] text-[#C6A25A] mb-4 font-semibold">
              Customer Care
            </h3>
            <ul className="space-y-2.5 text-sm text-[#CFC8BA]">
              <li>
                <button type="button" onClick={() => navigate('/track')} className="hover:text-white transition-colors">
                  Track Your Order
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/account')} className="hover:text-white transition-colors">
                  My Account &amp; Wishlist
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/checkout')} className="hover:text-white transition-colors">
                  Checkout &amp; Delivery Info
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('/deployment-guide')} className="hover:text-white transition-colors">
                  Production Setup &amp; Domain Guide
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('/admin')}
                  className="inline-flex items-center gap-1.5 text-[#A89F8D] hover:text-[#C6A25A] transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Owner Admin Portal</span>
                </button>
              </li>
            </ul>
          </div>

          {/* Strict 2-Channel Support: WhatsApp & Telegram Only */}
          <div>
            <h3 className="text-xs uppercase tracking-[0.2em] text-[#C6A25A] mb-4 font-semibold">
              Direct Concierge Support
            </h3>
            <div className="space-y-3 text-sm">
              <a
                href={`https://wa.me/${intlWa}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 p-3 rounded-lg bg-[#1E1E1E] border border-[#2E2C27] hover:border-[#C6A25A] transition-colors"
              >
                <MessageCircle className="w-4 h-4 text-[#C6A25A] shrink-0" />
                <div>
                  <p className="text-xs text-[#A89F8D]">WhatsApp Support</p>
                  <p className="font-medium text-white tabular-nums">
                    {toInternationalWhatsApp(settings.whatsappNumber || '01334643732')}
                  </p>
                </div>
              </a>

              <a
                href={settings.telegramUrl || 'https://t.me/BDT588'}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 p-3 rounded-lg bg-[#1E1E1E] border border-[#2E2C27] hover:border-[#C6A25A] transition-colors"
              >
                <Send className="w-4 h-4 text-[#C6A25A] shrink-0" />
                <div>
                  <p className="text-xs text-[#A89F8D]">Telegram Concierge</p>
                  <p className="font-medium text-white">{settings.telegramUsername || '@BDT588'}</p>
                </div>
              </a>

              <a
                href={`mailto:${settings.supportEmail || 'asjoy22369@gmail.com'}`}
                className="flex items-center gap-2 text-xs text-[#B8B1A3] hover:text-white pt-1"
              >
                <Mail className="w-3.5 h-3.5 text-[#C6A25A]" />
                <span>{settings.supportEmail || 'asjoy22369@gmail.com'}</span>
              </a>
            </div>
          </div>
        </div>

        {/* Quiet Copyright & Payment Acceptance */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#9C9486]">
          <p>
            © {new Date().getFullYear()} {settings.brandName} — {settings.tagline}. All rights reserved.
          </p>
          <p className="text-center sm:text-right">
            Accepted in Bangladesh (BDT ৳): Cash on Delivery
            {settings.paymentMethods?.bkash?.enabled !== false &&
              ` · bKash (${settings.paymentMethods?.bkash?.accountNumber || '01334643732'})`}
            {settings.paymentMethods?.nagad?.enabled !== false &&
              ` · Nagad (${settings.paymentMethods?.nagad?.accountNumber || '01334643732'})`}
          </p>
        </div>
      </div>
    </footer>
  );
};
