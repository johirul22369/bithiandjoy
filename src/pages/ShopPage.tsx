import React, { useEffect, useMemo, useState } from 'react';
import { Filter, Search, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { ProductCard } from '../components/ProductCard';
import { effectivePrice, formatBDT } from '../lib/formatters';

type SortOption = 'popular' | 'newest' | 'price_asc' | 'price_desc';

export const ShopPage: React.FC = () => {
  const { products, categories, subcategories, route } = useStore();

  const urlParams = useMemo(() => new URLSearchParams(route.split('?')[1] || ''), [route]);

  const [queryText, setQueryText] = useState(urlParams.get('q') || '');
  const [selectedCat, setSelectedCat] = useState(urlParams.get('cat') || 'all');
  const [selectedSub, setSelectedSub] = useState('all');
  const [selectedSize, setSelectedSize] = useState('all');
  const [selectedColor, setSelectedColor] = useState('all');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [flashOnly, setFlashOnly] = useState(urlParams.get('flash') === '1');
  const catalogMaxPrice = useMemo(() => {
    const highest = Math.max(
      15000,
      ...products.map((p) => effectivePrice(p.regularPrice, p.discountPrice))
    );
    return Math.ceil(highest / 500) * 500;
  }, [products]);

  const [maxPrice, setMaxPrice] = useState(15000);
  const [sortBy, setSortBy] = useState<SortOption>(
    (urlParams.get('sort') as SortOption) || 'popular'
  );
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  useEffect(() => {
    setMaxPrice((prev) => (prev < catalogMaxPrice && prev === 15000 ? catalogMaxPrice : Math.min(prev, catalogMaxPrice)));
  }, [catalogMaxPrice]);

  useEffect(() => {
    const p = new URLSearchParams(route.split('?')[1] || '');
    if (p.get('q') !== null) setQueryText(p.get('q') || '');
    if (p.get('cat') !== null) {
      setSelectedCat(p.get('cat') || 'all');
      setSelectedSub('all');
    }
    if (p.get('flash') === '1') setFlashOnly(true);
    if (p.get('sort')) setSortBy(p.get('sort') as SortOption);
  }, [route]);

  const allSizes = useMemo(() => {
    const s = new Set<string>();
    products.forEach((p) => p.sizes.forEach((sz) => s.add(sz)));
    return Array.from(s);
  }, [products]);

  const allColors = useMemo(() => {
    const c = new Set<string>();
    products.forEach((p) => p.colors.forEach((cl) => c.add(cl)));
    return Array.from(c);
  }, [products]);

  const visibleSubcategories = useMemo(() => {
    if (selectedCat === 'all') return [];
    return subcategories.filter((s) => s.categoryId === selectedCat && s.isActive);
  }, [subcategories, selectedCat]);

  const activeCategoryObj = useMemo(
    () => categories.find((c) => c.id === selectedCat),
    [categories, selectedCat]
  );

  const filteredProducts = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const list = products.filter((p) => {
      if (selectedCat !== 'all' && p.categoryId !== selectedCat) return false;
      if (selectedSub !== 'all' && p.subcategoryId !== selectedSub) return false;
      if (selectedSize !== 'all' && !p.sizes.includes(selectedSize)) return false;
      if (selectedColor !== 'all' && !p.colors.includes(selectedColor)) return false;
      if (inStockOnly && (!p.isAvailable || p.stock <= 0)) return false;
      if (flashOnly && !p.isFlashSale) return false;
      if (effectivePrice(p.regularPrice, p.discountPrice) > maxPrice) return false;
      if (q) {
        const hit =
          p.title.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q) ||
          (p.subcategoryName || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      const priceA = effectivePrice(a.regularPrice, a.discountPrice);
      const priceB = effectivePrice(b.regularPrice, b.discountPrice);
      if (sortBy === 'price_asc') return priceA - priceB;
      if (sortBy === 'price_desc') return priceB - priceA;
      if (sortBy === 'newest') return Number(Boolean(b.isNewArrival)) - Number(Boolean(a.isNewArrival));
      return (b.soldCount || 0) - (a.soldCount || 0);
    });
    return sorted;
  }, [
    products,
    queryText,
    selectedCat,
    selectedSub,
    selectedSize,
    selectedColor,
    inStockOnly,
    flashOnly,
    maxPrice,
    sortBy,
  ]);

  const complementaryProducts = useMemo(() => {
    const shownIds = new Set(filteredProducts.map((p) => p.id));
    return products.filter((p) => !shownIds.has(p.id) && p.isAvailable).slice(0, 8);
  }, [products, filteredProducts]);

  const resetFilters = () => {
    setQueryText('');
    setSelectedCat('all');
    setSelectedSub('all');
    setSelectedSize('all');
    setSelectedColor('all');
    setInStockOnly(false);
    setFlashOnly(false);
    setMaxPrice(catalogMaxPrice);
    setSortBy('popular');
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-8 py-10">
      {/* Dynamic Category Banner if a category with bannerUrl is active */}
      {activeCategoryObj && (
        <div className="mb-8 rounded-xl overflow-hidden bg-[#141414] text-[#FAF8F4] border border-[#E5DEC9] relative min-h-[160px] flex items-end p-6 sm:p-8">
          {activeCategoryObj.bannerUrl && (
            <img
              src={activeCategoryObj.bannerUrl}
              alt={activeCategoryObj.name}
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-45"
            />
          )}
          <div className="relative z-10 max-w-2xl">
            <p className="text-xs uppercase tracking-[0.2em] text-[#C6A25A]">{activeCategoryObj.parentGroup}</p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold mt-1">{activeCategoryObj.name}</h1>
            {activeCategoryObj.description && (
              <p className="text-sm text-[#EAE4D7] mt-2">{activeCategoryObj.description}</p>
            )}
          </div>
        </div>
      )}

      {!activeCategoryObj && (
        <div className="mb-8">
          <p className="text-xs uppercase tracking-[0.2em] text-[#7A6332]">JOY &amp; BITHI Collection</p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#141414] mt-1">
            All Apparel &amp; Curated Essentials
          </h1>
        </div>
      )}

      {/* Search & Sort Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-[#E7E0D0]">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#737373] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search by product name, SKU, or category..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#C6A25A]"
          />
        </div>

        <div className="flex items-center justify-between md:justify-end gap-3">
          <button
            type="button"
            onClick={() => setMobileFilterOpen((v) => !v)}
            className="lg:hidden inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-[#E5DEC9] rounded-lg text-xs font-medium"
          >
            <Filter className="w-4 h-4" />
            <span>Filters</span>
          </button>

          <span className="text-xs text-[#6B665C] tabular-nums hidden sm:inline">
            {filteredProducts.length} {filteredProducts.length === 1 ? 'item' : 'items'}
          </span>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            aria-label="Sort products"
            className="px-3.5 py-2.5 text-xs font-medium bg-white border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#C6A25A]"
          >
            <option value="popular">Sort: Popularity</option>
            <option value="newest">Sort: Newest</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-8">
        {/* Sidebar Filters */}
        <aside className={`lg:col-span-3 space-y-6 ${mobileFilterOpen ? 'block' : 'hidden lg:block'}`}>
          <div className="bg-white border border-[#E5DEC9] rounded-xl p-5 space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xs uppercase tracking-[0.18em] font-semibold text-[#141414]">Filters</h2>
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs text-[#7A6332] hover:underline inline-flex items-center gap-1"
              >
                <X className="w-3 h-3" />
                Reset
              </button>
            </div>

            {/* Category Filter */}
            <div>
              <p className="text-xs font-semibold text-[#141414] mb-2.5">Category</p>
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCat('all');
                    setSelectedSub('all');
                  }}
                  className={`w-full text-left px-3 py-1.5 rounded-md text-xs transition-colors ${
                    selectedCat === 'all' ? 'bg-[#141414] text-white' : 'text-[#4A463E] hover:bg-[#FAF8F4]'
                  }`}
                >
                  All Categories
                </button>
                {categories
                  .filter((c) => c.isActive)
                  .map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSelectedCat(cat.id);
                        setSelectedSub('all');
                      }}
                      className={`w-full text-left px-3 py-1.5 rounded-md text-xs transition-colors ${
                        selectedCat === cat.id
                          ? 'bg-[#141414] text-white'
                          : 'text-[#4A463E] hover:bg-[#FAF8F4]'
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
              </div>
            </div>

            {/* Subcategory Filter */}
            {visibleSubcategories.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-[#141414] mb-2">Subcategory</p>
                <select
                  value={selectedSub}
                  onChange={(e) => setSelectedSub(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg"
                >
                  <option value="all">All Subcategories</option>
                  {visibleSubcategories.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Price Filter */}
            <div>
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-semibold text-[#141414]">Max Price</span>
                <span className="tabular-nums font-medium text-[#7A6332]">{formatBDT(maxPrice)}</span>
              </div>
              <input
                type="range"
                min={500}
                max={catalogMaxPrice}
                step={250}
                value={maxPrice}
                onChange={(e) => setMaxPrice(Number(e.target.value))}
                className="w-full accent-[#141414]"
              />
            </div>

            {/* Size Filter */}
            <div>
              <p className="text-xs font-semibold text-[#141414] mb-2">Size</p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedSize('all')}
                  className={`px-2.5 py-1 text-xs rounded border ${
                    selectedSize === 'all'
                      ? 'bg-[#141414] text-white border-[#141414]'
                      : 'bg-[#FAF8F4] text-[#3D3A35] border-[#E5DEC9]'
                  }`}
                >
                  All
                </button>
                {allSizes.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setSelectedSize(sz)}
                    className={`px-2.5 py-1 text-xs rounded border ${
                      selectedSize === sz
                        ? 'bg-[#141414] text-white border-[#141414]'
                        : 'bg-[#FAF8F4] text-[#3D3A35] border-[#E5DEC9]'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            {/* Color Filter */}
            <div>
              <p className="text-xs font-semibold text-[#141414] mb-2">Color</p>
              <select
                value={selectedColor}
                onChange={(e) => setSelectedColor(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg"
              >
                <option value="all">All Colors</option>
                {allColors.map((color) => (
                  <option key={color} value={color}>
                    {color}
                  </option>
                ))}
              </select>
            </div>

            {/* Availability & Flash Toggles */}
            <div className="space-y-2.5 pt-2 border-t border-[#F0EAE0]">
              <label className="flex items-center gap-2.5 text-xs text-[#3D3A35] cursor-pointer">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                  className="rounded accent-[#141414]"
                />
                <span>In Stock Only</span>
              </label>
              <label className="flex items-center gap-2.5 text-xs text-[#3D3A35] cursor-pointer">
                <input
                  type="checkbox"
                  checked={flashOnly}
                  onChange={(e) => setFlashOnly(e.target.checked)}
                  className="rounded accent-[#141414]"
                />
                <span>Flash Sale Offers Only</span>
              </label>
            </div>
          </div>
        </aside>

        {/* Product Grid */}
        <section className="lg:col-span-9 space-y-10">
          {filteredProducts.length === 0 ? (
            <div className="bg-white border border-[#E5DEC9] rounded-xl p-12 text-center">
              <h2 className="font-display text-2xl font-semibold text-[#141414]">No matching pieces found</h2>
              <p className="text-sm text-[#6B665C] mt-2 mb-6">
                Try adjusting your price range, size, or category filters.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="px-5 py-2.5 bg-[#141414] text-white text-xs font-medium rounded-lg"
              >
                Reset All Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-6">
              {filteredProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}

          {/* Prevent sparse / half-empty white grid space when a category or filter shows fewer than 4 items */}
          {filteredProducts.length < 4 && complementaryProducts.length > 0 && (
            <div className="pt-8 border-t border-[#E7E0D0]">
              <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
                <div>
                  <p className="text-xs uppercase tracking-[0.18em] text-[#7A6332] font-medium">
                    Curated For You
                  </p>
                  <h2 className="font-display text-2xl font-semibold text-[#141414] mt-0.5">
                    Explore More Collection Pieces
                  </h2>
                </div>
                {selectedCat !== 'all' && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="text-xs font-semibold text-[#7A6332] hover:underline"
                  >
                    View All Categories ({products.length})
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-6">
                {complementaryProducts.slice(0, 4).map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
};
