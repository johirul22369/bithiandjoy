import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  BarChart3,
  CheckCircle2,
  Database,
  FolderTree,
  Image,
  LogOut,
  MessageSquareQuote,
  Package,
  Plus,
  Settings,
  Shield,
  ShoppingBag,
  Star,
  Tag,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useStore } from '../context/StoreContext';
import { BrandLogo } from '../components/BrandLogo';
import { AdminAuthGate } from '../components/AdminAuthGate';
import {
  AdminBannersPanel,
  AdminCategoriesPanel,
  AdminProductsPanel,
} from '../components/AdminCatalogManagers';
import {
  AdminCustomersPanel,
  AdminOrdersPanel,
  AdminPromotionsPanel,
  AdminSecurityPanel,
  AdminSettingsPanel,
} from '../components/AdminOperationsManagers';
import {
  effectivePrice,
  formatBDT,
  formatDateTime,
  isValidBdMobile,
  normalizeBdMobile,
  toEmailBanDocId,
} from '../lib/formatters';
import type {
  AuditLog,
  BannedUserRecord,
  Coupon,
  CustomerRecord,
  Order,
  ProductReview,
} from '../types/ecommerce';

type AdminTab =
  | 'overview'
  | 'orders'
  | 'products'
  | 'categories'
  | 'banners'
  | 'customers'
  | 'promotions'
  | 'settings'
  | 'security';

export const AdminDashboard: React.FC = () => {
  const {
    user,
    isAdmin,
    products,
    categories,
    firestoreSeeded,
    seedFirestoreCatalog,
    syncStarterCatalog,
    settings,
    logout,
    navigate,
  } = useStore();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [autoOpenNewProduct, setAutoOpenNewProduct] = useState(false);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [bannedUsers, setBannedUsers] = useState<BannedUserRecord[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [seeding, setSeeding] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');
  const [syncErr, setSyncErr] = useState('');
  const [dashboardErr, setDashboardErr] = useState('');
  const [quickBanInput, setQuickBanInput] = useState('');
  const [quickBanReason, setQuickBanReason] = useState('');
  const [quickBanMsg, setQuickBanMsg] = useState('');
  const [quickBanErr, setQuickBanErr] = useState('');
  const [banSaving, setBanSaving] = useState(false);

  // Attach admin-only Firestore listeners once verified owner/admin is signed in
  useEffect(() => {
    if (!user || !isAdmin) return;

    const handleSnapshotErr = (path: string) => (err: unknown) => {
      console.error(`Admin listener error (${path}):`, err);
      setDashboardErr(`Unable to sync ${path} from Firestore.`);
    };

    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), orderBy('createdAt', 'desc')),
      (snap) => setOrders(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }))),
      handleSnapshotErr('orders')
    );

    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      (snap) => setCustomers(snap.docs.map((d) => ({ uid: d.id, ...(d.data() as Omit<CustomerRecord, 'uid'>) }))),
      handleSnapshotErr('users')
    );

    const unsubCoupons = onSnapshot(
      collection(db, 'coupons'),
      (snap) => setCoupons(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Coupon, 'id'>) }))),
      handleSnapshotErr('coupons')
    );

    const unsubAudit = onSnapshot(
      query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) => setAuditLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }))),
      handleSnapshotErr('auditLogs')
    );

    const unsubBanned = onSnapshot(
      collection(db, 'bannedUsers'),
      (snap) => setBannedUsers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BannedUserRecord, 'id'>) }))),
      handleSnapshotErr('bannedUsers')
    );

    const unsubReviews = onSnapshot(
      query(collection(db, 'reviews'), orderBy('createdAt', 'desc'), limit(6)),
      (snap) => setReviews(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProductReview, 'id'>) }))),
      handleSnapshotErr('reviews')
    );

    return () => {
      unsubOrders();
      unsubUsers();
      unsubCoupons();
      unsubAudit();
      unsubBanned();
      unsubReviews();
    };
  }, [user, isAdmin]);

  const metrics = useMemo(() => {
    const totalRevenue = orders
      .filter((o) => o.status !== 'Cancelled' && o.status !== 'Refunded')
      .reduce((sum, o) => sum + o.totalAmount, 0);
    const pendingOrders = orders.filter((o) =>
      ['Order Placed', 'Order Confirmed', 'Processing', 'Shipped', 'Out for Delivery'].includes(o.status)
    ).length;
    const deliveredOrders = orders.filter((o) => o.status === 'Delivered').length;
    const lowStock = products.filter((p) => p.stock <= 5);
    return { totalRevenue, pendingOrders, deliveredOrders, lowStock };
  }, [orders, products]);

  // Simple daily/recent revenue bars
  const chartBars = useMemo(() => {
    const slice = orders.slice(0, 7).reverse();
    if (slice.length === 0) return [];
    const maxVal = Math.max(1, ...slice.map((o) => o.totalAmount));
    return slice.map((o) => ({
      label: o.orderNumber.slice(-6),
      amount: o.totalAmount,
      pct: Math.max(8, Math.round((o.totalAmount / maxVal) * 100)),
    }));
  }, [orders]);

  // Top selling products aggregated from valid live orders, supplemented with top catalog items so multiple products are always shown
  const topSellingProducts = useMemo(() => {
    const productMap = new Map(products.map((p) => [p.id, p]));
    const agg = new Map<
      string,
      {
        productId: string;
        title: string;
        sku: string;
        image: string;
        categoryName?: string;
        slug?: string;
        stock?: number;
        unitsSold: number;
        revenue: number;
        isLiveOrderItem: boolean;
      }
    >();

    orders
      .filter((o) => o.status !== 'Cancelled' && o.status !== 'Refunded')
      .forEach((order) => {
        order.items.forEach((item) => {
          const catalogItem = productMap.get(item.productId);
          const existing = agg.get(item.productId);
          const lineRevenue = item.unitPrice * item.quantity;
          if (existing) {
            existing.unitsSold += item.quantity;
            existing.revenue += lineRevenue;
          } else {
            agg.set(item.productId, {
              productId: item.productId,
              title: catalogItem?.title || item.title,
              sku: catalogItem?.sku || item.sku,
              image: catalogItem?.images?.[0] || item.image,
              categoryName: catalogItem?.categoryName,
              slug: catalogItem?.slug,
              stock: catalogItem?.stock,
              unitsSold: item.quantity,
              revenue: lineRevenue,
              isLiveOrderItem: true,
            });
          }
        });
      });

    const liveItems = Array.from(agg.values()).sort(
      (a, b) => b.unitsSold - a.unitsSold || b.revenue - a.revenue
    );
    const hasLiveOrders = liveItems.length > 0;
    const seenIds = new Set(liveItems.map((i) => i.productId));

    const catalogExtras =
      liveItems.length < 6
        ? [...products]
            .filter((p) => !seenIds.has(p.id))
            .sort((a, b) => (b.soldCount ?? 0) - (a.soldCount ?? 0))
            .slice(0, 6 - liveItems.length)
            .map((p) => {
              const units = p.soldCount ?? 0;
              return {
                productId: p.id,
                title: p.title,
                sku: p.sku,
                image: p.images?.[0] || '',
                categoryName: p.categoryName,
                slug: p.slug,
                stock: p.stock,
                unitsSold: units,
                revenue: units * effectivePrice(p.regularPrice, p.discountPrice),
                isLiveOrderItem: false,
              };
            })
        : [];

    const combined = [...liveItems, ...catalogExtras].slice(0, 8);
    const maxUnits = Math.max(1, ...combined.map((item) => item.unitsSold));

    return {
      fromLiveOrders: hasLiveOrders,
      items: combined.map((item) => ({
        ...item,
        sharePct: item.unitsSold > 0 ? Math.max(10, Math.round((item.unitsSold / maxUnits) * 100)) : 8,
      })),
    };
  }, [orders, products]);

  const bannedIdSet = useMemo(() => new Set(bannedUsers.map((b) => b.id)), [bannedUsers]);

  const handleQuickDirectBan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !quickBanInput.trim()) return;
    setQuickBanMsg('');
    setQuickBanErr('');
    const raw = quickBanInput.trim();
    const normPhone = normalizeBdMobile(raw);
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
    const isPhone = isValidBdMobile(normPhone);

    let targetType: 'phone' | 'email' | 'uid' = 'uid';
    let banId = raw;
    let targetValue = raw;

    if (isEmail) {
      targetType = 'email';
      targetValue = raw.toLowerCase();
      banId = toEmailBanDocId(targetValue);
    } else if (isPhone) {
      targetType = 'phone';
      targetValue = normPhone;
      banId = `phone_${normPhone}`;
    } else if (!/^[a-zA-Z0-9_\-]+$/.test(raw)) {
      setQuickBanErr('Enter a valid 11-digit BD mobile, email address, or Firebase UID.');
      return;
    }

    if (targetValue === user.uid || targetValue.toLowerCase() === (user.email || '').toLowerCase()) {
      setQuickBanErr('Cannot ban the currently signed-in owner account.');
      return;
    }

    setBanSaving(true);
    try {
      const reason = quickBanReason.trim() || 'Banned directly by store owner';
      const batch = writeBatch(db);
      batch.set(doc(db, 'bannedUsers', banId), {
        targetType,
        targetValue,
        reason,
        bannedBy: user.email || user.uid,
        createdAt: serverTimestamp(),
      });
      if (targetType === 'uid') {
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
      await setDoc(doc(db, 'auditLogs', `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`), {
        actorUid: user.uid,
        actorEmail: user.email || '',
        action: 'DIRECT_BAN_USER',
        targetCollection: 'bannedUsers',
        targetId: banId,
        summary: `Directly banned ${targetType}: ${targetValue} (${reason})`,
        createdAt: serverTimestamp(),
      });
      setQuickBanInput('');
      setQuickBanReason('');
      setQuickBanMsg(`User blocked directly (${targetType}: ${targetValue}).`);
    } catch (err) {
      console.error('Quick ban failed:', err);
      setQuickBanErr(err instanceof Error ? err.message : 'Unable to block user.');
    } finally {
      setBanSaving(false);
    }
  };

  const handleToggleReviewAuthorBan = async (review: ProductReview) => {
    if (!user || !review.userId) return;
    if (review.userId === user.uid) {
      setQuickBanErr('Cannot ban the currently signed-in owner account.');
      return;
    }
    const isAlreadyBanned = bannedIdSet.has(review.userId);
    try {
      const batch = writeBatch(db);
      if (isAlreadyBanned) {
        batch.delete(doc(db, 'bannedUsers', review.userId));
        const uSnap = await getDoc(doc(db, 'users', review.userId));
        if (uSnap.exists()) {
          batch.update(doc(db, 'users', review.userId), {
            isBanned: false,
            banReason: '',
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        batch.set(doc(db, 'bannedUsers', review.userId), {
          targetType: 'uid',
          targetValue: review.userId,
          reason: `Restricted from customer review (${review.authorName})`,
          bannedBy: user.email || user.uid,
          createdAt: serverTimestamp(),
        });
        const uSnap = await getDoc(doc(db, 'users', review.userId));
        if (uSnap.exists()) {
          batch.update(doc(db, 'users', review.userId), {
            isBanned: true,
            banReason: 'Restricted by store owner',
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
      await setDoc(doc(db, 'auditLogs', `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`), {
        actorUid: user.uid,
        actorEmail: user.email || '',
        action: isAlreadyBanned ? 'UNBAN_USER' : 'BAN_REVIEWER',
        targetCollection: 'bannedUsers',
        targetId: review.userId,
        summary: `${isAlreadyBanned ? 'Unbanned' : 'Banned'} user ${review.authorName} (${review.userId})`,
        createdAt: serverTimestamp(),
      });
      setQuickBanMsg(`${isAlreadyBanned ? 'Unbanned' : 'Banned'} ${review.authorName}.`);
    } catch (err) {
      console.error('Review author ban toggle failed:', err);
      setQuickBanErr(err instanceof Error ? err.message : 'Unable to update reviewer ban status.');
    }
  };

  const productLookup = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const avgReviewRating = useMemo(() => {
    if (reviews.length === 0) return 0;
    const total = reviews.reduce((sum, r) => sum + (Number(r.rating) || 0), 0);
    return Number((total / reviews.length).toFixed(1));
  }, [reviews]);

  const handleSeed = async () => {
    setSeeding(true);
    setSyncMsg('');
    setSyncErr('');
    try {
      if (!firestoreSeeded) {
        await seedFirestoreCatalog();
        setSyncMsg('Initialized live catalog.');
      } else {
        const added = await syncStarterCatalog();
        setSyncMsg(added > 0 ? `Synced ${added} new Bangladeshi items.` : 'All starter items are already live.');
      }
    } catch (err) {
      console.error('Catalog sync failed:', err);
      setSyncErr(err instanceof Error ? err.message : 'Catalog sync failed.');
    } finally {
      setSeeding(false);
    }
  };

  const navItems: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Overview', icon: BarChart3 },
    { id: 'orders', label: 'Orders', icon: ShoppingBag },
    { id: 'products', label: 'Products', icon: Package },
    { id: 'categories', label: 'Categories', icon: FolderTree },
    { id: 'banners', label: 'Hero Banners', icon: Image },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'promotions', label: 'Promotions', icon: Tag },
    { id: 'settings', label: 'Website & Delivery', icon: Settings },
    { id: 'security', label: 'Security & Audit', icon: Shield },
  ];

  return (
    <AdminAuthGate>
      <div className="min-h-screen bg-[#FAF8F4] text-[#141414] flex flex-col lg:flex-row">
        {/* Compact Mobile Top Bar + Horizontal Tab Bar */}
        <div className="lg:hidden bg-[#141414] text-[#FAF8F4] border-b border-[#2A2823] sticky top-0 z-30">
          <div className="px-4 py-3 flex items-center justify-between gap-2">
            <BrandLogo
              variant="dark"
              brandName={settings.brandName}
              tagline={settings.tagline}
              customLogoUrl={settings.logoDarkUrl}
            />
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => navigate('/')}
                className="py-1.5 px-2.5 bg-[#1F1F1F] rounded-lg text-[11px] font-medium hover:bg-[#2A2823]"
              >
                Store
              </button>
              <button
                type="button"
                onClick={() => logout()}
                aria-label="Logout"
                className="p-1.5 bg-[#1F1F1F] rounded-lg hover:bg-red-950/60 text-red-300"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
          <nav className="px-3 pb-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[#C6A25A] text-[#141414] font-semibold'
                      : 'bg-[#1F1F1F] text-[#CFC8BA] hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:w-64 bg-[#141414] text-[#FAF8F4] shrink-0 flex-col justify-between border-r border-[#2A2823]">
          <div>
            <div className="p-5 border-b border-[#2A2823]">
              <BrandLogo
                variant="dark"
                brandName={settings.brandName}
                tagline={settings.tagline}
                customLogoUrl={settings.logoDarkUrl}
              />
            </div>
            <nav className="p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#C6A25A] text-[#141414] font-semibold'
                        : 'text-[#CFC8BA] hover:bg-[#1F1F1F] hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="p-4 border-t border-[#2A2823] space-y-2 text-xs">
            <p className="text-[#A89F8D] truncate">{user?.email}</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => navigate('/')}
                className="flex-1 py-2 px-3 bg-[#1F1F1F] rounded-lg hover:bg-[#2A2823] text-center"
              >
                View Store
              </button>
              <button
                type="button"
                onClick={() => logout()}
                aria-label="Logout"
                className="p-2 bg-[#1F1F1F] rounded-lg hover:bg-red-950/60 text-red-300"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 flex flex-col">
          <header className="bg-white border-b border-[#E5DEC9] px-5 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] uppercase tracking-[0.18em] text-[#7A6332]">
                JOY &amp; BITHI Owner Console
              </p>
              <h1 className="font-display text-xl sm:text-2xl font-semibold capitalize">{tab}</h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {syncMsg && <span className="text-xs text-[#166534] font-medium">{syncMsg}</span>}
              {syncErr && <span className="text-xs text-red-700 font-medium">{syncErr}</span>}
              <button
                type="button"
                onClick={() => {
                  setAutoOpenNewProduct(true);
                  setTab('products');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#141414] text-[#FAF8F4] text-xs font-semibold rounded-lg hover:bg-[#2A2A2A]"
              >
                <Plus className="w-3.5 h-3.5 text-[#C6A25A]" />
                <span>Add Product</span>
              </button>
              {!firestoreSeeded && (
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeed}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#FAF8F4] border border-[#E5DEC9] text-[#141414] text-xs font-semibold rounded-lg hover:border-[#141414]"
                >
                  <Database className="w-3.5 h-3.5 text-[#C6A25A]" />
                  <span>{seeding ? 'Syncing...' : 'Initialize Catalog'}</span>
                </button>
              )}
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full">
            {dashboardErr && (
              <div className="mb-6 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                {dashboardErr}
              </div>
            )}
            {tab === 'overview' && (
              <div className="space-y-6">
                {/* 1-Tap Quick Actions */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setAutoOpenNewProduct(true);
                      setTab('products');
                    }}
                    className="p-3.5 rounded-xl bg-[#141414] text-[#FAF8F4] text-left hover:bg-[#24221D] transition-colors"
                  >
                    <Plus className="w-4 h-4 text-[#C6A25A] mb-1.5" />
                    <p className="text-xs font-semibold">Add Product</p>
                    <p className="text-[11px] text-[#A89F8D]">New item in 10s</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('products')}
                    className="p-3.5 rounded-xl bg-white border border-[#E5DEC9] text-left hover:border-[#141414] transition-colors"
                  >
                    <Package className="w-4 h-4 text-[#7A6332] mb-1.5" />
                    <p className="text-xs font-semibold">Products ({products.length})</p>
                    <p className="text-[11px] text-[#6B665C]">Edit or delete</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('orders')}
                    className="p-3.5 rounded-xl bg-white border border-[#E5DEC9] text-left hover:border-[#141414] transition-colors"
                  >
                    <ShoppingBag className="w-4 h-4 text-[#7A6332] mb-1.5" />
                    <p className="text-xs font-semibold">Orders ({orders.length})</p>
                    <p className="text-[11px] text-[#6B665C]">{metrics.pendingOrders} pending</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('settings')}
                    className="p-3.5 rounded-xl bg-white border border-[#E5DEC9] text-left hover:border-[#141414] transition-colors"
                  >
                    <Settings className="w-4 h-4 text-[#7A6332] mb-1.5" />
                    <p className="text-xs font-semibold">Payment &amp; Delivery</p>
                    <p className="text-[11px] text-[#6B665C]">bKash, Nagad &amp; COD</p>
                  </button>
                </div>

                {/* KPI Grid */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
                  <div className="bg-white border border-[#E5DEC9] rounded-xl p-5">
                    <p className="text-xs text-[#6B665C]">Total Revenue (BDT)</p>
                    <p className="text-2xl font-semibold mt-1">{formatBDT(metrics.totalRevenue)}</p>
                  </div>
                  <div className="bg-white border border-[#E5DEC9] rounded-xl p-5">
                    <p className="text-xs text-[#6B665C]">Total Orders</p>
                    <p className="text-2xl font-semibold mt-1">{orders.length}</p>
                    <p className="text-[11px] text-[#7A6332] mt-1">
                      {metrics.pendingOrders} pending · {metrics.deliveredOrders} delivered
                    </p>
                  </div>
                  <div className="bg-white border border-[#E5DEC9] rounded-xl p-5">
                    <p className="text-xs text-[#6B665C]">Catalog &amp; Categories</p>
                    <p className="text-2xl font-semibold mt-1">
                      {products.length} / {categories.length}
                    </p>
                    <p className="text-[11px] text-[#6B665C] mt-1">
                      {metrics.lowStock.length} low-stock alerts
                    </p>
                  </div>
                  <div className="bg-white border border-[#E5DEC9] rounded-xl p-5">
                    <p className="text-xs text-[#6B665C]">Registered Customers</p>
                    <p className="text-2xl font-semibold mt-1">{customers.length}</p>
                  </div>
                </div>

                {/* Revenue Chart + Low Stock Alerts */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-7 bg-white border border-[#E5DEC9] rounded-xl p-6">
                    <h2 className="font-display text-xl font-semibold mb-4">Recent Order Revenue</h2>
                    {chartBars.length === 0 ? (
                      <p className="text-xs text-[#6B665C] py-12 text-center">
                        Revenue bars appear automatically once orders are placed.
                      </p>
                    ) : (
                      <div className="h-48 flex items-end gap-3 pt-4 border-b border-[#E5DEC9]">
                        {chartBars.map((b) => (
                          <div key={b.label} className="flex-1 flex flex-col items-center gap-2">
                            <span className="text-[10px] font-mono tabular-nums text-[#6B665C]">
                              {formatBDT(b.amount)}
                            </span>
                            <div
                              style={{ height: `${b.pct}%` }}
                              className="w-full max-w-[44px] bg-[#141414] rounded-t border-t-2 border-[#C6A25A]"
                            />
                            <span className="text-[10px] font-mono text-[#6B665C]">{b.label}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-5 bg-white border border-[#E5DEC9] rounded-xl p-6">
                    <h2 className="font-display text-xl font-semibold mb-4">Low Stock Alerts (&le; 5)</h2>
                    {metrics.lowStock.length === 0 ? (
                      <p className="text-xs text-[#166534] py-8">All catalog items have healthy stock levels.</p>
                    ) : (
                      <ul className="divide-y divide-[#F2EDE2] text-xs tabular-nums">
                        {metrics.lowStock.map((p) => (
                          <li key={p.id} className="py-2.5 flex justify-between gap-2">
                            <span className="truncate font-medium">{p.title}</span>
                            <span className="text-red-700 font-semibold shrink-0">{p.stock} left</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                {/* Top Selling Products + Recent Customer Feedback / Reviews (Dark Luxury Cards) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Top Selling Products */}
                  <section className="lg:col-span-6 bg-[#141414] text-[#FAF8F4] border border-[#2A2823] rounded-xl p-6 flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#2A2823]">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg bg-[#1F1E1A] border border-[#2E2B24] flex items-center justify-center shrink-0">
                            <TrendingUp className="w-4 h-4 text-[#C6A25A]" />
                          </div>
                          <div>
                            <h2 className="font-display text-lg font-semibold text-[#FAF8F4]">
                              Top Selling Products
                            </h2>
                            <p className="text-[11px] text-[#A89F8D]">
                              {topSellingProducts.fromLiveOrders
                                ? 'Ranked by live non-cancelled orders'
                                : 'Catalog performance highlights'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setTab('products')}
                          className="text-[11px] font-medium text-[#C6A25A] hover:text-[#DFBE76] transition-colors shrink-0"
                        >
                          Manage Catalog &rarr;
                        </button>
                      </div>

                      {topSellingProducts.items.length === 0 ? (
                        <div className="py-12 text-center">
                          <Package className="w-7 h-7 text-[#C6A25A]/60 mx-auto mb-2.5" />
                          <p className="text-xs text-[#CFC8BA]">No product sales recorded yet.</p>
                          <p className="text-[11px] text-[#A89F8D] mt-1">
                            Best-selling pieces will rank here automatically as orders arrive.
                          </p>
                        </div>
                      ) : (
                        <ul className="divide-y divide-[#26241F] mt-2">
                          {topSellingProducts.items.map((item, idx) => (
                            <li key={item.productId} className="py-3.5 first:pt-3 last:pb-1">
                              <div className="flex items-center gap-3.5">
                                <span
                                  className={`w-6 h-6 rounded-md text-[11px] font-semibold tabular-nums flex items-center justify-center shrink-0 ${
                                    idx === 0
                                      ? 'bg-[#C6A25A] text-[#141414]'
                                      : 'bg-[#1F1E1A] text-[#C6A25A] border border-[#2E2B24]'
                                  }`}
                                >
                                  {idx + 1}
                                </span>

                                <div className="w-11 h-11 rounded-lg bg-[#1F1E1A] border border-[#2A2823] overflow-hidden shrink-0">
                                  {item.image ? (
                                    <img
                                      src={item.image}
                                      alt={item.title}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center text-[#A89F8D]">
                                      <Package className="w-4 h-4" />
                                    </div>
                                  )}
                                </div>

                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    {item.slug ? (
                                      <button
                                        type="button"
                                        onClick={() => navigate(`/product/${item.slug}`)}
                                        className="text-xs font-medium text-[#FAF8F4] hover:text-[#C6A25A] truncate text-left transition-colors"
                                      >
                                        {item.title}
                                      </button>
                                    ) : (
                                      <p className="text-xs font-medium text-[#FAF8F4] truncate">{item.title}</p>
                                    )}
                                    <span className="text-xs font-semibold text-[#C6A25A] tabular-nums shrink-0">
                                      {formatBDT(item.revenue)}
                                    </span>
                                  </div>

                                  <div className="flex items-center justify-between gap-2 mt-1 text-[11px] text-[#A89F8D] tabular-nums">
                                    <span className="truncate">
                                      {item.categoryName ? `${item.categoryName} · ` : ''}
                                      <span className="font-mono text-[10px]">{item.sku}</span>
                                      {typeof item.stock === 'number' && (
                                        <span className={item.stock <= 5 ? ' text-amber-300' : ''}>
                                          {' '}· {item.stock} in stock
                                        </span>
                                      )}
                                    </span>
                                    <span className="text-[#CFC8BA] font-medium shrink-0">
                                      {item.unitsSold} sold
                                    </span>
                                  </div>

                                  <div className="mt-2 h-1 w-full rounded-full bg-[#24221D] overflow-hidden">
                                    <div
                                      style={{ width: `${item.sharePct}%` }}
                                      className="h-full rounded-full bg-[#C6A25A]"
                                    />
                                  </div>
                                </div>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </section>

                  {/* Recent Customer Feedback / Reviews */}
                  <section className="lg:col-span-6 bg-[#141414] text-[#FAF8F4] border border-[#2A2823] rounded-xl p-6 flex flex-col justify-between">
                    <div>
                      <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#2A2823]">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg bg-[#1F1E1A] border border-[#2E2B24] flex items-center justify-center shrink-0">
                            <MessageSquareQuote className="w-4 h-4 text-[#C6A25A]" />
                          </div>
                          <div>
                            <h2 className="font-display text-lg font-semibold text-[#FAF8F4]">
                              Recent Customer Feedback / Reviews
                            </h2>
                            <p className="text-[11px] text-[#A89F8D]">
                              Latest verified buyer impressions &amp; ratings
                            </p>
                          </div>
                        </div>

                        {reviews.length > 0 && (
                          <div className="px-2.5 py-1 rounded-lg bg-[#1F1E1A] border border-[#2E2B24] text-[11px] font-medium text-[#FAF8F4] tabular-nums flex items-center gap-1 shrink-0">
                            <Star className="w-3.5 h-3.5 text-[#C6A25A] fill-[#C6A25A]" />
                            <span>{avgReviewRating}</span>
                            <span className="text-[#A89F8D]">({reviews.length})</span>
                          </div>
                        )}
                      </div>

                      {reviews.length === 0 ? (
                        <div className="py-12 text-center">
                          <Star className="w-7 h-7 text-[#C6A25A]/60 mx-auto mb-2.5" />
                          <p className="text-xs text-[#CFC8BA]">No customer reviews submitted yet.</p>
                          <p className="text-[11px] text-[#A89F8D] mt-1">
                            Customer ratings and feedback from product pages will appear here in real time.
                          </p>
                        </div>
                      ) : (
                        <ul className="divide-y divide-[#26241F] mt-2">
                          {reviews.map((review) => {
                            const linkedProduct = productLookup.get(review.productId);
                            const safeRating = Math.max(0, Math.min(5, Math.round(review.rating || 0)));
                            return (
                              <li key={review.id} className="py-3.5 first:pt-3 last:pb-1 space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <div className="flex items-center gap-0.5" aria-label={`${safeRating} out of 5 stars`}>
                                      {[1, 2, 3, 4, 5].map((starIdx) => (
                                        <Star
                                          key={starIdx}
                                          className={`w-3.5 h-3.5 ${
                                            starIdx <= safeRating
                                              ? 'text-[#C6A25A] fill-[#C6A25A]'
                                              : 'text-[#3A3730]'
                                          }`}
                                        />
                                      ))}
                                    </div>
                                    {review.isVerifiedPurchase && (
                                      <span className="text-[10px] px-2 py-0.5 rounded bg-[#142D20] text-[#6EE7B7] border border-[#22543D] font-medium">
                                        Verified Buyer
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[10px] text-[#A89F8D] tabular-nums shrink-0">
                                    {formatDateTime(review.createdAt)}
                                  </span>
                                </div>

                                {review.title && (
                                  <p className="text-xs font-semibold text-[#FAF8F4] leading-snug">
                                    {review.title}
                                  </p>
                                )}
                                <p className="text-xs text-[#CFC8BA] leading-relaxed line-clamp-2">
                                  &ldquo;{review.comment}&rdquo;
                                </p>

                                <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="text-[#A89F8D] truncate">
                                      By <span className="text-[#E6DFD1] font-medium">{review.authorName}</span>
                                    </span>
                                    {review.userId && review.userId !== user?.uid && (
                                      <button
                                        type="button"
                                        onClick={() => handleToggleReviewAuthorBan(review)}
                                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 transition-colors ${
                                          bannedIdSet.has(review.userId)
                                            ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-800 hover:bg-emerald-900'
                                            : 'bg-red-950/60 text-red-300 border border-red-900/70 hover:bg-red-900/80'
                                        }`}
                                      >
                                        {bannedIdSet.has(review.userId) ? (
                                          <>
                                            <CheckCircle2 className="w-2.5 h-2.5" />
                                            <span>Unban</span>
                                          </>
                                        ) : (
                                          <>
                                            <Ban className="w-2.5 h-2.5" />
                                            <span>Ban User</span>
                                          </>
                                        )}
                                      </button>
                                    )}
                                  </div>
                                  {linkedProduct && (
                                    <button
                                      type="button"
                                      onClick={() => navigate(`/product/${linkedProduct.slug}`)}
                                      className="text-[#C6A25A] hover:text-[#DFBE76] truncate max-w-[45%] text-right transition-colors"
                                    >
                                      {linkedProduct.title}
                                    </button>
                                  )}
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  </section>
                </div>

                {/* Quick Direct Ban Bar (Mobile / Email / UID) */}
                <form
                  onSubmit={handleQuickDirectBan}
                  className="bg-[#141414] text-[#FAF8F4] border border-[#2A2823] rounded-xl p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-[#241616] border border-red-900/60 flex items-center justify-center shrink-0">
                        <Ban className="w-4 h-4 text-red-400" />
                      </div>
                      <div>
                        <h2 className="font-display text-lg font-semibold text-[#FAF8F4]">
                          Quick Direct User Ban ({bannedUsers.length} Active Bans)
                        </h2>
                        <p className="text-[11px] text-[#A89F8D]">
                          Instantly ban any abusive customer by Bangladesh mobile number, email address, or Firebase UID
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('customers')}
                      className="text-[11px] font-medium text-[#C6A25A] hover:text-[#DFBE76] transition-colors shrink-0"
                    >
                      Open Full Customer &amp; Blocklist Directory &rarr;
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                    <input
                      type="text"
                      required
                      value={quickBanInput}
                      onChange={(e) => setQuickBanInput(e.target.value)}
                      placeholder="Mobile (01XXXXXXXXX), Email, or User UID"
                      className="sm:col-span-5 px-3.5 py-2.5 text-xs bg-[#1F1E1A] text-[#FAF8F4] placeholder-[#8C8474] border border-[#2E2B24] rounded-lg focus:outline-none focus:border-[#C6A25A]"
                    />
                    <input
                      type="text"
                      value={quickBanReason}
                      onChange={(e) => setQuickBanReason(e.target.value)}
                      placeholder="Reason (optional, e.g. Fake order / Abuse)"
                      className="sm:col-span-4 px-3.5 py-2.5 text-xs bg-[#1F1E1A] text-[#FAF8F4] placeholder-[#8C8474] border border-[#2E2B24] rounded-lg focus:outline-none focus:border-[#C6A25A]"
                    />
                    <button
                      type="submit"
                      disabled={banSaving}
                      className="sm:col-span-3 px-4 py-2.5 bg-red-700 hover:bg-red-600 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-50"
                    >
                      {banSaving ? 'Blocking...' : 'Ban User Directly'}
                    </button>
                  </div>

                  {quickBanMsg && <p className="text-xs text-emerald-300 font-medium">{quickBanMsg}</p>}
                  {quickBanErr && <p className="text-xs text-red-300 font-medium">{quickBanErr}</p>}
                </form>
              </div>
            )}

            {tab === 'orders' && <AdminOrdersPanel orders={orders} bannedUsers={bannedUsers} />}
            {tab === 'products' && (
              <AdminProductsPanel
                autoOpenNew={autoOpenNewProduct}
                onAutoOpenHandled={() => setAutoOpenNewProduct(false)}
              />
            )}
            {tab === 'categories' && <AdminCategoriesPanel />}
            {tab === 'banners' && <AdminBannersPanel />}
            {tab === 'customers' && <AdminCustomersPanel customers={customers} orders={orders} bannedUsers={bannedUsers} />}
            {tab === 'promotions' && <AdminPromotionsPanel coupons={coupons} />}
            {tab === 'settings' && <AdminSettingsPanel />}
            {tab === 'security' && <AdminSecurityPanel auditLogs={auditLogs} />}
          </main>
        </div>
      </div>
    </AdminAuthGate>
  );
};
