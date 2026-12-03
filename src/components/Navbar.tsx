import React, { useMemo, useState } from 'react';
import { Heart, Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { BrandLogo } from './BrandLogo';
import { effectivePrice, formatBDT } from '../lib/formatters';

export const Navbar: React.FC = () => {
  const {
    settings,
    products,
    categories,
    navigate,
    route,
    cartCount,
    setCartOpen,
    wishlistIds,
    user,
  } = useStore();

  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const suggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [products, searchQuery]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearchFocused(false);
    navigate(`/shop?q=${encodeURIComponent(searchQuery.trim())}`);
  };

  const navLinks = [
    { label: 'Home', path: '/' },
    { label: 'Shop', path: '/shop' },
    { label: 'Winter', path: '/shop?cat=cat-winter-collection' },
    { label: 'Track Order', path: '/track' },
    { label: 'Account', path: '/account' },
  ];

  const isActive = (path: string) => {
    if (path === '/') return route === '/';
    return route.startsWith(path.split('?')[0]) && (path.includes('?') ? route === path : !route.includes('cat=cat-winter-collection'));
  };

  return (
    <header className="sticky top-0 z-40 no-print bg-[#FAF8F4]/95 backdrop-blur-md border-b border-[#E7E0D0]">
      {/* Slim Dismissible Announcement Bar (<= 36px) */}
      {settings.announcementActive && settings.announcementText && !announcementDismissed && (
        <div className="bg-[#141414] text-[#FAF8F4] text-xs py-2 px-4 flex items-center justify-center relative">
          <p className="tracking-wide text-center truncate pr-6">{settings.announcementText}</p>
          <button
            type="button"
            onClick={() => setAnnouncementDismissed(true)}
            aria-label="Dismiss announcement"
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A3A3A3] hover:text-white p-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main 3-Zone Navigation Row */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4 lg:gap-8">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="lg:hidden p-2 -ml-2 text-[#141414] hover:text-[#7A6332]"
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A25A] rounded"
          >
            <BrandLogo
              variant="light"
              brandName={settings.brandName}
              tagline={settings.tagline}
              customLogoUrl={settings.logoLightUrl}
            />
          </button>
        </div>

        {/* Zone 2: Clean Single-Line Nav Links */}
        <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-[#3D3A35]">
          {navLinks.map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => navigate(item.path)}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                isActive(item.path)
                  ? 'border-[#C6A25A] text-[#141414]'
                  : 'border-transparent hover:text-[#141414] hover:border-[#D4C7A9]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Live Search + Account / Wishlist / Bag */}
        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <form onSubmit={handleSearchSubmit} className="relative hidden md:block w-56 xl:w-72">
            <Search className="w-4 h-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search jackets, SKU, categories..."
              aria-label="Search products"
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#C6A25A] text-[#141414] placeholder:text-[#8A857B]"
            />

            {searchFocused && suggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-2 bg-white border border-[#E5DEC9] rounded-xl shadow-lg overflow-hidden z-50">
                {suggestions.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onMouseDown={() => {
                      setSearchFocused(false);
                      navigate(`/product/${p.slug}`);
                    }}
                    className="w-full px-3 py-2.5 flex items-center gap-3 hover:bg-[#FAF8F4] text-left border-b border-[#F2EDE2] last:border-b-0"
                  >
                    <img
                      src={p.images[0]}
                      alt={p.title}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 object-cover rounded bg-[#F2EDE2] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[#141414] truncate">{p.title}</p>
                      <p className="text-[11px] text-[#737373] truncate">
                        {p.categoryName} · {p.sku}
                      </p>
                    </div>
                    <span className="text-xs font-semibold tabular-nums text-[#141414]">
                      {formatBDT(effectivePrice(p.regularPrice, p.discountPrice))}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </form>

          <button
            type="button"
            onClick={() => navigate('/shop')}
            className="md:hidden p-2 text-[#141414] hover:text-[#7A6332]"
            aria-label="Search catalog"
          >
            <Search className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => navigate('/account')}
            className="p-2 text-[#141414] hover:text-[#7A6332] relative whitespace-nowrap shrink-0"
            aria-label="Customer account"
            title={user ? user.displayName || 'Account' : 'Sign In / Account'}
          >
            <User className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => navigate('/account?tab=wishlist')}
            className="p-2 text-[#141414] hover:text-[#7A6332] relative whitespace-nowrap shrink-0"
            aria-label="Wishlist"
          >
            <Heart className="w-5 h-5" />
            {wishlistIds.length > 0 && (
              <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#C6A25A] text-[#141414] text-[10px] font-bold flex items-center justify-center tabular-nums">
                {wishlistIds.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#141414] text-[#FAF8F4] text-xs font-medium rounded-lg hover:bg-[#2B2B2B] transition-colors whitespace-nowrap shrink-0"
            aria-label="Open shopping bag"
          >
            <ShoppingBag className="w-4 h-4 text-[#C6A25A]" />
            <span>Bag</span>
            <span className="tabular-nums font-semibold">({cartCount})</span>
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-white border-t border-[#E5DEC9] px-4 py-4 space-y-4">
          <form
            onSubmit={(e) => {
              handleSearchSubmit(e);
              setMobileMenuOpen(false);
            }}
            className="relative"
          >
            <Search className="w-4 h-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search products, SKU..."
              className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg"
            />
          </form>

          <div className="grid grid-cols-2 gap-2">
            {navLinks.map((item) => (
              <button
                key={item.path}
                type="button"
                onClick={() => {
                  navigate(item.path);
                  setMobileMenuOpen(false);
                }}
                className="text-left px-3 py-2.5 rounded-lg text-sm font-medium bg-[#FAF8F4] text-[#141414] hover:bg-[#EFE9DC]"
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="pt-2 border-t border-[#F0EAE0]">
            <p className="text-[11px] uppercase tracking-[0.16em] text-[#7A6332] mb-2">Categories</p>
            <div className="flex flex-wrap gap-2">
              {categories
                .filter((c) => c.isActive)
                .map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      navigate(`/shop?cat=${cat.id}`);
                      setMobileMenuOpen(false);
                    }}
                    className="text-xs px-3 py-1.5 bg-[#FAF8F4] border border-[#E5DEC9] rounded-md text-[#3D3A35]"
                  >
                    {cat.name}
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
