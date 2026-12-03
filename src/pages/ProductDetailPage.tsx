import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  Heart,
  Minus,
  Play,
  Plus,
  Ruler,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useStore } from '../context/StoreContext';
import { ProductCard } from '../components/ProductCard';
import { calcDiscountPercent, effectivePrice, formatBDT, formatDateTime } from '../lib/formatters';
import { parseVideoUrl } from '../lib/videoEmbed';
import type { ProductReview } from '../types/ecommerce';

interface ProductDetailPageProps {
  slug: string;
}

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({ slug }) => {
  const {
    products,
    navigate,
    addToCart,
    wishlistIds,
    toggleWishlist,
    markProductViewed,
    recentProductIds,
    user,
    customerOrders,
    deliveryZones,
  } = useStore();

  const product = useMemo(
    () => products.find((p) => p.slug === slug || p.id === slug),
    [products, slug]
  );

  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [imgError, setImgError] = useState(false);
  const [showVideo, setShowVideo] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [selectedSize, setSelectedSize] = useState('');
  const [selectedColor, setSelectedColor] = useState('');
  const [qty, setQty] = useState(1);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);

  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewStatus, setReviewStatus] = useState('');
  const [reviewError, setReviewError] = useState('');

  useEffect(() => {
    if (!product) return;
    setActiveImageIdx(0);
    setImgError(false);
    setShowVideo(false);
    setZoomed(false);
    setSelectedSize(product.sizes[0] || 'Standard');
    setSelectedColor(product.colors[0] || 'Default');
    setQty(1);
    markProductViewed(product.id);
  }, [product, markProductViewed]);

  useEffect(() => {
    if (!product) return;
    const q = query(collection(db, 'reviews'), where('productId', '==', product.id));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setReviews(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProductReview, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'reviews')
    );
    return () => unsub();
  }, [product]);

  // Verified delivered order eligibility check for reviews
  const eligibleDeliveredOrder = useMemo(() => {
    if (!product || !user) return null;
    return customerOrders.find(
      (ord) =>
        ord.status === 'Delivered' &&
        ord.items.some((item) => item.productId === product.id)
    );
  }, [product, user, customerOrders]);

  const relatedAndMoreProducts = useMemo(() => {
    if (!product) return [];
    const others = products.filter((p) => p.id !== product.id);
    const sameCategory = others.filter((p) => p.categoryId === product.categoryId);
    const otherCategories = others.filter((p) => p.categoryId !== product.categoryId);
    return [...sameCategory, ...otherCategories].slice(0, 8);
  }, [products, product]);

  const recentlyViewedProducts = useMemo(() => {
    return recentProductIds
      .filter((id) => id !== product?.id)
      .map((id) => products.find((p) => p.id === id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p))
      .slice(0, 4);
  }, [recentProductIds, products, product]);

  if (!product) {
    return (
      <main className="max-w-[1440px] mx-auto px-4 sm:px-8 py-20 text-center">
        <h1 className="font-display text-3xl font-semibold text-[#141414]">Product Not Found</h1>
        <p className="text-sm text-[#6B665C] mt-2 mb-6">
          The requested item may have been archived or moved.
        </p>
        <button
          type="button"
          onClick={() => navigate('/shop')}
          className="px-6 py-2.5 bg-[#141414] text-white text-xs font-medium rounded-lg"
        >
          Return to Catalog
        </button>
      </main>
    );
  }

  const price = effectivePrice(product.regularPrice, product.discountPrice);
  const discountPct = calcDiscountPercent(product.regularPrice, product.discountPrice);
  const outOfStock = !product.isAvailable || product.stock <= 0;
  const isWishlisted = wishlistIds.includes(product.id);
  const dhakaZone = deliveryZones.find((z) => z.slug === 'inside_dhaka');
  const outsideZone = deliveryZones.find((z) => z.slug === 'outside_dhaka');

  const handleAddToCart = () => {
    if (outOfStock) return;
    addToCart({
      productId: product.id,
      title: product.title,
      sku: product.sku,
      image: product.images[0] || '',
      size: selectedSize || product.sizes[0] || 'Standard',
      color: selectedColor || product.colors[0] || 'Default',
      unitPrice: price,
      regularPrice: product.regularPrice,
      quantity: qty,
      maxStock: product.stock,
    });
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError('');
    setReviewStatus('');
    if (!user || !eligibleDeliveredOrder) {
      setReviewError('Only customers with a delivered order containing this item can publish a verified review.');
      return;
    }
    const reviewId = `rev_${product.id}_${user.uid}`.replace(/[^a-zA-Z0-9_\-]/g, '_');
    try {
      await setDoc(doc(db, 'reviews', reviewId), {
        productId: product.id,
        orderId: eligibleDeliveredOrder.id,
        userId: user.uid,
        authorName: user.displayName || 'Verified Customer',
        rating: reviewRating,
        title: reviewTitle.trim(),
        comment: reviewComment.trim(),
        isVerifiedPurchase: true,
        createdAt: serverTimestamp(),
      });
      setReviewTitle('');
      setReviewComment('');
      setReviewStatus('Your verified purchase review has been published.');
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Unable to submit review.');
    }
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-8 py-8 sm:py-12">
      <button
        type="button"
        onClick={() => navigate('/shop')}
        className="inline-flex items-center gap-2 text-xs font-medium text-[#524E46] hover:text-[#141414] mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Collection</span>
      </button>

      {/* Contiguous Product Gallery + Purchase Module */}
      {(() => {
        const videoSource = parseVideoUrl(product.videoUrl);
        const hasValidVideo = Boolean(videoSource && videoSource.kind !== 'invalid');
        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            {/* Left: Sticky Gallery with Multi-Photo Switcher, Zoom & Optional Tutorial Video */}
            <div className="lg:col-span-6 space-y-4 lg:sticky lg:top-24">
              {showVideo && hasValidVideo && videoSource ? (
                <div className="space-y-2">
                  <div className="relative aspect-[4/3] bg-black rounded-xl overflow-hidden border border-[#E5DEC9]">
                    {videoSource.kind === 'native' && videoSource.embedUrl ? (
                      <video
                        src={videoSource.embedUrl}
                        controls
                        playsInline
                        autoPlay
                        className="w-full h-full object-contain bg-black"
                      />
                    ) : videoSource.kind === 'iframe' && videoSource.embedUrl ? (
                      <iframe
                        src={videoSource.embedUrl}
                        title={`${product.title} tutorial video`}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        className="w-full h-full border-0 bg-black"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-[#FAF8F4] space-y-4">
                        <div className="w-16 h-16 rounded-full bg-[#C6A25A]/20 border border-[#C6A25A] flex items-center justify-center">
                          <Play className="w-7 h-7 text-[#C6A25A] ml-0.5" />
                        </div>
                        <div>
                          <p className="font-display text-2xl">{videoSource.platform} Showcase Video</p>
                          <p className="text-xs text-[#C7C0B3] mt-1">
                            Tap below to watch this product video directly on {videoSource.platform}.
                          </p>
                        </div>
                        <a
                          href={videoSource.originalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#C6A25A] text-[#141414] rounded-lg text-xs font-semibold"
                        >
                          <span>Watch on {videoSource.platform}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#6B665C]">
                    <span>Playing: {videoSource.platform} Product Video</span>
                    <a
                      href={videoSource.originalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#7A6332] hover:underline"
                    >
                      <span>Open External Link</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              ) : (
                <div
                  onClick={() => !imgError && setZoomed((z) => !z)}
                  className="relative aspect-[4/3] bg-[#F2EDE2] rounded-xl overflow-hidden border border-[#E5DEC9] cursor-zoom-in"
                >
                  {imgError || !(product.images[activeImageIdx] || product.images[0]) ? (
                    <div className="w-full h-full flex flex-col items-center justify-center text-[#7A6332] bg-[#EFE9DC] p-6 text-center">
                      <ShoppingBag className="w-10 h-10 mb-2 opacity-70" />
                      <p className="font-display text-xl font-semibold">{product.title}</p>
                      <p className="text-xs text-[#6B665C] mt-1">JOY &amp; BITHI Atelier Piece</p>
                    </div>
                  ) : (
                    <img
                      src={product.images[activeImageIdx] || product.images[0]}
                      alt={product.title}
                      referrerPolicy="no-referrer"
                      onError={() => setImgError(true)}
                      className={`w-full h-full object-cover transition-transform duration-300 ${
                        zoomed ? 'scale-150 cursor-zoom-out' : 'scale-100'
                      }`}
                    />
                  )}
                  {!imgError && (
                    <span className="absolute bottom-3 right-3 px-2.5 py-1.5 rounded-lg bg-black/60 text-white text-[11px] inline-flex items-center gap-1.5">
                      <ZoomIn className="w-3.5 h-3.5" />
                      <span>{zoomed ? 'Click to reset zoom' : 'Click to zoom'}</span>
                    </span>
                  )}
                </div>
              )}

              {(product.images.length > 1 || hasValidVideo) && (
                <div className="flex items-center gap-3 overflow-x-auto pb-1">
                  {product.images.map((imgUrl, idx) => (
                    <button
                      key={`${imgUrl}-${idx}`}
                      type="button"
                      onClick={() => {
                        setShowVideo(false);
                        setActiveImageIdx(idx);
                        setImgError(false);
                        setZoomed(false);
                      }}
                      className={`w-20 h-20 rounded-lg overflow-hidden border-2 shrink-0 ${
                        !showVideo && idx === activeImageIdx
                          ? 'border-[#C6A25A]'
                          : 'border-transparent opacity-70 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={imgUrl}
                        alt={`${product.title} view ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                  {hasValidVideo && videoSource && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowVideo(true);
                        setZoomed(false);
                      }}
                      className={`w-20 h-20 rounded-lg border-2 shrink-0 bg-[#141414] text-[#FAF8F4] flex flex-col items-center justify-center gap-1 ${
                        showVideo ? 'border-[#C6A25A]' : 'border-[#2E2B25] opacity-85 hover:opacity-100'
                      }`}
                    >
                      <Play className="w-5 h-5 text-[#C6A25A]" />
                      <span className="text-[10px] font-medium uppercase tracking-wider">Video</span>
                    </button>
                  )}
                </div>
              )}
            </div>

        {/* Right: Sticky Purchase Module */}
        <div className="lg:col-span-6 bg-[#FFFDF8] border border-[#E5DEC9] rounded-xl p-6 sm:p-8 space-y-6 lg:sticky lg:top-24 shadow-sm">
          <div>
            <p className="text-xs uppercase tracking-[0.16em] text-[#7A6332]">
              {product.categoryName}
              {product.subcategoryName ? ` · ${product.subcategoryName}` : ''} · SKU {product.sku}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#141414] mt-1.5 leading-tight">
              {product.title}
            </h1>

            <div className="flex items-center gap-4 mt-3">
              <div className="flex items-baseline gap-2.5 tabular-nums">
                <span className="text-2xl font-semibold text-[#141414]">{formatBDT(price)}</span>
                {discountPct > 0 && (
                  <>
                    <span className="text-base text-[#8A857B] line-through">{formatBDT(product.regularPrice)}</span>
                    <span className="text-xs font-semibold text-[#7A6332]">Save {discountPct}%</span>
                  </>
                )}
              </div>
            </div>

            <p className="text-xs text-[#6B665C] mt-2">
              {outOfStock ? (
                <span className="text-red-700 font-medium">Currently Out of Stock</span>
              ) : (
                <span className="text-[#166534] font-medium">
                  In Stock ({product.stock} units available)
                </span>
              )}
            </p>
          </div>

          <p className="text-sm text-[#4A463E] leading-relaxed">{product.description}</p>

          {/* Size Selector */}
          {product.sizes.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#141414]">
                  Size: {selectedSize}
                </span>
                <button
                  type="button"
                  onClick={() => setSizeGuideOpen(true)}
                  className="inline-flex items-center gap-1 text-xs text-[#7A6332] hover:underline"
                >
                  <Ruler className="w-3.5 h-3.5" />
                  <span>Size Guide</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {product.sizes.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setSelectedSize(sz)}
                    className={`px-4 py-2 text-xs font-medium rounded-lg border transition-colors ${
                      selectedSize === sz
                        ? 'bg-[#141414] text-white border-[#141414]'
                        : 'bg-[#FAF8F4] text-[#3D3A35] border-[#E5DEC9] hover:border-[#141414]'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Color Selector */}
          {product.colors.length > 0 && (
            <div>
              <span className="block text-xs font-semibold uppercase tracking-wider text-[#141414] mb-2">
                Color: {selectedColor}
              </span>
              <div className="flex flex-wrap gap-2">
                {product.colors.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setSelectedColor(color)}
                    className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
                      selectedColor === color
                        ? 'bg-[#141414] text-white border-[#141414]'
                        : 'bg-[#FAF8F4] text-[#3D3A35] border-[#E5DEC9] hover:border-[#141414]'
                    }`}
                  >
                    {color}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Quantity + Primary Purchase Action */}
          <div className="flex items-center gap-3 pt-2">
            <div className="inline-flex items-center border border-[#E5DEC9] rounded-lg bg-[#FAF8F4]">
              <button
                type="button"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="p-3 text-[#3D3A35] hover:text-[#141414]"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="px-4 text-sm font-semibold tabular-nums">{qty}</span>
              <button
                type="button"
                onClick={() => setQty((q) => Math.min(product.stock || 50, q + 1))}
                aria-label="Increase quantity"
                className="p-3 text-[#3D3A35] hover:text-[#141414]"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              disabled={outOfStock}
              onClick={handleAddToCart}
              className="flex-1 py-3.5 px-6 bg-[#141414] text-[#FAF8F4] text-xs font-semibold uppercase tracking-[0.16em] rounded-lg hover:bg-[#2A2A2A] transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <ShoppingBag className="w-4 h-4 text-[#C6A25A]" />
              <span>{outOfStock ? 'Out of Stock' : 'Add to Bag'}</span>
            </button>

            <button
              type="button"
              onClick={() => toggleWishlist(product.id)}
              aria-label="Toggle wishlist"
              className="p-3.5 border border-[#E5DEC9] rounded-lg hover:border-[#C6A25A] transition-colors"
            >
              <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-[#C6A25A] text-[#C6A25A]' : 'text-[#141414]'}`} />
            </button>
          </div>

          {/* Delivery & Authenticity Details */}
          <div className="pt-4 border-t border-[#F0EAE0] space-y-2.5 text-xs text-[#4A463E]">
            <div className="flex items-center gap-2.5">
              <Truck className="w-4 h-4 text-[#C6A25A] shrink-0" />
              <span>
                Inside Dhaka: <strong className="tabular-nums">{formatBDT(dhakaZone?.charge ?? 70)}</strong> ·
                Outside Dhaka: <strong className="tabular-nums">{formatBDT(outsideZone?.charge ?? 130)}</strong>
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#C6A25A] shrink-0" />
              <span>Cash on Delivery available across all 64 districts of Bangladesh.</span>
            </div>
          </div>

          {/* Specifications */}
          {product.specifications && product.specifications.length > 0 && (
            <div className="pt-4 border-t border-[#F0EAE0]">
              <h2 className="text-xs uppercase tracking-[0.16em] font-semibold text-[#141414] mb-3">
                Specifications
              </h2>
              <dl className="divide-y divide-[#F2EDE2] text-xs">
                {product.specifications.map((spec) => (
                  <div key={spec.label} className="py-2 flex justify-between gap-4">
                    <dt className="text-[#6B665C]">{spec.label}</dt>
                    <dd className="font-medium text-[#141414] text-right">{spec.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      </div>
        );
      })()}

      {/* Verified Purchase Reviews */}
      <section className="mt-16 pt-12 border-t border-[#E5DEC9] grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-7 space-y-5">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-[#7A6332]">Verified Feedback</p>
            <h2 className="font-display text-3xl font-semibold text-[#141414] mt-1">
              Customer Reviews ({reviews.length})
            </h2>
          </div>

          {reviews.length === 0 ? (
            <div className="p-6 bg-white border border-[#E5DEC9] rounded-xl text-sm text-[#6B665C]">
              No published reviews for this piece yet. Verified customers with delivered orders can leave the
              first review.
            </div>
          ) : (
            <div className="space-y-4">
              {reviews.map((rev) => (
                <article key={rev.id} className="p-5 bg-white border border-[#E5DEC9] rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-[#7A6332]">
                        {'★'.repeat(rev.rating)}
                      </span>
                      <span className="text-xs text-[#166534] inline-flex items-center gap-1 font-medium">
                        <Check className="w-3.5 h-3.5" /> Verified Purchase
                      </span>
                    </div>
                    <span className="text-xs text-[#8A857B]">{formatDateTime(rev.createdAt)}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-[#141414]">{rev.title}</h3>
                  <p className="text-sm text-[#4A463E] leading-relaxed">{rev.comment}</p>
                  <p className="text-xs text-[#6B665C] pt-1">By {rev.authorName}</p>
                </article>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5">
          <div className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-4">
            <h3 className="font-display text-2xl font-semibold text-[#141414]">Write a Review</h3>
            {!user ? (
              <p className="text-xs text-[#6B665C] leading-relaxed">
                Sign in to your JOY &amp; BITHI account to review products from your delivered orders.
              </p>
            ) : !eligibleDeliveredOrder ? (
              <p className="text-xs text-[#6B665C] leading-relaxed">
                Verified review policy: reviews are enabled once you have a <strong>Delivered</strong> order
                containing this product.
              </p>
            ) : (
              <form onSubmit={handleSubmitReview} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#141414] mb-1">Rating</label>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setReviewRating(n)}
                        className="p-1"
                        aria-label={`Rate ${n} stars`}
                      >
                        <Star
                          className={`w-5 h-5 ${n <= reviewRating ? 'fill-[#C6A25A] text-[#C6A25A]' : 'text-[#D4C7A9]'}`}
                        />
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={reviewTitle}
                  onChange={(e) => setReviewTitle(e.target.value)}
                  placeholder="Headline (e.g. Tailored fit & warm wool)"
                  className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg"
                />
                <textarea
                  required
                  minLength={5}
                  maxLength={1500}
                  rows={3}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Share fabric feel, sizing, and delivery experience..."
                  className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg"
                />
                {reviewError && <p className="text-xs text-red-700">{reviewError}</p>}
                {reviewStatus && <p className="text-xs text-[#166534]">{reviewStatus}</p>}
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-[#141414] text-white text-xs font-semibold rounded-lg"
                >
                  Publish Verified Review
                </button>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* Related & More Products Grid — Always shows multiple products on the page */}
      {relatedAndMoreProducts.length > 0 && (
        <section className="mt-16 pt-12 border-t border-[#E5DEC9]">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-[#7A6332] font-medium">
                More From JOY &amp; BITHI
              </p>
              <h2 className="font-display text-3xl font-semibold text-[#141414] mt-1">
                Explore More Collection Pieces
              </h2>
            </div>
            <button
              type="button"
              onClick={() => navigate('/shop')}
              className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[#141414] hover:text-[#7A6332] whitespace-nowrap shrink-0"
            >
              <span>View Full Catalog ({products.length})</span>
              <ArrowRight className="w-4 h-4 text-[#C6A25A]" />
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-6">
            {relatedAndMoreProducts.map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}

      {/* Recently Viewed Products */}
      {recentlyViewedProducts.length > 0 && (
        <section className="mt-16 pt-12 border-t border-[#E5DEC9]">
          <h2 className="font-display text-3xl font-semibold text-[#141414] mb-6">Recently Viewed</h2>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-6">
            {recentlyViewedProducts.map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}

      {/* Size Guide Modal */}
      {sizeGuideOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 border border-[#E5DEC9] space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-semibold text-[#141414]">JOY &amp; BITHI Size Guide</h3>
              <button type="button" onClick={() => setSizeGuideOpen(false)} aria-label="Close size guide">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[#6B665C]">
              Measurements in inches (Bangladeshi &amp; international tailored standard).
            </p>
            <table className="w-full text-xs text-left border-collapse tabular-nums">
              <thead>
                <tr className="border-b border-[#E5DEC9] text-[#7A6332]">
                  <th className="py-2">Size</th>
                  <th className="py-2">Chest</th>
                  <th className="py-2">Shoulder</th>
                  <th className="py-2">Length</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2EDE2]">
                <tr><td className="py-2 font-semibold">S</td><td>38"</td><td>17.0"</td><td>27.5"</td></tr>
                <tr><td className="py-2 font-semibold">M</td><td>40"</td><td>17.8"</td><td>28.5"</td></tr>
                <tr><td className="py-2 font-semibold">L</td><td>42"</td><td>18.5"</td><td>29.5"</td></tr>
                <tr><td className="py-2 font-semibold">XL</td><td>44"</td><td>19.2"</td><td>30.5"</td></tr>
                <tr><td className="py-2 font-semibold">XXL</td><td>46"</td><td>20.0"</td><td>31.5"</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </main>
  );
};
