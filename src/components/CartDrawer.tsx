import React from 'react';
import { Minus, Plus, ShoppingBag, Trash2, X, ArrowRight } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatBDT } from '../lib/formatters';

export const CartDrawer: React.FC = () => {
  const {
    cart,
    cartOpen,
    setCartOpen,
    updateCartQty,
    removeFromCart,
    cartSubtotal,
    deliveryZones,
    navigate,
  } = useStore();

  if (!cartOpen) return null;

  const dhakaZone = deliveryZones.find((z) => z.slug === 'inside_dhaka') || deliveryZones[0];
  const freeThreshold = dhakaZone?.freeDeliveryThreshold ?? 5000;
  const remainingForFree = Math.max(0, freeThreshold - cartSubtotal);

  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
        onClick={() => setCartOpen(false)}
        aria-hidden="true"
      />

      <aside className="relative z-10 w-full max-w-md bg-[#FAF8F4] h-full flex flex-col shadow-2xl border-l border-[#E5DEC9]">
        {/* Header */}
        <div className="px-6 py-5 border-b border-[#E5DEC9] flex items-center justify-between bg-white">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#C6A25A]" />
            <h2 className="font-display text-2xl font-semibold text-[#141414]">Your Shopping Bag</h2>
          </div>
          <button
            type="button"
            onClick={() => setCartOpen(false)}
            aria-label="Close bag"
            className="p-2 text-[#525252] hover:text-[#141414] rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Free Delivery Progress */}
        {freeThreshold > 0 && (
          <div className="px-6 py-3 bg-[#F3EFE6] border-b border-[#E5DEC9] text-xs text-[#3D3A35]">
            {remainingForFree === 0 ? (
              <p className="font-medium text-[#141414]">
                Complimentary Bangladesh delivery unlocked on this order.
              </p>
            ) : (
              <p>
                Add <span className="font-semibold tabular-nums">{formatBDT(remainingForFree)}</span> more for
                complimentary delivery across Bangladesh.
              </p>
            )}
          </div>
        )}

        {/* Line Items */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <ShoppingBag className="w-10 h-10 text-[#C6A25A]/70 mb-3" />
              <p className="font-display text-2xl font-semibold text-[#141414] mb-1">Your bag is empty</p>
              <p className="text-sm text-[#6B665C] mb-6 max-w-xs">
                Explore our Winter Collection 2026 and tailored Bangladeshi wardrobe staples.
              </p>
              <button
                type="button"
                onClick={() => {
                  setCartOpen(false);
                  navigate('/shop');
                }}
                className="px-6 py-2.5 bg-[#141414] text-[#FAF8F4] text-sm font-medium rounded-lg hover:bg-[#2A2A2A]"
              >
                Explore Collection
              </button>
            </div>
          ) : (
            cart.map((item) => (
              <div
                key={`${item.productId}-${item.size}-${item.color}`}
                className="flex gap-4 bg-white p-3.5 rounded-xl border border-[#E5DEC9]"
              >
                <img
                  src={item.image}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="w-20 h-24 object-cover rounded-lg bg-[#F2EDE2] shrink-0"
                />
                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#141414] leading-snug line-clamp-2">
                        {item.title}
                      </h3>
                      <button
                        type="button"
                        onClick={() => removeFromCart(item.productId, item.size, item.color)}
                        aria-label={`Remove ${item.title}`}
                        className="text-[#8A857B] hover:text-red-700 p-1 shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-xs text-[#6B665C] mt-1">
                      Size: {item.size} · Color: {item.color}
                    </p>
                  </div>

                  <div className="flex items-center justify-between mt-3">
                    <div className="inline-flex items-center border border-[#E5DEC9] rounded-lg bg-[#FAF8F4]">
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.productId, item.size, item.color, -1)}
                        aria-label="Decrease quantity"
                        className="p-1.5 text-[#3D3A35] hover:text-[#141414]"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-2.5 text-xs font-semibold tabular-nums">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.productId, item.size, item.color, 1)}
                        aria-label="Increase quantity"
                        className="p-1.5 text-[#3D3A35] hover:text-[#141414]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <p className="text-sm font-semibold tabular-nums text-[#141414]">
                      {formatBDT(item.unitPrice * item.quantity)}
                    </p>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer Actions */}
        {cart.length > 0 && (
          <div className="p-6 bg-white border-t border-[#E5DEC9] space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-sm">
                <span className="text-[#6B665C]">Subtotal</span>
                <span className="font-semibold tabular-nums text-[#141414]">{formatBDT(cartSubtotal)}</span>
              </div>
              <p className="text-xs text-[#6B665C]">
                Delivery charge (Inside Dhaka {formatBDT(dhakaZone?.charge ?? 70)}) and coupon codes calculated at checkout.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setCartOpen(false);
                navigate('/checkout');
              }}
              className="w-full py-3.5 px-5 bg-[#141414] text-[#FAF8F4] text-sm font-semibold rounded-lg hover:bg-[#2A2A2A] transition-colors flex items-center justify-center gap-2"
            >
              <span>Proceed to Checkout</span>
              <ArrowRight className="w-4 h-4 text-[#C6A25A]" />
            </button>
          </div>
        )}
      </aside>
    </div>
  );
};
