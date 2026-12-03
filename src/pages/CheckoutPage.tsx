import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Lock,
  ShieldCheck,
  Sparkles,
  Tag,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { compressImageForAiCheck } from '../lib/storageUpload';
import { useStore } from '../context/StoreContext';
import { SEED_COUPONS } from '../data/seedCatalog';
import {
  BANGLADESH_DISTRICTS,
  formatBDT,
  isValidBdMobile,
  normalizeBdMobile,
  toEmailBanDocId,
} from '../lib/formatters';
import { InvoiceModal } from '../components/InvoiceModal';
import type { Coupon, Order, OrderStatus, PaymentMethod, PaymentStatus } from '../types/ecommerce';

interface GatewayStatusMap {
  cod: { configured: boolean; manualActive?: boolean; label: string };
  bkash: { configured: boolean; manualActive?: boolean; defaultNumber?: string; status: string; label: string };
  nagad: { configured: boolean; manualActive?: boolean; defaultNumber?: string; status: string; label: string };
  rocket: { configured: boolean; manualActive?: boolean; defaultNumber?: string; status: string; label: string };
}

export const CheckoutPage: React.FC = () => {
  const {
    cart,
    cartSubtotal,
    clearCart,
    deliveryZones,
    settings,
    user,
    isBannedUser,
    banReason,
    navigate,
  } = useStore();

  const [customerName, setCustomerName] = useState(user?.displayName || '');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState(user?.email || '');
  const [district, setDistrict] = useState('Dhaka');
  const [upazila, setUpazila] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');

  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [couponMsg, setCouponMsg] = useState('');

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');
  const [gatewayStatus, setGatewayStatus] = useState<GatewayStatusMap | null>(null);

  // Manual wallet + AI Transaction verification fields
  const [trxId, setTrxId] = useState('');
  const [senderMobile, setSenderMobile] = useState('');
  const [smsText, setSmsText] = useState('');
  const [proofPreviewUrl, setProofPreviewUrl] = useState('');
  const [proofBase64, setProofBase64] = useState('');
  const [proofMimeType, setProofMimeType] = useState('image/jpeg');
  const [copiedNumber, setCopiedNumber] = useState(false);

  const [idempotencyKey] = useState(() =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `jb_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
  );

  const [submitting, setSubmitting] = useState(false);
  const [submitPhase, setSubmitPhase] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);
  const [invoiceOpen, setInvoiceOpen] = useState(false);

  // Load saved customer PII if signed in
  useEffect(() => {
    if (!user) return;
    setCustomerName((prev) => prev || user.displayName || '');
    setEmail((prev) => prev || user.email || '');
    getDoc(doc(db, 'users', user.uid, 'private', 'info'))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data() as {
            phone?: string;
            savedAddresses?: { district: string; upazila: string; address: string; mobile: string }[];
          };
          if (data.phone) setMobile((prev) => prev || data.phone || '');
          const firstAddr = data.savedAddresses?.[0];
          if (firstAddr) {
            setDistrict(firstAddr.district || 'Dhaka');
            setUpazila((prev) => prev || firstAddr.upazila || '');
            setAddress((prev) => prev || firstAddr.address || '');
            setMobile((prev) => prev || firstAddr.mobile || '');
          }
        }
      })
      .catch(() => {
        // non-blocking
      });
  }, [user]);

  // Fetch server-side payment gateway readiness
  useEffect(() => {
    fetch('/api/payments/status')
      .then((r) => r.json())
      .then((data) => setGatewayStatus(data as GatewayStatusMap))
      .catch(() => setGatewayStatus(null));
  }, []);

  const activeZones = useMemo(() => deliveryZones.filter((z) => z.isActive), [deliveryZones]);

  const selectedZone = useMemo(() => {
    const isDhaka = district === 'Dhaka' || district === 'Savar';
    const preferredSlug = isDhaka ? 'inside_dhaka' : 'outside_dhaka';
    return activeZones.find((z) => z.slug === preferredSlug) || activeZones[0];
  }, [activeZones, district]);

  const discountAmount = useMemo(() => {
    if (!appliedCoupon) return 0;
    if (cartSubtotal < appliedCoupon.minOrderAmount) return 0;
    let disc =
      appliedCoupon.discountType === 'percent'
        ? Math.round((cartSubtotal * appliedCoupon.discountValue) / 100)
        : Math.round(appliedCoupon.discountValue);
    if (appliedCoupon.maxDiscountAmount && appliedCoupon.maxDiscountAmount > 0) {
      disc = Math.min(disc, appliedCoupon.maxDiscountAmount);
    }
    return Math.min(cartSubtotal, disc);
  }, [appliedCoupon, cartSubtotal]);

  const deliveryCharge = useMemo(() => {
    if (!selectedZone) return 0;
    const netSubtotal = Math.max(0, cartSubtotal - discountAmount);
    if (selectedZone.freeDeliveryThreshold > 0 && netSubtotal >= selectedZone.freeDeliveryThreshold) {
      return 0;
    }
    return selectedZone.charge;
  }, [selectedZone, cartSubtotal, discountAmount]);

  const grandTotal = Math.max(0, cartSubtotal - discountAmount) + deliveryCharge;

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    setCouponMsg('');
    const code = couponInput.trim().toUpperCase();
    if (!code) return;

    try {
      const snap = await getDoc(doc(db, 'coupons', code));
      let couponData: Coupon | null = snap.exists()
        ? ({ id: snap.id, ...(snap.data() as Omit<Coupon, 'id'>) })
        : SEED_COUPONS.find((c) => c.code === code) || null;

      if (!couponData || !couponData.isActive) {
        setAppliedCoupon(null);
        setCouponMsg('Coupon code is invalid or inactive.');
        return;
      }
      if (couponData.expiresAt && Date.parse(couponData.expiresAt) < Date.now()) {
        setAppliedCoupon(null);
        setCouponMsg('This coupon has expired.');
        return;
      }
      if (cartSubtotal < couponData.minOrderAmount) {
        setAppliedCoupon(null);
        setCouponMsg(`Minimum order of ${formatBDT(couponData.minOrderAmount)} required for ${code}.`);
        return;
      }
      setAppliedCoupon(couponData);
      setCouponMsg(`Coupon ${code} applied.`);
    } catch {
      setCouponMsg('Unable to validate coupon right now.');
    }
  };

  const enabledMethods = settings.paymentMethods;
  const selectedToggle = enabledMethods?.[paymentMethod];
  const selectedServerApiConfigured =
    paymentMethod !== 'cod' && Boolean(gatewayStatus?.[paymentMethod]?.configured);
  const selectedManualNumber =
    paymentMethod !== 'cod' ? (selectedToggle?.accountNumber?.trim() || '') : '';

  const isSelectedMethodReady = useMemo(() => {
    if (paymentMethod === 'cod') return true;
    return Boolean(selectedManualNumber || selectedServerApiConfigured);
  }, [paymentMethod, selectedManualNumber, selectedServerApiConfigured]);

  const handleCopyNumber = async (num: string) => {
    try {
      await navigator.clipboard.writeText(num);
      setCopiedNumber(true);
      window.setTimeout(() => setCopiedNumber(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleProofImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    try {
      const compressed = await compressImageForAiCheck(file);
      setProofBase64(compressed.base64);
      setProofMimeType(compressed.mimeType);
      setProofPreviewUrl(`data:${compressed.mimeType};base64,${compressed.base64}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to attach payment screenshot.');
    }
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (cart.length === 0) {
      setErrorMsg('Your shopping bag is empty.');
      return;
    }
    if (!isValidBdMobile(mobile)) {
      setErrorMsg('Please enter a valid 11-digit Bangladesh mobile number (e.g. 01712345678).');
      return;
    }
    if (isBannedUser) {
      setErrorMsg(banReason || 'Your account is restricted from placing orders. Contact support via WhatsApp or Telegram.');
      return;
    }
    if (!isSelectedMethodReady) {
      setErrorMsg(
        `${paymentMethod.toUpperCase()} is currently unavailable. Please select bKash, Nagad, or Cash on Delivery.`
      );
      return;
    }
    if (paymentMethod !== 'cod' && !selectedServerApiConfigured) {
      const cleanTrx = trxId.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (cleanTrx.length < 6) {
        setErrorMsg(
          `Please send ${formatBDT(grandTotal)} to ${selectedManualNumber} via ${paymentMethod.toUpperCase()} and enter your Transaction ID (TrxID).`
        );
        return;
      }
      if (senderMobile.trim() && !isValidBdMobile(senderMobile)) {
        setErrorMsg('Please enter a valid 11-digit sender mobile number (or leave blank to use your delivery number).');
        return;
      }
    }

    setSubmitting(true);
    setSubmitPhase('Preparing order...');
    try {
      const normPhone = normalizeBdMobile(mobile);
      const phoneBanSnap = await getDoc(doc(db, 'bannedUsers', `phone_${normPhone}`));
      if (phoneBanSnap.exists()) {
        throw new Error('This mobile number is restricted from placing orders. Please contact store support.');
      }
      if (user) {
        const uidBanSnap = await getDoc(doc(db, 'bannedUsers', user.uid));
        if (uidBanSnap.exists()) {
          throw new Error('Your account is restricted from placing orders. Please contact store support.');
        }
      }
      const checkEmail = (email.trim() || user?.email || '').toLowerCase();
      if (checkEmail) {
        const emailBanId = toEmailBanDocId(checkEmail);
        if (emailBanId) {
          const emailBanSnap = await getDoc(doc(db, 'bannedUsers', emailBanId));
          if (emailBanSnap.exists()) {
            throw new Error('This email address is restricted from placing orders. Please contact store support.');
          }
        }
      }

      const prepRes = await fetch('/api/checkout/prepare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey,
          mobile,
          items: cart,
          deliveryZoneCharge: selectedZone?.charge ?? 70,
          freeDeliveryThreshold: selectedZone?.freeDeliveryThreshold ?? 5000,
          coupon: appliedCoupon,
        }),
      });
      const prepData = (await prepRes.json()) as {
        error?: string;
        duplicate?: boolean;
        orderNumber?: string;
        trackingLookupId?: string;
        subtotal?: number;
        discountAmount?: number;
        deliveryCharge?: number;
        totalAmount?: number;
        normalizedPhone?: string;
      };

      if (!prepRes.ok || !prepData.orderNumber || !prepData.trackingLookupId) {
        throw new Error(prepData.error || 'Checkout verification failed.');
      }

      if (prepData.duplicate) {
        setErrorMsg(`Order ${prepData.orderNumber} was already submitted. Use Track Order to view status.`);
        setSubmitting(false);
        setSubmitPhase('');
        return;
      }

      let finalOrderStatus: OrderStatus = 'Order Placed';
      let finalPaymentStatus: PaymentStatus = paymentMethod === 'cod' ? 'Unpaid (COD)' : 'Pending Verification';
      let finalPaymentVerified = false;
      let verifiedTrxId = '';
      let aiSummary = '';
      let aiStatus: 'verified' | 'manual_review' | 'not_applicable' = 'not_applicable';

      if (paymentMethod !== 'cod') {
        if (selectedServerApiConfigured) {
          setSubmitPhase(`Connecting to ${paymentMethod.toUpperCase()} gateway...`);
          const gwRes = await fetch(`/api/payments/${paymentMethod}/create`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              amount: prepData.totalAmount,
              orderNumber: prepData.orderNumber,
            }),
          });
          const gwData = (await gwRes.json()) as { configured?: boolean; message?: string; error?: string; bkashURL?: string };
          if (!gwRes.ok) {
            throw new Error(gwData.message || gwData.error || 'Payment gateway unavailable.');
          }
          if (gwData.bkashURL) {
            window.location.assign(gwData.bkashURL);
            return;
          }
        } else {
          // AI-Powered Manual Wallet TrxID Verification & Auto-Confirmation
          setSubmitPhase(`AI verifying ${paymentMethod.toUpperCase()} TrxID...`);
          const verifyRes = await fetch('/api/payments/verify-manual-trx', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              provider: paymentMethod,
              trxId: trxId.trim(),
              senderMobile: senderMobile.trim() || prepData.normalizedPhone || mobile.trim(),
              smsText: smsText.trim(),
              proofImageBase64: proofBase64,
              proofMimeType,
              expectedAmount: prepData.totalAmount ?? grandTotal,
              receiverNumber: selectedManualNumber,
              accountType: selectedToggle?.accountType || 'Personal (Send Money)',
              orderNumber: prepData.orderNumber,
            }),
          });

          const verifyData = (await verifyRes.json()) as {
            verified?: boolean;
            error?: string;
            orderStatus?: OrderStatus;
            paymentStatus?: PaymentStatus;
            paymentVerified?: boolean;
            trxId?: string;
            summary?: string;
          };

          if (!verifyRes.ok || !verifyData.verified) {
            throw new Error(
              verifyData.error ||
                'AI could not verify your Transaction ID. Please verify the TrxID and try again.'
            );
          }

          finalOrderStatus = 'Order Confirmed';
          finalPaymentStatus = verifyData.paymentStatus || 'Pending Verification';
          finalPaymentVerified = Boolean(verifyData.paymentVerified);
          verifiedTrxId = verifyData.trxId || trxId.trim().toUpperCase();
          aiSummary = verifyData.summary || `${paymentMethod.toUpperCase()} TrxID ${verifiedTrxId} verified automatically.`;
          aiStatus = 'verified';
        }
      }

      setSubmitPhase('Confirming order...');
      const orderId = prepData.orderNumber;
      const trackingId = prepData.trackingLookupId;
      const nowIso = new Date().toISOString();
      const initialHistory = [
        {
          status: finalOrderStatus,
          note:
            paymentMethod === 'cod'
              ? 'Order placed with Cash on Delivery.'
              : `${paymentMethod.toUpperCase()} TrxID ${verifiedTrxId} verified by AI (${finalPaymentStatus}). Order automatically confirmed.`,
          timestamp: nowIso,
          actor: paymentMethod === 'cod' ? (user ? 'customer' : 'guest') : 'ai-payment-verifier',
        },
      ];

      const cleanSender = senderMobile.trim() ? normalizeBdMobile(senderMobile) : '';

      const orderDocData = {
        orderNumber: prepData.orderNumber,
        idempotencyKey,
        userId: user ? user.uid : 'guest',
        customerName: customerName.trim(),
        mobile: prepData.normalizedPhone || mobile.trim(),
        ...(email.trim() ? { email: email.trim() } : {}),
        district,
        upazila: upazila.trim(),
        address: address.trim(),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        items: cart,
        subtotal: prepData.subtotal ?? cartSubtotal,
        discountAmount: prepData.discountAmount ?? discountAmount,
        ...(appliedCoupon ? { couponCode: appliedCoupon.code } : {}),
        deliveryCharge: prepData.deliveryCharge ?? deliveryCharge,
        deliveryZoneId: selectedZone?.id || 'zone-inside-dhaka',
        totalAmount: prepData.totalAmount ?? grandTotal,
        paymentMethod,
        paymentStatus: finalPaymentStatus,
        paymentVerified: finalPaymentVerified,
        ...(verifiedTrxId ? { gatewayTransactionId: verifiedTrxId } : {}),
        ...(cleanSender ? { senderMobile: cleanSender } : {}),
        ...(aiStatus !== 'not_applicable'
          ? { aiVerificationStatus: aiStatus, aiVerificationSummary: aiSummary.slice(0, 500) }
          : {}),
        status: finalOrderStatus,
        statusHistory: initialHistory,
        trackingLookupId: trackingId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const trackingDocData = {
        orderNumber: prepData.orderNumber,
        status: finalOrderStatus,
        statusHistory: initialHistory,
        paymentMethod,
        paymentStatus: finalPaymentStatus,
        district,
        totalAmount: prepData.totalAmount ?? grandTotal,
        deliveryCharge: prepData.deliveryCharge ?? deliveryCharge,
        itemCount: cart.reduce((sum, i) => sum + i.quantity, 0),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', orderId), orderDocData);
      batch.set(doc(db, 'orderTracking', trackingId), trackingDocData);
      await batch.commit();

      fetch('/api/notifications/order-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventType: 'new_order', orderNumber: prepData.orderNumber }),
      }).catch(() => {});

      setPlacedOrder({
        id: orderId,
        ...orderDocData,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      clearCart();
    } catch (err) {
      if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(err, OperationType.WRITE, 'orders');
      }
      setErrorMsg(err instanceof Error ? err.message : 'Unable to place order.');
    } finally {
      setSubmitting(false);
      setSubmitPhase('');
    }
  };

  if (placedOrder) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-8 py-14">
        <div className="bg-white border border-[#E5DEC9] rounded-2xl p-8 sm:p-10 text-center space-y-6">
          <div className="w-14 h-14 mx-auto rounded-full bg-[#F3EFE6] flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8 text-[#166534]" />
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.22em] text-[#7A6332]">
              {placedOrder.status === 'Order Confirmed' ? 'AI Verified · Order Confirmed' : 'Order Received'}
            </p>
            <h1 className="font-display text-4xl font-semibold text-[#141414] mt-1">
              Thank You, {placedOrder.customerName}
            </h1>
            <p className="text-sm text-[#4A463E] mt-2">
              Your order <strong className="font-mono text-[#141414]">{placedOrder.orderNumber}</strong> is{' '}
              <strong className="text-[#166534]">{placedOrder.status}</strong> for delivery to{' '}
              {placedOrder.upazila}, {placedOrder.district}.
            </p>
          </div>

          <div className="bg-[#FAF8F4] border border-[#E5DEC9] rounded-xl p-5 text-left text-xs space-y-2 tabular-nums">
            <div className="flex justify-between">
              <span className="text-[#6B665C]">Order Number</span>
              <span className="font-mono font-semibold">{placedOrder.orderNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#6B665C]">Tracking Mobile</span>
              <span className="font-medium">{placedOrder.mobile}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#6B665C]">Payment Method</span>
              <span className="font-medium uppercase">
                {placedOrder.paymentMethod} ({placedOrder.paymentStatus})
              </span>
            </div>
            {placedOrder.gatewayTransactionId && (
              <div className="flex justify-between">
                <span className="text-[#6B665C]">Transaction ID (TrxID)</span>
                <span className="font-mono font-semibold text-[#141414]">{placedOrder.gatewayTransactionId}</span>
              </div>
            )}
            {placedOrder.aiVerificationSummary && (
              <div className="p-2.5 rounded-lg bg-[#F3EFE6] border border-[#E5DEC9] text-[11px] text-[#3D3A35] flex items-start gap-2">
                <Sparkles className="w-3.5 h-3.5 text-[#C6A25A] shrink-0 mt-0.5" />
                <span>{placedOrder.aiVerificationSummary}</span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-[#E5DEC9] text-sm font-semibold">
              <span>Total Amount (BDT)</span>
              <span>{formatBDT(placedOrder.totalAmount)}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setInvoiceOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-white border border-[#E5DEC9] rounded-lg text-xs font-semibold hover:border-[#141414]"
            >
              <FileText className="w-4 h-4" />
              <span>View / Download Invoice</span>
            </button>
            <button
              type="button"
              onClick={() => navigate(`/track?order=${encodeURIComponent(placedOrder.orderNumber)}`)}
              className="px-5 py-2.5 bg-[#141414] text-white rounded-lg text-xs font-semibold"
            >
              Track Order Status
            </button>
            <button
              type="button"
              onClick={() => navigate('/shop')}
              className="px-5 py-2.5 bg-[#F3EFE6] text-[#141414] rounded-lg text-xs font-semibold"
            >
              Continue Shopping
            </button>
          </div>
        </div>

        {invoiceOpen && <InvoiceModal order={placedOrder} onClose={() => setInvoiceOpen(false)} />}
      </main>
    );
  }

  if (cart.length === 0) {
    return (
      <main className="max-w-2xl mx-auto px-4 sm:px-8 py-20 text-center">
        <h1 className="font-display text-3xl font-semibold text-[#141414]">Your Checkout Bag Is Empty</h1>
        <p className="text-sm text-[#6B665C] mt-2 mb-6">
          Add apparel or winter pieces to your bag before checking out.
        </p>
        <button
          type="button"
          onClick={() => navigate('/shop')}
          className="px-6 py-3 bg-[#141414] text-white text-xs font-semibold uppercase tracking-wider rounded-lg"
        >
          Browse Collection
        </button>
      </main>
    );
  }

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-8 py-10">
      <div className="mb-8">
        <p className="text-xs uppercase tracking-[0.2em] text-[#7A6332]">
          {user ? 'Signed-In Checkout' : 'Guest Checkout Enabled · No Account Required'}
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#141414] mt-1">
          Delivery &amp; Payment
        </h1>
      </div>

      <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Form */}
        <div className="lg:col-span-7 space-y-6">
          {/* Shipping Information */}
          <section className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-4">
            <h2 className="font-display text-2xl font-semibold text-[#141414]">01. Recipient &amp; Address</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#3D3A35] mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Tanvir Ahmed"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#C6A25A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3D3A35] mb-1">Bangladesh Mobile *</label>
                <input
                  type="tel"
                  required
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#C6A25A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3D3A35] mb-1">District *</label>
                <select
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E5DEC9] rounded-lg bg-white focus:outline-none focus:border-[#C6A25A]"
                >
                  {BANGLADESH_DISTRICTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3D3A35] mb-1">Area / Upazila *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={upazila}
                  onChange={(e) => setUpazila(e.target.value)}
                  placeholder="e.g. Banani, Uttara, Dhanmondi"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#C6A25A]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#3D3A35] mb-1">Full Delivery Address *</label>
              <textarea
                required
                minLength={5}
                maxLength={500}
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="House, Road, Block / Sector, Apartment..."
                className="w-full px-3.5 py-2.5 text-sm border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#C6A25A]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#3D3A35] mb-1">Email (Optional)</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="For order receipt"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#C6A25A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#3D3A35] mb-1">Order Notes (Optional)</label>
                <input
                  type="text"
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Preferred delivery window..."
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#C6A25A]"
                />
              </div>
            </div>

            {selectedZone && (
              <div className="p-3.5 rounded-lg bg-[#FAF8F4] border border-[#E5DEC9] flex items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-2.5">
                  <Truck className="w-4 h-4 text-[#C6A25A]" />
                  <span>
                    Zone: <strong>{selectedZone.name}</strong> ({selectedZone.estimatedDays})
                  </span>
                </div>
                <span className="font-semibold tabular-nums">
                  {deliveryCharge === 0 ? 'Complimentary' : formatBDT(deliveryCharge)}
                </span>
              </div>
            )}
          </section>

          {/* Payment Methods */}
          <section className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-semibold text-[#141414]">02. Payment Method (BDT ৳)</h2>
              <span className="inline-flex items-center gap-1 text-xs text-[#6B665C]">
                <Lock className="w-3.5 h-3.5 text-[#C6A25A]" />
                AI Verified
              </span>
            </div>

            <div className="space-y-3">
              {(['cod', 'bkash', 'nagad', 'rocket'] as PaymentMethod[]).map((method) => {
                const toggle = enabledMethods?.[method];
                if (toggle && !toggle.enabled) return null;
                const gwInfo = gatewayStatus?.[method];
                const walletNum = method !== 'cod' ? toggle?.accountNumber?.trim() || '' : '';
                const isApiReady = method !== 'cod' && Boolean(gwInfo?.configured);
                const isReady = method === 'cod' || Boolean(walletNum) || isApiReady;
                if (method === 'rocket' && !isReady) return null;

                return (
                  <div
                    key={method}
                    className={`rounded-xl border transition-colors ${
                      paymentMethod === method
                        ? 'border-[#141414] bg-[#FAF8F4]'
                        : 'border-[#E5DEC9] hover:border-[#C6A25A]'
                    }`}
                  >
                    <label className="flex items-start gap-3 p-4 cursor-pointer">
                      <input
                        type="radio"
                        name="paymentMethod"
                        checked={paymentMethod === method}
                        onChange={() => {
                          setPaymentMethod(method);
                          setErrorMsg('');
                        }}
                        className="mt-1 accent-[#141414]"
                      />
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#141414]">
                            {toggle?.label || method.toUpperCase()}
                          </span>
                          <span
                            className={`text-[11px] font-semibold tabular-nums ${
                              isReady ? 'text-[#166534]' : 'text-[#9A3412]'
                            }`}
                          >
                            {method === 'cod'
                              ? 'Active'
                              : walletNum
                                ? `Active · ${walletNum}`
                                : isApiReady
                                  ? 'Active'
                                  : 'Pending Number Setup'}
                          </span>
                        </div>
                        <p className="text-xs text-[#6B665C] mt-1">
                          {toggle?.instructions || 'Pay securely in Bangladeshi Taka.'}
                        </p>
                      </div>
                    </label>

                    {/* Manual Wallet Number + AI Transaction ID Verification Panel */}
                    {paymentMethod === method && method !== 'cod' && walletNum && !isApiReady && (
                      <div className="px-4 pb-4 pt-2 border-t border-[#E5DEC9]/80 space-y-4">
                        <div className="p-4 rounded-xl bg-white border border-[#E5DEC9] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <p className="text-[11px] uppercase tracking-[0.14em] text-[#7A6332] font-semibold">
                              Official {method.toUpperCase()} Number ({toggle?.accountType || 'Personal (Send Money)'})
                            </p>
                            <p className="font-mono text-xl font-bold text-[#141414] mt-0.5 tabular-nums tracking-wide">
                              {walletNum}
                            </p>
                            <p className="text-[11px] text-[#524E46] mt-1">
                              Payable Total: <strong className="tabular-nums text-[#141414]">{formatBDT(grandTotal)}</strong>
                              {' · '}নিচের নম্বরে টাকা পাঠিয়ে Transaction ID (TrxID) দিন।
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyNumber(walletNum)}
                            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#141414] text-white text-xs font-semibold shrink-0 hover:bg-[#2A2A2A]"
                          >
                            {copiedNumber ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-[#C6A25A]" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5 text-[#C6A25A]" />
                                <span>Copy Number</span>
                              </>
                            )}
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-semibold text-[#141414] mb-1">
                              {method.toUpperCase()} Transaction ID (TrxID) *
                            </label>
                            <input
                              type="text"
                              required
                              minLength={6}
                              maxLength={32}
                              value={trxId}
                              onChange={(e) => setTrxId(e.target.value.toUpperCase())}
                              placeholder="e.g. BHK9X2A1LP"
                              className="w-full px-3.5 py-2.5 text-sm font-mono uppercase bg-white border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#C6A25A]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#3D3A35] mb-1">
                              Your {method.toUpperCase()} Number (Optional)
                            </label>
                            <input
                              type="tel"
                              value={senderMobile}
                              onChange={(e) => setSenderMobile(e.target.value)}
                              placeholder="01XXXXXXXXX (if different)"
                              className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#C6A25A]"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#3D3A35] mb-1">
                            Confirmation SMS Text (Optional — Helps AI verify &amp; mark Paid faster)
                          </label>
                          <textarea
                            rows={2}
                            maxLength={1200}
                            value={smsText}
                            onChange={(e) => setSmsText(e.target.value)}
                            placeholder={`Paste your ${method.toUpperCase()} confirmation SMS here (optional)...`}
                            className="w-full px-3 py-2 text-xs bg-white border border-[#E5DEC9] rounded-lg focus:outline-none focus:border-[#C6A25A]"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5DEC9] rounded-lg cursor-pointer hover:border-[#141414]">
                            <Upload className="w-3.5 h-3.5 text-[#C6A25A]" />
                            <span>{proofPreviewUrl ? 'Change Payment Screenshot' : 'Attach Payment Screenshot (Optional)'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={handleProofImagePick}
                              className="hidden"
                            />
                          </label>

                          {proofPreviewUrl && (
                            <div className="flex items-center gap-2">
                              <img
                                src={proofPreviewUrl}
                                alt="Payment receipt preview"
                                className="w-10 h-10 object-cover rounded border border-[#E5DEC9]"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setProofPreviewUrl('');
                                  setProofBase64('');
                                }}
                                aria-label="Remove screenshot"
                                className="p-1 text-red-700 hover:bg-red-50 rounded"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </div>

                        <p className="text-[11px] text-[#524E46] flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-[#C6A25A] shrink-0" />
                          <span>
                            AI verifies your {method.toUpperCase()} TrxID automatically upon submission and confirms your order right away.
                          </span>
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right Summary */}
        <aside className="lg:col-span-5 bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-5 lg:sticky lg:top-24">
          <h2 className="font-display text-2xl font-semibold text-[#141414]">Order Summary</h2>

          <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
            {cart.map((item) => (
              <div
                key={`${item.productId}-${item.size}-${item.color}`}
                className="flex items-center gap-3 text-xs"
              >
                <img
                  src={item.image}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="w-12 h-14 object-cover rounded bg-[#F2EDE2] shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-[#141414] truncate">{item.title}</p>
                  <p className="text-[#6B665C]">
                    {item.size} · {item.color} × {item.quantity}
                  </p>
                </div>
                <span className="font-semibold tabular-nums">
                  {formatBDT(item.unitPrice * item.quantity)}
                </span>
              </div>
            ))}
          </div>

          {/* Coupon Input */}
          <div className="pt-4 border-t border-[#E5DEC9]">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Tag className="w-3.5 h-3.5 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  placeholder="Coupon code (e.g. WINTER10)"
                  className="w-full pl-8 pr-3 py-2 text-xs border border-[#E5DEC9] rounded-lg uppercase"
                />
              </div>
              <button
                type="button"
                onClick={handleApplyCoupon}
                className="px-4 py-2 text-xs font-semibold bg-[#F3EFE6] text-[#141414] rounded-lg hover:bg-[#E5DEC9]"
              >
                Apply
              </button>
            </div>
            {couponMsg && <p className="text-xs text-[#7A6332] mt-1.5">{couponMsg}</p>}
          </div>

          <div className="pt-4 border-t border-[#E5DEC9] space-y-2 text-sm tabular-nums">
            <div className="flex justify-between text-[#4A463E]">
              <span>Subtotal</span>
              <span>{formatBDT(cartSubtotal)}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-[#166534]">
                <span>Coupon Discount ({appliedCoupon?.code})</span>
                <span>-{formatBDT(discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#4A463E]">
              <span>Delivery ({selectedZone?.name || district})</span>
              <span>{deliveryCharge === 0 ? 'Free' : formatBDT(deliveryCharge)}</span>
            </div>
            <div className="flex justify-between text-lg font-semibold pt-3 border-t border-[#E5DEC9] text-[#141414]">
              <span>Total Payable</span>
              <span>{formatBDT(grandTotal)}</span>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !isSelectedMethodReady}
            className="w-full py-3.5 px-6 bg-[#141414] text-[#FAF8F4] text-xs font-semibold uppercase tracking-[0.16em] rounded-lg hover:bg-[#2A2A2A] transition-colors disabled:opacity-50"
          >
            {submitting
              ? submitPhase || 'Verifying & Confirming Order...'
              : paymentMethod === 'cod'
                ? `Place Order · ${formatBDT(grandTotal)}`
                : `Verify TrxID & Confirm Order · ${formatBDT(grandTotal)}`}
          </button>

          <p className="text-[11px] text-[#6B665C] flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#C6A25A]" />
            <span>Idempotent order protection · AI-verified TrxID auto-confirmation</span>
          </p>
        </aside>
      </form>
    </main>
  );
};
