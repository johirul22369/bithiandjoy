import React from 'react';
import { MessageCircle, Send } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { toInternationalWhatsApp } from '../lib/formatters';

export const SupportFloatingButtons: React.FC = () => {
  const { settings, route } = useStore();
  if (route.startsWith('/admin')) return null;

  const intlWa = toInternationalWhatsApp(settings.whatsappNumber || '01334643732').replace('+', '');
  const tgUrl = settings.telegramUrl || 'https://t.me/BDT588';

  return (
    <div className="fixed bottom-5 right-4 sm:right-6 z-40 flex flex-col gap-2.5 no-print">
      <a
        href={`https://wa.me/${intlWa}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat on WhatsApp"
        title={`WhatsApp: +${intlWa}`}
        className="group flex items-center gap-2.5 px-3.5 py-2.5 rounded-full bg-[#141414] text-[#FAF8F4] border border-[#C6A25A]/60 shadow-lg hover:bg-[#1F1F1F] transition-transform hover:-translate-y-0.5"
      >
        <MessageCircle className="w-4 h-4 text-[#C6A25A] shrink-0" />
        <span className="text-xs font-medium whitespace-nowrap hidden sm:inline">WhatsApp</span>
      </a>

      <a
        href={tgUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat on Telegram"
        title={`Telegram: ${settings.telegramUsername || '@BDT588'}`}
        className="group flex items-center gap-2.5 px-3.5 py-2.5 rounded-full bg-[#141414] text-[#FAF8F4] border border-[#C6A25A]/60 shadow-lg hover:bg-[#1F1F1F] transition-transform hover:-translate-y-0.5"
      >
        <Send className="w-4 h-4 text-[#C6A25A] shrink-0" />
        <span className="text-xs font-medium whitespace-nowrap hidden sm:inline">Telegram</span>
      </a>
    </div>
  );
};
