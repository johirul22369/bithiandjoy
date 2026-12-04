import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type FieldValue,
} from 'firebase/firestore';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  omitUndefinedDeep,
  OperationType,
  testConnection,
} from '../lib/firebase';
import { toEmailBanDocId } from '../lib/formatters';
import {
  BRAND_IMAGES,
  SEED_BANNERS,
  SEED_CATEGORIES,
  SEED_COUPONS,
  SEED_DELIVERY_ZONES,
  SEED_PRODUCTS,
  SEED_SETTINGS,
  SEED_SUBCATEGORIES,
} from '../data/seedCatalog';
import type {
  BannerSlide,
  CartItem,
  Category,
  DeliveryZone,
  Order,
  Product,
  Subcategory,
  WebsiteSettings,
} from '../types/ecommerce';

const BOOTSTRAP_ADMINS = new Set(['joykhanjoy22369@gmail.com', 'asjoy22369@gmail.com']);

interface StoreContextValue {
  user: User | null;
  authReady: boolean;
  isAdmin: boolean;
  signInWithGoogle: () => Promise<User | null>;
  signInWithGoogleRedirect: () => Promise<void>;
  authError: string;
  logout: () => Promise<void>;

  // Navigation
  route: string;
  navigate: (to: string) => void;

  // Storefront Data (real-time Firestore with seed fallback when DB is uninitialized)
  categories: Category[];
  subcategories: Subcategory[];
  products: Product[];
  banners: BannerSlide[];
  deliveryZones: DeliveryZone[];
  settings: WebsiteSettings;
  dataLoading: boolean;
  firestoreSeeded: boolean;
  seedFirestoreCatalog: () => Promise<void>;
  syncStarterCatalog: () => Promise<number>;
  saveProductToCatalog: (
    productId: string,
    payload: Omit<Product, 'id' | 'createdAt' | 'updatedAt'> & { createdAt?: unknown },
    isNew: boolean
  ) => Promise<void>;
  removeProductFromCatalog: (product: Product) => Promise<void>;
  removeAllProductsFromCatalog: () => Promise<number>;
  saveCategoryToCatalog: (
    categoryId: string,
    payload: Omit<Category, 'id' | 'createdAt' | 'updatedAt'> & { createdAt?: unknown },
    isNew: boolean
  ) => Promise<void>;
  removeCategoryFromCatalog: (category: Category) => Promise<void>;
  saveBannerToCatalog: (
    bannerId: string,
    payload: Omit<BannerSlide, 'id' | 'createdAt' | 'updatedAt'> & { createdAt?: unknown },
    isNew: boolean
  ) => Promise<void>;
  removeBannerFromCatalog: (banner: BannerSlide) => Promise<void>;
  isBannedUser: boolean;
  banReason: string;

  // Cart & Wishlist & Recently Viewed
  cart: CartItem[];
  cartOpen: boolean;
  setCartOpen: (open: boolean) => void;
  addToCart: (item: CartItem) => void;
  updateCartQty: (productId: string, size: string, color: string, delta: number) => void;
  removeFromCart: (productId: string, size: string, color: string) => void;
  clearCart: () => void;
  cartSubtotal: number;
  cartCount: number;

  wishlistIds: string[];
  toggleWishlist: (productId: string) => void;

  recentProductIds: string[];
  markProductViewed: (productId: string) => void;

  // Customer Orders
  customerOrders: Order[];
}

const StoreContext = createContext<StoreContextValue | null>(null);

const LS_CART_KEY = 'jb_cart_v1';
const LS_WISHLIST_KEY = 'jb_wishlist_v1';
const LS_RECENT_KEY = 'jb_recent_v1';

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authError, setAuthError] = useState('');

  const [route, setRoute] = useState<string>(() => window.location.pathname + window.location.search);

  const [dbCategories, setDbCategories] = useState<Category[]>([]);
  const [dbSubcategories, setDbSubcategories] = useState<Subcategory[]>([]);
  const [dbProducts, setDbProducts] = useState<Product[]>([]);
  const [dbBanners, setDbBanners] = useState<BannerSlide[]>([]);
  const [dbZones, setDbZones] = useState<DeliveryZone[]>([]);
  const [dbSettings, setDbSettings] = useState<WebsiteSettings | null>(null);
  const [dataLoading, setDataLoading] = useState(true);

  const [cartOpen, setCartOpen] = useState(false);
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(LS_CART_KEY);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  const [wishlistIds, setWishlistIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(LS_WISHLIST_KEY);
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [recentProductIds, setRecentProductIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(LS_RECENT_KEY);
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [customerOrders, setCustomerOrders] = useState<Order[]>([]);
  const [isBannedUser, setIsBannedUser] = useState(false);
  const [banReason, setBanReason] = useState('');

  // History navigation listener
  useEffect(() => {
    const onPop = () => {
      setRoute(window.location.pathname + window.location.search);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((to: string) => {
    if (to === route) return;
    window.history.pushState({}, '', to);
    setRoute(to);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [route]);

  // Initial Firestore connectivity check & redirect auth completion
  useEffect(() => {
    testConnection();
    getRedirectResult(auth)
      .then(async (res) => {
        if (res?.user && res.user.emailVerified) {
          try {
            await setDoc(
              doc(db, 'users', res.user.uid),
              {
                uid: res.user.uid,
                displayName: res.user.displayName || 'Customer',
                photoURL: res.user.photoURL || '',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
          } catch {
            // profile already exists
          }
        }
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('unauthorized-domain')) {
          setAuthError(
            `This domain (${window.location.hostname}) is not authorized in Firebase Authentication -> Settings -> Authorized Domains.`
          );
        } else {
          setAuthError(msg);
        }
      });
  }, []);

  // Auth State & Admin Check
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser && currentUser.emailVerified) {
        const emailLower = (currentUser.email || '').toLowerCase();
        if (BOOTSTRAP_ADMINS.has(emailLower)) {
          setIsAdmin(true);
        } else {
          try {
            const adminSnap = await getDoc(doc(db, 'admins', currentUser.uid));
            setIsAdmin(adminSnap.exists());
          } catch {
            setIsAdmin(false);
          }
        }
      } else {
        setIsAdmin(false);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Public Storefront Firestore Real-Time Listeners
  useEffect(() => {
    let settledCount = 0;
    const markSettled = () => {
      settledCount += 1;
      if (settledCount >= 5) setDataLoading(false);
    };

    const unsubCats = onSnapshot(
      query(collection(db, 'categories'), orderBy('sortOrder', 'asc')),
      (snap) => {
        setDbCategories(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) })));
        markSettled();
      },
      (err) => {
        markSettled();
        handleFirestoreError(err, OperationType.LIST, 'categories');
      }
    );

    const unsubSubs = onSnapshot(
      query(collection(db, 'subcategories'), orderBy('sortOrder', 'asc')),
      (snap) => {
        setDbSubcategories(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Subcategory, 'id'>) })));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'subcategories')
    );

    const unsubProds = onSnapshot(
      collection(db, 'products'),
      (snap) => {
        setDbProducts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })));
        markSettled();
      },
      (err) => {
        markSettled();
        handleFirestoreError(err, OperationType.LIST, 'products');
      }
    );

    const unsubBanners = onSnapshot(
      query(collection(db, 'banners'), orderBy('sortOrder', 'asc')),
      (snap) => {
        setDbBanners(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BannerSlide, 'id'>) })));
        markSettled();
      },
      (err) => {
        markSettled();
        handleFirestoreError(err, OperationType.LIST, 'banners');
      }
    );

    const unsubZones = onSnapshot(
      collection(db, 'deliveryZones'),
      (snap) => {
        setDbZones(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DeliveryZone, 'id'>) })));
        markSettled();
      },
      (err) => {
        markSettled();
        handleFirestoreError(err, OperationType.LIST, 'deliveryZones');
      }
    );

    const unsubSettings = onSnapshot(
      doc(db, 'websiteSettings', 'main'),
      (snap) => {
        if (snap.exists()) {
          setDbSettings({ id: snap.id, ...(snap.data() as Omit<WebsiteSettings, 'id'>) });
        } else {
          setDbSettings(null);
        }
        markSettled();
      },
      (err) => {
        markSettled();
        handleFirestoreError(err, OperationType.GET, 'websiteSettings/main');
      }
    );

    return () => {
      unsubCats();
      unsubSubs();
      unsubProds();
      unsubBanners();
      unsubZones();
      unsubSettings();
    };
  }, []);

  // Authenticated User Listeners (Cart, Wishlist, Orders)
  useEffect(() => {
    if (!authReady || !user) {
      setCustomerOrders([]);
      return;
    }

    const unsubWishlist = onSnapshot(
      doc(db, 'wishlists', user.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { productIds?: string[] };
          if (Array.isArray(data.productIds)) {
            setWishlistIds(data.productIds);
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `wishlists/${user.uid}`)
    );

    const unsubCart = onSnapshot(
      doc(db, 'carts', user.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { items?: CartItem[] };
          if (Array.isArray(data.items) && data.items.length > 0) {
            setCart(data.items);
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `carts/${user.uid}`)
    );

    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), where('userId', '==', user.uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) }));
        setCustomerOrders(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );

    let uidBanned = false;
    let uidReason = '';
    let emailBanned = false;
    let emailReason = '';

    const syncBanState = () => {
      if (uidBanned) {
        setIsBannedUser(true);
        setBanReason(uidReason || 'Your account has been restricted by store administration.');
      } else if (emailBanned) {
        setIsBannedUser(true);
        setBanReason(emailReason || 'Your email account has been restricted by store administration.');
      } else {
        setIsBannedUser(false);
        setBanReason('');
      }
    };

    const unsubBan = onSnapshot(
      doc(db, 'bannedUsers', user.uid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { reason?: string };
          uidBanned = true;
          uidReason = data.reason || '';
        } else {
          uidBanned = false;
          uidReason = '';
        }
        syncBanState();
      },
      () => {
        uidBanned = false;
        uidReason = '';
        syncBanState();
      }
    );

    const emailBanId = user.email ? toEmailBanDocId(user.email) : '';
    const unsubEmailBan = emailBanId
      ? onSnapshot(
          doc(db, 'bannedUsers', emailBanId),
          (snap) => {
            if (snap.exists()) {
              const data = snap.data() as { reason?: string };
              emailBanned = true;
              emailReason = data.reason || '';
            } else {
              emailBanned = false;
              emailReason = '';
            }
            syncBanState();
          },
          () => {
            emailBanned = false;
            emailReason = '';
            syncBanState();
          }
        )
      : () => {};

    return () => {
      unsubWishlist();
      unsubCart();
      unsubOrders();
      unsubBan();
      unsubEmailBan();
    };
  }, [authReady, user]);

  // Persist local cart/wishlist/recent
  useEffect(() => {
    try {
      localStorage.setItem(LS_CART_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_WISHLIST_KEY, JSON.stringify(wishlistIds));
    } catch {
      // ignore
    }
  }, [wishlistIds]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_RECENT_KEY, JSON.stringify(recentProductIds));
    } catch {
      // ignore
    }
  }, [recentProductIds]);

  const syncCartToFirestore = useCallback(
    async (nextCart: CartItem[]) => {
      if (!user || !user.emailVerified) return;
      try {
        await setDoc(doc(db, 'carts', user.uid), {
          uid: user.uid,
          items: nextCart.slice(0, 50),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `carts/${user.uid}`);
      }
    },
    [user]
  );

  const addToCart = useCallback(
    (incomingItem: CartItem) => {
      setCart((prev) => {
        const idx = prev.findIndex(
          (i) =>
            i.productId === incomingItem.productId &&
            i.size === incomingItem.size &&
            i.color === incomingItem.color
        );
        let next: CartItem[];
        if (idx !== -1) {
          next = prev.map((item, i) =>
            i === idx
              ? { ...item, quantity: Math.min(item.maxStock || 50, item.quantity + incomingItem.quantity) }
              : item
          );
        } else {
          next = [...prev, incomingItem];
        }
        void syncCartToFirestore(next);
        return next;
      });
      setCartOpen(true);
    },
    [syncCartToFirestore]
  );

  const updateCartQty = useCallback(
    (productId: string, size: string, color: string, delta: number) => {
      setCart((prev) => {
        const next = prev
          .map((item) => {
            if (item.productId === productId && item.size === size && item.color === color) {
              const updated = item.quantity + delta;
              if (updated <= 0) return null;
              return { ...item, quantity: Math.min(item.maxStock || 50, updated) };
            }
            return item;
          })
          .filter((x): x is CartItem => x !== null);
        void syncCartToFirestore(next);
        return next;
      });
    },
    [syncCartToFirestore]
  );

  const removeFromCart = useCallback(
    (productId: string, size: string, color: string) => {
      setCart((prev) => {
        const next = prev.filter(
          (item) => !(item.productId === productId && item.size === size && item.color === color)
        );
        void syncCartToFirestore(next);
        return next;
      });
    },
    [syncCartToFirestore]
  );

  const clearCart = useCallback(() => {
    setCart([]);
    void syncCartToFirestore([]);
  }, [syncCartToFirestore]);

  const toggleWishlist = useCallback(
    async (productId: string) => {
      setWishlistIds((prev) => {
        const exists = prev.includes(productId);
        const next = exists ? prev.filter((id) => id !== productId) : [productId, ...prev].slice(0, 100);
        if (user && user.emailVerified) {
          setDoc(doc(db, 'wishlists', user.uid), {
            uid: user.uid,
            productIds: next,
            updatedAt: serverTimestamp(),
          }).catch((err) => handleFirestoreError(err, OperationType.WRITE, `wishlists/${user.uid}`));
        }
        return next;
      });
    },
    [user]
  );

  const markProductViewed = useCallback((productId: string) => {
    setRecentProductIds((prev) => [productId, ...prev.filter((id) => id !== productId)].slice(0, 8));
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError('');
    try {
      const res = await signInWithPopup(auth, googleProvider);
      if (res.user && res.user.emailVerified) {
        try {
          await setDoc(
            doc(db, 'users', res.user.uid),
            {
              uid: res.user.uid,
              displayName: res.user.displayName || 'Customer',
              photoURL: res.user.photoURL || '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } catch {
          // user profile might already exist with immutable createdAt; handled cleanly
        }
      }
      return res.user;
    } catch (err) {
      const code = typeof err === 'object' && err && 'code' in err ? String((err as { code?: string }).code) : '';
      if (code === 'auth/unauthorized-domain') {
        const msg = `ডোমেইন (${window.location.hostname}) Firebase-এ অনুমোদিত নয়। Firebase Console -> Authentication -> Settings -> Authorized Domains-এ "${window.location.hostname}" যোগ করুন।`;
        setAuthError(msg);
        throw new Error(msg);
      }
      if (code === 'auth/popup-blocked' || code === 'auth/cancelled-popup-request') {
        const msg = 'ব্রাউজারে Google পপ-আপ ব্লক হয়েছে। নিচের Redirect বাটন ব্যবহার করে লগইন করুন।';
        setAuthError(msg);
        throw new Error(msg);
      }
      throw err;
    }
  }, []);

  const signInWithGoogleRedirect = useCallback(async () => {
    setAuthError('');
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      const code = typeof err === 'object' && err && 'code' in err ? String((err as { code?: string }).code) : '';
      if (code === 'auth/unauthorized-domain') {
        const msg = `ডোমেইন (${window.location.hostname}) Firebase-এ অনুমোদিত নয়। Firebase Console -> Authentication -> Settings -> Authorized Domains-এ "${window.location.hostname}" যোগ করুন।`;
        setAuthError(msg);
        throw new Error(msg);
      }
      throw err;
    }
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const productsInitialized = dbProducts.length > 0 || Boolean(dbSettings?.productsInitialized);
  const categoriesInitialized = dbCategories.length > 0 || Boolean(dbSettings?.categoriesInitialized);
  const bannersInitialized = dbBanners.length > 0 || Boolean(dbSettings?.bannersInitialized);

  const settings = useMemo<WebsiteSettings>(() => {
    if (!dbSettings) return SEED_SETTINGS;
    const baseMethods = SEED_SETTINGS.paymentMethods!;
    const dbMethods = dbSettings.paymentMethods;
    const resolveMethod = (method: 'cod' | 'bkash' | 'nagad' | 'rocket') => {
      const base = baseMethods[method];
      const live = dbMethods?.[method];
      const staleInstruction = Boolean(
        live?.instructions?.includes('when merchant credentials are active') ||
          live?.instructions?.includes('automatic AI confirmation')
      );
      if (!live) return omitUndefinedDeep(base);
      const resolvedAccountType = live.accountType || base.accountType;
      return omitUndefinedDeep({
        ...base,
        ...live,
        accountNumber: live.accountNumber?.trim() || base.accountNumber || '',
        ...(resolvedAccountType ? { accountType: resolvedAccountType } : {}),
        instructions: staleInstruction || !live.instructions ? base.instructions : live.instructions,
        enabled:
          method === 'rocket' && !live.accountNumber?.trim() && staleInstruction
            ? false
            : live.enabled ?? base.enabled,
      });
    };
    return {
      ...SEED_SETTINGS,
      ...dbSettings,
      paymentMethods: {
        cod: resolveMethod('cod'),
        bkash: resolveMethod('bkash'),
        nagad: resolveMethod('nagad'),
        rocket: resolveMethod('rocket'),
      },
    };
  }, [dbSettings]);

  const buildSettingsWritePayload = useCallback(
    (overrides: {
      productsInitialized?: boolean;
      categoriesInitialized?: boolean;
      bannersInitialized?: boolean;
    }): Record<string, unknown> =>
      omitUndefinedDeep({
        brandName: settings.brandName || SEED_SETTINGS.brandName,
        tagline: settings.tagline || SEED_SETTINGS.tagline,
        announcementText: settings.announcementText || '',
        announcementActive: Boolean(settings.announcementActive),
        logoLightUrl: settings.logoLightUrl || '',
        logoDarkUrl: settings.logoDarkUrl || '',
        whatsappNumber: settings.whatsappNumber || SEED_SETTINGS.whatsappNumber,
        telegramUsername: settings.telegramUsername || SEED_SETTINGS.telegramUsername,
        telegramUrl: settings.telegramUrl || SEED_SETTINGS.telegramUrl,
        supportEmail: settings.supportEmail || SEED_SETTINGS.supportEmail,
        paymentMethods: settings.paymentMethods || SEED_SETTINGS.paymentMethods,
        flashSaleActive: Boolean(settings.flashSaleActive),
        flashSaleTitle: settings.flashSaleTitle || '',
        flashSaleEndsAt: settings.flashSaleEndsAt || '',
        productsInitialized: overrides.productsInitialized ?? productsInitialized,
        categoriesInitialized: overrides.categoriesInitialized ?? categoriesInitialized,
        bannersInitialized: overrides.bannersInitialized ?? bannersInitialized,
        updatedAt: serverTimestamp(),
      }),
    [settings, productsInitialized, categoriesInitialized, bannersInitialized]
  );

  const stageStarterCategories = (batch: ReturnType<typeof writeBatch>, excludeCatId?: string) => {
    for (const cat of SEED_CATEGORIES) {
      if (excludeCatId && cat.id === excludeCatId) continue;
      batch.set(doc(db, 'categories', cat.id), {
        name: cat.name,
        slug: cat.slug,
        parentGroup: cat.parentGroup,
        description: cat.description || '',
        imageUrl: cat.imageUrl || '',
        bannerUrl: cat.bannerUrl || '',
        sortOrder: cat.sortOrder,
        isActive: cat.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const sub of SEED_SUBCATEGORIES) {
      if (excludeCatId && sub.categoryId === excludeCatId) continue;
      batch.set(doc(db, 'subcategories', sub.id), {
        categoryId: sub.categoryId,
        name: sub.name,
        slug: sub.slug,
        sortOrder: sub.sortOrder,
        isActive: sub.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  };

  const toFirestoreProductDoc = (prod: Product) => ({
    title: prod.title,
    slug: prod.slug,
    description: prod.description,
    sku: prod.sku,
    categoryId: prod.categoryId,
    categoryName: prod.categoryName,
    subcategoryId: prod.subcategoryId || '',
    subcategoryName: prod.subcategoryName || '',
    regularPrice: prod.regularPrice,
    discountPrice: prod.discountPrice,
    stock: prod.stock,
    images: prod.images,
    videoUrl: prod.videoUrl || '',
    sizes: prod.sizes,
    colors: prod.colors,
    specifications: prod.specifications || [],
    isAvailable: prod.isAvailable,
    isFeatured: Boolean(prod.isFeatured),
    isNewArrival: Boolean(prod.isNewArrival),
    isBestSeller: Boolean(prod.isBestSeller),
    isTrending: Boolean(prod.isTrending),
    isFlashSale: Boolean(prod.isFlashSale),
    ratingAvg: prod.ratingAvg || 4.8,
    ratingCount: prod.ratingCount || 0,
    soldCount: prod.soldCount || 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // One-click Admin Firestore Seeding so database becomes 100% live source of truth
  const seedFirestoreCatalog = useCallback(async () => {
    if (!user || !isAdmin) return;
    const batch = writeBatch(db);

    stageStarterCategories(batch);

    for (const prod of SEED_PRODUCTS) {
      batch.set(doc(db, 'products', prod.id), toFirestoreProductDoc(prod));
    }

    for (const banner of SEED_BANNERS) {
      batch.set(doc(db, 'banners', banner.id), {
        title: banner.title,
        subtitle: banner.subtitle || '',
        tagline: banner.tagline || '',
        ctaPrimaryText: banner.ctaPrimaryText || 'SHOP NOW',
        ctaPrimaryLink: banner.ctaPrimaryLink || 'shop',
        ctaSecondaryText: banner.ctaSecondaryText || '',
        ctaSecondaryLink: banner.ctaSecondaryLink || '',
        desktopImageUrl: banner.desktopImageUrl,
        mobileImageUrl: banner.mobileImageUrl || banner.desktopImageUrl,
        placement: banner.placement,
        sortOrder: banner.sortOrder,
        isActive: banner.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const zone of SEED_DELIVERY_ZONES) {
      batch.set(doc(db, 'deliveryZones', zone.id), {
        name: zone.name,
        slug: zone.slug,
        charge: zone.charge,
        freeDeliveryThreshold: zone.freeDeliveryThreshold,
        estimatedDays: zone.estimatedDays,
        isActive: zone.isActive,
        updatedAt: serverTimestamp(),
      });
    }

    for (const coupon of SEED_COUPONS) {
      batch.set(doc(db, 'coupons', coupon.id), {
        code: coupon.code,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        minOrderAmount: coupon.minOrderAmount,
        maxDiscountAmount: coupon.maxDiscountAmount || 0,
        expiresAt: coupon.expiresAt,
        isActive: coupon.isActive,
        usageCount: coupon.usageCount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(
      doc(db, 'websiteSettings', 'main'),
      buildSettingsWritePayload({
        productsInitialized: true,
        categoriesInitialized: true,
        bannersInitialized: true,
      })
    );

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'seedCatalogBatch');
    }
  }, [user, isAdmin, buildSettingsWritePayload]);

  // Non-destructive sync: adds missing starter categories, subcategories & BD products without overwriting edits
  const syncStarterCatalog = useCallback(async () => {
    if (!user || !isAdmin) return 0;
    const batch = writeBatch(db);
    let added = 0;

    for (const cat of SEED_CATEGORIES) {
      const snap = await getDoc(doc(db, 'categories', cat.id));
      if (!snap.exists()) {
        batch.set(doc(db, 'categories', cat.id), {
          name: cat.name,
          slug: cat.slug,
          parentGroup: cat.parentGroup,
          description: cat.description || '',
          imageUrl: cat.imageUrl || '',
          bannerUrl: cat.bannerUrl || '',
          sortOrder: cat.sortOrder,
          isActive: cat.isActive,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        added += 1;
      }
    }

    for (const sub of SEED_SUBCATEGORIES) {
      const snap = await getDoc(doc(db, 'subcategories', sub.id));
      if (!snap.exists()) {
        batch.set(doc(db, 'subcategories', sub.id), {
          categoryId: sub.categoryId,
          name: sub.name,
          slug: sub.slug,
          sortOrder: sub.sortOrder,
          isActive: sub.isActive,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        added += 1;
      }
    }

    for (const prod of SEED_PRODUCTS) {
      const snap = await getDoc(doc(db, 'products', prod.id));
      if (!snap.exists()) {
        batch.set(doc(db, 'products', prod.id), toFirestoreProductDoc(prod));
        added += 1;
      }
    }

    for (const banner of SEED_BANNERS) {
      const snap = await getDoc(doc(db, 'banners', banner.id));
      if (!snap.exists()) {
        batch.set(doc(db, 'banners', banner.id), {
          title: banner.title,
          subtitle: banner.subtitle || '',
          tagline: banner.tagline || '',
          ctaPrimaryText: banner.ctaPrimaryText || 'SHOP NOW',
          ctaPrimaryLink: banner.ctaPrimaryLink || 'shop',
          ctaSecondaryText: banner.ctaSecondaryText || '',
          ctaSecondaryLink: banner.ctaSecondaryLink || '',
          desktopImageUrl: banner.desktopImageUrl,
          mobileImageUrl: banner.mobileImageUrl || banner.desktopImageUrl,
          placement: banner.placement,
          sortOrder: banner.sortOrder,
          isActive: banner.isActive,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        added += 1;
      } else if (
        banner.id === 'hero-slide-1' &&
        (snap.data() as { desktopImageUrl?: string }).desktopImageUrl === BRAND_IMAGES.heroCouple
      ) {
        batch.update(doc(db, 'banners', banner.id), {
          desktopImageUrl: banner.desktopImageUrl,
          mobileImageUrl: banner.mobileImageUrl || banner.desktopImageUrl,
          updatedAt: serverTimestamp(),
        });
        added += 1;
      }
    }

    batch.set(
      doc(db, 'websiteSettings', 'main'),
      buildSettingsWritePayload({
        productsInitialized: true,
        categoriesInitialized: true,
        bannersInitialized: true,
      })
    );

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'syncStarterCatalog');
    }
    return added;
  }, [user, isAdmin, buildSettingsWritePayload]);

  const saveProductToCatalog = useCallback(
    async (
      productId: string,
      payload: Omit<Product, 'id' | 'createdAt' | 'updatedAt'> & { createdAt?: unknown },
      isNew: boolean
    ) => {
      if (!user || !isAdmin) throw new Error('Verified owner sign-in required.');
      const batch = writeBatch(db);
      let nextCategoriesInit = categoriesInitialized;

      if (!productsInitialized) {
        if (!categoriesInitialized) {
          stageStarterCategories(batch);
          nextCategoriesInit = true;
        }
        for (const seedProd of SEED_PRODUCTS) {
          if (seedProd.id !== productId) {
            batch.set(doc(db, 'products', seedProd.id), toFirestoreProductDoc(seedProd));
          }
        }
      }

      const cleanPayload: Record<string, unknown> & { updatedAt: FieldValue } = omitUndefinedDeep({
        ...payload,
        createdAt: payload.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'products', productId), cleanPayload);

      batch.set(
        doc(db, 'websiteSettings', 'main'),
        buildSettingsWritePayload({
          productsInitialized: true,
          categoriesInitialized: nextCategoriesInit,
        })
      );

      batch.set(doc(db, 'auditLogs', `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`), {
        actorUid: user.uid,
        actorEmail: user.email || '',
        action: isNew ? 'CREATE_PRODUCT' : 'UPDATE_PRODUCT',
        targetCollection: 'products',
        targetId: productId,
        summary: `${isNew ? 'Created' : 'Updated'} product "${payload.title}" (${payload.sku})`.slice(0, 500),
        createdAt: serverTimestamp(),
      });

      await batch.commit();
    },
    [user, isAdmin, productsInitialized, categoriesInitialized, buildSettingsWritePayload]
  );

  const removeProductFromCatalog = useCallback(
    async (product: Product) => {
      if (!user || !isAdmin) throw new Error('Verified owner sign-in required.');
      const batch = writeBatch(db);
      let nextCategoriesInit = categoriesInitialized;

      if (!productsInitialized) {
        if (!categoriesInitialized) {
          stageStarterCategories(batch);
          nextCategoriesInit = true;
        }
        for (const seedProd of SEED_PRODUCTS) {
          if (seedProd.id !== product.id) {
            batch.set(doc(db, 'products', seedProd.id), toFirestoreProductDoc(seedProd));
          }
        }
      }

      batch.delete(doc(db, 'products', product.id));

      batch.set(
        doc(db, 'websiteSettings', 'main'),
        buildSettingsWritePayload({
          productsInitialized: true,
          categoriesInitialized: nextCategoriesInit,
        })
      );

      batch.set(doc(db, 'auditLogs', `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`), {
        actorUid: user.uid,
        actorEmail: user.email || '',
        action: 'DELETE_PRODUCT',
        targetCollection: 'products',
        targetId: product.id,
        summary: `Deleted "${product.title}"`.slice(0, 500),
        createdAt: serverTimestamp(),
      });

      await batch.commit();
    },
    [user, isAdmin, productsInitialized, categoriesInitialized, buildSettingsWritePayload]
  );

  const removeAllProductsFromCatalog = useCallback(async (): Promise<number> => {
    if (!user || !isAdmin) throw new Error('Verified owner sign-in required.');
    const targetIds = productsInitialized ? dbProducts.map((p) => p.id) : [];

    if (targetIds.length === 0) {
      const batch = writeBatch(db);
      let nextCategoriesInit = categoriesInitialized;
      if (!categoriesInitialized) {
        stageStarterCategories(batch);
        nextCategoriesInit = true;
      }
      batch.set(
        doc(db, 'websiteSettings', 'main'),
        buildSettingsWritePayload({
          productsInitialized: true,
          categoriesInitialized: nextCategoriesInit,
        })
      );
      batch.set(doc(db, 'auditLogs', `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`), {
        actorUid: user.uid,
        actorEmail: user.email || '',
        action: 'CLEAR_ALL_PRODUCTS',
        targetCollection: 'products',
        targetId: 'all',
        summary: 'Cleared starter product catalog'.slice(0, 500),
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      return 0;
    }

    const CHUNK_SIZE = 400;
    for (let i = 0; i < targetIds.length; i += CHUNK_SIZE) {
      const chunk = targetIds.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const id of chunk) {
        batch.delete(doc(db, 'products', id));
      }
      if (i + CHUNK_SIZE >= targetIds.length) {
        let nextCategoriesInit = categoriesInitialized;
        if (!categoriesInitialized) {
          stageStarterCategories(batch);
          nextCategoriesInit = true;
        }
        batch.set(
          doc(db, 'websiteSettings', 'main'),
          buildSettingsWritePayload({
            productsInitialized: true,
            categoriesInitialized: nextCategoriesInit,
          })
        );
        batch.set(doc(db, 'auditLogs', `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`), {
          actorUid: user.uid,
          actorEmail: user.email || '',
          action: 'CLEAR_ALL_PRODUCTS',
          targetCollection: 'products',
          targetId: 'all',
          summary: `Removed all ${targetIds.length} products from catalog`.slice(0, 500),
          createdAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    return targetIds.length;
  }, [user, isAdmin, productsInitialized, categoriesInitialized, dbProducts, buildSettingsWritePayload]);

  const saveCategoryToCatalog = useCallback(
    async (
      categoryId: string,
      payload: Omit<Category, 'id' | 'createdAt' | 'updatedAt'> & { createdAt?: unknown },
      isNew: boolean
    ) => {
      if (!user || !isAdmin) throw new Error('Verified owner sign-in required.');
      const batch = writeBatch(db);

      if (!categoriesInitialized) {
        stageStarterCategories(batch, categoryId);
      }

      batch.set(
        doc(db, 'categories', categoryId),
        omitUndefinedDeep({
          ...payload,
          createdAt: payload.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      batch.set(
        doc(db, 'websiteSettings', 'main'),
        buildSettingsWritePayload({ categoriesInitialized: true })
      );

      batch.set(doc(db, 'auditLogs', `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`), {
        actorUid: user.uid,
        actorEmail: user.email || '',
        action: isNew ? 'CREATE_CATEGORY' : 'SAVE_CATEGORY',
        targetCollection: 'categories',
        targetId: categoryId,
        summary: `Saved category "${payload.name}"`.slice(0, 500),
        createdAt: serverTimestamp(),
      });

      await batch.commit();
    },
    [user, isAdmin, categoriesInitialized, buildSettingsWritePayload]
  );

  const removeCategoryFromCatalog = useCallback(
    async (cat: Category) => {
      if (!user || !isAdmin) throw new Error('Verified owner sign-in required.');
      const batch = writeBatch(db);

      if (!categoriesInitialized) {
        stageStarterCategories(batch, cat.id);
      } else {
        for (const sub of dbSubcategories) {
          if (sub.categoryId === cat.id) {
            batch.delete(doc(db, 'subcategories', sub.id));
          }
        }
      }

      batch.delete(doc(db, 'categories', cat.id));

      batch.set(
        doc(db, 'websiteSettings', 'main'),
        buildSettingsWritePayload({ categoriesInitialized: true })
      );

      batch.set(doc(db, 'auditLogs', `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`), {
        actorUid: user.uid,
        actorEmail: user.email || '',
        action: 'DELETE_CATEGORY',
        targetCollection: 'categories',
        targetId: cat.id,
        summary: `Deleted category "${cat.name}"`.slice(0, 500),
        createdAt: serverTimestamp(),
      });

      await batch.commit();
    },
    [user, isAdmin, categoriesInitialized, dbSubcategories, buildSettingsWritePayload]
  );

  const saveBannerToCatalog = useCallback(
    async (
      bannerId: string,
      payload: Omit<BannerSlide, 'id' | 'createdAt' | 'updatedAt'> & { createdAt?: unknown },
      isNew: boolean
    ) => {
      if (!user || !isAdmin) throw new Error('Verified owner sign-in required.');
      const batch = writeBatch(db);

      if (!bannersInitialized) {
        for (const slide of SEED_BANNERS) {
          if (slide.id === bannerId) continue;
          batch.set(doc(db, 'banners', slide.id), {
            title: slide.title,
            subtitle: slide.subtitle || '',
            tagline: slide.tagline || '',
            ctaPrimaryText: slide.ctaPrimaryText || 'SHOP NOW',
            ctaPrimaryLink: slide.ctaPrimaryLink || 'shop',
            ctaSecondaryText: slide.ctaSecondaryText || '',
            ctaSecondaryLink: slide.ctaSecondaryLink || '',
            desktopImageUrl: slide.desktopImageUrl,
            mobileImageUrl: slide.mobileImageUrl || slide.desktopImageUrl,
            placement: slide.placement,
            sortOrder: slide.sortOrder,
            isActive: slide.isActive,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      batch.set(
        doc(db, 'banners', bannerId),
        omitUndefinedDeep({
          ...payload,
          createdAt: payload.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      batch.set(
        doc(db, 'websiteSettings', 'main'),
        buildSettingsWritePayload({ bannersInitialized: true })
      );

      batch.set(doc(db, 'auditLogs', `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`), {
        actorUid: user.uid,
        actorEmail: user.email || '',
        action: isNew ? 'CREATE_BANNER' : 'SAVE_BANNER',
        targetCollection: 'banners',
        targetId: bannerId,
        summary: `Saved hero slide "${payload.title}"`.slice(0, 500),
        createdAt: serverTimestamp(),
      });

      await batch.commit();
    },
    [user, isAdmin, bannersInitialized, buildSettingsWritePayload]
  );

  const removeBannerFromCatalog = useCallback(
    async (slide: BannerSlide) => {
      if (!user || !isAdmin) throw new Error('Verified owner sign-in required.');
      const batch = writeBatch(db);

      if (!bannersInitialized) {
        for (const seedSlide of SEED_BANNERS) {
          if (seedSlide.id === slide.id) continue;
          batch.set(doc(db, 'banners', seedSlide.id), {
            title: seedSlide.title,
            subtitle: seedSlide.subtitle || '',
            tagline: seedSlide.tagline || '',
            ctaPrimaryText: seedSlide.ctaPrimaryText || 'SHOP NOW',
            ctaPrimaryLink: seedSlide.ctaPrimaryLink || 'shop',
            ctaSecondaryText: seedSlide.ctaSecondaryText || '',
            ctaSecondaryLink: seedSlide.ctaSecondaryLink || '',
            desktopImageUrl: seedSlide.desktopImageUrl,
            mobileImageUrl: seedSlide.mobileImageUrl || seedSlide.desktopImageUrl,
            placement: seedSlide.placement,
            sortOrder: seedSlide.sortOrder,
            isActive: seedSlide.isActive,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      batch.delete(doc(db, 'banners', slide.id));

      batch.set(
        doc(db, 'websiteSettings', 'main'),
        buildSettingsWritePayload({ bannersInitialized: true })
      );

      batch.set(doc(db, 'auditLogs', `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`), {
        actorUid: user.uid,
        actorEmail: user.email || '',
        action: 'DELETE_BANNER',
        targetCollection: 'banners',
        targetId: slide.id,
        summary: `Deleted hero slide "${slide.title}"`.slice(0, 500),
        createdAt: serverTimestamp(),
      });

      await batch.commit();
    },
    [user, isAdmin, bannersInitialized, buildSettingsWritePayload]
  );

  const firestoreSeeded = productsInitialized && categoriesInitialized;
  const categories = categoriesInitialized ? dbCategories : SEED_CATEGORIES;
  const subcategories = categoriesInitialized ? dbSubcategories : SEED_SUBCATEGORIES;
  const products = productsInitialized ? dbProducts : SEED_PRODUCTS;
  const banners = useMemo(() => {
    if (!bannersInitialized) return SEED_BANNERS;
    return dbBanners.map((b) =>
      b.id === 'hero-slide-1' && b.desktopImageUrl === BRAND_IMAGES.heroCouple
        ? {
            ...b,
            desktopImageUrl: BRAND_IMAGES.heroEditorialDesktop,
            mobileImageUrl: BRAND_IMAGES.heroEditorialMobile,
          }
        : b
    );
  }, [bannersInitialized, dbBanners]);
  const deliveryZones = dbZones.length > 0 ? dbZones : SEED_DELIVERY_ZONES;

  const cartSubtotal = useMemo(
    () => cart.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0),
    [cart]
  );
  const cartCount = useMemo(() => cart.reduce((acc, item) => acc + item.quantity, 0), [cart]);

  const value: StoreContextValue = {
    user,
    authReady,
    isAdmin,
    signInWithGoogle,
    signInWithGoogleRedirect,
    authError,
    logout,
    route,
    navigate,
    categories,
    subcategories,
    products,
    banners,
    deliveryZones,
    settings,
    dataLoading,
    firestoreSeeded,
    seedFirestoreCatalog,
    syncStarterCatalog,
    saveProductToCatalog,
    removeProductFromCatalog,
    removeAllProductsFromCatalog,
    saveCategoryToCatalog,
    removeCategoryFromCatalog,
    saveBannerToCatalog,
    removeBannerFromCatalog,
    isBannedUser,
    banReason,
    cart,
    cartOpen,
    setCartOpen,
    addToCart,
    updateCartQty,
    removeFromCart,
    clearCart,
    cartSubtotal,
    cartCount,
    wishlistIds,
    toggleWishlist,
    recentProductIds,
    markProductViewed,
    customerOrders,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
};

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
