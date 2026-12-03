import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const IS_VERCEL = Boolean(process.env.VERCEL);

function readFirebaseProjectId(): string {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(ROOT_DIR, 'firebase-applet-config.json'),
    path.resolve(__dirname, 'firebase-applet-config.json'),
  ];
  for (const configPath of candidates) {
    try {
      if (fs.existsSync(configPath)) {
        const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        if (raw && typeof raw.projectId === 'string' && raw.projectId.trim()) {
          return raw.projectId.trim();
        }
      }
    } catch (err) {
      console.error('Failed to read firebase-applet-config.json:', err);
    }
  }
  return process.env.FIREBASE_PROJECT_ID?.trim() || '';
}

const firebaseProjectId = readFirebaseProjectId();
if (firebaseProjectId && firebaseProjectId !== 'remixed-project-id') {
  if (getApps().length === 0) {
    initializeApp({ projectId: firebaseProjectId });
  } else {
    getApp();
  }
}

const UPLOADS_DIR = path.resolve(ROOT_DIR, 'public', 'uploads');

const ADMIN_ALLOWLIST = new Set([
  'joykhanjoy22369@gmail.com',
  'asjoy22369@gmail.com',
]);

interface IdempotencyRecord {
  orderNumber: string;
  trackingLookupId: string;
  totalAmount: number;
  createdAt: number;
}
const idempotencyStore = new Map<string, IdempotencyRecord>();

function normalizeBdPhone(raw: string): string {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (digits.startsWith('8801') && digits.length === 13) {
    return digits.slice(2);
  }
  if (digits.startsWith('01') && digits.length === 11) {
    return digits;
  }
  return digits;
}

function isValidBdPhone(raw: string): boolean {
  const norm = normalizeBdPhone(raw);
  return /^01[3-9]\d{8}$/.test(norm);
}

async function verifyFirebaseBearer(req: Request): Promise<DecodedIdToken | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || getApps().length === 0) return null;
  try {
    const decoded = await getAuth().verifyIdToken(idToken);
    return decoded;
  } catch (err) {
    console.error('Firebase ID token verification failed:', err instanceof Error ? err.message : err);
    return null;
  }
}

function getPaymentGatewayStatus() {
  const smtpConfigured = Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
  return {
    cod: { configured: true, manualActive: true, label: 'Cash on Delivery (Bangladesh)' },
    bkash: {
      configured: false,
      manualActive: true,
      defaultNumber: '01334643732',
      status: 'manual_active',
      label: 'bKash (Personal Send Money)',
    },
    nagad: {
      configured: false,
      manualActive: true,
      defaultNumber: '01334643732',
      status: 'manual_active',
      label: 'Nagad (Personal Send Money)',
    },
    rocket: {
      configured: false,
      manualActive: false,
      defaultNumber: '',
      status: 'optional',
      label: 'Rocket (Personal Send Money)',
    },
    smtp: {
      configured: smtpConfigured,
      status: smtpConfigured ? 'ready' : 'pending_configuration',
      recipient: 'asjoy22369@gmail.com',
    },
  };
}

export function createApiApp(): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '50mb' }));

  if (!IS_VERCEL) {
    try {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      app.use('/uploads', express.static(UPLOADS_DIR));
    } catch {
      // non-fatal
    }
  }

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      brand: 'JOY & BITHI',
      runtime: IS_VERCEL ? 'vercel-serverless' : 'node-express',
      firebaseConfigured: Boolean(firebaseProjectId && firebaseProjectId !== 'remixed-project-id'),
      timestamp: new Date().toISOString(),
    });
  });

  // Authenticated Admin Media Upload fallback (Verified Owner Google Sign-In)
  app.post('/api/admin/upload', async (req: Request, res: Response) => {
    const decoded = await verifyFirebaseBearer(req);
    if (!decoded || !decoded.email || !decoded.email_verified) {
      return res.status(401).json({ error: 'Verified Firebase sign-in required.' });
    }
    if (!ADMIN_ALLOWLIST.has(decoded.email.toLowerCase())) {
      return res.status(403).json({ error: 'Not authorized.' });
    }
    if (IS_VERCEL) {
      return res.status(503).json({
        error: 'Local disk upload fallback is unavailable on Vercel serverless. Please ensure Firebase Storage is enabled or paste an image URL.',
      });
    }

    const folderRaw = typeof req.body?.folder === 'string' ? req.body.folder : 'products';
    const folder = ['products', 'videos', 'categories', 'banners', 'branding'].includes(folderRaw)
      ? folderRaw
      : 'products';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType.toLowerCase() : '';
    const base64Data = typeof req.body?.base64Data === 'string' ? req.body.base64Data : '';

    const extByMime: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/jpg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'image/gif': 'gif',
      'video/mp4': 'mp4',
      'video/webm': 'webm',
      'video/quicktime': 'mov',
    };
    const ext = extByMime[mimeType];
    if (!ext || !base64Data) {
      return res.status(400).json({ error: 'Unsupported media file format.' });
    }

    const buf = Buffer.from(base64Data, 'base64');
    if (buf.length === 0 || buf.length > 35 * 1024 * 1024) {
      return res.status(400).json({ error: 'File size exceeds allowed 35 MB limit.' });
    }

    const targetDir = path.join(UPLOADS_DIR, folder);
    fs.mkdirSync(targetDir, { recursive: true });
    const fileName = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
    fs.writeFileSync(path.join(targetDir, fileName), buf);

    return res.json({ url: `/uploads/${folder}/${fileName}` });
  });

  // ---------------------------------------------------------------------------
  // Server-Side Checkout Calculation & Idempotency Guard
  // ---------------------------------------------------------------------------
  app.post('/api/checkout/prepare', (req: Request, res: Response) => {
    const body = req.body || {};
    const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
    const mobile = typeof body.mobile === 'string' ? body.mobile.trim() : '';
    const items = Array.isArray(body.items) ? body.items : [];
    const zoneCharge = typeof body.deliveryZoneCharge === 'number' && body.deliveryZoneCharge >= 0 ? body.deliveryZoneCharge : 70;
    const freeThreshold = typeof body.freeDeliveryThreshold === 'number' && body.freeDeliveryThreshold >= 0 ? body.freeDeliveryThreshold : 5000;
    const coupon = body.coupon && typeof body.coupon === 'object' ? body.coupon : null;

    if (idempotencyKey.length < 8 || idempotencyKey.length > 128) {
      return res.status(400).json({ error: 'Valid idempotency key is required.' });
    }

    const existing = idempotencyStore.get(idempotencyKey);
    if (existing) {
      return res.json({
        duplicate: true,
        orderNumber: existing.orderNumber,
        trackingLookupId: existing.trackingLookupId,
        totalAmount: existing.totalAmount,
      });
    }

    if (!isValidBdPhone(mobile)) {
      return res.status(400).json({ error: 'Please enter a valid 11-digit Bangladesh mobile number (e.g. 017XXXXXXXX).' });
    }

    if (items.length === 0 || items.length > 50) {
      return res.status(400).json({ error: 'Cart must contain between 1 and 50 line items.' });
    }

    let subtotal = 0;
    for (const item of items) {
      const price = Number(item?.unitPrice);
      const qty = Number(item?.quantity);
      if (!Number.isFinite(price) || price < 0 || !Number.isInteger(qty) || qty < 1 || qty > 50) {
        return res.status(400).json({ error: 'Invalid cart item quantity or price.' });
      }
      subtotal += price * qty;
    }

    let discountAmount = 0;
    if (coupon && coupon.isActive === true) {
      const minOrder = Number(coupon.minOrderAmount || 0);
      const val = Number(coupon.discountValue || 0);
      const maxDisc = Number(coupon.maxDiscountAmount || 0);
      const expiresAt = typeof coupon.expiresAt === 'string' ? Date.parse(coupon.expiresAt) : NaN;
      const notExpired = Number.isNaN(expiresAt) || expiresAt >= Date.now();
      if (notExpired && subtotal >= minOrder && val > 0) {
        if (coupon.discountType === 'percent') {
          discountAmount = Math.round((subtotal * Math.min(val, 90)) / 100);
          if (maxDisc > 0) discountAmount = Math.min(discountAmount, maxDisc);
        } else {
          discountAmount = Math.min(subtotal, Math.round(val));
        }
      }
    }

    const discountedSubtotal = Math.max(0, subtotal - discountAmount);
    const deliveryCharge = freeThreshold > 0 && discountedSubtotal >= freeThreshold ? 0 : zoneCharge;
    const totalAmount = discountedSubtotal + deliveryCharge;

    const now = new Date();
    const datePart = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
    const randPart = crypto.randomBytes(3).toString('hex').toUpperCase();
    const orderNumber = `JB-${datePart}-${randPart}`;
    const normalizedPhone = normalizeBdPhone(mobile);
    const trackingLookupId = crypto.createHash('sha256').update(`${orderNumber}:${normalizedPhone}`).digest('hex');

    idempotencyStore.set(idempotencyKey, {
      orderNumber,
      trackingLookupId,
      totalAmount,
      createdAt: Date.now(),
    });

    return res.json({
      duplicate: false,
      orderNumber,
      trackingLookupId,
      subtotal,
      discountAmount,
      deliveryCharge,
      totalAmount,
      normalizedPhone,
    });
  });

  app.post('/api/tracking/hash', (req: Request, res: Response) => {
    const orderNumber = typeof req.body?.orderNumber === 'string' ? req.body.orderNumber.trim().toUpperCase() : '';
    const mobile = typeof req.body?.mobile === 'string' ? normalizeBdPhone(req.body.mobile) : '';
    if (!/^JB-[A-Z0-9\-]+$/.test(orderNumber) || !isValidBdPhone(mobile)) {
      return res.status(400).json({ error: 'Enter a valid order number (e.g. JB-202612-XXXXXX) and Bangladesh mobile number.' });
    }
    const trackingLookupId = crypto.createHash('sha256').update(`${orderNumber}:${mobile}`).digest('hex');
    return res.json({ trackingLookupId, orderNumber });
  });

  app.get('/api/payments/status', (_req: Request, res: Response) => {
    return res.json(getPaymentGatewayStatus());
  });

  app.get('/api/notifications/status', (_req: Request, res: Response) => {
    const gw = getPaymentGatewayStatus();
    return res.json(gw.smtp);
  });

  app.post('/api/notifications/order-event', (req: Request, res: Response) => {
    const gw = getPaymentGatewayStatus();
    const eventType = typeof req.body?.eventType === 'string' ? req.body.eventType : 'order_event';
    const orderNumber = typeof req.body?.orderNumber === 'string' ? req.body.orderNumber : '';
    if (!gw.smtp.configured) {
      return res.json({
        sent: false,
        status: 'pending_configuration',
        recipient: 'asjoy22369@gmail.com',
        eventType,
        orderNumber,
        message: 'SMTP email transport is not configured yet.',
      });
    }
    return res.json({
      sent: false,
      status: 'smtp_ready_hook',
      recipient: 'asjoy22369@gmail.com',
      eventType,
      orderNumber,
    });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API error:', err);
    if (res.headersSent) return;
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Internal server error',
    });
  });

  return app;
}
