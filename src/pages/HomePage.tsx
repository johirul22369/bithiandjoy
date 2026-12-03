import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Clock, ShieldCheck, Truck, MessageCircle, Send } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { ProductCard } from '../components/ProductCard';
import { BRAND_IMAGES } from '../data/seedCatalog';
import { formatBDT, toInternationalWhatsApp } from '../lib/formatters';

type CollectionTab = 'all' | 'winter' | 'featured' | 'trending' | 'new' | 'bestseller' | 'flash';

export const HomePage: React.FC = () => {
  const { banners, categories, products, settings, navigate } = useStore();

  const activeHeroSlides = useMemo(() => {
    const now = Date.now();
    const filtered = banners.filter((b) => {
      if (!b.isActive || b.placement !== 'hero') return false;
      if (b.startsAt && Date.parse(b.startsAt) > now) return false;
      if (b.endsAt && Date.parse(b.endsAt) < now) return false;
      return true;
    });
    return filtered.length > 0 ? filtered : banners.slice(0, 1);
  }, [banners]);

  const [slideIdx, setSlideIdx] = useState(0);
  const [activeTab, setActiveTab] = useState<CollectionTab>('all');
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterSubmitted, setNewsletterSubmitted] = useState(false);

  // Flash Sale live countdown
  const [countdown, setCountdown] = useState({ hours: 0, minutes: 0, seconds: 0 });
  useEffect(() => {
    const targetMs = settings.flashSaleEndsAt
      ? Date.parse(settings.flashSaleEndsAt)
      : Date.now() + 48 * 3600 * 1000;

    const update = () => {
      const diff = Math.max(0, targetMs - Date.now());
      const hours = Math.floor(diff / 3600000);
      const minutes = Math.floor((diff % 3600000) / 60000);
      const seconds = Math.floor((diff % 60000) / 1000);
      setCountdown({ hours, minutes, seconds });
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [settings.flashSaleEndsAt]);

  // Auto-advance hero slider smoothly
  useEffect(() => {
    if (activeHeroSlides.length <= 1) return;
    const id = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % activeHeroSlides.length);
    }, 6500);
    return () => clearInterval(id);
  }, [activeHeroSlides.length]);

  const currentSlide = activeHeroSlides[slideIdx % Math.max(1, activeHeroSlides.length)];

  const resolveSlideAction = (link?: string) => {
    if (!link || link === 'shop') return navigate('/shop');
    if (link === 'winter') return navigate('/shop?cat=cat-winter-collection');
    if (link === 'new-arrivals') return navigate('/shop?sort=newest');
    if (link === 'flash-sale') return navigate('/shop?flash=1');
    if (link.startsWith('cat-')) return navigate(`/shop?cat=${link}`);
    if (link.startsWith('/')) return navigate(link);
    return navigate('/shop');
  };

  const winterProducts = useMemo(
    () =>
      products
        .filter((p) => p.categoryId === 'cat-winter-collection' || p.categoryName.toLowerCase().includes('winter'))
        .slice(0, 8),
    [products]
  );

  const tabProducts = useMemo(() => {
    switch (activeTab) {
      case 'all':
        return products.slice(0, 12);
      case 'winter':
        return products.filter((p) => p.categoryId === 'cat-winter-collection').slice(0, 12);
      case 'trending':
        return products.filter((p) => p.isTrending).slice(0, 12);
      case 'new':
        return products.filter((p) => p.isNewArrival).slice(0, 12);
      case 'bestseller':
        return products.filter((p) => p.isBestSeller).slice(0, 12);
      case 'flash':
        return products.filter((p) => p.isFlashSale).slice(0, 12);
      case 'featured':
      default:
        return products.filter((p) => p.isFeatured).slice(0, 12);
    }
  }, [products, activeTab]);

  const activeCategories = useMemo(
    () => categories.filter((c) => c.isActive).sort((a, b) => a.sortOrder - b.sortOrder),
    [categories]
  );

  const intlWa = toInternationalWhatsApp(settings.whatsappNumber || '01334643732').replace('+', '');

  return (
    <main>
      {/* 1. Breathtaking Hero Slider */}
      {currentSlide && (
        <section className="relative w-full min-h-[540px] lg:min-h-[640px] bg-[#141414] overflow-hidden">
          <picture>
            {currentSlide.mobileImageUrl && (
              <source media="(max-width: 767px)" srcSet={currentSlide.mobileImageUrl} />
            )}
            <img
              src={currentSlide.desktopImageUrl}
              alt={currentSlide.title}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover object-top md:object-[center_22%] transition-opacity duration-500"
            />
          </picture>

          {/* Measured Contrast Scrim */}
          <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/45 to-black/15" />

          <div className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-8 min-h-[540px] lg:min-h-[640px] flex flex-col justify-center py-16">
            <div className="max-w-2xl text-[#FAF8F4]">
              <p className="text-xs sm:text-sm uppercase tracking-[0.26em] text-[#C6A25A] font-medium mb-3">
                {currentSlide.tagline || settings.tagline}
              </p>
              <h1
                className="font-display font-semibold tracking-tight leading-[1.04] text-[#FAF8F4]"
                style={{ fontSize: 'clamp(2.5rem, 5vw, 4.25rem)', textWrap: 'balance' }}
              >
                {currentSlide.title}
              </h1>
              <p className="mt-4 text-base sm:text-lg text-[#EAE4D7] max-w-xl leading-relaxed">
                {currentSlide.subtitle || 'Discover Your Style. Embrace Every Season.'}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => resolveSlideAction(currentSlide.ctaPrimaryLink)}
                  className="px-7 py-3.5 bg-[#C6A25A] text-[#141414] text-xs font-bold uppercase tracking-[0.16em] rounded-lg hover:bg-[#D5B574] transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                >
                  <span>{currentSlide.ctaPrimaryText || 'SHOP NOW'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => resolveSlideAction(currentSlide.ctaSecondaryLink)}
                  className="px-7 py-3.5 bg-white/10 backdrop-blur-sm text-[#FAF8F4] border border-white/35 text-xs font-semibold uppercase tracking-[0.16em] rounded-lg hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
                >
                  {currentSlide.ctaSecondaryText || 'EXPLORE COLLECTION'}
                </button>
              </div>
            </div>

            {/* Slider Controls */}
            {activeHeroSlides.length > 1 && (
              <div className="mt-10 flex items-center justify-between max-w-2xl">
                <div className="flex items-center gap-2">
                  {activeHeroSlides.map((slide, idx) => (
                    <button
                      key={slide.id}
                      type="button"
                      onClick={() => setSlideIdx(idx)}
                      aria-label={`View slide ${idx + 1}`}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === slideIdx ? 'w-8 bg-[#C6A25A]' : 'w-3 bg-white/40 hover:bg-white/70'
                      }`}
                    />
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSlideIdx((prev) => (prev - 1 + activeHeroSlides.length) % activeHeroSlides.length)
                    }
                    aria-label="Previous slide"
                    className="p-2 rounded-full bg-black/40 border border-white/20 text-white hover:bg-black/65"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlideIdx((prev) => (prev + 1) % activeHeroSlides.length)}
                    aria-label="Next slide"
                    className="p-2 rounded-full bg-black/40 border border-white/20 text-white hover:bg-black/65"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Trust Strip — 3 Clean Pillars */}
      <section className="bg-white border-b border-[#E7E0D0]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-5 grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <div className="flex items-center gap-3">
            <Truck className="w-5 h-5 text-[#C6A25A] shrink-0" />
            <p className="text-[#3D3A35]">
              <strong className="font-semibold text-[#141414]">Nationwide Bangladesh Delivery</strong> · Inside Dhaka{' '}
              <span className="tabular-nums">{formatBDT(70)}</span>, Outside{' '}
              <span className="tabular-nums">{formatBDT(130)}</span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-[#C6A25A] shrink-0" />
            <p className="text-[#3D3A35]">
              <strong className="font-semibold text-[#141414]">Cash on Delivery &amp; Verified Pay</strong> · bKash, Nagad &amp; Rocket ready
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Clock className="w-5 h-5 text-[#C6A25A] shrink-0" />
            <p className="text-[#3D3A35]">
              <strong className="font-semibold text-[#141414]">Direct Atelier Concierge</strong> · WhatsApp &amp; Telegram support
            </p>
          </div>
        </div>
      </section>

      {/* 2. Dynamic Shop by Categories */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-8 py-14">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs uppercase tracking-[0.22em] text-[#7A6332] font-medium">
              Dynamic Store Directory
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#141414] mt-1">
              Shop by Categories
            </h2>
          </div>
          <button
            type="button"
            onClick={() => navigate('/shop')}
            className="inline-flex items-center gap-2 text-sm font-medium text-[#141414] hover:text-[#7A6332] whitespace-nowrap shrink-0"
          >
            <span>Browse Full Catalog</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {activeCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => navigate(`/shop?cat=${cat.id}`)}
              className="group relative aspect-[16/10] rounded-xl overflow-hidden bg-[#141414] text-left border border-[#E5DEC9]"
            >
              <img
                src={cat.imageUrl || BRAND_IMAGES.productParka}
                alt={cat.name}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform duration-500"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
              <div className="absolute inset-x-5 bottom-5 text-[#FAF8F4]">
                <p className="text-[11px] uppercase tracking-[0.18em] text-[#C6A25A]">{cat.parentGroup}</p>
                <div className="flex items-center justify-between gap-2 mt-1">
                  <h3 className="font-display text-2xl font-semibold">{cat.name}</h3>
                  <ArrowRight className="w-4 h-4 text-[#C6A25A] group-hover:translate-x-1 transition-transform" />
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 3. Winter Collection 2026 Editorial Spotlight */}
      <section className="bg-[#F3EFE6] border-y border-[#E5DEC9]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch mb-10">
            <div className="lg:col-span-5 flex flex-col justify-center">
              <p className="text-xs uppercase tracking-[0.22em] text-[#7A6332] font-medium">
                Signature Seasonal Drop
              </p>
              <h2 className="font-display text-3xl sm:text-5xl font-semibold text-[#141414] mt-2 leading-tight">
                Winter Collection 2026
              </h2>
              <p className="text-sm sm:text-base text-[#4A463E] mt-4 leading-relaxed">
                Structured wool-blend overcoats, 460 GSM combed cotton hoodies, fine merino knitwear, and
                fringed cashmere scarves tailored for Bangladesh winter mornings and evenings.
              </p>
              <div className="mt-6">
                <button
                  type="button"
                  onClick={() => navigate('/shop?cat=cat-winter-collection')}
                  className="px-6 py-3 bg-[#141414] text-[#FAF8F4] text-xs font-semibold uppercase tracking-[0.16em] rounded-lg hover:bg-[#2B2B2B] inline-flex items-center gap-2"
                >
                  <span>Shop Winter Collection</span>
                  <ArrowRight className="w-4 h-4 text-[#C6A25A]" />
                </button>
              </div>
            </div>
            <div className="lg:col-span-7 rounded-xl overflow-hidden border border-[#E5DEC9] min-h-[280px]">
              <img
                src={BRAND_IMAGES.heroCouple}
                alt="JOY & BITHI Winter Collection 2026 Dhaka Campaign"
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-6">
            {winterProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        </div>
      </section>

      {/* 4. Curated Discovery Section (Featured · Trending · New Arrivals · Best Sellers · Flash Sale) */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-8 py-14">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8">
          <div>
            <p className="text-xs uppercase tracking-[0.22em] text-[#7A6332] font-medium">
              Curated Edit
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#141414] mt-1">
              Discover Every Line
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EFE9DC] rounded-lg">
            {(
              [
                { id: 'all', label: 'All Products' },
                { id: 'featured', label: 'Featured' },
                { id: 'trending', label: 'Trending' },
                { id: 'new', label: 'New Arrivals' },
                { id: 'bestseller', label: 'Best Sellers' },
                { id: 'flash', label: 'Flash Sale' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
                    ? 'bg-white text-[#141414] shadow-sm'
                    : 'text-[#524E46] hover:text-[#141414]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Flash Sale Countdown Banner when Flash Sale active */}
        {settings.flashSaleActive && (activeTab === 'flash' || activeTab === 'featured' || activeTab === 'all') && (
          <div className="mb-8 p-5 rounded-xl bg-[#141414] text-[#FAF8F4] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.2em] text-[#C6A25A]">Limited Seasonal Event</p>
              <h3 className="font-display text-2xl font-semibold mt-0.5">
                {settings.flashSaleTitle || 'Dhaka Winter Atelier — Limited Seasonal Offer'}
              </h3>
            </div>
            <div className="flex items-center gap-4 tabular-nums">
              <div className="text-center">
                <p className="font-mono text-xl font-semibold text-[#C6A25A]">
                  {String(countdown.hours).padStart(2, '0')}
                </p>
                <p className="text-[10px] uppercase tracking-wider text-[#B8B1A3]">Hours</p>
              </div>
              <span className="text-[#6B665C]">:</span>
              <div className="text-center">
                <p className="font-mono text-xl font-semibold text-[#C6A25A]">
                  {String(countdown.minutes).padStart(2, '0')}
                </p>
                <p className="text-[10px] uppercase tracking-wider text-[#B8B1A3]">Mins</p>
              </div>
              <span className="text-[#6B665C]">:</span>
              <div className="text-center">
                <p className="font-mono text-xl font-semibold text-[#C6A25A]">
                  {String(countdown.seconds).padStart(2, '0')}
                </p>
                <p className="text-[10px] uppercase tracking-wider text-[#B8B1A3]">Secs</p>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-6">
          {tabProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>

        <div className="mt-8 text-center">
          <button
            type="button"
            onClick={() => navigate('/shop')}
            className="inline-flex items-center gap-2 px-6 py-3 bg-[#141414] text-[#FAF8F4] text-xs font-semibold uppercase tracking-[0.16em] rounded-lg hover:bg-[#2A2A2A]"
          >
            <span>Explore All {products.length} Products</span>
            <ArrowRight className="w-4 h-4 text-[#C6A25A]" />
          </button>
        </div>
      </section>

      {/* 5. Customer Reviews, Direct Concierge & Newsletter */}
      <section className="bg-white border-t border-[#E7E0D0]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-14 grid grid-cols-1 lg:grid-cols-12 gap-10">
          {/* Verified Customer Reviews */}
          <div className="lg:col-span-7 space-y-6">
            <div>
              <p className="text-xs uppercase tracking-[0.22em] text-[#7A6332] font-medium">
                Client Perspectives
              </p>
              <h2 className="font-display text-3xl font-semibold text-[#141414] mt-1">
                Loved Across Dhaka &amp; Bangladesh
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="p-5 rounded-xl bg-[#FAF8F4] border border-[#E5DEC9]">
                <p className="text-xs text-[#7A6332] mb-2">★★★★★ · Gulshan Tailored Wool Overcoat</p>
                <p className="text-sm text-[#2B2B2B] leading-relaxed">
                  “Tailoring and fabric weight feel genuinely international. Arrived inside Dhaka the very next
                  afternoon in protective garment packaging.”
                </p>
                <p className="text-xs font-semibold text-[#141414] mt-4">Farhan Rahman · Banani, Dhaka</p>
              </div>

              <div className="p-5 rounded-xl bg-[#FAF8F4] border border-[#E5DEC9]">
                <p className="text-xs text-[#7A6332] mb-2">★★★★★ · Uttara Ivory Cable-Knit Cardigan</p>
                <p className="text-sm text-[#2B2B2B] leading-relaxed">
                  “Soft merino texture with zero itchiness and warm ivory color exactly like the campaign
                  lookbook. Guest checkout was effortless.”
                </p>
                <p className="text-xs font-semibold text-[#141414] mt-4">Nusrat Jahan · Sylhet</p>
              </div>
            </div>
          </div>

          {/* Newsletter & Direct 2-Channel Concierge */}
          <div className="lg:col-span-5 p-7 rounded-xl bg-[#FAF8F4] border border-[#E5DEC9] flex flex-col justify-between gap-6">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-[#7A6332] font-medium">
                Private Atelier Dispatch
              </p>
              <h3 className="font-display text-2xl font-semibold text-[#141414] mt-1">
                Receive Seasonal Lookbooks &amp; Private Releases
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newsletterEmail.trim()) {
                    setNewsletterSubmitted(true);
                    setNewsletterEmail('');
                  }
                }}
                className="mt-4 flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  type="email"
                  required
                  value={newsletterEmail}
                  onChange={(e) => setNewsletterEmail(e.target.value)}
                  placeholder="Enter your email address"
                  className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#C6A25A]"
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-[#141414] text-[#FAF8F4] text-xs font-semibold uppercase tracking-[0.14em] rounded-lg hover:bg-[#2A2A2A] whitespace-nowrap shrink-0"
                >
                  Subscribe
                </button>
              </form>
              {newsletterSubmitted && (
                <p className="text-xs text-[#166534] mt-2">
                  Thank you for joining the JOY &amp; BITHI dispatch list.
                </p>
              )}
            </div>

            <div className="pt-5 border-t border-[#E5DEC9] flex flex-wrap items-center gap-3">
              <a
                href={`https://wa.me/${intlWa}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#E5DEC9] rounded-lg text-xs font-medium text-[#141414] hover:border-[#C6A25A]"
              >
                <MessageCircle className="w-4 h-4 text-[#7A6332]" />
                <span>WhatsApp: {settings.whatsappNumber}</span>
              </a>
              <a
                href={settings.telegramUrl || 'https://t.me/BDT588'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#E5DEC9] rounded-lg text-xs font-medium text-[#141414] hover:border-[#C6A25A]"
              >
                <Send className="w-4 h-4 text-[#7A6332]" />
                <span>Telegram: {settings.telegramUsername}</span>
              </a>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
};
