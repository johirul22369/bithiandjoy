import React from 'react';
import { StoreProvider, useStore } from './context/StoreContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { CartDrawer } from './components/CartDrawer';
import { SupportFloatingButtons } from './components/SupportFloatingButtons';
import { HomePage } from './pages/HomePage';
import { ShopPage } from './pages/ShopPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { TrackOrderPage } from './pages/TrackOrderPage';
import { AccountPage } from './pages/AccountPage';
import { AdminDashboard } from './pages/AdminDashboard';
import { DeploymentGuidePage } from './pages/DeploymentGuidePage';

const AppRouter: React.FC = () => {
  const { route, isBannedUser, banReason, isAdmin, user, logout, settings } = useStore();
  const pathname = route.split('?')[0] || '/';

  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return <AdminDashboard />;
  }

  if (isBannedUser && !isAdmin) {
    const waDigits = (settings.whatsappNumber || '01334643732').replace(/[^\d]/g, '');
    const waHref = `https://wa.me/${waDigits.startsWith('01') ? `88${waDigits}` : waDigits}`;
    return (
      <div className="min-h-screen flex flex-col bg-[#FAF8F4] text-[#141414]">
        <Navbar />
        <main className="flex-1 flex items-center justify-center px-4 py-16">
          <div className="max-w-md w-full bg-white border border-[#E5DEC9] rounded-2xl p-8 text-center space-y-4">
            <p className="text-xs uppercase tracking-[0.2em] text-red-700 font-semibold">
              Account Restricted
            </p>
            <h1 className="font-display text-3xl font-semibold text-[#141414]">
              Access Suspended
            </h1>
            <p className="text-sm text-[#4A463E] leading-relaxed">
              {banReason || 'Your account has been restricted by JOY & BITHI store administration.'}
            </p>
            {user?.email && (
              <p className="text-xs font-mono text-[#6B665C]">{user.email}</p>
            )}
            <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg text-xs font-medium hover:border-[#141414]"
              >
                WhatsApp Support
              </a>
              <a
                href={settings.telegramUrl || 'https://t.me/BDT588'}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg text-xs font-medium hover:border-[#141414]"
              >
                Telegram Support
              </a>
              <button
                type="button"
                onClick={() => logout()}
                className="px-5 py-2 bg-[#141414] text-white text-xs font-semibold rounded-lg"
              >
                Sign Out
              </button>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  let content: React.ReactNode = <HomePage />;
  if (pathname === '/shop') {
    content = <ShopPage />;
  } else if (pathname.startsWith('/product/')) {
    const slug = decodeURIComponent(pathname.replace('/product/', ''));
    content = <ProductDetailPage slug={slug} />;
  } else if (pathname === '/checkout') {
    content = <CheckoutPage />;
  } else if (pathname === '/track') {
    content = <TrackOrderPage />;
  } else if (pathname === '/account') {
    content = <AccountPage />;
  } else if (pathname === '/deployment-guide') {
    content = <DeploymentGuidePage />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F4] text-[#141414]">
      <Navbar />
      <div className="flex-1">{content}</div>
      <Footer />
      <CartDrawer />
      <SupportFloatingButtons />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <AppRouter />
      </StoreProvider>
    </ErrorBoundary>
  );
}
