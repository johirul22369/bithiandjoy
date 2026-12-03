import React, { useEffect, useMemo, useState } from 'react';
import { Ban, CheckCircle2, FileText, KeyRound, Plus, Search, Shield, Trash2, XCircle } from 'lucide-react';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { uploadBrandAsset } from '../lib/storageUpload';
import {
  formatBDT,
  formatDateTime,
  isValidBdMobile,
  normalizeBdMobile,
  toEmailBanDocId,
} from '../lib/formatters';
import { useStore } from '../context/StoreContext';
import { BrandLogo } from './BrandLogo';
import { InvoiceModal } from './InvoiceModal';
import type {
  AuditLog,
  BannedUserRecord,
  Coupon,
  CustomerRecord,
  Order,
  OrderStatus,
  PaymentMethod,
  PaymentMethodToggle,
  PaymentStatus,
  WalletAccountType,
} from '../types/ecommerce';

const ALL_ORDER_STATUSES: OrderStatus[] = [
  'Order Placed',
  'Order Confirmed',
  'Processing',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
  'Returned',
  'Refund Pending',
  'Refunded',
];

const ALL_PAYMENT_STATUSES: PaymentStatus[] = [
  'Unpaid (COD)',
  'Pending Verification',
  'Paid',
  'Failed',
  'Refund Pending',
  'Refunded',
];

async function logAudit(
  actorUid: string,
  actorEmail: string,
  action: string,
  targetCollection: string,
  targetId: string,
  summary: string
) {
  const id = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  await setDoc(doc(db, 'auditLogs', id), {
    actorUid,
    actorEmail,
    action,
    targetCollection,
    targetId,
    summary: summary.slice(0, 500),
    createdAt: serverTimestamp(),
  });
}

function getErrorText(err: unknown, fallback: string): string {
  console.error('Admin operation error:', err);
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

// ============================================================================
// 1. ORDER MANAGEMENT
// ============================================================================
export const AdminOrdersPanel: React.FC<{ orders: Order[]; bannedUsers?: BannedUserRecord[] }> = ({
  orders,
  bannedUsers = [],
}) => {
  const { user } = useStore();
  const [search, setSearch] = useState('');
  const bannedIdSet = useMemo(() => new Set(bannedUsers.map((b) => b.id)), [bannedUsers]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState('');
  const [actionErr, setActionErr] = useState('');

  const [nextStatus, setNextStatus] = useState<OrderStatus>('Order Confirmed');
  const [nextPayStatus, setNextPayStatus] = useState<PaymentStatus>('Unpaid (COD)');
  const [nextVerified, setNextVerified] = useState(false);
  const [courierCode, setCourierCode] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (q) {
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.mobile.toLowerCase().includes(q) ||
          o.district.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [orders, search, statusFilter]);

  const openManage = (ord: Order) => {
    setSelectedOrder(ord);
    setNextStatus(ord.status);
    setNextPayStatus(ord.paymentStatus);
    setNextVerified(ord.paymentVerified);
    setCourierCode(ord.courierTrackingCode || '');
    setStatusNote('');
  };

  const handleUpdateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder || !user) return;
    setSaving(true);
    setActionMsg('');
    setActionErr('');

    const newHistory = [
      ...selectedOrder.statusHistory,
      {
        status: nextStatus,
        note: statusNote.trim() || `Status updated to ${nextStatus} by owner.`,
        timestamp: new Date().toISOString(),
        actor: user.email || 'admin',
      },
    ].slice(-20);

    try {
      const trackRef = doc(db, 'orderTracking', selectedOrder.trackingLookupId);
      const trackSnap = await getDoc(trackRef);

      const batch = writeBatch(db);
      batch.update(doc(db, 'orders', selectedOrder.id), {
        status: nextStatus,
        paymentStatus: nextPayStatus,
        paymentVerified: nextVerified,
        courierTrackingCode: courierCode.trim(),
        statusHistory: newHistory,
        updatedAt: serverTimestamp(),
      });

      if (trackSnap.exists()) {
        batch.update(trackRef, {
          status: nextStatus,
          statusHistory: newHistory,
          paymentStatus: nextPayStatus,
          courierTrackingCode: courierCode.trim(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(trackRef, {
          orderNumber: selectedOrder.orderNumber,
          status: nextStatus,
          statusHistory: newHistory,
          paymentMethod: selectedOrder.paymentMethod,
          paymentStatus: nextPayStatus,
          district: selectedOrder.district,
          totalAmount: selectedOrder.totalAmount,
          deliveryCharge: selectedOrder.deliveryCharge,
          courierTrackingCode: courierCode.trim(),
          itemCount: Math.max(1, selectedOrder.items.reduce((s, i) => s + i.quantity, 0)),
          createdAt: selectedOrder.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      await logAudit(
        user.uid,
        user.email || '',
        'UPDATE_ORDER_STATUS',
        'orders',
        selectedOrder.id,
        `Updated ${selectedOrder.orderNumber}: status=${nextStatus}, payment=${nextPayStatus}`
      );
      setSelectedOrder(null);
      setActionMsg(`Order ${selectedOrder.orderNumber} updated.`);
    } catch (err) {
      setActionErr(getErrorText(err, 'Failed to update order status.'));
    } finally {
      setSaving(false);
    }
  };

  const handleRejectOrder = async (ord: Order) => {
    if (!user) return;
    setActionMsg('');
    setActionErr('');
    const rejectedHistory = [
      ...ord.statusHistory,
      {
        status: 'Cancelled' as const,
        note: 'Order rejected / cancelled by store administration.',
        timestamp: new Date().toISOString(),
        actor: user.email || 'admin',
      },
    ].slice(-20);

    try {
      const trackRef = doc(db, 'orderTracking', ord.trackingLookupId);
      const trackSnap = await getDoc(trackRef);

      const batch = writeBatch(db);
      batch.update(doc(db, 'orders', ord.id), {
        status: 'Cancelled',
        paymentStatus: ord.paymentMethod === 'cod' ? 'Unpaid (COD)' : 'Failed',
        statusHistory: rejectedHistory,
        updatedAt: serverTimestamp(),
      });

      if (trackSnap.exists()) {
        batch.update(trackRef, {
          status: 'Cancelled',
          statusHistory: rejectedHistory,
          paymentStatus: ord.paymentMethod === 'cod' ? 'Unpaid (COD)' : 'Failed',
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(trackRef, {
          orderNumber: ord.orderNumber,
          status: 'Cancelled',
          statusHistory: rejectedHistory,
          paymentMethod: ord.paymentMethod,
          paymentStatus: ord.paymentMethod === 'cod' ? 'Unpaid (COD)' : 'Failed',
          district: ord.district,
          totalAmount: ord.totalAmount,
          deliveryCharge: ord.deliveryCharge,
          courierTrackingCode: ord.courierTrackingCode || '',
          itemCount: Math.max(1, ord.items.reduce((s, i) => s + i.quantity, 0)),
          createdAt: ord.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      await logAudit(
        user.uid,
        user.email || '',
        'REJECT_ORDER',
        'orders',
        ord.id,
        `Rejected order ${ord.orderNumber} (${ord.mobile})`
      );
      setActionMsg(`Order ${ord.orderNumber} rejected.`);
    } catch (err) {
      setActionErr(getErrorText(err, 'Failed to reject order.'));
    }
  };

  const handleDeleteFakeOrder = async (ord: Order) => {
    if (!user) return;
    setActionMsg('');
    setActionErr('');
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'orders', ord.id));
      batch.delete(doc(db, 'orderTracking', ord.trackingLookupId));
      await batch.commit();
      await logAudit(
        user.uid,
        user.email || '',
        'DELETE_FAKE_ORDER',
        'orders',
        ord.id,
        `Permanently removed order ${ord.orderNumber} (${ord.mobile})`
      );
      setConfirmDeleteId(null);
      if (selectedOrder?.id === ord.id) setSelectedOrder(null);
      setActionMsg(`Order ${ord.orderNumber} permanently removed.`);
    } catch (err) {
      setActionErr(getErrorText(err, 'Failed to delete order.'));
    }
  };

  const isOrderBuyerBanned = (ord: Order) => {
    const normPhone = normalizeBdMobile(ord.mobile);
    const emailId = ord.email ? toEmailBanDocId(ord.email) : '';
    return (
      (normPhone ? bannedIdSet.has(`phone_${normPhone}`) : false) ||
      (ord.userId && ord.userId !== 'guest' ? bannedIdSet.has(ord.userId) : false) ||
      (emailId ? bannedIdSet.has(emailId) : false)
    );
  };

  const handleToggleBanFromOrder = async (ord: Order) => {
    if (!user) return;
    setActionMsg('');
    setActionErr('');
    const normPhone = normalizeBdMobile(ord.mobile);
    const emailId = ord.email ? toEmailBanDocId(ord.email) : '';
    const currentlyBanned = isOrderBuyerBanned(ord);

    if (
      !currentlyBanned &&
      ((ord.userId && ord.userId === user.uid) ||
        (ord.email && ord.email.toLowerCase() === (user.email || '').toLowerCase()))
    ) {
      setActionMsg('Cannot ban the active owner account.');
      return;
    }

    try {
      const batch = writeBatch(db);
      if (currentlyBanned) {
        if (normPhone) batch.delete(doc(db, 'bannedUsers', `phone_${normPhone}`));
        if (emailId) batch.delete(doc(db, 'bannedUsers', emailId));
        if (ord.userId && ord.userId !== 'guest') {
          batch.delete(doc(db, 'bannedUsers', ord.userId));
          const userSnap = await getDoc(doc(db, 'users', ord.userId));
          if (userSnap.exists()) {
            batch.update(doc(db, 'users', ord.userId), {
              isBanned: false,
              banReason: '',
              updatedAt: serverTimestamp(),
            });
          }
        }
      } else {
        if (normPhone) {
          batch.set(doc(db, 'bannedUsers', `phone_${normPhone}`), {
            targetType: 'phone',
            targetValue: normPhone,
            reason: `Fake / abusive order (${ord.orderNumber})`,
            bannedBy: user.email || user.uid,
            createdAt: serverTimestamp(),
          });
        }
        if (emailId && ord.email) {
          batch.set(doc(db, 'bannedUsers', emailId), {
            targetType: 'email',
            targetValue: ord.email.trim().toLowerCase(),
            reason: `Fake / abusive order (${ord.orderNumber})`,
            bannedBy: user.email || user.uid,
            createdAt: serverTimestamp(),
          });
        }
        if (ord.userId && ord.userId !== 'guest') {
          batch.set(doc(db, 'bannedUsers', ord.userId), {
            targetType: 'uid',
            targetValue: ord.userId,
            reason: `Fake / abusive order (${ord.orderNumber})`,
            bannedBy: user.email || user.uid,
            createdAt: serverTimestamp(),
          });
          const userSnap = await getDoc(doc(db, 'users', ord.userId));
          if (userSnap.exists()) {
            batch.update(doc(db, 'users', ord.userId), {
              isBanned: true,
              banReason: `Restricted due to order ${ord.orderNumber}`,
              updatedAt: serverTimestamp(),
            });
          }
        }
      }
      await batch.commit();
      await logAudit(
        user.uid,
        user.email || '',
        currentlyBanned ? 'UNBAN_ORDER_BUYER' : 'BAN_ORDER_BUYER',
        'bannedUsers',
        normPhone ? `phone_${normPhone}` : ord.userId,
        `${currentlyBanned ? 'Unbanned' : 'Banned'} buyer ${ord.customerName} (${normPhone || ord.userId}) from order ${ord.orderNumber}`
      );
      setActionMsg(
        currentlyBanned
          ? `Unbanned ${ord.customerName} (${normPhone}).`
          : `Blocked mobile ${normPhone}${ord.userId !== 'guest' ? ' & user account' : ''}.`
      );
    } catch (err) {
      setActionErr(getErrorText(err, 'Failed to update customer ban status.'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold">Order Management</h2>
          <p className="text-xs text-[#6B665C]">{orders.length} total orders</p>
        </div>

        <div className="flex flex-wrap gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Order #, mobile, name..."
              className="pl-8 pr-3 py-2 text-xs bg-white border border-[#E5DEC9] rounded-lg"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-[#E5DEC9] rounded-lg"
          >
            <option value="all">All Statuses</option>
            {ALL_ORDER_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </div>

      {actionMsg && (
        <div className="px-4 py-2.5 rounded-lg bg-[#F3EFE6] border border-[#E5DEC9] text-xs text-[#141414] font-medium">
          {actionMsg}
        </div>
      )}
      {actionErr && (
        <div className="px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
          {actionErr}
        </div>
      )}

      {selectedOrder && (
        <form onSubmit={handleUpdateOrder} className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#F0EAE0] pb-3">
            <div>
              <h3 className="font-mono font-semibold text-base">{selectedOrder.orderNumber}</h3>
              <p className="text-xs text-[#6B665C]">
                {selectedOrder.customerName} · {selectedOrder.mobile} · {selectedOrder.address},{' '}
                {selectedOrder.upazila}, {selectedOrder.district}
              </p>
              {selectedOrder.gatewayTransactionId && (
                <p className="text-xs font-mono text-[#7A6332] mt-1">
                  TrxID: <strong>{selectedOrder.gatewayTransactionId}</strong>
                  {selectedOrder.senderMobile ? ` (From ${selectedOrder.senderMobile})` : ''}
                </p>
              )}
              {selectedOrder.aiVerificationSummary && (
                <p className="text-[11px] text-[#166534] mt-0.5">{selectedOrder.aiVerificationSummary}</p>
              )}
            </div>
            <span className="text-sm font-semibold tabular-nums">{formatBDT(selectedOrder.totalAmount)}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Official Order Status</label>
              <select
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as OrderStatus)}
                className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg bg-white"
              >
                {ALL_ORDER_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Payment Status</label>
              <select
                value={nextPayStatus}
                onChange={(e) => setNextPayStatus(e.target.value as PaymentStatus)}
                className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg bg-white"
              >
                {ALL_PAYMENT_STATUSES.map((ps) => (
                  <option key={ps} value={ps}>
                    {ps}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Courier Tracking Code</label>
              <input
                type="text"
                value={courierCode}
                onChange={(e) => setCourierCode(e.target.value)}
                placeholder="e.g. PATHAO-883921"
                className="w-full px-3 py-2 text-xs font-mono border border-[#E5DEC9] rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <input
              type="text"
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              placeholder="Timeline note visible in Order Tracker..."
              className="px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
            />
            <label className="inline-flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={nextVerified}
                onChange={(e) => setNextVerified(e.target.checked)}
              />
              <span>Payment Verified &amp; Reconciled</span>
            </label>
          </div>

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-[#141414] text-white text-xs font-semibold rounded-lg"
            >
              {saving ? 'Updating...' : 'Save Order Update'}
            </button>
            <button
              type="button"
              onClick={() => setSelectedOrder(null)}
              className="px-4 py-2 bg-[#F3EFE6] text-xs rounded-lg"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-[#E5DEC9] rounded-xl overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse tabular-nums">
          <thead>
            <tr className="border-b border-[#E5DEC9] bg-[#FAF8F4] text-[#7A6332]">
              <th className="py-3 px-4">Order #</th>
              <th className="py-3 px-4">Customer</th>
              <th className="py-3 px-4">District</th>
              <th className="py-3 px-4">Payment</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Total</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F2EDE2]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-[#6B665C]">
                  No orders match your filter yet.
                </td>
              </tr>
            ) : (
              filtered.map((ord) => (
                <tr key={ord.id} className="hover:bg-[#FAF8F4]/70">
                  <td className="py-3 px-4 font-mono font-semibold">{ord.orderNumber}</td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-1.5">
                      <p className="font-medium text-[#141414]">{ord.customerName}</p>
                      {isOrderBuyerBanned(ord) && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-800 font-semibold">
                          Banned
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#6B665C]">{ord.mobile}</p>
                  </td>
                  <td className="py-3 px-4">{ord.district}</td>
                  <td className="py-3 px-4 uppercase">
                    <p>{ord.paymentMethod} · <span className="normal-case">{ord.paymentStatus}</span></p>
                    {ord.gatewayTransactionId && (
                      <p className="text-[11px] font-mono text-[#7A6332]">TrxID: {ord.gatewayTransactionId}</p>
                    )}
                  </td>
                  <td className="py-3 px-4 font-medium">
                    <span className={ord.status === 'Cancelled' ? 'text-red-700' : ''}>{ord.status}</span>
                  </td>
                  <td className="py-3 px-4 text-right font-semibold">{formatBDT(ord.totalAmount)}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {confirmDeleteId === ord.id ? (
                      <span className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDeleteFakeOrder(ord)}
                          className="px-2.5 py-1 bg-red-700 text-white rounded font-semibold"
                        >
                          Confirm Remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 bg-[#F3EFE6] rounded"
                        >
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openManage(ord)}
                          className="px-2.5 py-1 bg-[#FAF8F4] border border-[#E5DEC9] rounded hover:border-[#141414]"
                        >
                          Manage
                        </button>
                        {ord.status !== 'Cancelled' && ord.status !== 'Delivered' && (
                          <button
                            type="button"
                            onClick={() => handleRejectOrder(ord)}
                            title="Reject / Cancel Order"
                            className="p-1.5 bg-[#FAF8F4] border border-[#E5DEC9] rounded text-amber-800 hover:bg-amber-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleToggleBanFromOrder(ord)}
                          title={isOrderBuyerBanned(ord) ? 'Unban buyer' : 'Ban buyer phone / account'}
                          className={`p-1.5 bg-[#FAF8F4] border border-[#E5DEC9] rounded ${
                            isOrderBuyerBanned(ord)
                              ? 'text-emerald-700 hover:bg-emerald-50'
                              : 'text-red-700 hover:bg-red-50'
                          }`}
                        >
                          {isOrderBuyerBanned(ord) ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <Ban className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(ord.id)}
                          title="Remove fake order"
                          className="p-1.5 bg-[#FAF8F4] border border-[#E5DEC9] rounded text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setInvoiceOrder(ord)}
                          aria-label="Print invoice"
                          className="p-1.5 bg-[#FAF8F4] border border-[#E5DEC9] rounded inline-flex items-center"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {invoiceOrder && <InvoiceModal order={invoiceOrder} onClose={() => setInvoiceOrder(null)} />}
    </div>
  );
};

// ============================================================================
// 2. CUSTOMER MANAGEMENT & USER / FAKE-ORDER BANNING
// ============================================================================
export const AdminCustomersPanel: React.FC<{
  customers: CustomerRecord[];
  orders: Order[];
  bannedUsers: BannedUserRecord[];
}> = ({ customers, orders, bannedUsers }) => {
  const { user } = useStore();
  const [targetInput, setTargetInput] = useState('');
  const [targetType, setTargetType] = useState<'auto' | 'phone' | 'email' | 'uid'>('auto');
  const [banReason, setBanReason] = useState('Repeated fake orders / policy violation');
  const [directorySearch, setDirectorySearch] = useState('');
  const [notice, setNotice] = useState('');

  const bannedIds = useMemo(() => new Set(bannedUsers.map((b) => b.id)), [bannedUsers]);

  // Unified searchable directory combining registered /users profiles + order buyers
  const unifiedUsers = useMemo(() => {
    interface UnifiedEntry {
      key: string;
      displayName: string;
      uid?: string;
      phone?: string;
      email?: string;
      joinedAt?: unknown;
      orderCount: number;
      spend: number;
      profileBanned: boolean;
    }

    const byKey = new Map<string, UnifiedEntry>();

    customers.forEach((c) => {
      byKey.set(`uid:${c.uid}`, {
        key: `uid:${c.uid}`,
        displayName: c.displayName || 'Registered Customer',
        uid: c.uid,
        phone: c.phone,
        email: c.email,
        joinedAt: c.createdAt,
        orderCount: 0,
        spend: 0,
        profileBanned: Boolean(c.isBanned),
      });
    });

    orders.forEach((o) => {
      const normPhone = normalizeBdMobile(o.mobile);
      const hasUid = Boolean(o.userId && o.userId !== 'guest');
      const mapKey = hasUid ? `uid:${o.userId}` : `phone:${normPhone || o.mobile}`;
      const existing = byKey.get(mapKey);
      const validRevenue = o.status !== 'Cancelled' && o.status !== 'Refunded' ? o.totalAmount : 0;

      if (existing) {
        existing.orderCount += 1;
        existing.spend += validRevenue;
        if (!existing.phone && normPhone) existing.phone = normPhone;
        if (!existing.email && o.email) existing.email = o.email;
      } else {
        byKey.set(mapKey, {
          key: mapKey,
          displayName: o.customerName || 'Guest Buyer',
          uid: hasUid ? o.userId : undefined,
          phone: normPhone || o.mobile,
          email: o.email,
          joinedAt: o.createdAt,
          orderCount: 1,
          spend: validRevenue,
          profileBanned: false,
        });
      }
    });

    const list = Array.from(byKey.values());
    const q = directorySearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (entry) =>
        entry.displayName.toLowerCase().includes(q) ||
        (entry.phone || '').toLowerCase().includes(q) ||
        (entry.email || '').toLowerCase().includes(q) ||
        (entry.uid || '').toLowerCase().includes(q)
    );
  }, [customers, orders, directorySearch]);

  const handleManualBan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !targetInput.trim()) return;
    setNotice('');

    const raw = targetInput.trim();
    const norm = normalizeBdMobile(raw);
    const looksLikeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
    const looksLikePhone = isValidBdMobile(norm);

    const resolvedType: 'phone' | 'email' | 'uid' =
      targetType === 'auto'
        ? looksLikeEmail
          ? 'email'
          : looksLikePhone
            ? 'phone'
            : 'uid'
        : targetType;

    let banId = raw;
    let targetValue = raw;

    if (resolvedType === 'phone') {
      if (!isValidBdMobile(norm)) {
        setNotice('Enter a valid 11-digit Bangladesh mobile number (e.g. 017XXXXXXXX).');
        return;
      }
      banId = `phone_${norm}`;
      targetValue = norm;
    } else if (resolvedType === 'email') {
      if (!looksLikeEmail) {
        setNotice('Enter a valid email address.');
        return;
      }
      targetValue = raw.toLowerCase();
      banId = toEmailBanDocId(targetValue);
    } else if (!/^[a-zA-Z0-9_\-]+$/.test(raw)) {
      setNotice('Invalid UID format (alphanumeric, dashes, and underscores only).');
      return;
    }

    if (targetValue === user.uid || targetValue.toLowerCase() === (user.email || '').toLowerCase()) {
      setNotice('Cannot ban the currently signed-in owner account.');
      return;
    }

    try {
      const reason = banReason.trim() || 'Restricted by owner';
      const batch = writeBatch(db);
      batch.set(doc(db, 'bannedUsers', banId), {
        targetType: resolvedType,
        targetValue,
        reason,
        bannedBy: user.email || user.uid,
        createdAt: serverTimestamp(),
      });
      if (resolvedType === 'uid') {
        const uSnap = await getDoc(doc(db, 'users', targetValue));
        if (uSnap.exists()) {
          batch.update(doc(db, 'users', targetValue), {
            isBanned: true,
            banReason: reason,
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
      await logAudit(
        user.uid,
        user.email || '',
        'BAN_TARGET',
        'bannedUsers',
        banId,
        `Directly banned ${resolvedType}: ${targetValue}`
      );
      setTargetInput('');
      setNotice(`Banned ${resolvedType}: ${targetValue}`);
    } catch (err) {
      setNotice(`Error: ${getErrorText(err, 'Unable to apply ban.')}`);
    }
  };

  const isUnifiedEntryBanned = (entry: (typeof unifiedUsers)[number]) => {
    const emailId = entry.email ? toEmailBanDocId(entry.email) : '';
    return (
      entry.profileBanned ||
      Boolean(entry.uid && bannedIds.has(entry.uid)) ||
      Boolean(entry.phone && bannedIds.has(`phone_${entry.phone}`)) ||
      Boolean(emailId && bannedIds.has(emailId))
    );
  };

  const toggleBanUnifiedUser = async (entry: (typeof unifiedUsers)[number]) => {
    if (!user) return;
    setNotice('');
    const currentlyBanned = isUnifiedEntryBanned(entry);
    if (
      !currentlyBanned &&
      ((entry.uid && entry.uid === user.uid) ||
        (entry.email && entry.email.toLowerCase() === (user.email || '').toLowerCase()))
    ) {
      setNotice('Cannot ban the currently signed-in owner account.');
      return;
    }

    const emailId = entry.email ? toEmailBanDocId(entry.email) : '';
    try {
      const batch = writeBatch(db);
      if (currentlyBanned) {
        if (entry.uid) {
          batch.delete(doc(db, 'bannedUsers', entry.uid));
          const uSnap = await getDoc(doc(db, 'users', entry.uid));
          if (uSnap.exists()) {
            batch.update(doc(db, 'users', entry.uid), {
              isBanned: false,
              banReason: '',
              updatedAt: serverTimestamp(),
            });
          }
        }
        if (entry.phone) batch.delete(doc(db, 'bannedUsers', `phone_${entry.phone}`));
        if (emailId) batch.delete(doc(db, 'bannedUsers', emailId));
      } else {
        const reason = banReason.trim() || 'Restricted directly by store owner';
        if (entry.uid) {
          batch.set(doc(db, 'bannedUsers', entry.uid), {
            targetType: 'uid',
            targetValue: entry.uid,
            reason,
            bannedBy: user.email || user.uid,
            createdAt: serverTimestamp(),
          });
          const uSnap = await getDoc(doc(db, 'users', entry.uid));
          if (uSnap.exists()) {
            batch.update(doc(db, 'users', entry.uid), {
              isBanned: true,
              banReason: reason,
              updatedAt: serverTimestamp(),
            });
          }
        }
        if (entry.phone && isValidBdMobile(entry.phone)) {
          batch.set(doc(db, 'bannedUsers', `phone_${entry.phone}`), {
            targetType: 'phone',
            targetValue: entry.phone,
            reason,
            bannedBy: user.email || user.uid,
            createdAt: serverTimestamp(),
          });
        }
        if (emailId && entry.email) {
          batch.set(doc(db, 'bannedUsers', emailId), {
            targetType: 'email',
            targetValue: entry.email.trim().toLowerCase(),
            reason,
            bannedBy: user.email || user.uid,
            createdAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
      await logAudit(
        user.uid,
        user.email || '',
        currentlyBanned ? 'UNBAN_USER' : 'BAN_USER',
        'bannedUsers',
        entry.uid || entry.phone || entry.key,
        `${currentlyBanned ? 'Unbanned' : 'Banned'} user ${entry.displayName} (${entry.phone || entry.uid || entry.email})`
      );
      setNotice(`${currentlyBanned ? 'Unbanned' : 'Banned'} ${entry.displayName}.`);
    } catch (err) {
      setNotice(`Error: ${getErrorText(err, 'Unable to update user status.')}`);
    }
  };

  const handleUnbanRecord = async (ban: BannedUserRecord) => {
    if (!user) return;
    setNotice('');
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'bannedUsers', ban.id));
      if (ban.targetType === 'uid') {
        const uSnap = await getDoc(doc(db, 'users', ban.targetValue));
        if (uSnap.exists()) {
          batch.update(doc(db, 'users', ban.targetValue), {
            isBanned: false,
            banReason: '',
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
      await logAudit(user.uid, user.email || '', 'UNBAN_TARGET', 'bannedUsers', ban.id, `Removed restriction for ${ban.targetValue}`);
      setNotice(`Removed block on ${ban.targetValue}.`);
    } catch (err) {
      setNotice(`Error: ${getErrorText(err, 'Unable to unban target.')}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold">Customers &amp; Direct User Banning</h2>
          <p className="text-xs text-[#6B665C]">
            {unifiedUsers.length} total users/buyers · {bannedUsers.length} active bans
          </p>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={directorySearch}
            onChange={(e) => setDirectorySearch(e.target.value)}
            placeholder="Search name, mobile, email, UID..."
            className="pl-8 pr-3 py-2 text-xs bg-white border border-[#E5DEC9] rounded-lg w-64"
          />
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-lg bg-[#F3EFE6] border border-[#E5DEC9] text-xs font-medium text-[#141414]">
          {notice}
        </div>
      )}

      {/* Manual Direct Ban Form (Mobile, Email, or UID) */}
      <form onSubmit={handleManualBan} className="bg-white border border-[#E5DEC9] rounded-xl p-5 space-y-3">
        <h3 className="font-display text-lg font-semibold flex items-center gap-2">
          <Ban className="w-4 h-4 text-red-700" />
          <span>Direct Ban User (Mobile, Email, or UID)</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium mb-1">Block Type</label>
            <select
              value={targetType}
              onChange={(e) => setTargetType(e.target.value as 'auto' | 'phone' | 'email' | 'uid')}
              className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg bg-white"
            >
              <option value="auto">Auto Detect (Phone / Email / UID)</option>
              <option value="phone">Bangladesh Mobile #</option>
              <option value="email">Customer Email</option>
              <option value="uid">Customer User UID</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">
              {targetType === 'phone'
                ? 'Mobile Number (01XXXXXXXXX)'
                : targetType === 'email'
                  ? 'Email Address'
                  : targetType === 'uid'
                    ? 'Firebase UID'
                    : 'Mobile #, Email, or User UID'}
            </label>
            <input
              type="text"
              required
              value={targetInput}
              onChange={(e) => setTargetInput(e.target.value)}
              placeholder={
                targetType === 'phone'
                  ? '017XXXXXXXX'
                  : targetType === 'email'
                    ? 'user@example.com'
                    : '017XXXXXXXX, user@email.com, or UID'
              }
              className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Reason</label>
            <input
              type="text"
              value={banReason}
              onChange={(e) => setBanReason(e.target.value)}
              placeholder="Fake orders / abuse"
              className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-red-700 text-white text-xs font-semibold rounded-lg hover:bg-red-800"
          >
            Ban User Directly
          </button>
        </div>
      </form>

      {/* Unified Users & Buyers Directory */}
      <div className="bg-white border border-[#E5DEC9] rounded-xl overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-[#E5DEC9] bg-[#FAF8F4]">
          <h3 className="font-display text-lg font-semibold">All Customers &amp; Order Buyers</h3>
        </div>
        <table className="w-full text-xs text-left border-collapse tabular-nums">
          <thead>
            <tr className="border-b border-[#E5DEC9] bg-[#FAF8F4] text-[#7A6332]">
              <th className="py-3 px-4">User / Buyer</th>
              <th className="py-3 px-4">Contact &amp; UID</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Orders</th>
              <th className="py-3 px-4 text-right">Lifetime Spend</th>
              <th className="py-3 px-4 text-right">Direct Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F2EDE2]">
            {unifiedUsers.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-[#6B665C]">
                  No registered users or order buyers match your search yet.
                </td>
              </tr>
            ) : (
              unifiedUsers.map((entry) => {
                const banned = isUnifiedEntryBanned(entry);
                return (
                  <tr key={entry.key}>
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#141414]">{entry.displayName}</p>
                      <p className="text-[11px] text-[#6B665C]">{formatDateTime(entry.joinedAt)}</p>
                    </td>
                    <td className="py-3 px-4 space-y-0.5">
                      {entry.phone && <p className="font-mono text-[#141414]">{entry.phone}</p>}
                      {entry.email && <p className="text-[11px] text-[#4A463E]">{entry.email}</p>}
                      {entry.uid && <p className="text-[10px] font-mono text-[#6B665C]">{entry.uid}</p>}
                    </td>
                    <td className="py-3 px-4">
                      {banned ? (
                        <span className="text-red-700 font-semibold">Banned</span>
                      ) : (
                        <span className="text-[#166534]">Active</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">{entry.orderCount}</td>
                    <td className="py-3 px-4 text-right font-semibold">{formatBDT(entry.spend)}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => toggleBanUnifiedUser(entry)}
                        className={`px-3 py-1 rounded text-xs font-semibold ${
                          banned
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100'
                        }`}
                      >
                        {banned ? 'Unban' : 'Ban User'}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Active Banned List */}
      <div className="bg-white border border-[#E5DEC9] rounded-xl overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-[#E5DEC9] bg-[#FAF8F4]">
          <h3 className="font-display text-lg font-semibold">Active Blocked Accounts, Emails &amp; Mobile Numbers</h3>
        </div>
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="border-b border-[#E5DEC9] text-[#7A6332]">
              <th className="py-2.5 px-4">Type</th>
              <th className="py-2.5 px-4">Value</th>
              <th className="py-2.5 px-4">Reason</th>
              <th className="py-2.5 px-4">Banned By</th>
              <th className="py-2.5 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F2EDE2]">
            {bannedUsers.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-center text-[#6B665C]">
                  No blocked mobile numbers, emails, or accounts.
                </td>
              </tr>
            ) : (
              bannedUsers.map((b) => (
                <tr key={b.id}>
                  <td className="py-2.5 px-4 uppercase font-mono">{b.targetType}</td>
                  <td className="py-2.5 px-4 font-mono font-semibold">{b.targetValue}</td>
                  <td className="py-2.5 px-4">{b.reason || 'Restricted'}</td>
                  <td className="py-2.5 px-4 text-[#6B665C]">{b.bannedBy}</td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => handleUnbanRecord(b)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded font-medium"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Unban</span>
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ============================================================================
// 3. PROMOTIONS (COUPONS & FLASH SALE)
// ============================================================================
export const AdminPromotionsPanel: React.FC<{ coupons: Coupon[] }> = ({ coupons }) => {
  const { settings, user } = useStore();
  const [code, setCode] = useState('');
  const [type, setType] = useState<'percent' | 'fixed'>('percent');
  const [value, setValue] = useState(10);
  const [minOrder, setMinOrder] = useState(2000);
  const [maxDiscount, setMaxDiscount] = useState(1500);
  const [expiresAt, setExpiresAt] = useState('2027-03-31');

  const [flashActive, setFlashActive] = useState(Boolean(settings.flashSaleActive));
  const [flashTitle, setFlashTitle] = useState(settings.flashSaleTitle || '');
  const [flashEnd, setFlashEnd] = useState(settings.flashSaleEndsAt?.slice(0, 16) || '');
  const [promoMsg, setPromoMsg] = useState('');
  const [promoErr, setPromoErr] = useState('');

  useEffect(() => {
    setFlashActive(Boolean(settings.flashSaleActive));
    setFlashTitle(settings.flashSaleTitle || '');
    setFlashEnd(settings.flashSaleEndsAt?.slice(0, 16) || '');
  }, [settings]);

  const handleAddCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !code.trim()) return;
    setPromoMsg('');
    setPromoErr('');
    const upper = code.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '');
    if (upper.length < 3) {
      setPromoErr('Coupon code must contain at least 3 alphanumeric characters.');
      return;
    }
    try {
      await setDoc(doc(db, 'coupons', upper), {
        code: upper,
        discountType: type,
        discountValue: Number(value),
        minOrderAmount: Number(minOrder),
        maxDiscountAmount: Number(maxDiscount),
        expiresAt: new Date(expiresAt).toISOString(),
        isActive: true,
        usageCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAudit(user.uid, user.email || '', 'CREATE_COUPON', 'coupons', upper, `Created coupon ${upper}`);
      setCode('');
      setPromoMsg(`Coupon ${upper} created.`);
    } catch (err) {
      setPromoErr(getErrorText(err, 'Unable to create coupon.'));
    }
  };

  const saveFlashSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setPromoMsg('');
    setPromoErr('');
    try {
      await setDoc(doc(db, 'websiteSettings', 'main'), {
        brandName: settings.brandName,
        tagline: settings.tagline,
        announcementText: settings.announcementText || '',
        announcementActive: Boolean(settings.announcementActive),
        logoLightUrl: settings.logoLightUrl || '',
        logoDarkUrl: settings.logoDarkUrl || '',
        whatsappNumber: settings.whatsappNumber,
        telegramUsername: settings.telegramUsername,
        telegramUrl: settings.telegramUrl,
        supportEmail: settings.supportEmail,
        ...(settings.paymentMethods ? { paymentMethods: settings.paymentMethods } : {}),
        flashSaleActive: flashActive,
        flashSaleTitle: flashTitle.trim(),
        flashSaleEndsAt: flashEnd ? new Date(flashEnd).toISOString() : settings.flashSaleEndsAt || '',
        updatedAt: serverTimestamp(),
      });
      await logAudit(user.uid, user.email || '', 'UPDATE_FLASH_SALE', 'websiteSettings', 'main', `Flash sale active=${flashActive}`);
      setPromoMsg('Flash sale campaign saved live.');
    } catch (err) {
      setPromoErr(getErrorText(err, 'Unable to save flash sale settings.'));
    }
  };

  const handleDeleteCoupon = async (couponId: string) => {
    if (!user) return;
    setPromoMsg('');
    setPromoErr('');
    try {
      await deleteDoc(doc(db, 'coupons', couponId));
      await logAudit(user.uid, user.email || '', 'DELETE_COUPON', 'coupons', couponId, `Deleted coupon ${couponId}`);
      setPromoMsg(`Deleted coupon ${couponId}.`);
    } catch (err) {
      setPromoErr(getErrorText(err, 'Unable to delete coupon.'));
    }
  };

  return (
    <div className="space-y-6">
      {promoMsg && (
        <div className="px-4 py-2.5 rounded-lg bg-[#F3EFE6] border border-[#E5DEC9] text-xs text-[#166534] font-medium">
          {promoMsg}
        </div>
      )}
      {promoErr && (
        <div className="px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
          {promoErr}
        </div>
      )}
      {/* Flash Sale Control */}
      <form onSubmit={saveFlashSale} className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-4">
        <h2 className="font-display text-2xl font-semibold">Flash Sale Campaign</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium mb-1">Flash Sale Headline</label>
            <input
              type="text"
              value={flashTitle}
              onChange={(e) => setFlashTitle(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Countdown Ends At</label>
            <input
              type="datetime-local"
              value={flashEnd}
              onChange={(e) => setFlashEnd(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
            />
          </div>
          <div className="flex items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2 text-xs">
              <input type="checkbox" checked={flashActive} onChange={(e) => setFlashActive(e.target.checked)} />
              <span>Active</span>
            </label>
            <button type="submit" className="px-4 py-2 bg-[#141414] text-white text-xs font-semibold rounded-lg">
              Save Flash Sale
            </button>
          </div>
        </div>
      </form>

      {/* Coupon Creator */}
      <form onSubmit={handleAddCoupon} className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-4">
        <h2 className="font-display text-2xl font-semibold">Discount Coupons</h2>
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium mb-1">Code</label>
            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="WINTER15"
              className="w-full px-3 py-2 text-xs font-mono border border-[#E5DEC9] rounded-lg uppercase"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Type</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as 'percent' | 'fixed')}
              className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg bg-white"
            >
              <option value="percent">Percent (%)</option>
              <option value="fixed">Fixed (BDT ৳)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Value</label>
            <input
              type="number"
              min={1}
              value={value}
              onChange={(e) => setValue(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Min Order (৳)</label>
            <input
              type="number"
              min={0}
              value={minOrder}
              onChange={(e) => setMinOrder(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Expires</label>
            <input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
            />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="w-44">
            <label className="block text-xs font-medium mb-1">Max Cap (৳)</label>
            <input
              type="number"
              min={0}
              value={maxDiscount}
              onChange={(e) => setMaxDiscount(Number(e.target.value))}
              className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 bg-[#141414] text-white text-xs font-semibold rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Coupon</span>
          </button>
        </div>
      </form>

      <div className="bg-white border border-[#E5DEC9] rounded-xl overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse tabular-nums">
          <thead>
            <tr className="border-b border-[#E5DEC9] bg-[#FAF8F4] text-[#7A6332]">
              <th className="py-3 px-4">Code</th>
              <th className="py-3 px-4">Discount</th>
              <th className="py-3 px-4">Min Order</th>
              <th className="py-3 px-4">Expires</th>
              <th className="py-3 px-4 text-right">Delete</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F2EDE2]">
            {coupons.map((cp) => (
              <tr key={cp.id}>
                <td className="py-3 px-4 font-mono font-semibold">{cp.code}</td>
                <td className="py-3 px-4">
                  {cp.discountType === 'percent' ? `${cp.discountValue}%` : formatBDT(cp.discountValue)}
                </td>
                <td className="py-3 px-4">{formatBDT(cp.minOrderAmount)}</td>
                <td className="py-3 px-4">{formatDateTime(cp.expiresAt)}</td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => handleDeleteCoupon(cp.id)}
                    className="p-1 text-red-700 hover:bg-red-50 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ============================================================================
// 4. WEBSITE, DELIVERY, PAYMENT & STRICT 2-CHANNEL SUPPORT SETTINGS
// ============================================================================
export const AdminSettingsPanel: React.FC = () => {
  const { settings, deliveryZones, user } = useStore();
  const [form, setForm] = useState(settings);
  const [zones, setZones] = useState(deliveryZones);
  const [gwStatus, setGwStatus] = useState<Record<string, { configured?: boolean }> | null>(null);
  const [savedNotice, setSavedNotice] = useState('');
  const [settingsErr, setSettingsErr] = useState('');

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    setZones(deliveryZones);
  }, [deliveryZones]);

  useEffect(() => {
    fetch('/api/payments/status')
      .then((r) => r.json())
      .then((d) => setGwStatus(d))
      .catch(() => {});
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavedNotice('');
    setSettingsErr('');
    try {
      await setDoc(doc(db, 'websiteSettings', 'main'), {
        brandName: form.brandName,
        tagline: form.tagline,
        announcementText: form.announcementText || '',
        announcementActive: Boolean(form.announcementActive),
        logoLightUrl: form.logoLightUrl || '',
        logoDarkUrl: form.logoDarkUrl || '',
        whatsappNumber: form.whatsappNumber,
        telegramUsername: form.telegramUsername,
        telegramUrl: form.telegramUrl,
        supportEmail: form.supportEmail,
        paymentMethods: form.paymentMethods || settings.paymentMethods,
        flashSaleActive: Boolean(form.flashSaleActive),
        flashSaleTitle: form.flashSaleTitle || '',
        flashSaleEndsAt: form.flashSaleEndsAt || '',
        updatedAt: serverTimestamp(),
      });
      await logAudit(user.uid, user.email || '', 'UPDATE_SETTINGS', 'websiteSettings', 'main', 'Updated branding, payment toggles & WhatsApp/Telegram contact settings');
      setSavedNotice('Website settings saved live.');
    } catch (err) {
      setSettingsErr(getErrorText(err, 'Unable to save website settings.'));
    }
  };

  const handleSaveZone = async (z: (typeof zones)[number]) => {
    if (!user) return;
    setSavedNotice('');
    setSettingsErr('');
    try {
      await setDoc(doc(db, 'deliveryZones', z.id), {
        name: z.name,
        slug: z.slug,
        charge: Number(z.charge),
        freeDeliveryThreshold: Number(z.freeDeliveryThreshold),
        estimatedDays: z.estimatedDays,
        isActive: z.isActive,
        updatedAt: serverTimestamp(),
      });
      await logAudit(user.uid, user.email || '', 'UPDATE_DELIVERY_ZONE', 'deliveryZones', z.id, `Updated ${z.name} charge to ${z.charge} BDT`);
      setSavedNotice(`Updated delivery zone "${z.name}".`);
    } catch (err) {
      setSettingsErr(getErrorText(err, 'Unable to update delivery zone.'));
    }
  };

  const updatePaymentField = <K extends keyof PaymentMethodToggle>(
    method: PaymentMethod,
    field: K,
    value: PaymentMethodToggle[K]
  ) => {
    const current = form.paymentMethods || settings.paymentMethods!;
    setForm({
      ...form,
      paymentMethods: {
        ...current,
        [method]: { ...current[method], [field]: value },
      },
    });
  };

  const uploadLogo = async (file: File, field: 'logoLightUrl' | 'logoDarkUrl') => {
    setSettingsErr('');
    setSavedNotice('');
    try {
      const url = await uploadBrandAsset(file, 'branding');
      setForm((prev) => ({ ...prev, [field]: url }));
      setSavedNotice('Logo uploaded. Click "Save All Website Settings" to publish.');
    } catch (err) {
      setSettingsErr(getErrorText(err, 'Logo upload failed.'));
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSaveSettings} className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-2xl font-semibold">Website Branding &amp; Support Settings</h2>
          {savedNotice && <span className="text-xs text-[#166534] font-medium">{savedNotice}</span>}
        </div>
        {settingsErr && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">{settingsErr}</p>
        )}

        {/* Live Brand Name & Logo Preview */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-4 rounded-xl bg-[#FAF8F4] border border-[#E5DEC9] flex flex-col justify-between gap-2">
            <span className="text-[10px] uppercase tracking-[0.18em] text-[#7A6332] font-semibold">
              Header Logo Preview (Light)
            </span>
            <BrandLogo
              variant="light"
              brandName={form.brandName}
              tagline={form.tagline}
              customLogoUrl={form.logoLightUrl}
            />
          </div>
          <div className="p-4 rounded-xl bg-[#141414] border border-[#2E2C27] flex flex-col justify-between gap-2">
            <span className="text-[10px] uppercase tracking-[0.18em] text-[#C6A25A] font-semibold">
              Footer &amp; Admin Logo Preview (Dark)
            </span>
            <BrandLogo
              variant="dark"
              brandName={form.brandName}
              tagline={form.tagline}
              customLogoUrl={form.logoDarkUrl}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">Website Brand Name</label>
            <input
              type="text"
              value={form.brandName}
              onChange={(e) => setForm({ ...form, brandName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Official Tagline</label>
            <input
              type="text"
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium mb-1">Top Announcement Bar</label>
            <div className="flex gap-3 items-center">
              <input
                type="text"
                value={form.announcementText || ''}
                onChange={(e) => setForm({ ...form, announcementText: e.target.value })}
                className="flex-1 px-3 py-2 text-sm border border-[#E5DEC9] rounded-lg"
              />
              <label className="inline-flex items-center gap-2 text-xs whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={Boolean(form.announcementActive)}
                  onChange={(e) => setForm({ ...form, announcementActive: e.target.checked })}
                />
                <span>Show Bar</span>
              </label>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Light Background Logo URL / Upload</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={form.logoLightUrl || ''}
                onChange={(e) => setForm({ ...form, logoLightUrl: e.target.value })}
                placeholder="Leave blank to use JB Crown Emblem"
                className="flex-1 px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
              />
              <label className="px-3 py-2 text-xs bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg cursor-pointer">
                Upload
                <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadLogo(e.target.files[0], 'logoLightUrl')} />
              </label>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Dark Background Logo URL / Upload</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={form.logoDarkUrl || ''}
                onChange={(e) => setForm({ ...form, logoDarkUrl: e.target.value })}
                placeholder="Leave blank to use JB Crown Emblem"
                className="flex-1 px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
              />
              <label className="px-3 py-2 text-xs bg-[#FAF8F4] border border-[#E5DEC9] rounded-lg cursor-pointer">
                Upload
                <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadLogo(e.target.files[0], 'logoDarkUrl')} />
              </label>
            </div>
          </div>
        </div>

        {/* Strict 2-Channel Support Settings */}
        <div className="pt-4 border-t border-[#E5DEC9] space-y-3">
          <h3 className="text-xs uppercase tracking-[0.16em] font-semibold text-[#7A6332]">
            Customer Support Channels (WhatsApp &amp; Telegram Only)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">WhatsApp Number</label>
              <input
                type="text"
                value={form.whatsappNumber}
                onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Telegram Username</label>
              <input
                type="text"
                value={form.telegramUsername}
                onChange={(e) => setForm({ ...form, telegramUsername: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Telegram Profile URL</label>
              <input
                type="url"
                value={form.telegramUrl}
                onChange={(e) => setForm({ ...form, telegramUrl: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Business Notification Email</label>
            <input
              type="email"
              value={form.supportEmail}
              onChange={(e) => setForm({ ...form, supportEmail: e.target.value })}
              className="w-full sm:w-80 px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
            />
          </div>
        </div>

        {/* Payment Toggles & Wallet Numbers */}
        <div className="pt-4 border-t border-[#E5DEC9] space-y-3">
          <h3 className="text-xs uppercase tracking-[0.16em] font-semibold text-[#7A6332]">
            Bangladesh Payment Methods &amp; Wallet Numbers (BDT ৳)
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(['cod', 'bkash', 'nagad', 'rocket'] as PaymentMethod[]).map((method) => {
              const toggle = form.paymentMethods?.[method];
              const serverReady = Boolean(gwStatus?.[method]?.configured);
              const walletNum = toggle?.accountNumber?.trim() || '';
              const activeMode =
                method === 'cod'
                  ? 'Active on Checkout'
                  : walletNum
                    ? `Active Number: ${walletNum} (AI TrxID Verification)`
                    : serverReady
                      ? 'Server API Ready'
                      : 'Add Number to Enable';

              return (
                <div
                  key={method}
                  className="p-4 rounded-xl border border-[#E5DEC9] bg-[#FAF8F4] space-y-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-sm text-[#141414]">{toggle?.label || method.toUpperCase()}</p>
                      <p className={method === 'cod' || walletNum || serverReady ? 'text-[#166534]' : 'text-[#9A3412]'}>
                        {activeMode}
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(toggle?.enabled ?? false)}
                        onChange={(e) => updatePaymentField(method, 'enabled', e.target.checked)}
                      />
                      <span>Enabled</span>
                    </label>
                  </div>

                  {method !== 'cod' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] text-[#6B665C] mb-1">
                          {method.toUpperCase()} Number
                        </label>
                        <input
                          type="text"
                          value={toggle?.accountNumber || ''}
                          onChange={(e) => updatePaymentField(method, 'accountNumber', e.target.value)}
                          placeholder="01334643732"
                          className="w-full px-2.5 py-1.5 bg-white border border-[#E5DEC9] rounded font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#6B665C] mb-1">Account Type</label>
                        <select
                          value={toggle?.accountType || 'Personal (Send Money)'}
                          onChange={(e) =>
                            updatePaymentField(method, 'accountType', e.target.value as WalletAccountType)
                          }
                          className="w-full px-2.5 py-1.5 bg-white border border-[#E5DEC9] rounded"
                        >
                          <option value="Personal (Send Money)">Personal (Send Money)</option>
                          <option value="Merchant (Make Payment)">Merchant (Make Payment)</option>
                          <option value="Agent (Cash Out)">Agent (Cash Out)</option>
                        </select>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] text-[#6B665C] mb-1">Customer Instructions</label>
                    <input
                      type="text"
                      value={toggle?.instructions || ''}
                      onChange={(e) => updatePaymentField(method, 'instructions', e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-white border border-[#E5DEC9] rounded"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <button type="submit" className="px-6 py-2.5 bg-[#141414] text-white text-xs font-semibold rounded-lg">
          Save All Website Settings
        </button>
      </form>

      {/* Delivery Zones */}
      <div className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-4">
        <h2 className="font-display text-2xl font-semibold">Bangladesh Delivery Zones</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {zones.map((z, idx) => (
            <div key={z.id} className="p-4 rounded-xl bg-[#FAF8F4] border border-[#E5DEC9] space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm">{z.name}</span>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={z.isActive}
                    onChange={(e) =>
                      setZones((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, isActive: e.target.checked } : item))
                      )
                    }
                  />
                  <span>Active</span>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-[#6B665C] mb-1">Charge (BDT ৳)</label>
                  <input
                    type="number"
                    value={z.charge}
                    onChange={(e) =>
                      setZones((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, charge: Number(e.target.value) } : item))
                      )
                    }
                    className="w-full px-2.5 py-1.5 bg-white border border-[#E5DEC9] rounded tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#6B665C] mb-1">Free Delivery Above (৳)</label>
                  <input
                    type="number"
                    value={z.freeDeliveryThreshold}
                    onChange={(e) =>
                      setZones((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, freeDeliveryThreshold: Number(e.target.value) } : item
                        )
                      )
                    }
                    className="w-full px-2.5 py-1.5 bg-white border border-[#E5DEC9] rounded tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] text-[#6B665C] mb-1">Estimated Delivery Window</label>
                <input
                  type="text"
                  value={z.estimatedDays}
                  onChange={(e) =>
                    setZones((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, estimatedDays: e.target.value } : item))
                    )
                  }
                  className="w-full px-2.5 py-1.5 bg-white border border-[#E5DEC9] rounded"
                />
              </div>
              <button
                type="button"
                onClick={() => handleSaveZone(z)}
                className="px-4 py-1.5 bg-[#141414] text-white font-semibold rounded-lg"
              >
                Update Zone
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 5. AUDIT LOGS & RBAC SECURITY
// ============================================================================
export const AdminSecurityPanel: React.FC<{ auditLogs: AuditLog[] }> = ({ auditLogs }) => {
  const { user, adminSessionToken } = useStore();
  const [adminUid, setAdminUid] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminName, setAdminName] = useState('');
  const [msg, setMsg] = useState('');
  const [grantErr, setGrantErr] = useState('');

  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [passMsg, setPassMsg] = useState('');
  const [passErr, setPassErr] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  const handleChangePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg('');
    setPassErr('');
    if (newPasscode.length < 8) {
      setPassErr('Passcode must be at least 8 characters.');
      return;
    }
    if (newPasscode !== confirmPasscode) {
      setPassErr('Passcodes do not match.');
      return;
    }
    if (!user || !adminSessionToken) return;
    setChangingPass(true);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/auth/change-passcode', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          'x-admin-session': adminSessionToken,
        },
        body: JSON.stringify({ newPasscode }),
      });
      const data = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to update admin passcode.');
      }
      await logAudit(user.uid, user.email || '', 'RESET_ADMIN_PASSCODE', 'admins', user.uid, 'Owner updated dashboard passcode');
      setNewPasscode('');
      setConfirmPasscode('');
      setPassMsg('Admin dashboard passcode updated cleanly.');
    } catch (err) {
      setPassErr(err instanceof Error ? err.message : 'Unable to update passcode.');
    } finally {
      setChangingPass(false);
    }
  };

  const handleGrantAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !adminUid.trim() || !adminEmail.trim()) return;
    setMsg('');
    setGrantErr('');
    try {
      await setDoc(doc(db, 'admins', adminUid.trim()), {
        uid: adminUid.trim(),
        email: adminEmail.trim().toLowerCase(),
        displayName: adminName.trim() || 'Store Manager',
        role: 'manager',
        twoFactorEnabled: true,
        createdAt: serverTimestamp(),
      });
      await logAudit(user.uid, user.email || '', 'GRANT_ADMIN', 'admins', adminUid.trim(), `Granted manager role to ${adminEmail}`);
      setAdminUid('');
      setAdminEmail('');
      setAdminName('');
      setMsg('Administrator added.');
    } catch (err) {
      setGrantErr(getErrorText(err, 'Unable to authorize admin UID.'));
    }
  };

  const [envStatus, setEnvStatus] = useState<{
    isEnvPasscodeConfigured?: boolean;
    isEnvTotpConfigured?: boolean;
    isEnvTotpValid?: boolean;
    isSessionSecretConfigured?: boolean;
    runningOnVercel?: boolean;
  } | null>(null);

  useEffect(() => {
    if (!user) return;
    user
      .getIdToken()
      .then((t) => fetch('/api/admin/auth/status', { headers: { Authorization: `Bearer ${t}` } }))
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setEnvStatus(d);
      })
      .catch(() => {});
  }, [user]);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-3">
        <h2 className="font-display text-2xl font-semibold flex items-center gap-2">
          <Shield className="w-5 h-5 text-[#C6A25A]" />
          <span>Vercel &amp; Environment Security Sync Status</span>
        </h2>
        <p className="text-xs text-[#524E46] leading-relaxed">
          লাইভ ভার্সেল সাইটে নির্বিঘ্নে লগইন চালু রাখতে Vercel Settings -&gt; Environment Variables-এ{' '}
          <code>ADMIN_PASSCODE</code>, <code>ADMIN_TOTP_SECRET</code> এবং <code>SESSION_SECRET</code>{' '}
          বসিয়ে Redeploy করুন এবং Firebase Authentication -&gt; Authorized Domains-এ আপনার ডোমেইন যোগ করুন।
        </p>
        {envStatus && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono pt-1">
            <div className="p-3 rounded-lg bg-[#FAF8F4] border border-[#E5DEC9] flex items-center justify-between">
              <span>ADMIN_PASSCODE</span>
              <span className={envStatus.isEnvPasscodeConfigured ? 'text-[#166534] font-semibold' : 'text-[#9A3412]'}>
                {envStatus.isEnvPasscodeConfigured ? 'Env Synced' : 'Local / Unset'}
              </span>
            </div>
            <div className="p-3 rounded-lg bg-[#FAF8F4] border border-[#E5DEC9] flex items-center justify-between">
              <span>ADMIN_TOTP_SECRET</span>
              <span className={envStatus.isEnvTotpValid ? 'text-[#166534] font-semibold' : 'text-[#9A3412]'}>
                {envStatus.isEnvTotpValid ? 'Valid Base32' : envStatus.isEnvTotpConfigured ? 'Invalid Format' : 'Local / Unset'}
              </span>
            </div>
            <div className="p-3 rounded-lg bg-[#FAF8F4] border border-[#E5DEC9] flex items-center justify-between">
              <span>SESSION_SECRET</span>
              <span className={envStatus.isSessionSecretConfigured ? 'text-[#166534] font-semibold' : 'text-[#9A3412]'}>
                {envStatus.isSessionSecretConfigured ? 'Synced' : 'Recommended'}
              </span>
            </div>
          </div>
        )}
      </div>

      <form onSubmit={handleChangePasscode} className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-4">
        <h2 className="font-display text-2xl font-semibold flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-[#C6A25A]" />
          <span>Reset Admin Dashboard Passcode</span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="password"
            required
            minLength={8}
            value={newPasscode}
            onChange={(e) => setNewPasscode(e.target.value)}
            placeholder="New Admin Passcode (min 8 chars)"
            className="px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
          />
          <input
            type="password"
            required
            minLength={8}
            value={confirmPasscode}
            onChange={(e) => setConfirmPasscode(e.target.value)}
            placeholder="Confirm New Passcode"
            className="px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={changingPass}
            className="px-4 py-2 bg-[#141414] text-white text-xs font-semibold rounded-lg"
          >
            {changingPass ? 'Updating...' : 'Update Admin Passcode'}
          </button>
          {passMsg && <span className="text-xs text-[#166534] font-medium">{passMsg}</span>}
          {passErr && <span className="text-xs text-red-700 font-medium">{passErr}</span>}
        </div>
      </form>

      <form onSubmit={handleGrantAdmin} className="bg-white border border-[#E5DEC9] rounded-xl p-6 space-y-4">
        <h2 className="font-display text-2xl font-semibold flex items-center gap-2">
          <Shield className="w-5 h-5 text-[#C6A25A]" />
          <span>Role-Based Admin Access</span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            required
            value={adminUid}
            onChange={(e) => setAdminUid(e.target.value)}
            placeholder="Firebase User UID"
            className="px-3 py-2 text-xs font-mono border border-[#E5DEC9] rounded-lg"
          />
          <input
            type="email"
            required
            value={adminEmail}
            onChange={(e) => setAdminEmail(e.target.value)}
            placeholder="Verified Google Email"
            className="px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
          />
          <input
            type="text"
            value={adminName}
            onChange={(e) => setAdminName(e.target.value)}
            placeholder="Manager Name"
            className="px-3 py-2 text-xs border border-[#E5DEC9] rounded-lg"
          />
        </div>
        <div className="flex items-center gap-3">
          <button type="submit" className="px-4 py-2 bg-[#141414] text-white text-xs font-semibold rounded-lg">
            Authorize Admin UID
          </button>
          {msg && <span className="text-xs text-[#166534]">{msg}</span>}
          {grantErr && <span className="text-xs text-red-700">{grantErr}</span>}
        </div>
      </form>

      <div className="bg-white border border-[#E5DEC9] rounded-xl overflow-x-auto">
        <div className="px-5 py-4 border-b border-[#E5DEC9]">
          <h3 className="font-display text-xl font-semibold">Immutable Security &amp; Admin Audit Log</h3>
        </div>
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="border-b border-[#E5DEC9] bg-[#FAF8F4] text-[#7A6332]">
              <th className="py-3 px-4">Time</th>
              <th className="py-3 px-4">Actor</th>
              <th className="py-3 px-4">Action</th>
              <th className="py-3 px-4">Summary</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F2EDE2]">
            {auditLogs.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-[#6B665C]">
                  No admin actions recorded yet.
                </td>
              </tr>
            ) : (
              auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-3 px-4 whitespace-nowrap text-[#6B665C]">{formatDateTime(log.createdAt)}</td>
                  <td className="py-3 px-4">{log.actorEmail}</td>
                  <td className="py-3 px-4 font-mono">{log.action}</td>
                  <td className="py-3 px-4">{log.summary}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
