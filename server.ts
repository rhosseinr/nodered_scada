import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Ephemeral in-memory fallback signing secret when SESSION_SECRET is unset
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length > 0
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const RATE_LIMIT_MAX_ATTEMPTS = 15;

interface ClaimedAdmin {
  username: string;
  salt: string;
  hash: string;
  claimedAt: number;
}

interface SessionPayload {
  sub: string;
  username: string;
  role: 'admin';
  jti: string;
  iat: number;
  exp: number;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

let claimedAdmin: ClaimedAdmin | null = null;
const revokedTokens = new Map<string, number>();
const rateBuckets = new Map<string, RateBucket>();

function getEnvCredentials(): { username: string; password: string } | null {
  const password = process.env.ADMIN_PASSWORD;
  if (typeof password !== 'string' || password.length === 0) {
    return null;
  }
  const rawUsername = process.env.ADMIN_USERNAME;
  const username =
    typeof rawUsername === 'string' && rawUsername.trim().length > 0
      ? rawUsername.trim()
      : 'admin';
  return { username, password };
}

function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function safeEqualStrings(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const digestB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function verifyClaimedPassword(password: string, record: ClaimedAdmin): boolean {
  const derivedBuf = crypto.scryptSync(password, record.salt, 64);
  const storedBuf = Buffer.from(record.hash, 'hex');
  if (derivedBuf.length !== storedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derivedBuf, storedBuf);
}

function signSessionToken(username: string): { token: string; payload: SessionPayload } {
  const now = Date.now();
  const payload: SessionPayload = {
    sub: `local-admin-${crypto.createHash('sha256').update(username.toLowerCase()).digest('hex').slice(0, 16)}`,
    username,
    role: 'admin',
    jti: crypto.randomBytes(16).toString('hex'),
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return { token: `${body}.${sig}`, payload };
}

function pruneExpiredRevocations(): void {
  const now = Date.now();
  for (const [jti, exp] of revokedTokens.entries()) {
    if (exp <= now) {
      revokedTokens.delete(jti);
    }
  }
}

function verifySessionToken(authHeader: string | undefined): SessionPayload | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [body, sig] = parts;
  if (!body || !sig) {
    return null;
  }
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  if (!safeEqualStrings(sig, expectedSig)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<SessionPayload>;
    if (
      typeof decoded.sub !== 'string' ||
      typeof decoded.username !== 'string' ||
      decoded.role !== 'admin' ||
      typeof decoded.jti !== 'string' ||
      typeof decoded.exp !== 'number'
    ) {
      return null;
    }
    if (decoded.exp <= Date.now()) {
      return null;
    }
    pruneExpiredRevocations();
    if (revokedTokens.has(decoded.jti)) {
      return null;
    }
    return decoded as SessionPayload;
  } catch {
    return null;
  }
}

function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function checkRateLimit(req: Request): boolean {
  const key = getClientKey(req);
  const now = Date.now();
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    return true;
  }
  return existing.count < RATE_LIMIT_MAX_ATTEMPTS;
}

function recordFailedAttempt(req: Request): void {
  const key = getClientKey(req);
  const now = Date.now();
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
  } else {
    existing.count += 1;
  }
}

function clearRateLimit(req: Request): void {
  rateBuckets.delete(getClientKey(req));
}

function isValidUsername(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return trimmed.length >= 1 && trimmed.length <= 64 && /^[a-zA-Z0-9_.-]+$/.test(trimmed);
}

function isValidPassword(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length >= 1 && raw.length <= 128;
}

function toUserResponse(payload: SessionPayload) {
  return {
    uid: payload.sub,
    username: payload.username,
    displayName: payload.username,
    role: payload.role,
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Preserve COOP setting so Firebase Google Sign-In popups work cleanly in preview iframes
  app.use((_req, res, next) => {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });

  app.use(express.json({ limit: '16kb' }));

  app.get('/api/auth/status', (_req: Request, res: Response) => {
    const envCreds = getEnvCredentials();
    const configured = Boolean(envCreds || claimedAdmin);
    res.json({
      configured,
      needsSetup: !configured,
      source: envCreds ? 'env' : claimedAdmin ? 'claimed' : 'none',
    });
  });

  app.post('/api/auth/setup', (req: Request, res: Response) => {
    if (!checkRateLimit(req)) {
      res.status(429).json({
        error: 'تعداد تلاش‌ها بیش از حد مجاز است. لطفاً چند دقیقه دیگر دوباره تلاش کنید.',
      });
      return;
    }

    if (getEnvCredentials() || claimedAdmin) {
      res.status(409).json({
        error: 'حساب مدیر قبلاً تنظیم شده است. لطفاً از فرم ورود استفاده کنید.',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!isValidUsername(body.username)) {
      recordFailedAttempt(req);
      res.status(400).json({
        error: 'نام کاربری معتبر نیست (فقط حروف انگلیسی، عدد، نقطه، خط تیره یا زیرخط مجاز است).',
      });
      return;
    }
    if (!isValidPassword(body.password)) {
      recordFailedAttempt(req);
      res.status(400).json({
        error: 'رمز عبور باید بین ۱ تا ۱۲۸ کاراکتر باشد.',
      });
      return;
    }

    const username = body.username.trim();
    const { salt, hash } = hashPassword(body.password);
    claimedAdmin = {
      username,
      salt,
      hash,
      claimedAt: Date.now(),
    };

    clearRateLimit(req);
    const { token, payload } = signSessionToken(username);
    res.status(201).json({
      token,
      user: toUserResponse(payload),
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    if (!checkRateLimit(req)) {
      res.status(429).json({
        error: 'تعداد تلاش‌های ناموفق بیش از حد مجاز است. لطفاً چند دقیقه صبر کنید.',
      });
      return;
    }

    const envCreds = getEnvCredentials();
    if (!envCreds && !claimedAdmin) {
      res.status(409).json({
        error: 'ابتدا باید حساب مدیر را تنظیم کنید.',
        needsSetup: true,
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    if (!isValidUsername(body.username) || !isValidPassword(body.password)) {
      recordFailedAttempt(req);
      res.status(401).json({
        error: 'نام کاربری یا رمز عبور نادرست است.',
      });
      return;
    }

    const inputUsername = body.username.trim();
    const inputPassword = body.password;

    let valid = false;
    let resolvedUsername = inputUsername;

    if (envCreds) {
      const userOk = safeEqualStrings(inputUsername.toLowerCase(), envCreds.username.toLowerCase());
      const passOk = safeEqualStrings(inputPassword, envCreds.password);
      valid = userOk && passOk;
      resolvedUsername = envCreds.username;
    } else if (claimedAdmin) {
      const userOk = safeEqualStrings(
        inputUsername.toLowerCase(),
        claimedAdmin.username.toLowerCase()
      );
      const passOk = verifyClaimedPassword(inputPassword, claimedAdmin);
      valid = userOk && passOk;
      resolvedUsername = claimedAdmin.username;
    }

    if (!valid) {
      recordFailedAttempt(req);
      res.status(401).json({
        error: 'نام کاربری یا رمز عبور نادرست است.',
      });
      return;
    }

    clearRateLimit(req);
    const { token, payload } = signSessionToken(resolvedUsername);
    res.json({
      token,
      user: toUserResponse(payload),
    });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const payload = verifySessionToken(req.headers.authorization);
    if (!payload) {
      res.status(401).json({ error: 'نشست کاربری معتبر نیست.' });
      return;
    }
    res.json({ user: toUserResponse(payload) });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const payload = verifySessionToken(req.headers.authorization);
    if (payload) {
      pruneExpiredRevocations();
      revokedTokens.set(payload.jti, payload.exp);
    }
    res.json({ ok: true });
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Node-RED Studio server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
