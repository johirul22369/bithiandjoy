import React, { useState } from 'react';
import { Heart, ShoppingBag } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { calcDiscountPercent, effectivePrice, formatBDT } from '../lib/formatters';
import type { Product } from '../types/ecommerce';

interface ProductCardProps {
  product: Product;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product }) => {
  const { navigate, addToCart, wishlistIds, toggleWishlist } = useStore();
  const [imgError, setImgError] = useState(false);

  const isWishlisted = wishlistIds.includes(product.id);
  const price = effectivePrice(product.regularPrice, product.discountPrice);
  const discountPct = calcDiscountPercent(product.regularPrice, product.discountPrice);
  const outOfStock = !product.isAvailable || product.stock <= 0;

  const handleQuickAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (outOfStock) return;
    addToCart({
      productId: product.id,
      title: product.title,
      sku: product.sku,
      image: product.images[0] || '',
      size: product.sizes[0] || 'Standard',
      color: product.colors[0] || 'Default',
      unitPrice: price,
      regularPrice: product.regularPrice,
      quantity: 1,
      maxStock: product.stock,
    });
  };

  const handleWishlist = (e: React.MouseEvent) => {
    e.stopPropagation();
    toggleWishlist(product.id);
  };

  return (
    <article
      onClick={() => navigate(`/product/${product.slug}`)}
      className="group cursor-pointer flex flex-col bg-white border border-[#EAE2D0] rounded-xl overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
    >
      {/* Image Stage */}
      <div className="relative aspect-[4/3] bg-[#F2EDE2] overflow-hidden">
        {!imgError && product.images[0] ? (
          <img
            src={product.images[0]}
            alt={product.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-[#F2EDE2] to-[#E5DEC9]">
            <span className="font-display text-2xl font-semibold text-[#141414]">JB</span>
            <span className="text-xs text-[#6B665C] mt-1">{product.title}</span>
          </div>
        )}

        {/* Wishlist Action */}
        <button
          type="button"
          onClick={handleWishlist}
          aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
          className="absolute top-2 right-2 sm:top-3 sm:right-3 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/90 backdrop-blur-sm flex items-center justify-center text-[#141414] hover:bg-white transition-colors shadow-sm"
        >
          <Heart className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isWishlisted ? 'fill-[#C6A25A] text-[#C6A25A]' : ''}`} />
        </button>

        {/* Quick Add Overlay */}
        <div className="absolute inset-x-2 sm:inset-x-3 bottom-2 sm:bottom-3 opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200">
          <button
            type="button"
            disabled={outOfStock}
            onClick={handleQuickAdd}
            className="w-full py-2 sm:py-2.5 px-3 sm:px-4 bg-[#141414]/95 text-[#FAF8F4] text-[11px] sm:text-xs font-medium rounded-lg flex items-center justify-center gap-1.5 sm:gap-2 hover:bg-[#141414] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <ShoppingBag className="w-3.5 h-3.5 text-[#C6A25A] shrink-0" />
            <span className="truncate">{outOfStock ? 'Out of Stock' : 'Quick Add'}</span>
          </button>
        </div>
      </div>

      {/* Card Metadata — Zero Pill Discipline */}
      <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-1.5 sm:gap-2">
        <div>
          <p className="text-[10px] sm:text-[11px] uppercase tracking-[0.1em] sm:tracking-[0.12em] text-[#7A6332] truncate">
            {product.categoryName}
            {discountPct > 0 ? ` · -${discountPct}%` : outOfStock ? ' · Sold Out' : ''}
          </p>
          <h3 className="text-sm sm:text-base font-semibold text-[#141414] mt-0.5 sm:mt-1 line-clamp-1 group-hover:text-[#7A6332] transition-colors">
            {product.title}
          </h3>
        </div>

        <div className="flex items-baseline justify-between gap-1.5 pt-1">
          <div className="flex flex-wrap items-baseline gap-1.5 sm:gap-2 tabular-nums">
            <span className="text-sm sm:text-[15px] font-semibold text-[#141414]">{formatBDT(price)}</span>
            {discountPct > 0 && (
              <span className="text-[11px] sm:text-xs text-[#8A857B] line-through">
                {formatBDT(product.regularPrice)}
              </span>
            )}
          </div>
          {product.ratingAvg ? (
            <span className="text-[11px] sm:text-xs text-[#6B665C] tabular-nums shrink-0">
              ★ {product.ratingAvg.toFixed(1)}
            </span>
          ) : null}
        </div>
      </div>
    </article>
  );
};
