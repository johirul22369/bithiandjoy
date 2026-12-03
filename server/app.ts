import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { GoogleGenAI, Type } from '@google/genai';
import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const IS_VERCEL = Boolean(process.env.VERCEL);

const genAiClient = process.env.GEMINI_API_KEY?.trim()
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY.trim(),
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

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

const DATA_DIR = path.resolve(ROOT_DIR, '.data');
const ADMIN_AUTH_FILE = path.join(DATA_DIR, 'admin-auth.json');
const SESSION_KEY_FILE = path.join(DATA_DIR, 'session-secret.key');
const UPLOADS_DIR = path.resolve(ROOT_DIR, 'public', 'uploads');

function loadOrCreateSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret) return envSecret;

  if (!IS_VERCEL) {
    try {
      if (fs.existsSync(SESSION_KEY_FILE)) {
        const saved = fs.readFileSync(SESSION_KEY_FILE, 'utf8').trim();
        if (saved.length >= 32) return saved;
      }
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const created = crypto.randomBytes(32).toString('hex');
      fs.writeFileSync(SESSION_KEY_FILE, created, { mode: 0o600 });
      return created;
    } catch {
      // fall through to in-memory key
    }
  }

  return crypto.randomBytes(32).toString('hex');
}

const SESSION_SECRET = loadOrCreateSessionSecret();

const ADMIN_ALLOWLIST = new Set([
  'joykhanjoy22369@gmail.com',
  'asjoy22369@gmail.com',
]);

interface ClaimedAdminCredentials {
  passcodeSalt: string;
  passcodeHash: string;
  totpSecretBase32: string;
  recoveryCodeHashes: string[];
  claimedByEmail: string;
  claimedAt: number;
}

function loadClaimedAdmin(): ClaimedAdminCredentials | null {
  if (IS_VERCEL) return null;
  try {
    if (!fs.existsSync(ADMIN_AUTH_FILE)) return null;
    const raw = JSON.parse(fs.readFileSync(ADMIN_AUTH_FILE, 'utf8')) as ClaimedAdminCredentials;
    if (raw && raw.passcodeSalt && raw.passcodeHash && raw.totpSecretBase32) {
      return raw;
    }
  } catch {
    // ignore corrupt cache
  }
  return null;
}

function saveClaimedAdmin(creds: ClaimedAdminCredentials): void {
  if (IS_VERCEL) return;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(creds, null, 2), { mode: 0o600 });
  } catch (err) {
    console.error('Failed to persist claimed admin credentials:', err);
  }
}

let claimedAdmin: ClaimedAdminCredentials | null = loadClaimedAdmin();

interface RateLimitEntry {
  count: number;
  resetAt: number;
}
const loginAttempts = new Map<string, RateLimitEntry>();
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 8;

interface IdempotencyRecord {
  orderNumber: string;
  trackingLookupId: string;
  totalAmount: number;
  createdAt: number;
}
const idempotencyStore = new Map<string, IdempotencyRecord>();
const verifiedTrxRegistry = new Map<string, { orderNumber: string; provider: string; verifiedAt: number }>();

function parseTotpSecretSafe(rawValue?: string): OTPAuth.Secret | null {
  const raw = rawValue?.trim();
  if (!raw) return null;
  let candidate = raw;
  if (/^otpauth:\/\//i.test(candidate)) {
    try {
      const parsed = new URL(candidate);
      const paramSecret = parsed.searchParams.get('secret');
      if (paramSecret) {
        candidate = paramSecret;
      }
    } catch {
      return null;
    }
  }
  const normalized = candidate.replace(/[\s\-_]+/g, '').replace(/=+$/g, '').toUpperCase();
  if (!normalized || !/^[A-Z2-7]+$/.test(normalized)) {
    return null;
  }
  try {
    return OTPAuth.Secret.fromBase32(normalized);
  } catch {
    return null;
  }
}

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

function hashPasscode(passcode: string, salt: string): string {
  return crypto.scryptSync(passcode, salt, 64).toString('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function safeEqualText(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function signAdminSessionToken(payload: { uid: string; email: string; exp: number }): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyAdminSessionToken(token: string): { uid: string; email: string; exp: number } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    if (!safeEqualText(sig, expectedSig)) return null;
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!decoded || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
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

function checkRateLimit(key: string): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt < now) {
    loginAttempts.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, retryAfterSeconds: 0 };
  }
  if (entry.count >= RATE_LIMIT_MAX_ATTEMPTS) {
    return { allowed: false, retryAfterSeconds: Math.ceil((entry.resetAt - now) / 1000) };
  }
  entry.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

function resetRateLimit(key: string): void {
  loginAttempts.delete(key);
}

function getPaymentGatewayStatus() {
  const bkashConfigured = Boolean(
    process.env.BKASH_APP_KEY?.trim() &&
      process.env.BKASH_APP_SECRET?.trim() &&
      process.env.BKASH_USERNAME?.trim() &&
      process.env.BKASH_PASSWORD?.trim()
  );
  const nagadConfigured = Boolean(
    process.env.NAGAD_MERCHANT_ID?.trim() && process.env.NAGAD_PRIVATE_KEY?.trim()
  );
  const rocketConfigured = Boolean(
    process.env.ROCKET_MERCHANT_ID?.trim() && process.env.ROCKET_SECRET_KEY?.trim()
  );
  const smtpConfigured = Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
  return {
    cod: { configured: true, manualActive: true, label: 'Cash on Delivery (Bangladesh)' },
    bkash: {
      configured: bkashConfigured,
      manualActive: true,
      defaultNumber: '01334643732',
      status: bkashConfigured ? 'ready' : 'manual_ai_active',
      label: 'bKash Payment & AI TrxID Verification',
    },
    nagad: {
      configured: nagadConfigured,
      manualActive: true,
      defaultNumber: '01334643732',
      status: nagadConfigured ? 'ready' : 'manual_ai_active',
      label: 'Nagad Payment & AI TrxID Verification',
    },
    rocket: {
      configured: rocketConfigured,
      manualActive: false,
      defaultNumber: '',
      status: rocketConfigured ? 'ready' : 'pending_configuration',
      label: 'Rocket Merchant Checkout',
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

  // ---------------------------------------------------------------------------
  // Admin Authentication & Two-Factor Authentication (TOTP + Passcode)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/auth/status', async (req: Request, res: Response) => {
    const decoded = await verifyFirebaseBearer(req);
    if (!decoded || !decoded.email || !decoded.email_verified) {
      return res.status(401).json({ error: 'Verified Firebase sign-in required.' });
    }
    const email = decoded.email.toLowerCase();
    const isAllowed = ADMIN_ALLOWLIST.has(email);
    const envPasscode = Boolean(process.env.ADMIN_PASSCODE?.trim());
    const rawEnvTotp = process.env.ADMIN_TOTP_SECRET?.trim() || '';
    const parsedEnvTotp = parseTotpSecretSafe(rawEnvTotp);
    const hasClaimed = Boolean(claimedAdmin);
    const hasClaimedTotp = Boolean(claimedAdmin?.totpSecretBase32);

    return res.json({
      authorizedEmail: isAllowed,
      email,
      isEnvConfigured: envPasscode,
      isEnvPasscodeConfigured: envPasscode,
      isEnvTotpConfigured: Boolean(rawEnvTotp),
      isEnvTotpValid: Boolean(parsedEnvTotp),
      hasTotpConfigured: Boolean(parsedEnvTotp) || hasClaimedTotp,
      needsFirstRunSetup: !envPasscode && !hasClaimed && !IS_VERCEL,
      needsEnvSetup: IS_VERCEL && (!envPasscode || !parsedEnvTotp),
      hasPasscodeSetup: envPasscode || hasClaimed,
      runningOnVercel: IS_VERCEL,
      isSessionSecretConfigured: Boolean(process.env.SESSION_SECRET?.trim()),
    });
  });

  // Generate a valid Base32 TOTP secret & QR code for Vercel environment configuration
  app.post('/api/admin/auth/generate-totp', async (req: Request, res: Response) => {
    const decoded = await verifyFirebaseBearer(req);
    if (!decoded || !decoded.email || !decoded.email_verified) {
      return res.status(401).json({ error: 'Verified Firebase Google sign-in required.' });
    }
    const email = decoded.email.toLowerCase();
    if (!ADMIN_ALLOWLIST.has(email)) {
      return res.status(403).json({ error: 'Account is not in the authorized owner allowlist.' });
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      if (!safeEqualText(passcode, envPasscode)) {
        return res.status(401).json({ error: 'Enter your current ADMIN_PASSCODE to generate a TOTP key.' });
      }
    }

    const secret = new OTPAuth.Secret({ size: 20 });
    const totp = new OTPAuth.TOTP({
      issuer: 'JOY & BITHI',
      label: email,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret,
    });
    const qrDataUrl = await QRCode.toDataURL(totp.toString(), { width: 220, margin: 2 });

    return res.json({
      qrDataUrl,
      manualSecret: secret.base32,
    });
  });

  // First-run admin setup claim (active on persistent Node server when ADMIN_PASSCODE env is unset)
  app.post('/api/admin/auth/bootstrap-claim', async (req: Request, res: Response) => {
    const decoded = await verifyFirebaseBearer(req);
    if (!decoded || !decoded.email || !decoded.email_verified) {
      return res.status(401).json({ error: 'Verified Firebase Google sign-in required.' });
    }
    const email = decoded.email.toLowerCase();
    if (!ADMIN_ALLOWLIST.has(email)) {
      return res.status(403).json({ error: 'Account is not in the authorized owner allowlist.' });
    }

    if (IS_VERCEL) {
      return res.status(409).json({
        error:
          'On Vercel serverless hosting, set ADMIN_PASSCODE, ADMIN_TOTP_SECRET, and SESSION_SECRET in Vercel Project Settings -> Environment Variables and redeploy.',
      });
    }

    if (process.env.ADMIN_PASSCODE?.trim() || claimedAdmin) {
      return res.status(409).json({ error: 'Admin security credentials have already been configured.' });
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    if (passcode.length < 8 || passcode.length > 128) {
      return res.status(400).json({ error: 'Passcode must be between 8 and 128 characters.' });
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasscode(passcode, salt);

    const parsedEnvTotp = parseTotpSecretSafe(process.env.ADMIN_TOTP_SECRET);
    const secret = parsedEnvTotp || new OTPAuth.Secret({ size: 20 });

    const totp = new OTPAuth.TOTP({
      issuer: 'JOY & BITHI',
      label: email,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret,
    });

    const recoveryCodes: string[] = [];
    const recoveryCodeHashes: string[] = [];
    for (let i = 0; i < 6; i++) {
      const code = `${crypto.randomBytes(2).toString('hex').toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      recoveryCodes.push(code);
      recoveryCodeHashes.push(crypto.createHash('sha256').update(code).digest('hex'));
    }

    claimedAdmin = {
      passcodeSalt: salt,
      passcodeHash: hash,
      totpSecretBase32: secret.base32,
      recoveryCodeHashes,
      claimedByEmail: email,
      claimedAt: Date.now(),
    };
    saveClaimedAdmin(claimedAdmin);

    const qrDataUrl = await QRCode.toDataURL(totp.toString(), { width: 220, margin: 2 });

    return res.json({
      success: true,
      qrDataUrl,
      manualSecret: secret.base32,
      recoveryCodes,
    });
  });

  app.post('/api/admin/auth/reset-passcode', async (req: Request, res: Response) => {
    const decoded = await verifyFirebaseBearer(req);
    if (!decoded || !decoded.email || !decoded.email_verified) {
      return res.status(401).json({ error: 'Verified Firebase Google sign-in required.' });
    }
    const email = decoded.email.toLowerCase();
    if (!ADMIN_ALLOWLIST.has(email)) {
      return res.status(403).json({ error: 'Not authorized for JOY & BITHI Admin access.' });
    }

    const clientIp = req.ip || 'unknown';
    const rateKey = `reset:${clientIp}:${email}`;
    const rateCheck = checkRateLimit(rateKey);
    if (!rateCheck.allowed) {
      return res.status(429).json({
        error: `Too many reset attempts. Try again in ${rateCheck.retryAfterSeconds} seconds.`,
      });
    }

    if (process.env.ADMIN_PASSCODE?.trim() || IS_VERCEL) {
      return res.status(409).json({
        error:
          'ADMIN_PASSCODE is managed via environment Secrets. Update ADMIN_PASSCODE in your Vercel Environment Variables (or AI Studio Secrets) and redeploy.',
      });
    }

    const newPasscode = typeof req.body?.newPasscode === 'string' ? req.body.newPasscode : '';
    const totpCode = typeof req.body?.totpCode === 'string' ? req.body.totpCode.trim().replace(/\s+/g, '') : '';
    const reset2fa = Boolean(req.body?.reset2fa);

    if (newPasscode.length < 8 || newPasscode.length > 128) {
      return res.status(400).json({ error: 'New passcode must be between 8 and 128 characters.' });
    }

    const envTotpSecret = parseTotpSecretSafe(process.env.ADMIN_TOTP_SECRET);
    const claimedTotpSecret = parseTotpSecretSafe(claimedAdmin?.totpSecretBase32);
    const activeSecret = envTotpSecret || claimedTotpSecret;

    if (claimedAdmin && !reset2fa && activeSecret) {
      let totpOk = false;
      const totp = new OTPAuth.TOTP({
        issuer: 'JOY & BITHI',
        label: email,
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        secret: activeSecret,
      });
      if (totp.validate({ token: totpCode, window: 1 }) !== null) {
        totpOk = true;
      } else {
        const codeHash = crypto.createHash('sha256').update(totpCode.toUpperCase()).digest('hex');
        const idx = claimedAdmin.recoveryCodeHashes.indexOf(codeHash);
        if (idx !== -1) {
          claimedAdmin.recoveryCodeHashes.splice(idx, 1);
          totpOk = true;
        }
      }
      if (!totpOk) {
        return res.status(401).json({
          error: 'Invalid 6-digit authenticator code. Enable "Re-enroll 2FA QR" below if you lost your authenticator.',
        });
      }
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasscode(newPasscode, salt);

    if (!claimedAdmin || reset2fa) {
      const secret = envTotpSecret || new OTPAuth.Secret({ size: 20 });
      const totp = new OTPAuth.TOTP({
        issuer: 'JOY & BITHI',
        label: email,
        algorithm: 'SHA1',
        digits: 6,
        period: 30,
        secret,
      });

      const recoveryCodes: string[] = [];
      const recoveryCodeHashes: string[] = [];
      for (let i = 0; i < 6; i++) {
        const code = `${crypto.randomBytes(2).toString('hex').toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        recoveryCodes.push(code);
        recoveryCodeHashes.push(crypto.createHash('sha256').update(code).digest('hex'));
      }

      claimedAdmin = {
        passcodeSalt: salt,
        passcodeHash: hash,
        totpSecretBase32: secret.base32,
        recoveryCodeHashes,
        claimedByEmail: email,
        claimedAt: Date.now(),
      };
      saveClaimedAdmin(claimedAdmin);

      resetRateLimit(rateKey);
      const qrDataUrl = await QRCode.toDataURL(totp.toString(), { width: 220, margin: 2 });
      return res.json({
        success: true,
        regenerated2fa: true,
        qrDataUrl,
        manualSecret: secret.base32,
        recoveryCodes,
      });
    }

    claimedAdmin.passcodeSalt = salt;
    claimedAdmin.passcodeHash = hash;
    saveClaimedAdmin(claimedAdmin);
    resetRateLimit(rateKey);
    return res.json({ success: true, regenerated2fa: false });
  });

  app.post('/api/admin/auth/change-passcode', async (req: Request, res: Response) => {
    const decoded = await verifyFirebaseBearer(req);
    if (!decoded || !decoded.email || !decoded.email_verified) {
      return res.status(401).json({ error: 'Verified Firebase sign-in required.' });
    }
    const email = decoded.email.toLowerCase();
    if (!ADMIN_ALLOWLIST.has(email)) {
      return res.status(403).json({ error: 'Not authorized.' });
    }

    const sessionToken = req.headers['x-admin-session'];
    if (typeof sessionToken !== 'string' || !verifyAdminSessionToken(sessionToken)) {
      return res.status(401).json({ error: 'Valid admin 2FA session required.' });
    }

    if (process.env.ADMIN_PASSCODE?.trim() || IS_VERCEL) {
      return res.status(409).json({
        error: 'ADMIN_PASSCODE is controlled via environment Secrets. Update it in Vercel Environment Variables or Settings -> Secrets.',
      });
    }

    const newPasscode = typeof req.body?.newPasscode === 'string' ? req.body.newPasscode : '';
    if (newPasscode.length < 8 || newPasscode.length > 128) {
      return res.status(400).json({ error: 'New passcode must be between 8 and 128 characters.' });
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasscode(newPasscode, salt);

    if (claimedAdmin) {
      claimedAdmin.passcodeSalt = salt;
      claimedAdmin.passcodeHash = hash;
      saveClaimedAdmin(claimedAdmin);
    } else {
      const secret = parseTotpSecretSafe(process.env.ADMIN_TOTP_SECRET)?.base32 || new OTPAuth.Secret({ size: 20 }).base32;
      claimedAdmin = {
        passcodeSalt: salt,
        passcodeHash: hash,
        totpSecretBase32: secret,
        recoveryCodeHashes: [],
        claimedByEmail: email,
        claimedAt: Date.now(),
      };
      saveClaimedAdmin(claimedAdmin);
    }

    return res.json({ success: true });
  });

  app.post('/api/admin/auth/verify', async (req: Request, res: Response) => {
    const decoded = await verifyFirebaseBearer(req);
    if (!decoded || !decoded.email || !decoded.email_verified) {
      return res.status(401).json({ error: 'Verified Firebase sign-in required.' });
    }
    const email = decoded.email.toLowerCase();
    if (!ADMIN_ALLOWLIST.has(email)) {
      return res.status(403).json({ error: 'Not authorized for JOY & BITHI Admin access.' });
    }

    const clientIp = req.ip || 'unknown';
    const rateKey = `${clientIp}:${email}`;
    const rateCheck = checkRateLimit(rateKey);
    if (!rateCheck.allowed) {
      return res.status(429).json({
        error: `Too many authentication attempts. Try again in ${rateCheck.retryAfterSeconds} seconds.`,
      });
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const totpCode = typeof req.body?.totpCode === 'string' ? req.body.totpCode.trim().replace(/\s+/g, '') : '';

    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const rawEnvTotp = process.env.ADMIN_TOTP_SECRET?.trim() || '';
    const envTotpSecret = parseTotpSecretSafe(rawEnvTotp);
    const claimedTotpSecret = parseTotpSecretSafe(claimedAdmin?.totpSecretBase32);

    let passcodeOk = false;
    if (envPasscode) {
      passcodeOk = safeEqualText(passcode, envPasscode);
    } else if (claimedAdmin) {
      const candidateHash = hashPasscode(passcode, claimedAdmin.passcodeSalt);
      passcodeOk = safeEqualHex(candidateHash, claimedAdmin.passcodeHash);
    } else {
      return res.status(412).json({
        error: IS_VERCEL
          ? 'ADMIN_PASSCODE is not set in Vercel Environment Variables. Add it in Vercel and redeploy.'
          : 'Admin passcode not yet initialized. Complete first-run setup.',
      });
    }

    if (!passcodeOk) {
      return res.status(401).json({ error: 'Invalid admin passcode.' });
    }

    if (rawEnvTotp && !envTotpSecret) {
      return res.status(412).json({
        error: 'ADMIN_TOTP_SECRET in your environment variables is not a valid Base32 secret. Use the Base32 key (letters A-Z and digits 2-7).',
      });
    }

    const activeSecret = envTotpSecret || claimedTotpSecret;
    if (!activeSecret) {
      return res.status(412).json({
        error:
          'ADMIN_TOTP_SECRET is missing on the server. Generate or paste a valid Base32 secret into Vercel Environment Variables and redeploy.',
      });
    }

    let totpOk = false;
    const totp = new OTPAuth.TOTP({
      issuer: 'JOY & BITHI',
      label: email,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: activeSecret,
    });
    const delta = totp.validate({ token: totpCode, window: 2 });
    if (delta !== null) {
      totpOk = true;
    } else if (claimedAdmin) {
      const codeHash = crypto.createHash('sha256').update(totpCode.toUpperCase()).digest('hex');
      const idx = claimedAdmin.recoveryCodeHashes.indexOf(codeHash);
      if (idx !== -1) {
        claimedAdmin.recoveryCodeHashes.splice(idx, 1);
        saveClaimedAdmin(claimedAdmin);
        totpOk = true;
      }
    }

    if (!totpOk) {
      return res.status(401).json({ error: 'Invalid 6-digit authenticator TOTP or recovery code.' });
    }

    resetRateLimit(rateKey);
    const exp = Date.now() + 4 * 60 * 60 * 1000;
    const sessionToken = signAdminSessionToken({ uid: decoded.uid, email, exp });

    return res.json({
      verified: true,
      sessionToken,
      expiresAt: exp,
      email,
    });
  });

  app.post('/api/admin/auth/session-check', (req: Request, res: Response) => {
    const token = req.headers['x-admin-session'];
    if (typeof token !== 'string') {
      return res.status(401).json({ valid: false });
    }
    const session = verifyAdminSessionToken(token);
    if (!session) {
      return res.status(401).json({ valid: false });
    }
    return res.json({ valid: true, email: session.email, expiresAt: session.exp });
  });

  // Authenticated Admin Media Upload fallback
  app.post('/api/admin/upload', async (req: Request, res: Response) => {
    const decoded = await verifyFirebaseBearer(req);
    if (!decoded || !decoded.email || !decoded.email_verified) {
      return res.status(401).json({ error: 'Verified Firebase sign-in required.' });
    }
    if (!ADMIN_ALLOWLIST.has(decoded.email.toLowerCase())) {
      return res.status(403).json({ error: 'Not authorized.' });
    }
    const sessionToken = req.headers['x-admin-session'];
    if (typeof sessionToken !== 'string' || !verifyAdminSessionToken(sessionToken)) {
      return res.status(401).json({ error: 'Valid admin 2FA session required.' });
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

  // ---------------------------------------------------------------------------
  // Bangladesh Payment Gateways (Real Verification Only)
  // ---------------------------------------------------------------------------
  app.get('/api/payments/status', (_req: Request, res: Response) => {
    return res.json(getPaymentGatewayStatus());
  });

  app.post('/api/payments/bkash/create', async (req: Request, res: Response) => {
    const status = getPaymentGatewayStatus();
    if (!status.bkash.configured) {
      return res.status(503).json({
        configured: false,
        status: 'pending_configuration',
        provider: 'bkash',
        message: 'bKash merchant gateway credentials are pending configuration.',
      });
    }

    const amount = Number(req.body?.amount);
    const orderNumber = typeof req.body?.orderNumber === 'string' ? req.body.orderNumber : '';
    if (!Number.isFinite(amount) || amount <= 0 || !orderNumber) {
      return res.status(400).json({ error: 'Valid amount and orderNumber required.' });
    }

    try {
      const baseUrl = process.env.BKASH_BASE_URL || 'https://tokenized.pay.bka.sh/v1.2.0-beta';
      const tokenRes = await fetch(`${baseUrl}/tokenized/checkout/token/grant`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          username: process.env.BKASH_USERNAME!,
          password: process.env.BKASH_PASSWORD!,
        },
        body: JSON.stringify({
          app_key: process.env.BKASH_APP_KEY!,
          app_secret: process.env.BKASH_APP_SECRET!,
        }),
      });
      const tokenData = (await tokenRes.json()) as { id_token?: string; statusMessage?: string };
      if (!tokenRes.ok || !tokenData.id_token) {
        return res.status(502).json({ error: tokenData.statusMessage || 'bKash token grant failed.' });
      }

      const callbackURL = `${process.env.APP_URL || ''}/checkout?gateway=bkash&order=${encodeURIComponent(orderNumber)}`;
      const createRes = await fetch(`${baseUrl}/tokenized/checkout/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: tokenData.id_token,
          'X-APP-Key': process.env.BKASH_APP_KEY!,
        },
        body: JSON.stringify({
          mode: '0011',
          payerReference: orderNumber,
          callbackURL,
          amount: String(amount),
          currency: 'BDT',
          intent: 'sale',
          merchantInvoiceNumber: orderNumber,
        }),
      });
      const createData = (await createRes.json()) as { bkashURL?: string; paymentID?: string; statusMessage?: string };
      if (!createRes.ok || !createData.bkashURL) {
        return res.status(502).json({ error: createData.statusMessage || 'bKash payment creation failed.' });
      }
      return res.json({ configured: true, bkashURL: createData.bkashURL, paymentID: createData.paymentID });
    } catch {
      return res.status(502).json({ error: 'Unable to reach bKash merchant endpoint.' });
    }
  });

  app.post('/api/payments/nagad/create', (_req: Request, res: Response) => {
    const status = getPaymentGatewayStatus();
    if (!status.nagad.configured) {
      return res.status(503).json({
        configured: false,
        status: 'pending_configuration',
        provider: 'nagad',
        message: 'Nagad merchant credentials are pending configuration.',
      });
    }
    return res.status(501).json({
      configured: true,
      status: 'requires_rsa_callback_setup',
      message: 'Nagad merchant RSA checkout endpoint requires merchant callback URL whitelisting.',
    });
  });

  app.post('/api/payments/rocket/create', (_req: Request, res: Response) => {
    const status = getPaymentGatewayStatus();
    if (!status.rocket.configured) {
      return res.status(503).json({
        configured: false,
        status: 'pending_configuration',
        provider: 'rocket',
        message: 'Rocket DBBL merchant credentials are pending configuration.',
      });
    }
    return res.status(501).json({
      configured: true,
      status: 'requires_dbbl_endpoint',
      message: 'Rocket DBBL merchant gateway endpoint is pending live merchant URL.',
    });
  });

  app.post('/api/payments/verify-manual-trx', async (req: Request, res: Response) => {
    const body = req.body || {};
    const providerRaw = typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : '';
    if (!['bkash', 'nagad', 'rocket'].includes(providerRaw)) {
      return res.status(400).json({ error: 'Unsupported payment provider.' });
    }
    const provider = providerRaw as 'bkash' | 'nagad' | 'rocket';

    const trxId = typeof body.trxId === 'string' ? body.trxId.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
    const senderMobileRaw = typeof body.senderMobile === 'string' ? body.senderMobile.trim() : '';
    const senderMobile = senderMobileRaw ? normalizeBdPhone(senderMobileRaw) : '';
    const smsText = typeof body.smsText === 'string' ? body.smsText.trim().slice(0, 1500) : '';
    const proofImageBase64 = typeof body.proofImageBase64 === 'string' ? body.proofImageBase64.trim() : '';
    const proofMimeType =
      typeof body.proofMimeType === 'string' && body.proofMimeType.startsWith('image/')
        ? body.proofMimeType
        : 'image/jpeg';
    const expectedAmount = Number(body.expectedAmount || 0);
    const receiverNumber = typeof body.receiverNumber === 'string' ? body.receiverNumber.trim() : '01334643732';
    const accountType = typeof body.accountType === 'string' ? body.accountType.trim() : 'Personal (Send Money)';
    const orderNumber = typeof body.orderNumber === 'string' ? body.orderNumber.trim() : '';

    if (trxId.length < 6 || trxId.length > 32) {
      return res.status(400).json({
        verified: false,
        error: 'Please enter a valid bKash/Nagad Transaction ID (TrxID), typically 8–12 letters & numbers.',
      });
    }

    if (senderMobileRaw && !isValidBdPhone(senderMobileRaw)) {
      return res.status(400).json({
        verified: false,
        error: 'Please enter a valid 11-digit Bangladesh sender mobile number (e.g. 01XXXXXXXXX).',
      });
    }

    const obviousFake = /^(123456+|000000+|111111+|AAAAAA+|TEST|FAKE|DEMO|SAMPLE|ABC123)/i.test(trxId);
    if (obviousFake) {
      return res.status(422).json({
        verified: false,
        error: 'Invalid or placeholder Transaction ID detected. Please submit your real bKash/Nagad TrxID.',
      });
    }

    const registryKey = `${provider}:${trxId}`;
    const existingTrx = verifiedTrxRegistry.get(registryKey);
    if (existingTrx && existingTrx.orderNumber !== orderNumber) {
      return res.status(409).json({
        verified: false,
        error: `Transaction ID ${trxId} has already been used for order ${existingTrx.orderNumber}.`,
      });
    }

    const isBkashPattern = /^[A-Z0-9]{8,14}$/.test(trxId) && /[A-Z]/.test(trxId) && /\d/.test(trxId);
    const isNagadPattern = /^[A-Z0-9]{8,16}$/.test(trxId);
    const matchesPattern = provider === 'bkash' ? isBkashPattern : isNagadPattern;

    if (!matchesPattern && !smsText && !proofImageBase64) {
      return res.status(422).json({
        verified: false,
        error:
          provider === 'bkash'
            ? 'bKash TrxID usually contains 8–12 alphanumeric characters with both letters & digits (e.g. BHK9X2A1LP).'
            : 'Please enter a valid Nagad Transaction ID (8+ alphanumeric characters).',
      });
    }

    let aiResult: {
      validFormat: boolean;
      isLikelyAuthentic: boolean;
      shouldAutoConfirmOrder: boolean;
      markPaymentPaid: boolean;
      confidence: 'high' | 'medium' | 'low';
      extractedTrxId: string;
      extractedAmountBdt: number;
      summary: string;
      rejectionReason: string;
    } | null = null;

    if (genAiClient) {
      try {
        const promptText = `You are a payment verification auditor for the Bangladeshi fashion e-commerce store "JOY & BITHI" (currency BDT ৳).
Analyze this manual mobile wallet payment submission and decide whether to automatically confirm the order.

Submission Details:
- Wallet Provider: ${provider.toUpperCase()}
- Expected Store Account Number: ${receiverNumber} (${accountType})
- Expected Payable Amount: BDT ${expectedAmount}
- Submitted Transaction ID (TrxID): ${trxId}
- Sender Mobile Provided: ${senderMobile || 'Not provided'}
- Customer Confirmation SMS Text: ${smsText ? JSON.stringify(smsText) : 'Not provided'}
- Payment Screenshot Attached: ${proofImageBase64 ? 'YES (see image)' : 'NO'}

Verification Rules:
1. Check if the submitted TrxID follows genuine Bangladesh ${provider.toUpperCase()} TrxID patterns. Reject obvious keyboard mashing, sequential digits, repeated characters, or dummy words.
2. If SMS text or a payment screenshot is attached, cross-check TrxID, BDT amount (>= ${expectedAmount}), and recipient number (${receiverNumber}). Set markPaymentPaid = true and confidence = "high" if confirmed.
3. If ONLY TrxID was entered and looks genuine, set validFormat = true, isLikelyAuthentic = true, shouldAutoConfirmOrder = true, markPaymentPaid = false, confidence = "medium".`;

        const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
          { text: promptText },
        ];
        if (proofImageBase64) {
          parts.push({
            inlineData: {
              mimeType: proofMimeType,
              data: proofImageBase64,
            },
          });
        }

        const aiResponse = await genAiClient.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: [{ role: 'user', parts }],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                validFormat: { type: Type.BOOLEAN },
                isLikelyAuthentic: { type: Type.BOOLEAN },
                shouldAutoConfirmOrder: { type: Type.BOOLEAN },
                markPaymentPaid: { type: Type.BOOLEAN },
                confidence: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
                extractedTrxId: { type: Type.STRING },
                extractedAmountBdt: { type: Type.NUMBER },
                summary: { type: Type.STRING },
                rejectionReason: { type: Type.STRING },
              },
              required: [
                'validFormat',
                'isLikelyAuthentic',
                'shouldAutoConfirmOrder',
                'markPaymentPaid',
                'confidence',
                'extractedTrxId',
                'extractedAmountBdt',
                'summary',
                'rejectionReason',
              ],
            },
          },
        });

        const rawJson = aiResponse.text;
        if (rawJson) {
          aiResult = JSON.parse(rawJson);
        }
      } catch (err) {
        console.error('Gemini TrxID verification error, using strict format fallback:', err);
      }
    }

    if (aiResult) {
      if (!aiResult.validFormat || !aiResult.isLikelyAuthentic || !aiResult.shouldAutoConfirmOrder) {
        return res.status(422).json({
          verified: false,
          error:
            aiResult.rejectionReason ||
            aiResult.summary ||
            'AI could not verify this Transaction ID. Please check the TrxID, amount, and SMS/screenshot.',
        });
      }

      verifiedTrxRegistry.set(registryKey, {
        orderNumber: orderNumber || 'pending',
        provider,
        verifiedAt: Date.now(),
      });

      const paymentStatus = aiResult.markPaymentPaid ? 'Paid' : 'Pending Verification';
      return res.json({
        verified: true,
        aiPowered: true,
        orderStatus: 'Order Confirmed',
        paymentStatus,
        paymentVerified: Boolean(aiResult.markPaymentPaid),
        confidence: aiResult.confidence,
        trxId: aiResult.extractedTrxId?.trim() || trxId,
        summary: aiResult.summary,
      });
    }

    if (!matchesPattern) {
      return res.status(422).json({
        verified: false,
        error: 'Transaction ID format is invalid. Please double-check your payment confirmation SMS.',
      });
    }

    verifiedTrxRegistry.set(registryKey, {
      orderNumber: orderNumber || 'pending',
      provider,
      verifiedAt: Date.now(),
    });

    return res.json({
      verified: true,
      aiPowered: false,
      orderStatus: 'Order Confirmed',
      paymentStatus: 'Pending Verification',
      paymentVerified: false,
      confidence: 'medium',
      trxId,
      summary: `${provider.toUpperCase()} TrxID ${trxId} passed format validation; order auto-confirmed pending merchant ledger check.`,
    });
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
