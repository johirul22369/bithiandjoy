import React, { useMemo, useState } from 'react';
import { Check, Package, Search, Truck } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useStore } from '../context/StoreContext';
import { formatBDT, formatDateTime } from '../lib/formatters';
import type { OrderStatus, OrderTrackingSnapshot } from '../types/ecommerce';

const PRIMARY_TIMELINE: OrderStatus[] = [
  'Order Placed',
  'Order Confirmed',
  'Processing',
  'Shipped',
  'Out for Delivery',
  'Delivered',
];

const EXCEPTION_STATUSES = new Set<OrderStatus>([
  'Cancelled',
  'Returned',
  'Refund Pending',
  'Refunded',
]);

export const TrackOrderPage: React.FC = () => {
  const { route } = useStore();
  const initialOrder = useMemo(() => {
    const p = new URLSearchParams(route.split('?')[1] || '');
    return p.get('order') || '';
  }, [route]);

  const [orderNumber, setOrderNumber] = useState(initialOrder);
  const [mobile, setMobile] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [tracking, setTracking] = useState<OrderTrackingSnapshot | null>(null);

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setTracking(null);
    setLoading(true);

    try {
      const hashRes = await fetch('/api/tracking/hash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderNumber, mobile }),
      });
      const hashData = (await hashRes.json()) as { trackingLookupId?: string; error?: string };
      if (!hashRes.ok || !hashData.trackingLookupId) {
        throw new Error(hashData.error || 'Please check your order number and mobile number.');
      }

      const snap = await getDoc(doc(db, 'orderTracking', hashData.trackingLookupId));
      if (!snap.exists()) {
        setErrorMsg('No matching order found. Verify both your order number and mobile number.');
        return;
      }
      setTracking({ id: snap.id, ...(snap.data() as Omit<OrderTrackingSnapshot, 'id'>) });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to look up order.');
    } finally {
      setLoading(false);
    }
  };

  const currentStepIdx = tracking ? PRIMARY_TIMELINE.indexOf(tracking.status) : -1;
  const isException = tracking ? EXCEPTION_STATUSES.has(tracking.status) : false;

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-8 py-12">
      <div className="text-center max-w-xl mx-auto mb-10">
        <p className="text-xs uppercase tracking-[0.22em] text-[#7A6332]">Live Delivery Status</p>
        <h1 className="font-display text-4xl font-semibold text-[#141414] mt-1">Track Your Order</h1>
        <p className="text-sm text-[#6B665C] mt-2">
          Enter your JOY &amp; BITHI order number and the mobile number used at checkout.
        </p>
      </div>

      <form
        onSubmit={handleTrack}
        className="bg-white border border-[#E5DEC9] rounded-xl p-6 grid grid-cols-1 sm:grid-cols-12 gap-4 items-end"
      >
        <div className="sm:col-span-5">
          <label className="block text-xs font-medium text-[#3D3A35] mb-1">Order Number</label>
          <input
            type="text"
            required
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value.toUpperCase())}
            placeholder="JB-202612-XXXXXX"
            className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#E5DEC9] rounded-lg uppercase focus:outline-none focus:border-[#C6A25A]"
          />
        </div>
        <div className="sm:col-span-4">
          <label className="block text-xs font-medium text-[#3D3A35] mb-1">Mobile Number</label>
          <input
            type="tel"
            required
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            placeholder="01XXXXXXXXX"
            className="w-full px-3.5 py-2.5 text-sm border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#C6A25A]"
          />
        </div>
        <div className="sm:col-span-3">
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 bg-[#141414] text-white text-xs font-semibold uppercase tracking-[0.14em] rounded-lg hover:bg-[#2A2A2A] inline-flex items-center justify-center gap-2"
          >
            <Search className="w-4 h-4 text-[#C6A25A]" />
            <span>{loading ? 'Searching...' : 'Track'}</span>
          </button>
        </div>
      </form>

      {errorMsg && (
        <div className="mt-6 p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 text-center">
          {errorMsg}
        </div>
      )}

      {tracking && (
        <section className="mt-8 bg-white border border-[#E5DEC9] rounded-xl p-6 sm:p-8 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#E5DEC9]">
            <div>
              <p className="text-xs uppercase tracking-wider text-[#7A6332]">Order Reference</p>
              <h2 className="font-mono text-2xl font-semibold text-[#141414] mt-0.5">{tracking.orderNumber}</h2>
              <p className="text-xs text-[#6B665C] mt-1">
                Destination: {tracking.district} · {tracking.itemCount} item(s) · Total{' '}
                <strong className="tabular-nums text-[#141414]">{formatBDT(tracking.totalAmount)}</strong>
              </p>
            </div>

            <div className="sm:text-right space-y-1">
              <p className="text-xs text-[#6B665C]">Current Official Status</p>
              <p className="text-lg font-semibold text-[#141414]">{tracking.status}</p>
              <p className="text-xs text-[#6B665C]">
                Payment: {tracking.paymentMethod.toUpperCase()} · {tracking.paymentStatus}
              </p>
              {tracking.courierTrackingCode && (
                <p className="text-xs font-mono text-[#7A6332]">
                  Courier Tracking: {tracking.courierTrackingCode}
                </p>
              )}
            </div>
          </div>

          {!isException ? (
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
              {PRIMARY_TIMELINE.map((step, idx) => {
                const completed = currentStepIdx >= idx;
                return (
                  <div
                    key={step}
                    className={`p-3 rounded-lg border text-center ${
                      completed
                        ? 'bg-[#FAF8F4] border-[#C6A25A] text-[#141414]'
                        : 'bg-white border-[#ECE6D8] text-[#9C9486]'
                    }`}
                  >
                    <div
                      className={`w-7 h-7 mx-auto rounded-full flex items-center justify-center mb-2 ${
                        completed ? 'bg-[#141414] text-[#C6A25A]' : 'bg-[#F2EDE2] text-[#9C9486]'
                      }`}
                    >
                      {completed ? <Check className="w-4 h-4" /> : <Package className="w-3.5 h-3.5" />}
                    </div>
                    <p className="text-[11px] font-semibold leading-tight">{step}</p>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#E5DEC9] flex items-center gap-3 text-sm">
              <Truck className="w-5 h-5 text-[#7A6332]" />
              <span>
                This order is currently marked as <strong>{tracking.status}</strong>. Contact our WhatsApp or
                Telegram concierge with your order number if you need assistance.
              </span>
            </div>
          )}

          {/* Event Log */}
          <div>
            <h3 className="text-xs uppercase tracking-[0.16em] font-semibold text-[#7A6332] mb-3">
              Status Timeline
            </h3>
            <div className="space-y-3">
              {[...tracking.statusHistory].reverse().map((ev, i) => (
                <div key={i} className="flex items-start justify-between gap-4 text-xs pb-3 border-b border-[#F2EDE2] last:border-b-0">
                  <div>
                    <p className="font-semibold text-[#141414]">{ev.status}</p>
                    <p className="text-[#4A463E] mt-0.5">{ev.note}</p>
                  </div>
                  <span className="text-[#8A857B] whitespace-nowrap">{formatDateTime(ev.timestamp)}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </main>
  );
};
