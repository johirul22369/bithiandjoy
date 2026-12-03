export type ParentCategoryGroup = string;

export type PaymentMethod = 'cod' | 'bkash' | 'nagad' | 'rocket';

export type PaymentStatus =
  | 'Unpaid (COD)'
  | 'Pending Verification'
  | 'Paid'
  | 'Failed'
  | 'Refund Pending'
  | 'Refunded';

export type OrderStatus =
  | 'Order Placed'
  | 'Order Confirmed'
  | 'Processing'
  | 'Shipped'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled'
  | 'Returned'
  | 'Refund Pending'
  | 'Refunded';

export interface Category {
  id: string;
  name: string;
  slug: string;
  parentGroup: ParentCategoryGroup;
  description?: string;
  imageUrl?: string;
  bannerUrl?: string;
  sortOrder: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Subcategory {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  sortOrder: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductVariant {
  id: string;
  size: string;
  color: string;
  stock: number;
  skuSuffix?: string;
  priceOverride?: number;
}

export interface ProductSpecification {
  label: string;
  value: string;
}

export interface Product {
  id: string;
  title: string;
  slug: string;
  description: string;
  sku: string;
  categoryId: string;
  categoryName: string;
  subcategoryId?: string;
  subcategoryName?: string;
  regularPrice: number;
  discountPrice: number;
  stock: number;
  images: string[];
  videoUrl?: string;
  sizes: string[];
  colors: string[];
  variants?: ProductVariant[];
  specifications?: ProductSpecification[];
  isAvailable: boolean;
  isFeatured?: boolean;
  isNewArrival?: boolean;
  isBestSeller?: boolean;
  isTrending?: boolean;
  isFlashSale?: boolean;
  flashSaleEndsAt?: string;
  ratingAvg?: number;
  ratingCount?: number;
  soldCount?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BannerSlide {
  id: string;
  title: string;
  subtitle?: string;
  tagline?: string;
  ctaPrimaryText?: string;
  ctaPrimaryLink?: string;
  ctaSecondaryText?: string;
  ctaSecondaryLink?: string;
  desktopImageUrl: string;
  mobileImageUrl?: string;
  placement: 'hero' | 'promo';
  sortOrder: number;
  isActive: boolean;
  startsAt?: string;
  endsAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DeliveryZone {
  id: string;
  name: string;
  slug: string;
  charge: number;
  freeDeliveryThreshold: number;
  estimatedDays: string;
  isActive: boolean;
  updatedAt?: unknown;
}

export type WalletAccountType = 'Personal (Send Money)' | 'Merchant (Make Payment)' | 'Agent (Cash Out)';

export interface PaymentMethodToggle {
  enabled: boolean;
  label: string;
  accountNumber?: string;
  accountType?: WalletAccountType;
  instructions?: string;
}

export interface WebsiteSettings {
  id: string;
  brandName: string;
  tagline: string;
  announcementText?: string;
  announcementActive?: boolean;
  logoLightUrl?: string;
  logoDarkUrl?: string;
  whatsappNumber: string;
  telegramUsername: string;
  telegramUrl: string;
  supportEmail: string;
  paymentMethods?: Record<PaymentMethod, PaymentMethodToggle>;
  flashSaleActive?: boolean;
  flashSaleTitle?: string;
  flashSaleEndsAt?: string;
  productsInitialized?: boolean;
  categoriesInitialized?: boolean;
  bannersInitialized?: boolean;
  updatedAt?: unknown;
}

export interface CartItem {
  productId: string;
  title: string;
  sku: string;
  image: string;
  size: string;
  color: string;
  unitPrice: number;
  regularPrice: number;
  quantity: number;
  maxStock: number;
}

export interface OrderStatusEvent {
  status: OrderStatus;
  note: string;
  timestamp: string;
  actor?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  idempotencyKey: string;
  userId: string;
  customerName: string;
  mobile: string;
  email?: string;
  district: string;
  upazila: string;
  address: string;
  notes?: string;
  items: CartItem[];
  subtotal: number;
  discountAmount: number;
  couponCode?: string;
  deliveryCharge: number;
  deliveryZoneId: string;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentVerified: boolean;
  gatewayTransactionId?: string;
  senderMobile?: string;
  aiVerificationStatus?: 'verified' | 'manual_review' | 'not_applicable';
  aiVerificationSummary?: string;
  status: OrderStatus;
  statusHistory: OrderStatusEvent[];
  courierTrackingCode?: string;
  trackingLookupId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderTrackingSnapshot {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  statusHistory: OrderStatusEvent[];
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  district: string;
  totalAmount: number;
  deliveryCharge: number;
  courierTrackingCode?: string;
  itemCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Coupon {
  id: string;
  code: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  minOrderAmount: number;
  maxDiscountAmount?: number;
  expiresAt: string;
  isActive: boolean;
  usageCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductReview {
  id: string;
  productId: string;
  orderId: string;
  userId: string;
  authorName: string;
  rating: number;
  title: string;
  comment: string;
  isVerifiedPurchase: boolean;
  createdAt?: unknown;
}

export interface SavedAddress {
  id: string;
  label: string;
  recipientName: string;
  mobile: string;
  district: string;
  upazila: string;
  address: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  createdAt?: unknown;
}

export interface CustomerRecord {
  uid: string;
  displayName: string;
  photoURL?: string;
  defaultDistrict?: string;
  isBanned?: boolean;
  banReason?: string;
  email?: string;
  phone?: string;
  savedAddresses?: SavedAddress[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BannedUserRecord {
  id: string;
  targetType: 'uid' | 'phone' | 'email';
  targetValue: string;
  reason?: string;
  bannedBy: string;
  createdAt?: unknown;
}
