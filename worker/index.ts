// Cloudflare Workers Full-Stack Backend for SUAN COFFEE
// Uses 100% Web Standards (crypto.subtle, fetch, KVNamespace) — zero Node.js built-ins required.

import { md5Hex } from '../src/utils/md5';

interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

interface AssetsBindingLike {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  ASSETS: AssetsBindingLike;
  CAFE_KV?: KVNamespaceLike;
  AI?: { run(model: string, input: Record<string, unknown>): Promise<unknown> };
  SESSION_SECRET?: string;
  ADMIN_PIN?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_BOT_USERNAME?: string;
  TELEGRAM_CHAT_ID?: string;
  BAKONG_API_TOKEN?: string;
  BAKONG_PROXY_URL?: string;
  TELEGRAM_GATEWAY_TOKEN?: string;
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_FROM_NUMBER?: string;
  SMS_WEBHOOK_URL?: string;
  SMS_WEBHOOK_API_KEY?: string;
  GEMINI_API_KEY?: string;
}

interface MemberRecord {
  id: string;
  name: string;
  phone: string;
  phoneVerified: boolean;
  telegramUsername: string;
  telegramId?: string;
  telegramPhotoUrl?: string;
  telegramVerified: boolean;
  points: number;
  pinHash?: string;
  pinSalt?: string;
  tokenVersion?: number;
  createdAt: number;
  lastLoginAt: number;
}

interface AdminSecrets {
  adminPin: string;
  botToken: string;
  chatId: string;
  bakongToken: string;
  bakongProxyUrl: string;
  telegramGatewayToken: string;
  twilioAccountSid: string;
  twilioAuthToken: string;
  twilioFromNumber: string;
  smsWebhookUrl: string;
  smsWebhookApiKey: string;
}

interface ShopReviewRecord {
  id: string;
  rating: number;
  comment: string;
  customerName: string;
  orderId?: string;
  tags?: string[];
  submittedAt: number;
}

interface FinanceEntryRecord {
  id: string;
  type: 'income' | 'expense';
  category: string;
  title: string;
  amount: number;
  currencyInput?: 'USD' | 'KHR';
  amountKhr?: number;
  paymentMethod: 'Cash' | 'KHQR / ABA' | 'Bank Transfer';
  date: string;
  note?: string;
  entryKind?: 'manual' | 'archived_order';
  sourceOrderId?: string;
  orderPaid?: boolean;
  createdAt: number;
  updatedAt?: number;
}

interface PersistedDatabase {
  sessionSecret: string;
  members: MemberRecord[];
  orders: Record<string, unknown>[];
  reviews?: ShopReviewRecord[];
  financeEntries?: FinanceEntryRecord[];
  menuItems: Record<string, unknown>[] | null;
  toppings: Record<string, unknown>[] | null;
  shopSettings: Record<string, unknown> | null;
  secrets: AdminSecrets;
  lastTelegramUpdateOffset: number;
  usedPaymentRefs: string[];
}

interface PaymentVerifySession {
  id: string;
  billNumber: string;
  md5: string;
  hasOfficialKhqr: boolean;
  expectedAmountUsd: number;
  expectedAmount: number;
  currency: 'USD' | 'KHR';
  createdAt: number;
  expiresAt: number;
  status: 'pending' | 'awaiting_owner' | 'verified' | 'amount_mismatch' | 'rejected';
  verifiedBy?: 'bakong_md5' | 'telegram_owner' | 'web_admin' | 'auto_slip_ocr' | 'slip_ref';
  paidAmount?: number;
  paidCurrency?: 'USD' | 'KHR';
  transactionRef?: string;
  bankName?: string;
  slipHash?: string;
  customerName?: string;
  customerPhone?: string;
  slipImg?: string;
  telegramChatId?: string;
  telegramMessageId?: number;
  telegramHasPhoto?: boolean;
  telegramSentAt?: number;
  error?: string;
}

interface PaymentProofPayload {
  sid: string;
  amtUsd: number;
  amtCur: number;
  cur: 'USD' | 'KHR';
  by: 'bakong_md5' | 'telegram_owner' | 'web_admin' | 'auto_slip_ocr' | 'slip_ref';
  md5: string;
  ref: string;
  bankName?: string;
  slipHash?: string;
  iat: number;
  exp: number;
}

interface OtpChallenge {
  hash: string;
  salt: string;
  target: string;
  gatewayRequestId?: string;
  channel: 'telegram_gateway' | 'twilio' | 'sms_webhook';
  name: string;
  telegramUsername?: string;
  expiresAt: number;
  attempts: number;
}

interface TelegramLinkSession {
  nonce: string;
  mode: 'login' | 'contact';
  pollSecret: string;
  verifyCode: string;
  deviceLabel?: string;
  name?: string;
  memberId?: string;
  expectedPhone?: string;
  error?: string;
  createdAt: number;
  expiresAt: number;
  startedByTelegramId?: string;
  startedChatId?: string;
  promptMessageId?: number;
  approvedByTelegram?: boolean;
  verifiedPhone?: string;
  verifiedUser?: {
    id: string;
    username: string;
    firstName: string;
  };
}

interface TokenPayload {
  sub: string;
  role: 'member' | 'admin';
  ver?: number;
  jti: string;
  iat: number;
  exp: number;
}

const DB_KV_KEY = 'emerald_brew_db_v1';
const memoryFallbackStore = new Map<string, { value: string; expiresAt?: number }>();
const botUsernameCache = new Map<string, string>();
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function safeJsonParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// ---- KV + In-Memory Fallback Store ----
async function kvGet(env: Env, key: string): Promise<string | null> {
  if (env.CAFE_KV) {
    return env.CAFE_KV.get(key);
  }
  const hit = memoryFallbackStore.get(key);
  if (!hit) return null;
  if (hit.expiresAt && hit.expiresAt < Date.now()) {
    memoryFallbackStore.delete(key);
    return null;
  }
  return hit.value;
}

async function kvPut(env: Env, key: string, value: string, ttlSeconds?: number): Promise<void> {
  if (env.CAFE_KV) {
    await env.CAFE_KV.put(key, value, ttlSeconds ? { expirationTtl: Math.max(60, ttlSeconds) } : undefined);
    return;
  }
  memoryFallbackStore.set(key, {
    value,
    expiresAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : undefined,
  });
}

async function kvDelete(env: Env, key: string): Promise<void> {
  if (env.CAFE_KV) {
    await env.CAFE_KV.delete(key);
    return;
  }
  memoryFallbackStore.delete(key);
}

// ---- Web Crypto Helpers ----
function randomBytes(len: number): Uint8Array<ArrayBuffer> {
  const arr = new Uint8Array(new ArrayBuffer(len));
  crypto.getRandomValues(arr);
  return arr;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomHex(byteLen: number): string {
  return bytesToHex(randomBytes(byteLen));
}

function randomSixDigitOtp(): string {
  const limit = 4294967296 - (4294967296 % 900000);
  const arr = new Uint32Array(1);
  let val = 0;
  do {
    crypto.getRandomValues(arr);
    val = arr[0];
  } while (val >= limit);
  return String(100000 + (val % 900000));
}

function constantTimeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function constantTimeEqualStrings(a: string, b: string): boolean {
  return constantTimeEqualBytes(encoder.encode(a), encoder.encode(b));
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = hexToBytes(a);
  const bufB = hexToBytes(b);
  if (!bufA || !bufB) return false;
  return constantTimeEqualBytes(bufA, bufB);
}

async function sha256Bytes(input: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest('SHA-256', encoder.encode(input));
}

async function sha256Hex(input: string): Promise<string> {
  return bytesToHex(new Uint8Array(await sha256Bytes(input)));
}

async function hmacSha256RawKey(keyData: BufferSource, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', keyData, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return new Uint8Array(sig);
}

async function signSessionToken(
  secret: string,
  sub: string,
  role: 'member' | 'admin',
  ttlMs = 7 * 24 * 60 * 60 * 1000,
  ver?: number
): Promise<string> {
  const now = Date.now();
  const payload: TokenPayload = {
    sub,
    role,
    ...(typeof ver === 'number' ? { ver } : {}),
    jti: randomHex(12),
    iat: now,
    exp: now + ttlMs,
  };
  const encoded = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const sigBytes = await hmacSha256RawKey(encoder.encode(secret), encoded);
  return `${encoded}.${toBase64Url(sigBytes)}`;
}

async function verifySessionToken(
  env: Env,
  secret: string,
  token: string | undefined
): Promise<TokenPayload | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedBytes = await hmacSha256RawKey(encoder.encode(secret), encoded);
  const expectedSig = toBase64Url(expectedBytes);
  if (!constantTimeEqualStrings(sig, expectedSig)) return null;
  try {
    const payload = JSON.parse(decoder.decode(fromBase64Url(encoded))) as TokenPayload;
    if (!payload.sub || !payload.exp || payload.exp < Date.now()) return null;
    const revoked = await kvGet(env, `revoked:${payload.jti}`);
    if (revoked) return null;
    return payload;
  } catch {
    return null;
  }
}

async function signPaymentProofToken(secret: string, sess: PaymentVerifySession): Promise<string> {
  const now = Date.now();
  const payload: PaymentProofPayload = {
    sid: sess.id,
    amtUsd: Number(sess.expectedAmountUsd.toFixed(2)),
    amtCur: sess.paidAmount ?? sess.expectedAmount,
    cur: sess.paidCurrency || sess.currency,
    by: sess.verifiedBy || 'slip_ref',
    md5: sess.md5,
    ref: sess.transactionRef || sess.billNumber,
    bankName: sess.bankName,
    slipHash: sess.slipHash,
    iat: now,
    exp: now + 30 * 60 * 1000,
  };
  const encoded = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const sigBytes = await hmacSha256RawKey(encoder.encode(secret), `pay1:${encoded}`);
  return `pay1.${encoded}.${toBase64Url(sigBytes)}`;
}

async function verifyPaymentProofToken(secret: string, token: unknown): Promise<PaymentProofPayload | null> {
  if (!token || typeof token !== 'string' || !token.startsWith('pay1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  const expectedSig = toBase64Url(await hmacSha256RawKey(encoder.encode(secret), `pay1:${encoded}`));
  if (!constantTimeEqualStrings(sig, expectedSig)) return null;
  try {
    const payload = JSON.parse(decoder.decode(fromBase64Url(encoded))) as PaymentProofPayload;
    if (!payload.sid || !payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function isPaymentRefUsed(db: PersistedDatabase, key: string): boolean {
  if (!key) return false;
  return Array.isArray(db.usedPaymentRefs) && db.usedPaymentRefs.includes(key);
}

function markPaymentRefUsed(db: PersistedDatabase, keys: Array<string | undefined>): void {
  if (!Array.isArray(db.usedPaymentRefs)) db.usedPaymentRefs = [];
  for (const k of keys) {
    const clean = String(k || '').trim();
    if (clean && !db.usedPaymentRefs.includes(clean)) {
      db.usedPaymentRefs.unshift(clean);
    }
  }
  if (db.usedPaymentRefs.length > 500) {
    db.usedPaymentRefs = db.usedPaymentRefs.slice(0, 500);
  }
}

// ---- Database Load / Save ----
async function loadDb(env: Env): Promise<PersistedDatabase> {
  const envSecret = env.SESSION_SECRET && env.SESSION_SECRET.length >= 16 ? env.SESSION_SECRET : '';
  const fallbackEphemeralSecret =
    !env.CAFE_KV && !envSecret
      ? await sha256Hex(`${env.ADMIN_PIN || '1234'}:suan-coffee-ephemeral-session-v1`)
      : '';
  const defaults: PersistedDatabase = {
    sessionSecret: envSecret || fallbackEphemeralSecret || randomHex(32),
    members: [],
    orders: [],
    reviews: [],
    financeEntries: [],
    menuItems: null,
    toppings: null,
    shopSettings: null,
    secrets: {
      adminPin: env.ADMIN_PIN || '1234',
      botToken: env.TELEGRAM_BOT_TOKEN || '',
      chatId: env.TELEGRAM_CHAT_ID || '',
      bakongToken: env.BAKONG_API_TOKEN || '',
      bakongProxyUrl: env.BAKONG_PROXY_URL || '',
      telegramGatewayToken: env.TELEGRAM_GATEWAY_TOKEN || '',
      twilioAccountSid: env.TWILIO_ACCOUNT_SID || '',
      twilioAuthToken: env.TWILIO_AUTH_TOKEN || '',
      twilioFromNumber: env.TWILIO_FROM_NUMBER || '',
      smsWebhookUrl: env.SMS_WEBHOOK_URL || '',
      smsWebhookApiKey: env.SMS_WEBHOOK_API_KEY || '',
    },
    lastTelegramUpdateOffset: 0,
    usedPaymentRefs: [],
  };

  try {
    const raw = await kvGet(env, DB_KV_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedDatabase>;
      return {
        ...defaults,
        ...parsed,
        sessionSecret: envSecret || parsed.sessionSecret || defaults.sessionSecret,
        secrets: {
          ...defaults.secrets,
          ...(parsed.secrets || {}),
        },
        members: Array.isArray(parsed.members) ? parsed.members : [],
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
        financeEntries: Array.isArray(parsed.financeEntries) ? parsed.financeEntries : [],
        usedPaymentRefs: Array.isArray(parsed.usedPaymentRefs) ? parsed.usedPaymentRefs : [],
      };
    }
  } catch {
    // fallback to defaults
  }

  await saveDb(env, defaults);
  return defaults;
}

async function saveDb(env: Env, db: PersistedDatabase): Promise<void> {
  await kvPut(env, DB_KV_KEY, JSON.stringify(db));
}

// ---- Helpers ----
function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

function getClientIp(req: Request): string {
  return (
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    'unknown'
  );
}

function extractBearer(req: Request): string | undefined {
  const auth = req.headers.get('authorization');
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return undefined;
}

async function checkRateLimit(env: Env, key: string, maxRequests: number, windowSeconds: number) {
  const rlKey = `rl:${key}`;
  const now = Date.now();
  const raw = await kvGet(env, rlKey);
  let state: { count: number; resetAt: number } | null = null;
  if (raw) {
    try {
      state = JSON.parse(raw) as { count: number; resetAt: number };
    } catch {
      state = null;
    }
  }
  if (!state || state.resetAt < now) {
    await kvPut(env, rlKey, JSON.stringify({ count: 1, resetAt: now + windowSeconds * 1000 }), windowSeconds);
    return { allowed: true, retryAfterSec: 0 };
  }
  if (state.count >= maxRequests) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((state.resetAt - now) / 1000)) };
  }
  state.count += 1;
  const remainingSec = Math.max(60, Math.ceil((state.resetAt - now) / 1000));
  await kvPut(env, rlKey, JSON.stringify(state), remainingSec);
  return { allowed: true, retryAfterSec: 0 };
}

function normalizePhone(raw: string): string {
  let digits = String(raw || '').replace(/[^\d+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) digits = '+' + digits.slice(2);
  if (digits.startsWith('0')) digits = '+855' + digits.slice(1);
  else if (!digits.startsWith('+')) {
    digits = digits.startsWith('855') ? '+' + digits : '+855' + digits;
  }
  return digits;
}

function isValidPhone(normalized: string): boolean {
  return /^\+\d{8,15}$/.test(normalized);
}

function sanitizeText(val: unknown, maxLen = 80): string {
  return String(val || '').replace(/[<>]/g, '').trim().slice(0, maxLen);
}

function summarizeDevice(userAgent: unknown): string {
  const ua = String(userAgent || '');
  const os = /iPhone|iPad/i.test(ua)
    ? 'iPhone / iPad'
    : /Android/i.test(ua)
    ? 'Android'
    : /Windows/i.test(ua)
    ? 'Windows PC'
    : /Mac OS X|Macintosh/i.test(ua)
    ? 'Mac'
    : /Linux/i.test(ua)
    ? 'Linux'
    : 'Web Device';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /CriOS|Chrome/i.test(ua)
    ? 'Chrome'
    : /Firefox|FxiOS/i.test(ua)
    ? 'Firefox'
    : /Safari/i.test(ua) && !/Chrome|CriOS/i.test(ua)
    ? 'Safari'
    : /Telegram/i.test(ua)
    ? 'Telegram'
    : 'Browser';
  return sanitizeText(`${os} · ${browser}`, 44);
}

function normalizeTgUsername(raw: unknown): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9_]/g, '');
  return cleaned ? `@${cleaned}` : '';
}

function getEffectiveBotToken(env: Env, db: PersistedDatabase): string {
  return (db.secrets.botToken || env.TELEGRAM_BOT_TOKEN || '').trim();
}

function getEffectiveChatId(env: Env, db: PersistedDatabase): string {
  return (db.secrets.chatId || env.TELEGRAM_CHAT_ID || '').trim();
}

function getEffectiveBakongToken(env: Env, db: PersistedDatabase): string {
  return (db.secrets.bakongToken || env.BAKONG_API_TOKEN || '').replace(/\s+/g, '');
}

function getEffectiveBakongProxyUrl(env: Env, db: PersistedDatabase): string {
  return (db.secrets.bakongProxyUrl || env.BAKONG_PROXY_URL || '').trim();
}

function resolveBakongCheckUrl(env: Env, db: PersistedDatabase, overrideUrl?: string): string {
  const raw = String(overrideUrl ?? getEffectiveBakongProxyUrl(env, db)).trim().replace(/\/+$/, '');
  if (!raw) return 'https://api-bakong.nbc.gov.kh/v1/check_transaction_by_md5';
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') {
      return 'https://api-bakong.nbc.gov.kh/v1/check_transaction_by_md5';
    }
    const clean = u.toString().replace(/\/+$/, '');
    return clean.endsWith('/check_transaction_by_md5') ? clean : `${clean}/v1/check_transaction_by_md5`;
  } catch {
    return 'https://api-bakong.nbc.gov.kh/v1/check_transaction_by_md5';
  }
}

function getEffectiveBotUsername(env: Env, db: PersistedDatabase): string {
  const fromSettings =
    db.shopSettings && typeof db.shopSettings.botUsername === 'string'
      ? db.shopSettings.botUsername
      : '';
  return (fromSettings || env.TELEGRAM_BOT_USERNAME || '').replace(/^@+/, '').trim();
}

function getEffectiveGatewayToken(env: Env, db: PersistedDatabase): string {
  return (db.secrets.telegramGatewayToken || env.TELEGRAM_GATEWAY_TOKEN || '').trim();
}

function getEffectiveTwilio(env: Env, db: PersistedDatabase) {
  return {
    sid: (db.secrets.twilioAccountSid || env.TWILIO_ACCOUNT_SID || '').trim(),
    token: (db.secrets.twilioAuthToken || env.TWILIO_AUTH_TOKEN || '').trim(),
    from: (db.secrets.twilioFromNumber || env.TWILIO_FROM_NUMBER || '').trim(),
  };
}

function getEffectiveSmsWebhook(env: Env, db: PersistedDatabase) {
  return {
    url: (db.secrets.smsWebhookUrl || env.SMS_WEBHOOK_URL || '').trim(),
    apiKey: (db.secrets.smsWebhookApiKey || env.SMS_WEBHOOK_API_KEY || '').trim(),
  };
}

function detectPhoneOtpChannel(env: Env, db: PersistedDatabase): 'telegram_gateway' | 'twilio' | 'sms_webhook' | 'none' {
  if (getEffectiveGatewayToken(env, db)) return 'telegram_gateway';
  const tw = getEffectiveTwilio(env, db);
  if (tw.sid && tw.token && tw.from) return 'twilio';
  const wh = getEffectiveSmsWebhook(env, db);
  if (wh.url) return 'sms_webhook';
  return 'none';
}

interface AnalyzedSlipResult {
  isBankReceipt: boolean;
  transferStatus: 'SUCCESS' | 'PENDING' | 'FAILED' | 'UNKNOWN';
  bankName: string;
  paidAmount: number;
  currency: 'USD' | 'KHR' | 'OTHER';
  transactionId: string;
  recipientName: string;
  recipientAccount: string;
  receiptDateYmd: string;
  receiptTimeHm: string;
  appearsTampered: boolean;
  summaryKm: string;
}

function getEffectiveGeminiKey(env: Env): string {
  const key = (env.GEMINI_API_KEY || '').trim();
  if (!key || key === 'MY_GEMINI_API_KEY' || key.startsWith('YOUR_')) return '';
  return key;
}

async function computeSlipSha256(dataUri: string): Promise<string> {
  const m = dataUri.match(/^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/);
  let bytes: Uint8Array<ArrayBuffer>;
  if (m) {
    const bin = atob(m[1]);
    bytes = new Uint8Array(new ArrayBuffer(bin.length));
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  } else {
    const enc = encoder.encode(dataUri);
    bytes = new Uint8Array(new ArrayBuffer(enc.length));
    bytes.set(enc);
  }
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return bytesToHex(new Uint8Array(digest));
}

function formatPhnomPenhDateTime(tsMs: number): { ymd: string; hm: string; display: string } {
  const shifted = new Date(tsMs + 7 * 3600 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  return { ymd: `${y}-${m}-${d}`, hm: `${hh}:${mm}`, display: `${y}-${m}-${d} ${hh}:${mm} (UTC+7)` };
}

function extractEmvKhqrMerchantHints(rawPayload: string): string {
  const s = (rawPayload || '').trim();
  if (!s.startsWith('000201')) return '';
  const extracted: string[] = [];
  let idx = 0;
  while (idx + 4 <= s.length) {
    const tag = s.slice(idx, idx + 2);
    const len = parseInt(s.slice(idx + 2, idx + 4), 10);
    if (!/^\d{2}$/.test(tag) || !Number.isFinite(len) || idx + 4 + len > s.length) break;
    const val = s.slice(idx + 4, idx + 4 + len);
    if (tag === '59') extracted.push(val);
    if (tag === '29' || tag === '30') {
      const idMatch = val.match(/^00\d{2}([^]+)/);
      if (idMatch?.[1]) extracted.push(idMatch[1].slice(0, 40));
    }
    idx += 4 + len;
  }
  return extracted.join(' ');
}

function getShopMerchantHints(settings: Record<string, unknown> | null): string[] {
  if (!settings) return [];
  const emvHints = extractEmvKhqrMerchantHints(String(settings.khqrPayload || ''));
  const customMerchant =
    String(settings.khqrMerchantName || '').trim().toUpperCase() !== 'EMERALD BREW CAFE'
      ? String(settings.khqrMerchantName || '')
      : '';
  const bankSpecificFields = [emvHints, customMerchant, settings.khqrBakongId, settings.bankInfo]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join(' ');

  const sourceText =
    bankSpecificFields ||
    [settings.brandTitle, settings.shopName]
      .map((v) => String(v || '').trim())
      .filter(Boolean)
      .join(' ');

  const stopWords = new Set([
    'emerald',
    'brew',
    'cafe',
    'coffee',
    'shop',
    'store',
    'aba',
    'bakong',
    'khqr',
    'pay',
    'bank',
    'acleda',
    'wing',
    'canadia',
    'sathapana',
    'prasac',
  ]);
  const tokens = sourceText
    .toLowerCase()
    .split(/[^a-z0-9\u1780-\u17ff]+/)
    .filter((t) => (/^\d+$/.test(t) ? t.length >= 4 : t.length >= 3))
    .filter((t) => !stopWords.has(t));
  return Array.from(new Set(tokens));
}

function doesRecipientMatchShop(
  merchantHints: string[],
  recipientName: string,
  recipientAccount: string
): boolean {
  if (!merchantHints.length) return true;
  const combined = `${recipientName || ''} ${recipientAccount || ''}`.toLowerCase();
  const cleanCombinedDigits = combined.replace(/\D/g, '');
  if (!combined.trim() || combined.trim().length < 2) return true;

  // Strip masking characters (*, •, x) when checking partial names displayed by some Cambodian banks
  const unmaskedWords = combined
    .replace(/[*•]+/g, ' ')
    .split(/[^a-z0-9\u1780-\u17ff]+/)
    .filter((w) => w.length >= 2);
  const hasMasking = /[*•]/.test(combined);
  // If bank completely masked the recipient string, do not reject solely on masked text
  if (hasMasking && unmaskedWords.length === 0 && cleanCombinedDigits.length < 3) {
    return true;
  }

  for (const hint of merchantHints) {
    if (/^\d+$/.test(hint)) {
      const tail = hint.slice(-4);
      if (cleanCombinedDigits.includes(tail)) return true;
    } else {
      if (combined.includes(hint)) return true;
      if (
        hint.length >= 3 &&
        unmaskedWords.some((w) => w.startsWith(hint.slice(0, 3)) || hint.startsWith(w))
      ) {
        return true;
      }
    }
  }
  return false;
}

function sanitizeGeminiDiagnostic(raw: string): string {
  return String(raw || '')
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
}

function isSlipAutoVerifyReady(env: Env): boolean {
  return Boolean(getEffectiveGeminiKey(env) || env.AI);
}

function formatGeminiSlipErrorMessage(err: unknown): { httpStatus: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err || '');
  const upper = raw.toUpperCase();
  if (raw) {
    console.error('Receipt verification technical error:', sanitizeGeminiDiagnostic(raw));
  }
  if (upper.includes('RESOURCE_EXHAUSTED') || upper.includes('429')) {
    return {
      httpStatus: 429,
      message: 'មានសំណើផ្ទៀងផ្ទាត់ច្រើនក្នុងពេលតែមួយ! សូមរង់ចាំបន្តិច រួចសាកល្បងម្តងទៀត ឬផ្ញើទៅ Telegram ហាង។',
    };
  }
  if (upper.includes('ABORT') || upper.includes('TIMEOUT')) {
    return {
      httpStatus: 504,
      message: 'ការផ្ទៀងផ្ទាត់វិក្កយបត្រចំណាយពេលយូរពេក! សូមសាកល្បងម្តងទៀត ឬផ្ញើទៅ Telegram ហាង។',
    };
  }
  return {
    httpStatus: 502,
    message: 'ប្រព័ន្ធផ្ទៀងផ្ទាត់ស្វ័យប្រវត្តិមានភាពរអាក់រអួលបណ្តោះអាសន្ន! សូមសាកល្បងម្តងទៀត ឬចុច «ផ្ញើទៅ Telegram ហាង» ដើម្បីឱ្យម្ចាស់ហាងចុចបញ្ជាក់ជូនភ្លាមៗ។',
  };
}

function isAllowedDiscoveredGeminiModel(name: string): boolean {
  const n = name.toLowerCase();
  if (!n.includes('gemini-')) return false;
  // Strictly block deprecated/prohibited or non-vision/specialized models
  const blocked = [
    'gemini-1.0',
    'gemini-1.5',
    'gemini-2.0',
    'gemini-pro',
    'embedding',
    'imagen',
    'veo',
    'lyria',
    'tts',
    'live',
    'transcribe',
    'translate',
    'aqa',
    'robotics',
    'computer-use',
  ];
  if (blocked.some((b) => n.includes(b))) return false;
  return true;
}

async function discoverActiveGeminiFlashModels(apiKey: string): Promise<string[]> {
  try {
    const res = await fetchWithTimeout(
      'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000',
      {
        method: 'GET',
        headers: {
          'x-goog-api-key': apiKey,
          'User-Agent': 'aistudio-build',
        },
      },
      8000
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    };
    const list = (data.models || [])
      .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, ''))
      .filter((name) => isAllowedDiscoveredGeminiModel(name));

    const score = (name: string): number => {
      const n = name.toLowerCase();
      let s = 0;
      if (n.includes('gemini-4')) s += 500;
      else if (n.includes('gemini-3.5')) s += 380;
      else if (n.includes('gemini-3.1')) s += 320;
      else if (n.includes('gemini-3')) s += 300;
      else if (n.includes('gemini-2.5')) s += 200;
      if (n.includes('flash') || n.includes('hydrogen')) s += 50;
      if (n.includes('lite')) s += 10;
      if (n.includes('preview')) s -= 5;
      if (n.includes('image')) s -= 250;
      return s;
    };
    return list.sort((a, b) => score(b) - score(a)).slice(0, 10);
  } catch {
    return [];
  }
}

let cachedGeminiGeoBlockedUntil = 0;
let cachedWorkingGeminiModel: { model: string; thinkingLevel?: 'LOW' | 'MINIMAL' } | null = null;
let cachedWorkingWorkersAiModel: string | null = null;
const agreedWorkersAiModels = new Set<string>();

function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number, timeoutMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function analyzeBankSlipWithGeminiRest(
  apiKey: string,
  dataUri: string,
  db: PersistedDatabase,
  sess: PaymentVerifySession
): Promise<AnalyzedSlipResult> {
  const m = dataUri.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!m) {
    throw new Error('ទម្រង់រូបភាពវិក្កយបត្រមិនត្រឹមត្រូវទេ');
  }
  const mimeType = m[1];
  const base64Data = m[2];
  const nowPP = formatPhnomPenhDateTime(Date.now());
  const merchantHints = getShopMerchantHints(db.shopSettings);

  const prompt = [
    'Analyze this uploaded bank transfer receipt / payment slip image strictly for anti-fraud verification in Cambodia.',
    `Expected payment amount: ${sess.expectedAmount} ${sess.currency} (or USD $${sess.expectedAmountUsd.toFixed(2)}).`,
    merchantHints.length ? `Expected shop recipient keywords/account: ${merchantHints.join(', ')}.` : '',
    `Current Cambodia time: ${nowPP.display}.`,
    'Rules:',
    '1. isBankReceipt=true ONLY if this is an authentic completed banking/e-wallet payment confirmation receipt (ABA, ACLEDA, Bakong, Wing, Canadia, Sathapana, Prince, Chip Mong, Vattanac, KB Prasac, Phillip Bank, etc.). A KHQR scan-to-pay screen BEFORE payment is NOT a receipt (isBankReceipt=false). Random photos/text notes are NOT receipts.',
    '2. transferStatus: SUCCESS only if clearly marked completed/successful/paid. PENDING, FAILED, or UNKNOWN otherwise.',
    '3. Extract exact numeric paidAmount and currency (USD or KHR or OTHER) printed on the receipt. Never guess.',
    '4. Extract transactionId (Trx ID / Ref / Hash / Trace No) printed on the receipt, recipientName, recipientAccount.',
    '5. Extract receiptDateYmd (YYYY-MM-DD) and receiptTimeHm (24h HH:MM) converted if AM/PM is shown, or empty string if absent.',
    '6. Set appearsTampered=true if digits/text look edited, pasted over, mismatched fonts, blurred/cropped out amount or status, or artificially altered.',
  ]
    .filter(Boolean)
    .join('\n');

  const tryModel = async (
    model: string,
    thinkingLevel?: 'LOW' | 'MINIMAL'
  ): Promise<AnalyzedSlipResult> => {
    const res = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
          'User-Agent': 'aistudio-build',
        },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType, data: base64Data } },
                { text: prompt },
              ],
            },
          ],
          generationConfig: {
            ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                isBankReceipt: { type: 'BOOLEAN' },
                transferStatus: { type: 'STRING', enum: ['SUCCESS', 'PENDING', 'FAILED', 'UNKNOWN'] },
                bankName: { type: 'STRING' },
                paidAmount: { type: 'NUMBER' },
                currency: { type: 'STRING', enum: ['USD', 'KHR', 'OTHER'] },
                transactionId: { type: 'STRING' },
                recipientName: { type: 'STRING' },
                recipientAccount: { type: 'STRING' },
                receiptDateYmd: { type: 'STRING' },
                receiptTimeHm: { type: 'STRING' },
                appearsTampered: { type: 'BOOLEAN' },
                summaryKm: { type: 'STRING' },
              },
              required: [
                'isBankReceipt',
                'transferStatus',
                'bankName',
                'paidAmount',
                'currency',
                'transactionId',
                'recipientName',
                'recipientAccount',
                'receiptDateYmd',
                'receiptTimeHm',
                'appearsTampered',
                'summaryKm',
              ],
            },
          },
        }),
      },
      9000
    );

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      let msgSummary = errBody;
      try {
        const parsed = JSON.parse(errBody) as { error?: { message?: string; status?: string } };
        if (parsed?.error?.message) {
          msgSummary = `${parsed.error.status || ''} ${parsed.error.message}`.trim();
        }
      } catch {
        // use raw errBody
      }
      throw new Error(`Gemini API HTTP ${res.status}: ${msgSummary.slice(0, 260)}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = (data.candidates?.[0]?.content?.parts?.[0]?.text || '{}')
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();
    return JSON.parse(rawText || '{}') as AnalyzedSlipResult;
  };

  const baseCandidates: Array<{ model: string; thinkingLevel?: 'LOW' | 'MINIMAL' }> = [
    { model: 'gemini-4-hydrogen', thinkingLevel: 'LOW' },
    { model: 'gemini-3.1-flash-lite', thinkingLevel: 'MINIMAL' },
    { model: 'gemini-3.1-flash-lite-preview', thinkingLevel: 'MINIMAL' },
    { model: 'gemini-3.5-flash-lite' },
    { model: 'gemini-3.5-flash' },
    { model: 'gemini-2.5-flash-lite' },
    { model: 'gemini-2.5-flash' },
    { model: 'gemini-3-flash-preview', thinkingLevel: 'MINIMAL' },
  ];
  const candidateModels = cachedWorkingGeminiModel
    ? [
        cachedWorkingGeminiModel,
        ...baseCandidates.filter((c) => c.model !== cachedWorkingGeminiModel?.model),
      ]
    : baseCandidates;

  const tried = new Set<string>();
  const suggestedModels: string[] = [];
  let lastErr: unknown = null;
  for (const candidate of candidateModels) {
    tried.add(candidate.model);
    try {
      const parsed = await tryModel(candidate.model, candidate.thinkingLevel);
      cachedWorkingGeminiModel = candidate;
      return parsed;
    } catch (err) {
      lastErr = err;
      if (cachedWorkingGeminiModel?.model === candidate.model) {
        cachedWorkingGeminiModel = null;
      }
      const msg = err instanceof Error ? err.message : '';
      const upper = msg.toUpperCase();
      if (
        upper.includes('API_KEY_INVALID') ||
        upper.includes('API KEY NOT VALID') ||
        upper.includes('PERMISSION_DENIED') ||
        upper.includes('HTTP 403') ||
        upper.includes('LOCATION') ||
        upper.includes('FAILED_PRECONDITION')
      ) {
        throw err;
      }
      const hintMatches = msg.matchAll(/(?:use|try)\s+models\/(gemini-[a-z0-9._-]+)/gi);
      for (const hm of hintMatches) {
        if (hm[1] && !tried.has(hm[1])) suggestedModels.push(hm[1]);
      }
    }
  }

  for (const hinted of suggestedModels) {
    if (tried.has(hinted)) continue;
    tried.add(hinted);
    try {
      const parsed = await tryModel(hinted);
      cachedWorkingGeminiModel = { model: hinted };
      return parsed;
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message.toUpperCase() : '';
      if (
        msg.includes('API_KEY_INVALID') ||
        msg.includes('API KEY NOT VALID') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('HTTP 403') ||
        msg.includes('LOCATION') ||
        msg.includes('FAILED_PRECONDITION')
      ) {
        throw err;
      }
    }
  }

  // Fallback: dynamically discover available Gemini models on the user's API key if static names returned 404
  const discovered = await discoverActiveGeminiFlashModels(apiKey);
  for (const modelName of discovered) {
    if (tried.has(modelName)) continue;
    tried.add(modelName);
    try {
      const parsed = await tryModel(modelName);
      cachedWorkingGeminiModel = { model: modelName };
      return parsed;
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message.toUpperCase() : '';
      if (
        msg.includes('API_KEY_INVALID') ||
        msg.includes('API KEY NOT VALID') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('HTTP 403') ||
        msg.includes('LOCATION') ||
        msg.includes('FAILED_PRECONDITION')
      ) {
        throw err;
      }
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('Gemini API call failed');
}

function buildSlipOcrPrompt(db: PersistedDatabase, sess: PaymentVerifySession): string {
  const nowPP = formatPhnomPenhDateTime(Date.now());
  const merchantHints = getShopMerchantHints(db.shopSettings);
  return [
    'You are verifying a Cambodian mobile banking transfer receipt image (ABA, ACLEDA, Bakong, Wing, Canadia, Chip Mong, Sathapana, Prince, KB Prasac).',
    'Output ONLY a single raw JSON object (no markdown, no explanation).',
    `Expected order payment: ${sess.expectedAmount} ${sess.currency} ($${sess.expectedAmountUsd.toFixed(2)}).`,
    merchantHints.length ? `Shop recipient hints: ${merchantHints.join(', ')}.` : '',
    `Current Cambodia time: ${nowPP.display}.`,
    'Extraction rules:',
    '- isBankReceipt: true ONLY if this is a completed payment confirmation screen/slip. false if it is an unpaid KHQR QR-scan page, photo, or unrelated image.',
    '- transferStatus: "SUCCESS" if clearly paid/completed/successful (e.g. Completed, Paid, Success, Transferred, ជោគជ័យ). Otherwise "PENDING", "FAILED", or "UNKNOWN".',
    '- paidAmount: exact numeric amount paid (number only, no $ or commas). Convert 4,100 to 4100.',
    '- currency: "USD" or "KHR" or "OTHER". Use "USD" for $ / US$, "KHR" for ៛ / Riel.',
    '- transactionId: Trx ID / Ref / Trace No / Hash string on receipt, or "" if none.',
    '- recipientName & recipientAccount: payee name/account shown on receipt (or "").',
    '- receiptDateYmd: "YYYY-MM-DD" in Cambodia time if visible, or "".',
    '- receiptTimeHm: 24-hour "HH:MM" if visible, or "".',
    '- appearsTampered: false for normal mobile screenshots, slight JPEG blur, or cropping. Set true ONLY if numbers/text were clearly pasted/photoshopped.',
    '- summaryKm: short Khmer message if invalid/rejected, else "".',
    'JSON schema keys: {"isBankReceipt":boolean,"transferStatus":"SUCCESS"|"PENDING"|"FAILED"|"UNKNOWN","bankName":string,"paidAmount":number,"currency":"USD"|"KHR"|"OTHER","transactionId":string,"recipientName":string,"recipientAccount":string,"receiptDateYmd":string,"receiptTimeHm":string,"appearsTampered":boolean,"summaryKm":string}',
  ]
    .filter(Boolean)
    .join('\n');
}

function parseSlipNumberAmount(rawVal: unknown): number {
  if (typeof rawVal === 'number') return Number.isFinite(rawVal) ? rawVal : 0;
  let str = String(rawVal || '').trim();
  if (!str) return 0;
  // Handle European decimal like "1,50" when unambiguous, otherwise treat comma as thousands separator
  str = str.replace(/[^0-9.,-]/g, '');
  if (/^\d+,\d{2}$/.test(str) && !str.includes('.')) {
    str = str.replace(',', '.');
  } else {
    str = str.replace(/,/g, '');
  }
  const num = parseFloat(str);
  return Number.isFinite(num) ? num : 0;
}

function normalizeAnalyzedSlip(raw: unknown, sess?: PaymentVerifySession): AnalyzedSlipResult {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const paidAmount = parseSlipNumberAmount(r.paidAmount);

  const rawCurrency = String(r.currency || '').trim().toUpperCase();
  const rawPaidStr = String(r.paidAmount || '').toUpperCase();
  let currency: 'USD' | 'KHR' | 'OTHER' = 'OTHER';
  if (
    rawCurrency === 'USD' ||
    rawCurrency === 'US$' ||
    rawCurrency === '$' ||
    rawCurrency.includes('DOLLAR') ||
    rawPaidStr.includes('$') ||
    rawPaidStr.includes('USD')
  ) {
    currency = 'USD';
  } else if (
    rawCurrency === 'KHR' ||
    rawCurrency === 'RIEL' ||
    rawCurrency === 'RIELS' ||
    rawCurrency === '៛' ||
    rawPaidStr.includes('KHR') ||
    rawPaidStr.includes('៛')
  ) {
    currency = 'KHR';
  } else if (paidAmount > 0 && sess) {
    // Disambiguate omitted currency when magnitude unmistakably fits KHR (>= 100) vs USD (< 100)
    if (sess.currency === 'KHR' && paidAmount >= 100) currency = 'KHR';
    else if (paidAmount < 100 && Math.abs(paidAmount - sess.expectedAmountUsd) <= 0.05) currency = 'USD';
    else if (sess.currency === 'USD' && paidAmount >= 400) currency = 'KHR';
  }

  const rawStatus = String(r.transferStatus || '').trim().toUpperCase();
  let transferStatus: AnalyzedSlipResult['transferStatus'] = 'UNKNOWN';
  if (
    /SUCCESS|COMPLETE|COMPLET|PAID|CONFIRMED|APPROVED|DONE|SENT|TRANSFERRED|ជោគជ័យ|បានវេរ/.test(
      rawStatus
    )
  ) {
    transferStatus = 'SUCCESS';
  } else if (/PEND|PROCESS|WAIT|កំពុង/.test(rawStatus)) {
    transferStatus = 'PENDING';
  } else if (/FAIL|DECLIN|REJECT|CANCEL|ERROR|បរាជ័យ/.test(rawStatus)) {
    transferStatus = 'FAILED';
  }

  const rawReceiptFlag = r.isBankReceipt;
  const bankName = sanitizeText(r.bankName, 40);
  const isBankReceipt =
    rawReceiptFlag === true ||
    String(rawReceiptFlag).trim().toLowerCase() === 'true' ||
    rawReceiptFlag === 1 ||
    (rawReceiptFlag === undefined && paidAmount > 0 && transferStatus === 'SUCCESS' && Boolean(bankName));

  const appearsTampered =
    r.appearsTampered === true || String(r.appearsTampered).trim().toLowerCase() === 'true';

  // Normalize common YYYY/MM/DD or DD-MM-YYYY date strings to YYYY-MM-DD
  let receiptDateYmd = String(r.receiptDateYmd || '').trim().replace(/\//g, '-');
  const dmyMatch = receiptDateYmd.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (dmyMatch) {
    receiptDateYmd = `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
  }

  const timeMatch = String(r.receiptTimeHm || '').trim().match(/(\d{1,2}):(\d{2})(?:\s*(AM|PM))?/i);
  let receiptTimeHm = '';
  if (timeMatch) {
    let hh = parseInt(timeMatch[1], 10);
    const mm = timeMatch[2];
    const ap = (timeMatch[3] || '').toUpperCase();
    if (ap === 'PM' && hh < 12) hh += 12;
    if (ap === 'AM' && hh === 12) hh = 0;
    if (hh >= 0 && hh <= 23) {
      receiptTimeHm = `${String(hh).padStart(2, '0')}:${mm}`;
    }
  }

  return {
    isBankReceipt,
    transferStatus,
    bankName,
    paidAmount,
    currency,
    transactionId: sanitizeText(r.transactionId, 60),
    recipientName: sanitizeText(r.recipientName, 80),
    recipientAccount: sanitizeText(r.recipientAccount, 40),
    receiptDateYmd,
    receiptTimeHm,
    appearsTampered,
    summaryKm: sanitizeText(r.summaryKm, 180),
  };
}

function extractWorkersAiJson(res: unknown, sess?: PaymentVerifySession): AnalyzedSlipResult {
  if (!res || typeof res !== 'object') {
    throw new Error('Workers AI empty response');
  }
  const obj = res as {
    response?: unknown;
    choices?: Array<{ message?: { content?: unknown } }>;
  };
  let candidate: unknown = obj.response;
  if (candidate === undefined && Array.isArray(obj.choices)) {
    candidate = obj.choices[0]?.message?.content;
  }
  if (candidate && typeof candidate === 'object' && 'isBankReceipt' in (candidate as Record<string, unknown>)) {
    return normalizeAnalyzedSlip(candidate, sess);
  }
  const rawText = (typeof candidate === 'string' ? candidate : JSON.stringify(candidate ?? obj))
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const jsonMatch = rawText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error(`Workers AI non-JSON response: ${rawText.slice(0, 120)}`);
  }
  return normalizeAnalyzedSlip(JSON.parse(jsonMatch[0]), sess);
}

async function analyzeBankSlipWithWorkersAi(
  ai: NonNullable<Env['AI']>,
  dataUri: string,
  db: PersistedDatabase,
  sess: PaymentVerifySession
): Promise<AnalyzedSlipResult> {
  const prompt = buildSlipOcrPrompt(db, sess);
  const baseModels: Array<{ id: string; supportsJsonMode: boolean }> = [
    { id: '@cf/meta/llama-4-scout-17b-16e-instruct', supportsJsonMode: true },
    { id: '@cf/meta/llama-3.2-11b-vision-instruct', supportsJsonMode: false },
    { id: '@cf/mistralai/mistral-small-3.1-24b-instruct', supportsJsonMode: true },
  ];
  const models =
    cachedWorkingWorkersAiModel && baseModels.some((m) => m.id === cachedWorkingWorkersAiModel)
      ? [
          baseModels.find((m) => m.id === cachedWorkingWorkersAiModel)!,
          ...baseModels.filter((m) => m.id !== cachedWorkingWorkersAiModel),
        ]
      : baseModels;

  let lastErr: unknown = null;
  for (const modelSpec of models) {
    const runInference = (useJsonMode: boolean): Promise<unknown> =>
      runWithTimeout(
        ai.run(modelSpec.id, {
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                { type: 'image_url', image_url: { url: dataUri } },
              ],
            },
          ],
          ...(useJsonMode ? { response_format: { type: 'json_object' } } : {}),
          max_tokens: 240,
          temperature: 0.05,
        }),
        11500,
        `Workers AI timeout on ${modelSpec.id}`
      );

    try {
      let res: unknown;
      try {
        res = await runInference(modelSpec.supportsJsonMode);
      } catch (innerErr) {
        const innerMsg = innerErr instanceof Error ? innerErr.message : String(innerErr || '');
        if (modelSpec.supportsJsonMode && /response_format|json_object|unsupported/i.test(innerMsg)) {
          res = await runInference(false);
        } else {
          throw innerErr;
        }
      }
      const parsed = extractWorkersAiJson(res, sess);
      cachedWorkingWorkersAiModel = modelSpec.id;
      return parsed;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || '');
      // Automatically accept Meta model license terms on first Workers AI invocation
      if (!agreedWorkersAiModels.has(modelSpec.id) && /agree|license|5016|accept/i.test(msg)) {
        try {
          await runWithTimeout(ai.run(modelSpec.id, { prompt: 'agree' }), 4500, 'License accept timeout');
          agreedWorkersAiModels.add(modelSpec.id);
          const retryRes = await runInference(modelSpec.supportsJsonMode);
          const parsed = extractWorkersAiJson(retryRes, sess);
          cachedWorkingWorkersAiModel = modelSpec.id;
          return parsed;
        } catch (retryErr) {
          lastErr = retryErr;
          continue;
        }
      }
      if (cachedWorkingWorkersAiModel === modelSpec.id) {
        cachedWorkingWorkersAiModel = null;
      }
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Workers AI vision verification failed');
}

function validateReceiptAgainstSession(
  rawOcr: AnalyzedSlipResult,
  db: PersistedDatabase,
  sess: PaymentVerifySession,
  slipHash: string,
  manualRef: string
): { ok: true; paidAmount: number; paidCurrency: 'USD' | 'KHR'; effectiveRef: string; bankName: string } | {
  ok: false;
  httpStatus: number;
  status: 'amount_mismatch' | 'rejected';
  error: string;
} {
  const ocr = normalizeAnalyzedSlip(rawOcr, sess);
  if (!ocr.isBankReceipt) {
    return {
      ok: false,
      httpStatus: 400,
      status: 'rejected',
      error: ocr.summaryKm || 'រូបភាពនេះមិនមែនជាវិក្កយបត្រវេរលុយជោគជ័យពីធនាគារទេ! សូម Upload រូបវិក្កយបត្រវេរប្រាក់ពិតប្រាកដ។',
    };
  }
  if (ocr.appearsTampered) {
    return {
      ok: false,
      httpStatus: 400,
      status: 'rejected',
      error: 'ប្រព័ន្ធសុវត្ថិភាពរកឃើញថារូបវិក្កយបត្រនេះមានសញ្ញាកែសម្រួល ឬមិនច្បាស់លាស់! សូម Upload រូបដើម ឬផ្ញើជូនម្ចាស់ហាងពិនិត្យ។',
    };
  }
  if (ocr.transferStatus !== 'SUCCESS') {
    return {
      ok: false,
      httpStatus: 400,
      status: 'rejected',
      error: `ស្ថានភាពប្រតិបត្តិការណ៍លើវិក្កយបត្រមិនទាន់ជោគជ័យទេ (${ocr.transferStatus})!`,
    };
  }

  const paidAmt = Number(ocr.paidAmount || 0);
  if (!Number.isFinite(paidAmt) || paidAmt <= 0 || ocr.currency === 'OTHER') {
    return {
      ok: false,
      httpStatus: 400,
      status: 'amount_mismatch',
      error: 'មិនអាចអានចំនួនទឹកប្រាក់ និងរូបិយប័ណ្ណច្បាស់លើវិក្កយបត្របានទេ!',
    };
  }

  const khrRate = Number(db.shopSettings?.khqrKhrRate || 4100) || 4100;
  let paidMatches = false;
  if (ocr.currency === sess.currency) {
    const tol = sess.currency === 'KHR' ? 100 : 0.01;
    paidMatches = paidAmt + tol >= sess.expectedAmount;
  } else {
    const paidUsd = ocr.currency === 'KHR' ? paidAmt / khrRate : paidAmt;
    paidMatches = paidUsd + 0.02 >= sess.expectedAmountUsd;
  }

  if (!paidMatches) {
    const readStr =
      ocr.currency === 'KHR' ? `${Math.round(paidAmt).toLocaleString()} ៛` : `$${paidAmt.toFixed(2)}`;
    const reqStr =
      sess.currency === 'KHR'
        ? `${Math.round(sess.expectedAmount).toLocaleString()} ៛ ($${sess.expectedAmountUsd.toFixed(2)})`
        : `$${sess.expectedAmountUsd.toFixed(2)}`;
    return {
      ok: false,
      httpStatus: 400,
      status: 'amount_mismatch',
      error: `ចំនួនលុយលើវិក្កយបត្រមិនគ្រប់ទេ! អានឃើញ ${readStr} ≠ ត្រូវបង់ ${reqStr}`,
    };
  }

  const merchantHints = getShopMerchantHints(db.shopSettings);
  if (!doesRecipientMatchShop(merchantHints, ocr.recipientName, ocr.recipientAccount)) {
    return {
      ok: false,
      httpStatus: 400,
      status: 'rejected',
      error: `ឈ្មោះអ្នកទទួលលើវិក្កយបត្រ (${ocr.recipientName || ocr.recipientAccount}) មិនត្រូវគ្នានឹងគណនីហាងទេ!`,
    };
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(ocr.receiptDateYmd || '')) {
    const [yy, mm, dd] = ocr.receiptDateYmd.split('-').map(Number);
    const hasTime = /^\d{2}:\d{2}$/.test(ocr.receiptTimeHm || '');
    const [hh, min] = hasTime ? ocr.receiptTimeHm.split(':').map(Number) : [23, 59];
    const receiptUtcMs = Date.UTC(yy, mm - 1, dd, hh, min) - 7 * 3600 * 1000;
    const maxAllowedPastMs = hasTime ? 2 * 3600 * 1000 : 24 * 3600 * 1000;
    if (receiptUtcMs < sess.createdAt - maxAllowedPastMs) {
      return {
        ok: false,
        httpStatus: 400,
        status: 'rejected',
        error: `វិក្កយបត្រនេះចាស់ហួសពេល (${ocr.receiptDateYmd}${hasTime ? ` ${ocr.receiptTimeHm}` : ''})! សូមបង់ប្រាក់ថ្មី រួច Upload វិក្កយបត្រទើបវេរ។`,
      };
    }
  }

  const cleanOcrTx = sanitizeText(ocr.transactionId, 48).replace(/\s+/g, '');
  const cleanManual = sanitizeText(manualRef, 48).replace(/\s+/g, '');
  const effectiveRef = cleanOcrTx.length >= 4 ? cleanOcrTx : cleanManual;

  if (slipHash && isPaymentRefUsed(db, `slip:${slipHash}`)) {
    return {
      ok: false,
      httpStatus: 409,
      status: 'rejected',
      error: 'រូបវិក្កយបត្រ (Slip) នេះធ្លាប់បានប្រើប្រាស់សម្រាប់ការកម្ម៉ង់មុនរួចហើយ! ហាមប្រើម្តងទៀត។',
    };
  }
  if (effectiveRef && isPaymentRefUsed(db, `ref:${effectiveRef.toLowerCase()}`)) {
    return {
      ok: false,
      httpStatus: 409,
      status: 'rejected',
      error: `លេខប្រតិបត្តិការណ៍ (${effectiveRef}) នេះធ្លាប់បានប្រើប្រាស់រួចហើយ!`,
    };
  }

  return {
    ok: true,
    paidAmount: paidAmt,
    paidCurrency: ocr.currency === 'KHR' ? 'KHR' : 'USD',
    effectiveRef: effectiveRef || `SLIP-${slipHash.slice(0, 8).toUpperCase()}`,
    bankName: sanitizeText(ocr.bankName, 40) || 'Bank Transfer',
  };
}

function toPublicMember(rec: MemberRecord) {
  return {
    id: rec.id,
    name: rec.name,
    phone: rec.phone,
    phoneVerified: rec.phoneVerified,
    telegramUsername: rec.telegramUsername,
    telegramId: rec.telegramId,
    telegramPhotoUrl: rec.telegramPhotoUrl,
    telegramVerified: rec.telegramVerified,
    points: rec.points,
    hasPin: Boolean(rec.pinHash && rec.pinSalt),
    createdAt: rec.createdAt,
    lastLoginAt: rec.lastLoginAt,
  };
}

function isValidMemberPin(pin: string): boolean {
  return /^\d{4,8}$/.test(pin);
}

function isWeakMemberPin(pin: string): boolean {
  if (/^(\d)\1+$/.test(pin)) return true;
  const weakSet = new Set([
    '1234',
    '4321',
    '0123',
    '3210',
    '12345',
    '54321',
    '123456',
    '654321',
    '1122',
    '2211',
    '1212',
    '2121',
    '112233',
  ]);
  return weakSet.has(pin);
}

async function getAuthenticatedMember(
  req: Request,
  env: Env,
  db: PersistedDatabase
): Promise<{ member: MemberRecord; payload: TokenPayload } | null> {
  const payload = await verifySessionToken(env, db.sessionSecret, extractBearer(req));
  if (!payload || payload.role !== 'member') return null;
  const member = db.members.find((m) => m.id === payload.sub);
  if (!member) return null;
  if ((payload.ver ?? 1) !== (member.tokenVersion ?? 1)) return null;
  return { member, payload };
}

function upsertMember(
  db: PersistedDatabase,
  params: {
    targetMemberId?: string;
    name?: string;
    phone?: string;
    phoneVerified?: boolean;
    telegramUsername?: string;
    telegramId?: string;
    telegramPhotoUrl?: string;
    telegramVerified?: boolean;
    pointsDelta?: number;
  }
): { ok: true; member: MemberRecord } | { ok: false; error: string } {
  // Never match/hijack accounts via unverified phone or unverified telegramUsername.
  let existing: MemberRecord | undefined;
  if (params.targetMemberId) {
    existing = db.members.find((m) => m.id === params.targetMemberId);
  }
  if (!existing && params.telegramId) {
    existing = db.members.find((m) => m.telegramId === params.telegramId);
  }
  if (!existing && params.phone && params.phoneVerified) {
    const holder = db.members.find((m) => m.phone === params.phone);
    if (holder) {
      if (holder.phoneVerified) {
        if (params.telegramId && holder.telegramId && holder.telegramId !== params.telegramId) {
          return {
            ok: false,
            error: 'លេខទូរស័ព្ទនេះត្រូវបានផ្ទៀងផ្ទាត់ជាមួយគណនី Telegram ផ្សេងរួចហើយ!',
          };
        }
        existing = holder;
      } else {
        // Strip unverified squatter phone so the real SIM owner gets a clean verified account
        holder.phone = '';
        holder.phoneVerified = false;
        holder.tokenVersion = (holder.tokenVersion || 1) + 1;
      }
    }
  }

  // Enforce verified phone exclusivity across different accounts
  if (params.phone && params.phoneVerified) {
    const conflict = db.members.find((m) => m !== existing && m.phone === params.phone);
    if (conflict) {
      if (conflict.phoneVerified) {
        return {
          ok: false,
          error: 'លេខទូរស័ព្ទនេះត្រូវបានផ្ទៀងផ្ទាត់ជាមួយគណនីផ្សេងរួចហើយ!',
        };
      }
      conflict.phone = '';
      conflict.phoneVerified = false;
      conflict.tokenVersion = (conflict.tokenVersion || 1) + 1;
    }
  }

  // Release unverified @username claim on another phone-only account when real Telegram user verifies
  if (params.telegramVerified && params.telegramUsername) {
    const lc = params.telegramUsername.toLowerCase();
    for (const m of db.members) {
      if (m !== existing && !m.telegramId && m.telegramUsername.toLowerCase() === lc) {
        m.telegramUsername = '';
      }
    }
  }

  const now = Date.now();
  if (existing) {
    if (params.name) existing.name = params.name;
    if (params.phone && params.phoneVerified) {
      existing.phone = params.phone;
      existing.phoneVerified = true;
    }
    if (params.telegramUsername && (params.telegramVerified || !existing.telegramUsername)) {
      existing.telegramUsername = params.telegramUsername;
    }
    if (params.telegramId) existing.telegramId = params.telegramId;
    if (params.telegramPhotoUrl) existing.telegramPhotoUrl = params.telegramPhotoUrl;
    if (params.telegramVerified) existing.telegramVerified = true;
    if (params.pointsDelta) existing.points += params.pointsDelta;
    if (!existing.tokenVersion) existing.tokenVersion = 1;
    existing.lastLoginAt = now;
    return { ok: true, member: existing };
  }

  const rec: MemberRecord = {
    id: `MBR-${randomHex(6).toUpperCase()}`,
    name: params.name || 'អតិថិជន',
    phone: params.phoneVerified && params.phone ? params.phone : '',
    phoneVerified: Boolean(params.phoneVerified && params.phone),
    telegramUsername: params.telegramUsername || '',
    telegramId: params.telegramId,
    telegramPhotoUrl: params.telegramPhotoUrl,
    telegramVerified: Boolean(params.telegramVerified),
    points: Math.max(1, params.pointsDelta || 1),
    tokenVersion: 1,
    createdAt: now,
    lastLoginAt: now,
  };
  db.members.unshift(rec);
  return { ok: true, member: rec };
}

async function sendTelegramBotMessage(
  botToken: string,
  chatId: string,
  text: string,
  replyMarkup?: Record<string, unknown>
): Promise<{ ok: boolean; messageId?: number }> {
  if (!botToken || !chatId) return { ok: false };
  try {
    const body: Record<string, unknown> = { chat_id: chatId.trim(), text, parse_mode: 'HTML' };
    if (replyMarkup) body.reply_markup = replyMarkup;
    const resp = await fetchWithTimeout(
      `https://api.telegram.org/bot${botToken}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      6000
    );
    const data = (await resp.json()) as { ok?: boolean; result?: { message_id?: number } };
    return { ok: Boolean(data.ok), messageId: data.result?.message_id };
  } catch {
    return { ok: false };
  }
}

async function sendTelegramBotPhoto(
  botToken: string,
  chatId: string,
  dataUri: string,
  caption: string,
  replyMarkup?: Record<string, unknown>
): Promise<{ ok: boolean; messageId?: number }> {
  if (!botToken || !chatId) return { ok: false };
  const m = dataUri.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!m) return { ok: false };
  try {
    const mime = m[1];
    const bin = atob(m[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const ext = mime.includes('png') ? 'png' : 'jpg';
    const form = new FormData();
    form.append('chat_id', chatId.trim());
    form.append('caption', caption);
    form.append('parse_mode', 'HTML');
    if (replyMarkup) form.append('reply_markup', JSON.stringify(replyMarkup));
    form.append('photo', new Blob([bytes], { type: mime }), `payment-slip.${ext}`);

    const resp = await fetchWithTimeout(
      `https://api.telegram.org/bot${botToken}/sendPhoto`,
      { method: 'POST', body: form },
      9000
    );
    const data = (await resp.json()) as { ok?: boolean; result?: { message_id?: number } };
    return { ok: Boolean(data.ok), messageId: data.result?.message_id };
  } catch {
    return { ok: false };
  }
}

async function answerTelegramCallback(botToken: string, callbackId: string, text: string): Promise<void> {
  if (!botToken || !callbackId) return;
  try {
    await fetchWithTimeout(
      `https://api.telegram.org/bot${botToken}/answerCallbackQuery`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callback_query_id: callbackId, text, show_alert: false }),
      },
      4000
    );
  } catch {
    // ignore
  }
}

async function editTelegramReplyText(
  botToken: string,
  chatId: string,
  messageId: number,
  text: string
): Promise<void> {
  if (!botToken || !chatId || !messageId) return;
  try {
    await fetchWithTimeout(
      `https://api.telegram.org/bot${botToken}/editMessageText`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          message_id: messageId,
          text,
          parse_mode: 'HTML',
          reply_markup: { inline_keyboard: [] },
        }),
      },
      4500
    );
  } catch {
    // ignore
  }
}

function getShopBrandTitle(db: PersistedDatabase): string {
  return (
    (db.shopSettings && typeof db.shopSettings.brandTitle === 'string' && db.shopSettings.brandTitle.trim()) ||
    'SUAN COFFEE'
  );
}

function escapeHtmlAttr(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function injectShopMetaHtml(html: string, db: PersistedDatabase, requestUrl: string): string {
  const brand = getShopBrandTitle(db);
  const rawDesc =
    (db.shopSettings && typeof db.shopSettings.shopName === 'string' && db.shopSettings.shopName.trim()) ||
    'កម្ម៉ង់កាហ្វេពិសេស និងអាហារស្រស់ៗ Online ងាយស្រួល រហ័ស បង់តាម KHQR និងតាមដានការដឹកជញ្ជូនផ្ទាល់។';
  const desc = `${rawDesc} · ${brand}`;
  let origin = '';
  let pageUrl = requestUrl || '';
  try {
    const u = new URL(requestUrl);
    origin = u.origin;
    pageUrl = u.toString();
  } catch {
    // ignore
  }
  const ogImg = `${origin}/api/shop/og-image?v=${encodeURIComponent(brand.slice(0, 24))}`;
  const bEsc = escapeHtmlAttr(brand);
  const dEsc = escapeHtmlAttr(desc);
  const iEsc = escapeHtmlAttr(ogImg);
  const uEsc = escapeHtmlAttr(pageUrl);

  const schemaJson = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'CafeOrCoffeeShop',
    name: brand,
    description: desc,
    ...(pageUrl ? { url: pageUrl } : {}),
    ...(ogImg ? { image: ogImg } : {}),
  }).replace(/</g, '\\u003c');

  let out = html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${bEsc}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${dEsc}" />`
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${bEsc}" />`
    )
    .replace(
      /<meta\s+property="og:site_name"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:site_name" content="${bEsc}" />`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${dEsc}" />`
    )
    .replace(
      /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:image" content="${iEsc}" />`
    )
    .replace(
      /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:title" content="${bEsc}" />`
    )
    .replace(
      /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:description" content="${dEsc}" />`
    )
    .replace(
      /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:image" content="${iEsc}" />`
    );

  if (pageUrl && !/property="og:url"/i.test(out)) {
    out = out.replace('</head>', `  <meta property="og:url" content="${uEsc}" />\n  </head>`);
  }
  out = out.replace('</head>', `  <script type="application/ld+json">${schemaJson}</script>\n  </head>`);
  return out;
}

function escapeTgHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function editTelegramPaymentMessage(
  botToken: string,
  db: PersistedDatabase,
  sess: PaymentVerifySession,
  statusFooterHtml: string
): Promise<void> {
  if (!botToken || !sess.telegramChatId || !sess.telegramMessageId) return;
  const shopBrand = getShopBrandTitle(db);
  const amtText =
    sess.currency === 'KHR'
      ? `${Math.round(sess.expectedAmount).toLocaleString()} ៛ ($${sess.expectedAmountUsd.toFixed(2)})`
      : `$${sess.expectedAmountUsd.toFixed(2)}`;
  const nextText = [
    `💳 <b>${escapeTgHtml(shopBrand)} · ផ្ទៀងផ្ទាត់ការទូទាត់ KHQR</b>`,
    `🧾 វិក្កយបត្រ៖ <code>${escapeTgHtml(sess.billNumber)}</code>`,
    `💰 ចំនួនទឹកប្រាក់៖ <b>${escapeTgHtml(amtText)}</b>`,
    sess.customerName
      ? `👤 អតិថិជន៖ ${escapeTgHtml(sess.customerName)} (${escapeTgHtml(sess.customerPhone || '-')})`
      : '',
    sess.transactionRef ? `🔖 លេខយោង៖ <code>${escapeTgHtml(sess.transactionRef)}</code>` : '',
    '',
    statusFooterHtml,
  ]
    .filter(Boolean)
    .join('\n');

  const endpoint = sess.telegramHasPhoto ? 'editMessageCaption' : 'editMessageText';
  const payload = sess.telegramHasPhoto
    ? {
        chat_id: sess.telegramChatId,
        message_id: sess.telegramMessageId,
        caption: nextText,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [] },
      }
    : {
        chat_id: sess.telegramChatId,
        message_id: sess.telegramMessageId,
        text: nextText,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [] },
      };

  try {
    await fetchWithTimeout(
      `https://api.telegram.org/bot${botToken}/${endpoint}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      5000
    );
  } catch {
    // ignore
  }
}

async function getPayIndexIds(env: Env): Promise<string[]> {
  const raw = await kvGet(env, 'pay_index');
  const parsed = safeJsonParse<string[]>(raw);
  return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string' && id.trim()) : [];
}

async function addPayIndexId(env: Env, sid: string): Promise<void> {
  const prev = await getPayIndexIds(env);
  const next = [sid, ...prev.filter((id) => id !== sid)].slice(0, 25);
  await kvPut(env, 'pay_index', JSON.stringify(next), 900);
}

function getOrderTelegramKeyboard(
  orderId: string,
  status: unknown,
  paymentVerified?: boolean
): Record<string, unknown> {
  const st = String(status || 'Pending');
  const rows: Array<Array<{ text: string; callback_data: string }>> = [];
  if (st === 'Pending') {
    rows.push([
      { text: '✅ បញ្ជាក់ទទួលកម្ម៉ង់ (Confirm)', callback_data: `ord_ok:${orderId}` },
      { text: '🚀 រួចរាល់ (Ready)', callback_data: `ord_rdy:${orderId}` },
    ]);
    rows.push([{ text: '✔️ បញ្ចប់ (Done)', callback_data: `ord_done:${orderId}` }]);
  } else if (st === 'Brewing') {
    rows.push([
      { text: '🚀 រួចរាល់ / កំពុងដឹក (Ready)', callback_data: `ord_rdy:${orderId}` },
      { text: '✔️ បញ្ចប់ (Done)', callback_data: `ord_done:${orderId}` },
    ]);
  } else if (st === 'Ready') {
    rows.push([{ text: '✔️ បញ្ចប់ដល់ដៃ (Completed)', callback_data: `ord_done:${orderId}` }]);
  }
  if (!paymentVerified) {
    rows.push([{ text: '💵 ទទួលប្រាក់រួច (Mark Paid)', callback_data: `ord_paid:${orderId}` }]);
  }
  return { inline_keyboard: rows };
}

function buildOrderTelegramMessageText(
  db: PersistedDatabase,
  order: Record<string, unknown>,
  statusFooterHtml?: string
): string {
  const cust = (order.customer || {}) as Record<string, unknown>;
  const items = Array.isArray(order.items) ? (order.items as Array<Record<string, unknown>>) : [];
  const shopBrand = getShopBrandTitle(db);
  const khrRate = Number((db.shopSettings && db.shopSettings.khqrKhrRate) || 4100) || 4100;
  const grandTotalNum = Number(order.grandTotal || 0);
  const subtotalNum = Number(order.subtotal ?? grandTotalNum);
  const promoDiscNum = Number(order.promoDisc || 0);
  const loyaltyDiscNum = Number(order.loyaltyDisc || 0);
  const loyaltyPtsUsed = Math.round(Number(order.loyaltyPointsUsed || 0));
  const feeNum = Number(order.fee || 0);
  const khrTotal = Math.round(grandTotalNum * khrRate);

  const itemsTxt = items
    .map((i) => {
      const qty = Math.max(1, Number(i.qty || 1));
      const lineTotal = (Number(i.unitPrice || 0) * qty).toFixed(2);
      const opts = i.options ? ` (${escapeTgHtml(i.options)})` : '';
      return `• ${qty}x <b>${escapeTgHtml(i.name)}</b>${opts} — <b>$${lineTotal}</b>`;
    })
    .join('\n');
  const coords = cust.coords as { lat?: number; lng?: number } | undefined;
  const locTxt =
    order.type === 'dinein'
      ? `🪑 <b>ញ៉ាំនៅហាង · តុលេខ ${escapeTgHtml(cust.tableNum || 1)}</b>`
      : `📍 ដឹកជញ្ជូន៖ ${escapeTgHtml(cust.addressName || '-')}${
          cust.distanceKm ? ` (${escapeTgHtml(cust.distanceKm)} km)` : ''
        }${coords ? `\n🗺 https://maps.google.com/?q=${coords.lat},${coords.lng}` : ''}`;
  const noteLine = cust.addressNote ? `📝 កំណត់ចំណាំ៖ <i>${escapeTgHtml(cust.addressNote)}</i>` : '';

  const payMethodLabel = escapeTgHtml(order.payment || 'Cash');
  const payStatusLine = order.paymentVerified
    ? order.payment === 'KHQR / ABA'
      ? `✅ <b>ទូទាត់ KHQR រួចរាល់</b> (${
          order.paymentVerifiedBy === 'bakong_md5'
            ? 'Bakong Auto'
            : order.paymentVerifiedBy === 'telegram_owner'
              ? 'Telegram Approved'
              : order.paymentVerifiedBy === 'web_admin'
                ? 'Website Approved'
                : order.paymentVerifiedBy === 'auto_slip_ocr'
                  ? `Receipt Verified${order.paymentBankName ? ` · ${escapeTgHtml(order.paymentBankName)}` : ''}`
                  : 'Slip Verified'
        })${order.paymentRef ? ` · Ref: <code>${escapeTgHtml(order.paymentRef)}</code>` : ''}`
      : `✅ <b>ទូទាត់ប្រាក់រួច (${payMethodLabel})</b>${
          order.paymentVerifiedBy === 'telegram_owner' ? ' · Telegram' : ''
        }`
    : `💵 ទូទាត់៖ ${payMethodLabel} · ⚠️ <i>មិនទាន់បញ្ជាក់ទទួលប្រាក់</i>`;

  const st = String(order.status || 'Pending');
  const stLabel =
    st === 'Brewing'
      ? '✅ <b>ស្ថានភាព៖ ហាងបានបញ្ជាក់ &amp; កំពុងរៀបចំ (Confirmed)</b>'
      : st === 'Ready'
        ? '🚀 <b>ស្ថានភាព៖ រួចរាល់ / កំពុងដឹកជញ្ជូន (Ready)</b>'
        : st === 'Completed'
          ? '✔️ <b>ស្ថានភាព៖ បានបញ្ចប់ជោគជ័យ (Completed)</b>'
          : '⏳ <b>ស្ថានភាព៖ រង់ចាំការបញ្ជាក់ (Pending)</b>';
  const phoneBadge = cust.phone
    ? cust.phoneVerified
      ? ' ✅ Verified'
      : cust.memberVerified
        ? ' 🔐 Member'
        : ' ⚠️ មិនទាន់ផ្ទៀងផ្ទាត់'
    : '';

  const summaryLines = [
    `💵 សរុបទំនិញ៖ $${subtotalNum.toFixed(2)}`,
    promoDiscNum > 0 ? `🎟️ បញ្ចុះតម្លៃ Promo៖ -$${promoDiscNum.toFixed(2)}` : '',
    loyaltyDiscNum > 0
      ? `🎁 ប្តូរពិន្ទុ (${loyaltyPtsUsed || 10} ★)៖ -$${loyaltyDiscNum.toFixed(2)}`
      : '',
    order.type === 'delivery' ? `🛵 ថ្លៃដឹកជញ្ជូន៖ $${feeNum.toFixed(2)}` : '',
    `💰 <b>សរុបរួម៖ $${grandTotalNum.toFixed(2)}</b> (~ ${khrTotal.toLocaleString('en-US')} ៛)`,
  ].filter(Boolean);

  return [
    `🧾 <b>វិក្កយបត្រកម្ម៉ង់ · ${escapeTgHtml(shopBrand)}</b>`,
    `🔖 លេខ៖ <code>${escapeTgHtml(order.id)}</code> · 🕒 ${escapeTgHtml(order.timestamp || '')}`,
    `👤 ${escapeTgHtml(cust.name || '-')} (${escapeTgHtml(cust.phone || '-')}${phoneBadge})`,
    locTxt,
    noteLine,
    '────────────────────',
    itemsTxt || '• (គ្មានទំនិញ)',
    '────────────────────',
    ...summaryLines,
    payStatusLine,
    order.paymentSlipImg ? '🖼️ <i>មានភ្ជាប់រូបវិក្កយបត្រវេរប្រាក់ (Slip) ខាងក្រោម</i>' : '',
    statusFooterHtml || stLabel,
  ]
    .filter((v) => v !== '')
    .join('\n');
}

async function editTelegramOrderMessage(
  env: Env,
  botToken: string,
  db: PersistedDatabase,
  order: Record<string, unknown>,
  statusFooterHtml?: string
): Promise<void> {
  const msgId = Number(order.tgMessageId || 0);
  const chatId = String(order.tgChatId || getEffectiveChatId(env, db) || '').trim();
  if (!botToken || !chatId || !msgId) return;
  try {
    await fetchWithTimeout(
      `https://api.telegram.org/bot${botToken}/editMessageText`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          message_id: msgId,
          text: buildOrderTelegramMessageText(db, order, statusFooterHtml),
          parse_mode: 'HTML',
          reply_markup: getOrderTelegramKeyboard(
            String(order.id),
            order.status,
            Boolean(order.paymentVerified)
          ),
        }),
      },
      5000
    );
  } catch {
    // ignore
  }
}

let lastOrdersTgPollAt = 0;

async function processTelegramUpdates(
  env: Env,
  db: PersistedDatabase,
  botToken: string,
  activeNonce?: string,
  activeSession?: TelegramLinkSession
): Promise<TelegramLinkSession | undefined> {
  if (!botToken) return activeSession;
  let sessionRef = activeSession;
  try {
    const updRes = await fetchWithTimeout(
      `https://api.telegram.org/bot${botToken}/getUpdates?offset=${db.lastTelegramUpdateOffset}&limit=40&timeout=0`,
      {},
      4500
    );
    const updData = (await updRes.json()) as {
      ok?: boolean;
      result?: Array<{
        update_id: number;
        callback_query?: {
          id: string;
          data?: string;
          from?: { id: number; first_name?: string; username?: string };
          message?: { message_id?: number; chat?: { id?: number | string } };
        };
        message?: {
          text?: string;
          from?: { id: number; username?: string; first_name?: string; last_name?: string };
          contact?: { phone_number?: string; first_name?: string; last_name?: string; user_id?: number };
        };
      }>;
    };

    if (!updData.ok || !Array.isArray(updData.result)) return sessionRef;

    const shopBrand = getShopBrandTitle(db);
    let dirty = false;

    for (const upd of updData.result) {
      if (upd.update_id >= db.lastTelegramUpdateOffset) {
        db.lastTelegramUpdateOffset = upd.update_id + 1;
        dirty = true;
      }

      if (upd.callback_query?.data) {
        const cb = upd.callback_query;
        const dataStr = cb.data || '';
        const colonIdx = dataStr.indexOf(':');
        const action = colonIdx > 0 ? dataStr.slice(0, colonIdx) : '';
        const targetId = colonIdx > 0 ? dataStr.slice(colonIdx + 1) : '';
        const reviewerName = sanitizeText(cb.from?.first_name || cb.from?.username || 'ម្ចាស់ហាង', 40);

        if (action === 'tgauth_ok' || action === 'tgauth_no') {
          const authSess: TelegramLinkSession | null = targetId
            ? targetId === activeNonce && sessionRef
              ? sessionRef
              : safeJsonParse<TelegramLinkSession>(await kvGet(env, `tg:${targetId}`))
            : null;
          if (!authSess || authSess.expiresAt < Date.now()) {
            await answerTelegramCallback(botToken, cb.id, 'តំណផ្ទៀងផ្ទាត់ផុតកំណត់ហើយ');
            continue;
          }
          if (!cb.from?.id || String(cb.from.id) !== String(authSess.startedByTelegramId || '')) {
            await answerTelegramCallback(botToken, cb.id, 'សំណើនេះមិនមែនសម្រាប់គណនីអ្នកទេ');
            continue;
          }
          const editChatId = String(cb.message?.chat?.id ?? authSess.startedChatId ?? cb.from.id);
          const editMsgId = Number(cb.message?.message_id ?? authSess.promptMessageId ?? 0);

          if (action === 'tgauth_no') {
            authSess.approvedByTelegram = false;
            authSess.error =
              'ការចូលគណនីត្រូវបានបដិសេធដោយម្ចាស់ Telegram ផ្ទាល់! សូមកុំចែករំលែកតំណភ្ជាប់ឬ QR Code ទៅអ្នកដទៃ។';
            await kvPut(env, `tg:${targetId}`, JSON.stringify(authSess), 600);
            if (targetId === activeNonce) sessionRef = authSess;
            await answerTelegramCallback(botToken, cb.id, '🛡️ បានបដិសេធការចូលដោយសុវត្ថិភាព!');
            if (editMsgId) {
              await editTelegramReplyText(
                botToken,
                editChatId,
                editMsgId,
                `🛡️ <b>បានបដិសេធការចូលគណនី · ${shopBrand}</b>\n\n` +
                  `🔐 កូដវគ្គ៖ <code>${authSess.verifyCode}</code>\n` +
                  `❌ សំណើនេះត្រូវបានបិទខ្ទប់ដោយសុវត្ថិភាព។`
              );
            }
          } else {
            authSess.approvedByTelegram = true;
            authSess.error = undefined;
            await kvPut(env, `tg:${targetId}`, JSON.stringify(authSess), 600);
            if (targetId === activeNonce) sessionRef = authSess;
            await answerTelegramCallback(botToken, cb.id, '✅ អនុញ្ញាតការចូលគណនីជោគជ័យ!');
            if (editMsgId) {
              await editTelegramReplyText(
                botToken,
                editChatId,
                editMsgId,
                `✅ <b>បានអនុញ្ញាតការចូលគណនី · ${shopBrand}</b>\n\n` +
                  `🔐 កូដផ្ទៀងផ្ទាត់៖ <code>${authSess.verifyCode}</code>\n` +
                  `💻 ឧបករណ៍៖ <b>${authSess.deviceLabel || 'Web Browser'}</b>\n\n` +
                  `📲 <i>សូមត្រឡប់ទៅគេហទំព័រវិញ គណនីរបស់អ្នកកំពុងដំណើរការស្វ័យប្រវត្តិ!</i>`
              );
            }
          }
          continue;
        }

        if (action === 'ord_ok' || action === 'ord_rdy' || action === 'ord_done' || action === 'ord_paid') {
          const ordIdx = targetId ? db.orders.findIndex((o) => String(o.id) === targetId) : -1;
          if (ordIdx === -1) {
            await answerTelegramCallback(botToken, cb.id, 'រកមិនឃើញការកម្ម៉ង់នេះទេ');
            continue;
          }
          const ord = { ...db.orders[ordIdx] };
          if (!ord.tgMessageId && cb.message?.message_id) {
            ord.tgMessageId = cb.message.message_id;
          }
          if (!ord.tgChatId && cb.message?.chat?.id !== undefined) {
            ord.tgChatId = String(cb.message.chat.id);
          }

          if (action === 'ord_paid') {
            ord.paymentVerified = true;
            ord.paymentVerifiedBy = 'telegram_owner';
            ord.paymentPaidAmount = Number(ord.grandTotal || 0);
            ord.paymentCurrency = 'USD';
            db.orders[ordIdx] = ord;
            dirty = true;
            await answerTelegramCallback(botToken, cb.id, `💵 បានបញ្ជាក់ទទួលប្រាក់ ${targetId}!`);
            await editTelegramOrderMessage(
              env,
              botToken,
              db,
              ord,
              `💵 <b>ស្ថានភាព៖ ទទួលប្រាក់រួចរាល់ដោយ ${escapeTgHtml(reviewerName)} (Telegram)</b>`
            );
            continue;
          }

          const nextStatus =
            action === 'ord_ok' ? 'Brewing' : action === 'ord_rdy' ? 'Ready' : 'Completed';
          ord.status = nextStatus;
          if (!ord.confirmedAt) ord.confirmedAt = Date.now();
          ord.confirmedBy = 'telegram';
          db.orders[ordIdx] = ord;
          dirty = true;

          const answerText =
            nextStatus === 'Brewing'
              ? `✅ បានបញ្ជាក់ទទួលកម្ម៉ង់ ${targetId}!`
              : nextStatus === 'Ready'
                ? `🚀 កម្ម៉ង់ ${targetId} រួចរាល់!`
                : `✔️ កម្ម៉ង់ ${targetId} បានបញ្ចប់!`;
          const footerHtml =
            nextStatus === 'Brewing'
              ? `✅ <b>ស្ថានភាព៖ បានបញ្ជាក់ &amp; កំពុងរៀបចំដោយ ${escapeTgHtml(reviewerName)} (Telegram)</b>`
              : nextStatus === 'Ready'
                ? `🚀 <b>ស្ថានភាព៖ រួចរាល់ / កំពុងដឹកជញ្ជូន (${escapeTgHtml(reviewerName)})</b>`
                : `✔️ <b>ស្ថានភាព៖ បានបញ្ចប់រួចរាល់ (${escapeTgHtml(reviewerName)})</b>`;
          await answerTelegramCallback(botToken, cb.id, answerText);
          await editTelegramOrderMessage(env, botToken, db, ord, footerHtml);
          continue;
        }

        const rawPay = targetId ? await kvGet(env, `pay:${targetId}`) : null;
        const paySess = safeJsonParse<PaymentVerifySession>(rawPay);

        if (!paySess || paySess.expiresAt < Date.now()) {
          await answerTelegramCallback(botToken, cb.id, 'វគ្គទូទាត់នេះផុតកំណត់ ឬរួចរាល់ហើយ');
          continue;
        }

        if (action === 'pay_ok') {
          paySess.status = 'verified';
          paySess.verifiedBy = 'telegram_owner';
          paySess.paidAmount = paySess.expectedAmount;
          paySess.transactionRef = paySess.transactionRef || paySess.billNumber;
          paySess.error = undefined;
          await kvPut(env, `pay:${targetId}`, JSON.stringify(paySess), 900);
          await answerTelegramCallback(botToken, cb.id, '✅ បានបញ្ជាក់ទទួលប្រាក់គ្រប់!');
          await editTelegramPaymentMessage(
            botToken,
            db,
            paySess,
            `✅ <b>ស្ថានភាព៖ បានបញ្ជាក់ទទួលលុយគ្រប់ដោយ ${reviewerName}</b>`
          );
        } else if (action === 'pay_amt') {
          paySess.status = 'amount_mismatch';
          paySess.error = 'ម្ចាស់ហាងជូនដំណឹងថា ចំនួនលុយវេរចូលមិនគ្រប់តាមវិក្កយបត្រទេ! សូមពិនិត្យម្តងទៀត។';
          await kvPut(env, `pay:${targetId}`, JSON.stringify(paySess), 900);
          await answerTelegramCallback(botToken, cb.id, '⚠️ បានជូនដំណឹងភ្ញៀវថាខ្វះចំនួនលុយ');
          await editTelegramPaymentMessage(
            botToken,
            db,
            paySess,
            `⚠️ <b>ស្ថានភាព៖ លុយចូលមិនគ្រប់ចំនួន (${reviewerName})</b>`
          );
        } else if (action === 'pay_no') {
          paySess.status = 'rejected';
          paySess.error = 'ម្ចាស់ហាងជូនដំណឹងថា មិនទាន់ឃើញទឹកប្រាក់ចូលធនាគារទេ! សូមផ្ទៀងផ្ទាត់ម្តងទៀត។';
          await kvPut(env, `pay:${targetId}`, JSON.stringify(paySess), 900);
          await answerTelegramCallback(botToken, cb.id, '❌ បានបដិសេធ៖ មិនទាន់ឃើញលុយចូល');
          await editTelegramPaymentMessage(
            botToken,
            db,
            paySess,
            `❌ <b>ស្ថានភាព៖ មិនទាន់ទទួលបានប្រាក់ (${reviewerName})</b>`
          );
        }
        continue;
      }

      const msg = upd.message;
      const from = msg?.from;
      if (!msg || !from) continue;

      const fullFirstName =
        [sanitizeText(from.first_name, 40), sanitizeText(from.last_name, 40)].filter(Boolean).join(' ') ||
        'អតិថិជន';
      const msgText = (msg.text || '').trim();

      if (msgText.startsWith('/start') || msgText.startsWith('/register') || msgText === '/help') {
        const parts = msgText.split(/\s+/);
        const matchedNonce = parts[1];
        const targetSess: TelegramLinkSession | null = matchedNonce
          ? matchedNonce === activeNonce && sessionRef
            ? sessionRef
            : safeJsonParse<TelegramLinkSession>(await kvGet(env, `tg:${matchedNonce}`))
          : null;

        if (matchedNonce && targetSess) {
          targetSess.startedByTelegramId = String(from.id);
          targetSess.startedChatId = String(from.id);
          targetSess.verifiedUser = {
            id: String(from.id),
            username: from.username || '',
            firstName: fullFirstName,
          };

          if (targetSess.mode === 'contact') {
            const expectedLine = targetSess.expectedPhone
              ? `\n📱 លេខត្រូវផ្ទៀងផ្ទាត់៖ <b>${targetSess.expectedPhone}</b>`
              : '';
            const sentPrompt = await sendTelegramBotMessage(
              botToken,
              String(from.id),
              `🌿 <b>សូមស្វាគមន៍មកកាន់ ${shopBrand}!</b>\n` +
                `<i>ផ្ទៀងផ្ទាត់លេខទូរស័ព្ទ & Telegram (Free ១០០%)</i>\n\n` +
                `👋 សួស្តី <b>${fullFirstName}</b>!\n` +
                `🔐 កូដលើអេក្រង់៖ <code>${targetSess.verifyCode}</code>\n` +
                `💻 ឧបករណ៍៖ <b>${targetSess.deviceLabel || 'Web Browser'}</b>${expectedLine}\n\n` +
                `ដើម្បីផ្ទៀងផ្ទាត់លេខទូរស័ព្ទពិតប្រាកដ សូមចុចប៊ូតុង <b>«📱 ចែករំលែកលេខទូរស័ព្ទចុះឈ្មោះ (Free)»</b> ខាងក្រោម 👇`,
              {
                keyboard: [[{ text: '📱 ចែករំលែកលេខទូរស័ព្ទចុះឈ្មោះ (Free)', request_contact: true }]],
                resize_keyboard: true,
                one_time_keyboard: true,
              }
            );
            if (sentPrompt.messageId) targetSess.promptMessageId = sentPrompt.messageId;
          } else {
            targetSess.approvedByTelegram = false;
            const sentPrompt = await sendTelegramBotMessage(
              botToken,
              String(from.id),
              `🛡️ <b>សំណើចូលគណនី · ${shopBrand}</b>\n` +
                `<i>Telegram Bot 2FA Verification</i>\n\n` +
                `👤 គណនី៖ <b>${fullFirstName}</b>\n` +
                `💻 ឧបករណ៍ស្នើសុំ៖ <b>${targetSess.deviceLabel || 'Web Browser'}</b>\n` +
                `🔐 កូដផ្ទៀងផ្ទាត់លើអេក្រង់៖ <code>${targetSess.verifyCode}</code>\n\n` +
                `⚠️ <i>សូមពិនិត្យថា កូដ <b>${targetSess.verifyCode}</b> ត្រូវគ្នានឹងអេក្រង់វេបសាយ មុននឹងចុច «✅ អនុញ្ញាត»៖</i>`,
              {
                inline_keyboard: [
                  [
                    {
                      text: `✅ អនុញ្ញាតចូល (${targetSess.verifyCode})`,
                      callback_data: `tgauth_ok:${matchedNonce}`,
                    },
                  ],
                  [
                    {
                      text: '❌ បដិសេធ (មិនមែនខ្ញុំទេ)',
                      callback_data: `tgauth_no:${matchedNonce}`,
                    },
                  ],
                ],
              }
            );
            if (sentPrompt.messageId) targetSess.promptMessageId = sentPrompt.messageId;
          }

          await kvPut(env, `tg:${matchedNonce}`, JSON.stringify(targetSess), 600);
          await kvPut(env, `tg_user_active:${from.id}`, matchedNonce, 600);
          if (matchedNonce === activeNonce) sessionRef = targetSess;
        } else {
          const upsertRes = upsertMember(db, {
            name: fullFirstName,
            telegramId: String(from.id),
            telegramUsername: from.username ? `@${from.username}` : '',
            telegramVerified: true,
          });
          if (upsertRes.ok) {
            const registered = upsertRes.member;
            dirty = true;
            await sendTelegramBotMessage(
              botToken,
              String(from.id),
              `🌿 <b>សូមស្វាគមន៍មកកាន់ ${shopBrand}!</b>\n` +
                `<i>Member Registration & Ordering Assistant</i>\n\n` +
                `👋 សួស្តី <b>${registered.name}</b>!\n` +
                `🆔 លេខកូដសមាជិក៖ <code>${registered.id}</code>\n` +
                `⭐ ពិន្ទុសន្សំបច្ចុប្បន្ន៖ <b>${registered.points || 1} ★</b>\n` +
                `${registered.phone ? `📱 លេខទូរស័ព្ទ៖ <b>${registered.phone}</b> ${registered.phoneVerified ? '✅' : '(មិនទាន់ផ្ទៀងផ្ទាត់)'}\n` : ''}\n` +
                `🎁 <b>អត្ថប្រយោជន៍សមាជិក៖</b>\n` +
                `• កម្ម៉ង់ភេសជ្ជៈ & អាហារងាយស្រួលទាំង ២ ភាសា\n` +
                `• សន្សំពិន្ទុប្តូររង្វាន់រាល់ការកម្ម៉ង់\n` +
                `• ទទួលដំណឹងពេលហាងទទួលលុយ និងដឹកជញ្ជូនដល់ទីតាំង\n\n` +
                `${
                  registered.phoneVerified
                    ? '✅ គណនីសមាជិករបស់អ្នកត្រូវបានផ្ទៀងផ្ទាត់ពេញលេញរួចរាល់!'
                    : '👇 ចុចប៊ូតុងខាងក្រោមដើម្បីភ្ជាប់លេខទូរស័ព្ទជាមួយគណនីសមាជិករបស់អ្នក (Free ១០០%)៖'
                }`,
              registered.phoneVerified
                ? undefined
                : {
                    keyboard: [[{ text: '📱 ចុះឈ្មោះលេខទូរស័ព្ទសមាជិក (Free)', request_contact: true }]],
                    resize_keyboard: true,
                    one_time_keyboard: true,
                  }
            );
          }
        }
      }

      if (msg.contact?.phone_number && Number(msg.contact.user_id) === Number(from.id)) {
        const verifiedPhone = normalizePhone(msg.contact.phone_number);
        if (isValidPhone(verifiedPhone)) {
          let linkedSessionFound = false;
          let linkedMemberId: string | undefined;
          let matchedCand: TelegramLinkSession | null = null;
          let expectedPhoneMismatch = false;
          const activeUserNonce = await kvGet(env, `tg_user_active:${from.id}`);
          if (activeUserNonce) {
            const cand: TelegramLinkSession | null =
              activeUserNonce === activeNonce && sessionRef
                ? sessionRef
                : safeJsonParse<TelegramLinkSession>(await kvGet(env, `tg:${activeUserNonce}`));
            if (cand && cand.mode === 'contact' && cand.startedByTelegramId === String(from.id)) {
              linkedSessionFound = true;
              linkedMemberId = cand.memberId;
              matchedCand = cand;
              if (cand.expectedPhone && cand.expectedPhone !== verifiedPhone) {
                expectedPhoneMismatch = true;
                cand.error = `លេខទូរស័ព្ទដែលបាន Share តាម Telegram (${verifiedPhone}) មិនត្រូវគ្នានឹងលេខ (${cand.expectedPhone}) ទេ! សូមប្រើ Telegram ដែលកាន់លេខ ${cand.expectedPhone} ឬទុកប្រអប់លេខរំពឹងទុកទំនេរ។`;
              } else {
                cand.verifiedPhone = verifiedPhone;
                cand.verifiedUser = cand.verifiedUser || {
                  id: String(from.id),
                  username: from.username || '',
                  firstName: fullFirstName,
                };
              }
              await kvPut(env, `tg:${activeUserNonce}`, JSON.stringify(cand), 600);
              if (activeUserNonce === activeNonce) sessionRef = cand;
            }
          }
          if (expectedPhoneMismatch && matchedCand?.error) {
            await sendTelegramBotMessage(
              botToken,
              String(from.id),
              `⚠️ <b>លេខទូរស័ព្ទមិនត្រូវគ្នា</b>\n\n${matchedCand.error}`,
              { remove_keyboard: true }
            );
          } else {
            const upsertRes = upsertMember(db, {
              targetMemberId: linkedMemberId,
              name: matchedCand?.name || fullFirstName,
              phone: verifiedPhone,
              phoneVerified: true,
              telegramId: String(from.id),
              telegramUsername: from.username ? `@${from.username}` : '',
              telegramVerified: true,
            });
            if (!upsertRes.ok) {
              if (matchedCand && activeUserNonce) {
                matchedCand.error = upsertRes.error;
                await kvPut(env, `tg:${activeUserNonce}`, JSON.stringify(matchedCand), 600);
                if (activeUserNonce === activeNonce) sessionRef = matchedCand;
              }
              await sendTelegramBotMessage(
                botToken,
                String(from.id),
                `⚠️ <b>មិនអាចភ្ជាប់លេខទូរស័ព្ទ ${verifiedPhone} បានទេ</b>\n\n${upsertRes.error}`,
                { remove_keyboard: true }
              );
            } else {
              const member = upsertRes.member;
              dirty = true;
              await sendTelegramBotMessage(
                botToken,
                String(from.id),
                `🎉 <b>ចុះឈ្មោះសមាជិកជោគជ័យ · ${shopBrand}</b>\n\n` +
                  `👤 ឈ្មោះ៖ <b>${member.name}</b>\n` +
                  `📱 លេខទូរស័ព្ទ៖ <b>${verifiedPhone}</b> ✅ (Verified Free)\n` +
                  `🆔 កូដសមាជិក៖ <code>${member.id}</code>\n` +
                  `⭐ ពិន្ទុសន្សំ៖ <b>${member.points || 1} ★</b>\n\n` +
                  `${
                    linkedSessionFound
                      ? '📲 សូមត្រឡប់ទៅគេហទំព័រវិញ ប្រព័ន្ធនឹងបើកគណនីរបស់អ្នកភ្លាមៗ!'
                      : '☕ សូមអរគុណ! លោកអ្នកអាចប្រើលេខទូរស័ព្ទ ឬ Telegram នេះដើម្បីកម្ម៉ង់ភ្លាមៗនៅលើគេហទំព័រ។'
                  }`,
                { remove_keyboard: true }
              );
            }
          }
        }
      }
    }

    if (dirty) await saveDb(env, db);
  } catch {
    // ignore transient poll error
  }
  return sessionRef;
}

async function resolveBotUsername(env: Env, db: PersistedDatabase, botToken: string): Promise<string> {
  const explicit = getEffectiveBotUsername(env, db);
  if (explicit) return explicit;
  if (!botToken) return '';
  const cached = botUsernameCache.get(botToken);
  if (cached) return cached;
  try {
    const meRes = await fetchWithTimeout(`https://api.telegram.org/bot${botToken}/getMe`, {}, 3500);
    const meData = (await meRes.json()) as { ok?: boolean; result?: { username?: string } };
    if (meData.ok && meData.result?.username) {
      botUsernameCache.set(botToken, meData.result.username);
      return meData.result.username;
    }
  } catch {
    // ignore timeout/network failure
  }
  return '';
}

async function requireAdmin(req: Request, env: Env, db: PersistedDatabase): Promise<TokenPayload | null> {
  const payload = await verifySessionToken(env, db.sessionSecret, extractBearer(req));
  if (!payload || payload.role !== 'admin') return null;
  return payload;
}

async function readJsonBody(req: Request): Promise<Record<string, unknown>> {
  try {
    return (await req.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function handleApiRequest(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method.toUpperCase();
  const db = await loadDb(env);

  // 1. Capabilities
  if (path === '/api/auth/capabilities' && method === 'GET') {
    const botToken = getEffectiveBotToken(env, db);
    const chatId = getEffectiveChatId(env, db);
    const botUsername = await resolveBotUsername(env, db, botToken);
    const phoneOtpChannel = detectPhoneOtpChannel(env, db);
    const botReady = Boolean(botToken && botUsername);
    return jsonResponse({
      ok: true,
      telegramWidgetReady: botReady,
      telegramBotReady: botReady,
      telegramContactReady: botReady,
      telegramOrderVerifyReady: Boolean(botToken && chatId),
      bakongVerifyReady: Boolean(getEffectiveBakongToken(env, db)),
      slipAutoVerifyReady: isSlipAutoVerifyReady(env),
      ocrVersion: 'v6-reliable-ocr',
      phoneOtpReady: phoneOtpChannel !== 'none',
      phoneOtpChannel,
      botUsername,
    });
  }

  // 1b. Secure Phone + PIN Sign-In / Registration
  if (path === '/api/auth/quick-login' && method === 'POST') {
    const ip = getClientIp(req);
    const rl = await checkRateLimit(env, `quick_login_${ip}`, 15, 300);
    if (!rl.allowed) {
      return jsonResponse({ ok: false, error: `សូមរង់ចាំ ${rl.retryAfterSec} វិនាទី មុននឹងព្យាយាមម្តងទៀត` }, 429);
    }

    const body = await readJsonBody(req);
    const phone = normalizePhone(String(body.phone || ''));
    const name = sanitizeText(body.name, 60);
    const tgUsername = normalizeTgUsername(body.telegramUsername);
    const pin = String(body.pin || '').trim();

    if (!isValidPhone(phone)) {
      return jsonResponse({ ok: false, error: 'លេខទូរស័ព្ទមិនត្រឹមត្រូវទេ (ឧ. 012 345 678)' }, 400);
    }
    if (pin && !isValidMemberPin(pin)) {
      return jsonResponse({ ok: false, error: 'កូដ PIN សុវត្ថិភាពត្រូវតែមានលេខ ៤ ដល់ ៨ ខ្ទង់' }, 400);
    }

    const existing = db.members.find((m) => m.phone === phone);
    if (existing) {
      if (!existing.pinHash || !existing.pinSalt) {
        return jsonResponse(
          {
            ok: false,
            requiresChannelVerification: true,
            hasTelegram: Boolean(existing.telegramId || existing.telegramUsername),
            memberName: existing.name,
            error:
              'គណនីនេះត្រូវបានការពាររួចហើយ! ដើម្បីការពារការបន្លំ សូមចូលតាម Telegram ឬ OTP វិញ (រួចអាចកំណត់កូដ PIN ក្នុងគណនី)។',
          },
          403
        );
      }

      const lockKey = `mbr_pinlock:${phone}`;
      const lock = safeJsonParse<{ failures: number; lockedUntil: number }>(await kvGet(env, lockKey));
      if (lock && lock.lockedUntil > Date.now()) {
        const secs = Math.ceil((lock.lockedUntil - Date.now()) / 1000);
        return jsonResponse(
          {
            ok: false,
            locked: true,
            retryAfterSec: secs,
            error: `បញ្ចូលកូដ PIN ខុសច្រើនដង! គណនីត្រូវបានចាក់សោបណ្តោះអាសន្ន ${secs} វិនាទី`,
          },
          429
        );
      }

      if (!pin) {
        return jsonResponse(
          {
            ok: false,
            requiresPin: true,
            memberName: existing.name,
            error: 'គណនីនេះមានកូដ PIN ការពារ! សូមបញ្ចូលកូដ PIN ដើម្បីចូល។',
          },
          401
        );
      }

      const candidateHash = await sha256Hex(`${existing.pinSalt}:${pin}:${db.sessionSecret}`);
      if (!safeEqualHex(candidateHash, existing.pinHash)) {
        const failures = (lock?.failures || 0) + 1;
        if (failures >= 5) {
          await kvPut(env, lockKey, JSON.stringify({ failures: 0, lockedUntil: Date.now() + 300_000 }), 360);
          return jsonResponse(
            {
              ok: false,
              locked: true,
              retryAfterSec: 300,
              error: 'បញ្ចូលកូដ PIN ខុស ៥ ដង! ត្រូវបានចាក់សោ ៥ នាទីដើម្បីការពារគណនី',
            },
            429
          );
        }
        await kvPut(env, lockKey, JSON.stringify({ failures, lockedUntil: 0 }), 360);
        return jsonResponse(
          {
            ok: false,
            requiresPin: true,
            memberName: existing.name,
            attemptsRemaining: 5 - failures,
            error: `កូដ PIN មិនត្រឹមត្រូវទេ (នៅសល់ ${5 - failures} ដង)!`,
          },
          401
        );
      }

      await kvDelete(env, lockKey);
      existing.lastLoginAt = Date.now();
      await saveDb(env, db);
      const token = await signSessionToken(
        db.sessionSecret,
        existing.id,
        'member',
        7 * 24 * 3600 * 1000,
        existing.tokenVersion || 1
      );
      return jsonResponse({ ok: true, isNew: false, token, member: toPublicMember(existing) });
    }

    if (!name) {
      return jsonResponse(
        { ok: false, isNewAccountAttempt: true, error: 'សូមបញ្ចូលឈ្មោះរបស់អ្នកដើម្បីបង្កើតគណនីថ្មី' },
        400
      );
    }
    if (!pin) {
      return jsonResponse(
        {
          ok: false,
          isNewAccountAttempt: true,
          error: 'ដើម្បីការពារការបន្លំគណនី សូមកំណត់កូដ PIN ការពារ (លេខ ៤–៨ ខ្ទង់)',
        },
        400
      );
    }
    if (isWeakMemberPin(pin)) {
      return jsonResponse(
        {
          ok: false,
          isNewAccountAttempt: true,
          error: 'កូដ PIN ងាយទាយពេក! សូមជ្រើសរើសលេខផ្សេង (ជៀសវាង 1234 ឬលេខដូចៗគ្នា)',
        },
        400
      );
    }

    const now = Date.now();
    const salt = randomHex(16);
    const safeTgUsername =
      tgUsername && !db.members.some((m) => m.telegramUsername.toLowerCase() === tgUsername.toLowerCase())
        ? tgUsername
        : '';
    const member: MemberRecord = {
      id: `MBR-${randomHex(6).toUpperCase()}`,
      name,
      phone,
      phoneVerified: false,
      telegramUsername: safeTgUsername,
      telegramVerified: false,
      points: 1,
      pinSalt: salt,
      pinHash: await sha256Hex(`${salt}:${pin}:${db.sessionSecret}`),
      tokenVersion: 1,
      createdAt: now,
      lastLoginAt: now,
    };
    db.members.unshift(member);
    await saveDb(env, db);
    const token = await signSessionToken(
      db.sessionSecret,
      member.id,
      'member',
      7 * 24 * 3600 * 1000,
      member.tokenVersion
    );
    return jsonResponse({ ok: true, isNew: true, token, member: toPublicMember(member) });
  }

  // 2. Phone OTP Send
  if (path === '/api/auth/phone/send-otp' && method === 'POST') {
    const ip = getClientIp(req);
    const rl = await checkRateLimit(env, `send_otp_${ip}`, 6, 300);
    if (!rl.allowed) {
      return jsonResponse({ ok: false, error: `សូមរង់ចាំ ${rl.retryAfterSec} វិនាទី មុននឹងស្នើសុំលេខកូដម្តងទៀត` }, 429);
    }
    const body = await readJsonBody(req);
    const name = sanitizeText(body.name, 60);
    const phone = normalizePhone(String(body.phone || ''));
    const tgUsername = normalizeTgUsername(body.telegramUsername);
    if (!isValidPhone(phone)) {
      return jsonResponse({ ok: false, error: 'លេខទូរស័ព្ទមិនត្រឹមត្រូវទេ (ឧ. 012 345 678 ឬ +85512345678)' }, 400);
    }

    const channel = detectPhoneOtpChannel(env, db);
    if (channel === 'none') {
      return jsonResponse(
        {
          ok: false,
          error:
            'មិនទាន់បានភ្ជាប់សេវាផ្ញើ OTP ផ្លូវការទេ! សូមម្ចាស់ហាងប្រើ Telegram Share Contact (Free) ឬកំណត់ Telegram Gateway / Twilio។',
        },
        503
      );
    }

    const otp = randomSixDigitOtp();
    const salt = randomHex(16);
    const hash = await sha256Hex(`${salt}:${otp}:${db.sessionSecret}`);

    if (channel === 'telegram_gateway') {
      try {
        const gwToken = getEffectiveGatewayToken(env, db);
        const gwRes = await fetchWithTimeout(
          'https://gatewayapi.telegram.org/sendVerificationMessage',
          {
            method: 'POST',
            headers: { Authorization: `Bearer ${gwToken}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ phone_number: phone, code: otp, ttl: 300 }),
          },
          8000
        );
        const gwData = (await gwRes.json()) as { ok?: boolean; error?: string; result?: { request_id?: string } };
        if (!gwData.ok) {
          return jsonResponse({ ok: false, error: `Telegram Gateway បដិសេធ៖ ${gwData.error || 'Token Error'}` }, 502);
        }
        const challenge: OtpChallenge = {
          hash,
          salt,
          target: phone,
          gatewayRequestId: gwData.result?.request_id,
          channel: 'telegram_gateway',
          name: name || 'អតិថិជន',
          telegramUsername: tgUsername || undefined,
          expiresAt: Date.now() + 300_000,
          attempts: 0,
        };
        await kvPut(env, `otp:${phone}`, JSON.stringify(challenge), 300);
        return jsonResponse({ ok: true, phone, channel: 'telegram_gateway', expiresInSeconds: 300 });
      } catch {
        return jsonResponse({ ok: false, error: 'មិនអាចភ្ជាប់ទៅ Telegram Gateway API បានទេ' }, 502);
      }
    }

    if (channel === 'twilio') {
      const tw = getEffectiveTwilio(env, db);
      try {
        const params = new URLSearchParams({
          To: phone,
          From: tw.from,
          Body: `${getShopBrandTitle(db)}: លេខកូដផ្ទៀងផ្ទាត់របស់អ្នកគឺ ${otp} (សុពលភាព ៥ នាទី)`,
        });
        const twRes = await fetchWithTimeout(
          `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(tw.sid)}/Messages.json`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${btoa(`${tw.sid}:${tw.token}`)}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: params.toString(),
          },
          8000
        );
        if (!twRes.ok) {
          return jsonResponse({ ok: false, error: `Twilio SMS បរាជ័យ (${twRes.status})` }, 502);
        }
        const challenge: OtpChallenge = {
          hash,
          salt,
          target: phone,
          channel: 'twilio',
          name: name || 'អតិថិជន',
          telegramUsername: tgUsername || undefined,
          expiresAt: Date.now() + 300_000,
          attempts: 0,
        };
        await kvPut(env, `otp:${phone}`, JSON.stringify(challenge), 300);
        return jsonResponse({ ok: true, phone, channel: 'twilio', expiresInSeconds: 300 });
      } catch {
        return jsonResponse({ ok: false, error: 'មិនអាចភ្ជាប់ទៅ Twilio SMS API បានទេ' }, 502);
      }
    }

    const wh = getEffectiveSmsWebhook(env, db);
    try {
      const whRes = await fetchWithTimeout(
        wh.url,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(wh.apiKey ? { Authorization: `Bearer ${wh.apiKey}`, 'X-API-Key': wh.apiKey } : {}),
          },
          body: JSON.stringify({
            to: phone,
            code: otp,
            message: `${getShopBrandTitle(db)}: លេខកូដផ្ទៀងផ្ទាត់របស់អ្នកគឺ ${otp}`,
          }),
        },
        8000
      );
      if (!whRes.ok) {
        return jsonResponse({ ok: false, error: 'SMS Gateway Webhook បានបដិសេធការផ្ញើ' }, 502);
      }
      const challenge: OtpChallenge = {
        hash,
        salt,
        target: phone,
        channel: 'sms_webhook',
        name: name || 'អតិថិជន',
        telegramUsername: tgUsername || undefined,
        expiresAt: Date.now() + 300_000,
        attempts: 0,
      };
      await kvPut(env, `otp:${phone}`, JSON.stringify(challenge), 300);
      return jsonResponse({ ok: true, phone, channel: 'sms_webhook', expiresInSeconds: 300 });
    } catch {
      return jsonResponse({ ok: false, error: 'មិនអាចភ្ជាប់ទៅ SMS Gateway បានទេ' }, 502);
    }
  }

  // 3. Phone OTP Verify
  if (path === '/api/auth/phone/verify-otp' && method === 'POST') {
    const ip = getClientIp(req);
    const rl = await checkRateLimit(env, `verify_otp_${ip}`, 15, 300);
    if (!rl.allowed) {
      return jsonResponse({ ok: false, error: `ព្យាយាមច្រើនដងពេក! សូមរង់ចាំ ${rl.retryAfterSec} វិនាទី` }, 429);
    }
    const body = await readJsonBody(req);
    const phone = normalizePhone(String(body.phone || ''));
    const code = String(body.code || '').replace(/\D/g, '');
    const raw = await kvGet(env, `otp:${phone}`);
    const challenge = safeJsonParse<OtpChallenge>(raw);
    if (!challenge) {
      return jsonResponse({ ok: false, error: 'លេខកូដ OTP ផុតកំណត់ ឬមិនទាន់បានស្នើសុំទេ' }, 400);
    }
    if (challenge.expiresAt < Date.now()) {
      await kvDelete(env, `otp:${phone}`);
      return jsonResponse({ ok: false, error: 'លេខកូដ OTP ផុតកំណត់ហើយ សូមស្នើសុំម្តងទៀត' }, 400);
    }
    if (challenge.attempts >= 5) {
      await kvDelete(env, `otp:${phone}`);
      return jsonResponse({ ok: false, error: 'បញ្ចូលខុសលើស ៥ ដង! សូមស្នើសុំលេខកូដថ្មី' }, 429);
    }

    challenge.attempts += 1;
    const candidateHash = await sha256Hex(`${challenge.salt}:${code}:${db.sessionSecret}`);
    if (!safeEqualHex(candidateHash, challenge.hash)) {
      await kvPut(env, `otp:${phone}`, JSON.stringify(challenge), 300);
      return jsonResponse({ ok: false, error: `លេខកូដ OTP មិនត្រឹមត្រូវទេ (នៅសល់ ${5 - challenge.attempts} ដង)` }, 400);
    }

    await kvDelete(env, `otp:${phone}`);
    const authMember = await getAuthenticatedMember(req, env, db);
    const upsertRes = upsertMember(db, {
      targetMemberId: authMember?.member.id,
      name: sanitizeText(body.name, 60) || challenge.name,
      phone,
      phoneVerified: true,
      telegramUsername: normalizeTgUsername(body.telegramUsername) || challenge.telegramUsername,
    });
    if (!upsertRes.ok) {
      return jsonResponse({ ok: false, error: upsertRes.error }, 409);
    }
    const member = upsertRes.member;
    await saveDb(env, db);
    const token = await signSessionToken(
      db.sessionSecret,
      member.id,
      'member',
      7 * 24 * 3600 * 1000,
      member.tokenVersion || 1
    );
    return jsonResponse({ ok: true, token, member: toPublicMember(member) });
  }

  // 4. Official Telegram Login Widget Verification
  if (path === '/api/auth/telegram/verify-widget' && method === 'POST') {
    const botToken = getEffectiveBotToken(env, db);
    if (!botToken) {
      return jsonResponse({ ok: false, error: 'មិនទាន់បានកំណត់ Telegram Bot Token ទេ' }, 503);
    }
    const user = await readJsonBody(req);
    const hash = String(user.hash || '');
    const authDate = Number(user.auth_date || 0);
    if (!hash || !user.id || !authDate) {
      return jsonResponse({ ok: false, error: 'ទិន្នន័យ Telegram Login មិនពេញលេញ' }, 400);
    }
    if (Math.abs(Date.now() / 1000 - authDate) > 86400) {
      return jsonResponse({ ok: false, error: 'ការផ្ទៀងផ្ទាត់ Telegram ហួសសុពលភាព សូមចូលម្តងទៀត' }, 401);
    }

    const checkString = Object.keys(user)
      .filter((k) => k !== 'hash' && user[k] !== undefined && user[k] !== null && user[k] !== '')
      .sort()
      .map((k) => `${k}=${user[k]}`)
      .join('\n');

    const secretKey = await sha256Bytes(botToken);
    const expectedHex = bytesToHex(await hmacSha256RawKey(secretKey, checkString));
    if (!safeEqualHex(hash, expectedHex)) {
      return jsonResponse({ ok: false, error: 'ហត្ថលេខា Telegram មិនត្រឹមត្រូវ (HMAC Failed)' }, 401);
    }

    const fullName =
      [sanitizeText(user.first_name, 40), sanitizeText(user.last_name, 40)].filter(Boolean).join(' ') ||
      'Telegram User';
    const upsertRes = upsertMember(db, {
      name: fullName,
      telegramId: String(user.id),
      telegramUsername: normalizeTgUsername(user.username),
      telegramPhotoUrl: typeof user.photo_url === 'string' ? user.photo_url : undefined,
      telegramVerified: true,
    });
    if (!upsertRes.ok) {
      return jsonResponse({ ok: false, error: upsertRes.error }, 409);
    }
    const member = upsertRes.member;
    await saveDb(env, db);
    const token = await signSessionToken(
      db.sessionSecret,
      member.id,
      'member',
      7 * 24 * 3600 * 1000,
      member.tokenVersion || 1
    );
    return jsonResponse({ ok: true, token, member: toPublicMember(member) });
  }

  // 5. Telegram Bot 1-Click Init Link (Free 2FA Approval + Free Share Contact)
  if (path === '/api/auth/telegram/init-link' && method === 'POST') {
    const ip = getClientIp(req);
    const rl = await checkRateLimit(env, `tg_init_${ip}`, 30, 300);
    if (!rl.allowed) {
      return jsonResponse({ ok: false, error: 'សូមរង់ចាំបន្តិចមុននឹងបង្កើតតំណភ្ជាប់ថ្មី' }, 429);
    }

    const botToken = getEffectiveBotToken(env, db);
    if (!botToken) {
      return jsonResponse(
        {
          ok: false,
          error: 'សូមម្ចាស់ហាងបញ្ចូល Telegram Bot Token (ឥតគិតថ្លៃពី @BotFather) ក្នុងផ្ទាំងគ្រប់គ្រងហាង។',
        },
        503
      );
    }
    const botUsername = await resolveBotUsername(env, db, botToken);
    if (!botUsername) {
      return jsonResponse({ ok: false, error: 'មិនអាចទាញយក Bot Username បានទេ' }, 503);
    }

    const body = await readJsonBody(req);
    const mode = body.mode === 'contact' ? 'contact' : 'login';
    const rawExpected = body.expectedPhone ? normalizePhone(String(body.expectedPhone)) : '';
    if (body.expectedPhone && String(body.expectedPhone).trim() && !isValidPhone(rawExpected)) {
      return jsonResponse({ ok: false, error: 'លេខទូរស័ព្ទដែលត្រូវផ្ទៀងផ្ទាត់មិនត្រឹមត្រូវទេ (ឧ. 012 345 678)' }, 400);
    }
    const authMember = await getAuthenticatedMember(req, env, db);
    const prefix = mode === 'contact' ? 'ph' : 'eb';
    const nonce = `${prefix}_${randomHex(6)}`;
    const pollSecret = randomHex(16);
    const verifyCode = String(1000 + (Number(randomSixDigitOtp()) % 9000));
    const deviceLabel = summarizeDevice(req.headers.get('user-agent'));

    const sess: TelegramLinkSession = {
      nonce,
      mode,
      pollSecret,
      verifyCode,
      deviceLabel,
      name: sanitizeText(body.name, 60),
      memberId: authMember?.member.id,
      expectedPhone: mode === 'contact' && rawExpected ? rawExpected : undefined,
      createdAt: Date.now(),
      expiresAt: Date.now() + 600_000,
    };
    await kvPut(env, `tg:${nonce}`, JSON.stringify(sess), 600);

    return jsonResponse({
      ok: true,
      nonce,
      pollSecret,
      verifyCode,
      deviceLabel,
      mode,
      botUsername,
      deepLink: `https://t.me/${botUsername}?start=${nonce}`,
      expiresInSeconds: 600,
    });
  }

  // 6. Telegram Bot Poll Link
  if (path === '/api/auth/telegram/poll-link' && method === 'POST') {
    const body = await readJsonBody(req);
    const nonce = String(body.nonce || '').trim();
    const pollSecret = String(body.pollSecret || '').trim();
    const rawSess = await kvGet(env, `tg:${nonce}`);
    const parsedSess = safeJsonParse<TelegramLinkSession>(rawSess);
    if (!parsedSess) return jsonResponse({ ok: false, error: 'តំណភ្ជាប់ផុតកំណត់ហើយ' }, 404);
    let session: TelegramLinkSession = parsedSess;
    if (session.expiresAt < Date.now()) {
      await kvDelete(env, `tg:${nonce}`);
      return jsonResponse({ ok: false, error: 'តំណភ្ជាប់ផុតកំណត់ហើយ' }, 404);
    }
    if (session.pollSecret && (!pollSecret || !safeEqualHex(pollSecret, session.pollSecret))) {
      return jsonResponse({ ok: false, error: 'មិនមានសិទ្ធិពិនិត្យវគ្គផ្ទៀងផ្ទាត់នេះទេ' }, 403);
    }

    const finalize = async (target: TelegramLinkSession) => {
      await kvDelete(env, `tg:${nonce}`);
      if (target.error) {
        return jsonResponse({ ok: false, error: target.error }, 409);
      }
      if (target.mode === 'login' && !target.approvedByTelegram) {
        return jsonResponse(
          { ok: false, error: 'សូមចុចប៊ូតុង «✅ អនុញ្ញាតចូល» នៅក្នុង Telegram Bot ជាមុនសិន' },
          409
        );
      }
      // Never accept unverified session phone; ONLY accept target.verifiedPhone from Telegram Share Contact
      const verifiedPhone = target.verifiedPhone;
      if (target.expectedPhone && verifiedPhone && target.expectedPhone !== verifiedPhone) {
        return jsonResponse(
          {
            ok: false,
            error: `លេខទូរស័ព្ទដែលបាន Share តាម Telegram (${verifiedPhone}) មិនត្រូវគ្នានឹងលេខ (${target.expectedPhone}) ទេ!`,
          },
          409
        );
      }
      const upsertRes = upsertMember(db, {
        targetMemberId: target.memberId,
        name: target.name || target.verifiedUser?.firstName || 'Telegram User',
        phone: verifiedPhone,
        phoneVerified: Boolean(verifiedPhone),
        telegramUsername: target.verifiedUser?.username ? `@${target.verifiedUser.username}` : '',
        telegramId: target.verifiedUser?.id,
        telegramVerified: true,
      });
      if (!upsertRes.ok) {
        return jsonResponse({ ok: false, error: upsertRes.error }, 409);
      }
      const member = upsertRes.member;
      await saveDb(env, db);
      const token = await signSessionToken(
        db.sessionSecret,
        member.id,
        'member',
        7 * 24 * 3600 * 1000,
        member.tokenVersion || 1
      );
      return jsonResponse({ ok: true, linked: true, token, member: toPublicMember(member) });
    };

    if (session.error) return finalize(session);
    if (session.mode === 'login' && session.verifiedUser && session.approvedByTelegram) return finalize(session);
    if (session.mode === 'contact' && session.verifiedUser && session.verifiedPhone) return finalize(session);

    const botToken = getEffectiveBotToken(env, db);
    if (botToken) {
      const updatedSess = await processTelegramUpdates(env, db, botToken, nonce, session);
      if (updatedSess) session = updatedSess;
    }

    if (session.error) return finalize(session);
    if (session.mode === 'login' && session.verifiedUser && session.approvedByTelegram) return finalize(session);
    if (session.mode === 'contact' && session.verifiedUser && session.verifiedPhone) return finalize(session);

    const step = !session.startedByTelegramId
      ? 'awaiting_start'
      : session.mode === 'login'
      ? 'awaiting_approval'
      : 'awaiting_contact';
    return jsonResponse({
      ok: true,
      linked: false,
      step,
    });
  }

  // 6b. Automatic KHQR Payment Verification
  if (path === '/api/payments/khqr/create' && method === 'POST') {
    const body = await readJsonBody(req);
    const amountUsd = Number(body.amountUsd || 0);
    if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
      return jsonResponse({ ok: false, error: 'ចំនួនទឹកប្រាក់ត្រូវតែធំជាង $0.00' }, 400);
    }
    const currency: 'USD' | 'KHR' = body.currency === 'KHR' ? 'KHR' : 'USD';
    const rawExpected = Number(body.amountCurrency || amountUsd);
    const expectedAmount =
      currency === 'KHR' ? Math.max(100, Math.round(rawExpected)) : Number(amountUsd.toFixed(2));
    const billNumber = sanitizeText(body.billNumber, 28) || `PAY-${randomHex(3).toUpperCase()}`;
    const khqrPayload = String(body.khqrPayload || '').trim();
    const hasOfficialKhqr = khqrPayload.startsWith('000201');
    const md5 = hasOfficialKhqr
      ? md5Hex(khqrPayload)
      : md5Hex(`${billNumber}:${expectedAmount}:${currency}:${Date.now()}`);

    const sessionId = `PAYS-${randomHex(8).toUpperCase()}`;
    const now = Date.now();
    const sess: PaymentVerifySession = {
      id: sessionId,
      billNumber,
      md5,
      hasOfficialKhqr,
      expectedAmountUsd: Number(amountUsd.toFixed(2)),
      expectedAmount,
      currency,
      createdAt: now,
      expiresAt: now + 600_000,
      status: 'pending',
      customerName: sanitizeText(body.customerName, 60) || undefined,
      customerPhone: sanitizeText(body.customerPhone, 25) || undefined,
    };
    await kvPut(env, `pay:${sessionId}`, JSON.stringify(sess), 900);
    await addPayIndexId(env, sessionId);

    return jsonResponse({
      ok: true,
      sessionId,
      billNumber,
      md5,
      expectedAmountUsd: sess.expectedAmountUsd,
      expectedAmount: sess.expectedAmount,
      currency: sess.currency,
      expiresInSeconds: 600,
      bakongVerifyReady: Boolean(getEffectiveBakongToken(env, db)),
      telegramOrderVerifyReady: Boolean(getEffectiveBotToken(env, db) && getEffectiveChatId(env, db)),
      slipAutoVerifyReady: isSlipAutoVerifyReady(env),
    });
  }

  if (path === '/api/payments/khqr/check' && method === 'POST') {
    const body = await readJsonBody(req);
    const sessionId = String(body.sessionId || '').trim();
    const rawSess = sessionId ? await kvGet(env, `pay:${sessionId}`) : null;
    let sess = safeJsonParse<PaymentVerifySession>(rawSess);
    if (!sess || sess.expiresAt < Date.now()) {
      if (sessionId) await kvDelete(env, `pay:${sessionId}`);
      return jsonResponse({ ok: false, expired: true, error: 'វគ្គទូទាត់ផុតកំណត់ហើយ សូមបង្កើត QR ថ្មី' }, 404);
    }

    if (sess.status === 'verified') {
      return jsonResponse({
        ok: true,
        status: 'verified',
        verified: true,
        verifiedBy: sess.verifiedBy || 'bakong_md5',
        paidAmount: sess.paidAmount ?? sess.expectedAmount,
        currency: sess.currency,
        transactionRef: sess.transactionRef || sess.billNumber,
        proofToken: await signPaymentProofToken(db.sessionSecret, sess),
      });
    }

    const bakongToken = getEffectiveBakongToken(env, db);
    if (bakongToken && sess.hasOfficialKhqr && sess.md5) {
      try {
        const bRes = await fetchWithTimeout(
          resolveBakongCheckUrl(env, db),
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${bakongToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ md5: sess.md5 }),
          },
          6500
        );
        if (bRes.ok) {
          const bData = (await bRes.json()) as {
            responseCode?: number;
            data?: { hash?: string; amount?: number | string; currency?: string } | null;
          };
          if (bData.responseCode === 0 && bData.data) {
            const paidAmt = Number(bData.data.amount || 0);
            const paidCur = String(bData.data.currency || sess.currency).toUpperCase();
            const txHash = String(bData.data.hash || '').trim();
            const tol = sess.currency === 'KHR' ? 100 : 0.01;

            if (isPaymentRefUsed(db, `md5:${sess.md5}`) || (txHash && isPaymentRefUsed(db, `tx:${txHash}`))) {
              sess.status = 'rejected';
              sess.error = 'ប្រតិបត្តិការណ៍ KHQR នេះត្រូវបានប្រើរួចហើយ!';
              await kvPut(env, `pay:${sessionId}`, JSON.stringify(sess), 900);
            } else if (paidCur !== sess.currency) {
              sess.status = 'amount_mismatch';
              sess.paidAmount = paidAmt;
              sess.error = `រូបិយប័ណ្ណមិនត្រូវគ្នាទេ (ទទួល ${paidAmt} ${paidCur} ≠ ត្រូវបង់ ${sess.expectedAmount} ${sess.currency})`;
              await kvPut(env, `pay:${sessionId}`, JSON.stringify(sess), 900);
            } else if (paidAmt + tol < sess.expectedAmount) {
              sess.status = 'amount_mismatch';
              sess.paidAmount = paidAmt;
              sess.error = `ទឹកប្រាក់វេរចូលមិនគ្រប់ចំនួនទេ! ទទួលបាន ${paidAmt} ${paidCur} (ខ្វះ ${(sess.expectedAmount - paidAmt).toFixed(sess.currency === 'KHR' ? 0 : 2)} ${sess.currency})`;
              await kvPut(env, `pay:${sessionId}`, JSON.stringify(sess), 900);
            } else {
              sess.status = 'verified';
              sess.verifiedBy = 'bakong_md5';
              sess.paidAmount = paidAmt;
              sess.transactionRef = txHash ? txHash.slice(0, 20) : sess.billNumber;
              sess.error = undefined;
              await kvPut(env, `pay:${sessionId}`, JSON.stringify(sess), 900);
              return jsonResponse({
                ok: true,
                status: 'verified',
                verified: true,
                verifiedBy: 'bakong_md5',
                paidAmount: sess.paidAmount,
                currency: sess.currency,
                transactionRef: sess.transactionRef,
                proofToken: await signPaymentProofToken(db.sessionSecret, sess),
              });
            }
          }
        }
      } catch {
        // ignore transient Bakong timeout
      }
    }

    const botToken = getEffectiveBotToken(env, db);
    if (botToken) {
      await processTelegramUpdates(env, db, botToken);
      const refreshed = safeJsonParse<PaymentVerifySession>(await kvGet(env, `pay:${sessionId}`));
      if (refreshed) sess = refreshed;
    }

    if (sess.status === 'verified') {
      return jsonResponse({
        ok: true,
        status: 'verified',
        verified: true,
        verifiedBy: sess.verifiedBy || 'telegram_owner',
        paidAmount: sess.paidAmount ?? sess.expectedAmount,
        currency: sess.currency,
        transactionRef: sess.transactionRef || sess.billNumber,
        proofToken: await signPaymentProofToken(db.sessionSecret, sess),
      });
    }

    return jsonResponse({
      ok: true,
      status: sess.status,
      verified: false,
      paidAmount: sess.paidAmount,
      currency: sess.currency,
      error: sess.error,
    });
  }

  if (path === '/api/payments/khqr/request-telegram-verify' && method === 'POST') {
    const ip = getClientIp(req);
    const rl = await checkRateLimit(env, `pay_tg_${ip}`, 8, 300);
    if (!rl.allowed) {
      return jsonResponse(
        { ok: false, error: `សូមរង់ចាំ ${rl.retryAfterSec} វិនាទី មុននឹងផ្ញើសំណើម្តងទៀត` },
        429
      );
    }

    const body = await readJsonBody(req);
    const sessionId = String(body.sessionId || '').trim();
    const sess = safeJsonParse<PaymentVerifySession>(sessionId ? await kvGet(env, `pay:${sessionId}`) : null);
    if (!sess || sess.expiresAt < Date.now()) {
      return jsonResponse({ ok: false, error: 'វគ្គទូទាត់ផុតកំណត់ហើយ សូមបង្កើត QR ថ្មី' }, 404);
    }
    if (sess.status === 'verified') {
      return jsonResponse({
        ok: true,
        status: 'verified',
        verified: true,
        proofToken: await signPaymentProofToken(db.sessionSecret, sess),
      });
    }

    const botToken = getEffectiveBotToken(env, db);
    const chatId = getEffectiveChatId(env, db);
    if (!botToken || !chatId) {
      return jsonResponse(
        { ok: false, error: 'មិនទាន់បានកំណត់ Telegram Bot Token និង Group Chat ID ក្នុងការកំណត់ហាងទេ!' },
        503
      );
    }

    const enteredRef = sanitizeText(body.paymentRef, 40);
    if (enteredRef && isPaymentRefUsed(db, `ref:${enteredRef.toLowerCase()}`)) {
      return jsonResponse({ ok: false, error: 'លេខប្រតិបត្តិការណ៍ (Transaction ID) នេះធ្លាប់បានប្រើប្រាស់រួចហើយ!' }, 400);
    }

    if (body.paidAmount !== undefined && body.paidAmount !== '') {
      const paidAmt = Number(body.paidAmount);
      const tol = sess.currency === 'KHR' ? 100 : 0.01;
      if (!Number.isFinite(paidAmt) || paidAmt + tol < sess.expectedAmount) {
        return jsonResponse(
          {
            ok: false,
            error: `ចំនួនលុយបញ្ចូលមិនគ្រប់តាមវិក្កយបត្រទេ! ត្រូវបង់ ${
              sess.currency === 'KHR'
                ? `${Math.round(sess.expectedAmount).toLocaleString()} ៛`
                : `$${sess.expectedAmountUsd.toFixed(2)}`
            }`,
          },
          400
        );
      }
    }

    const slipImg =
      typeof body.slipImg === 'string' && body.slipImg.startsWith('data:image/')
        ? body.slipImg.slice(0, 750_000)
        : '';
    const custName = sanitizeText(body.customerName, 60) || sess.customerName || 'ភ្ញៀវ';
    const custPhone = sanitizeText(body.customerPhone, 25) || sess.customerPhone || '-';
    const orderSummary = sanitizeText(body.orderSummary, 180);

    sess.customerName = custName;
    sess.customerPhone = custPhone;
    if (enteredRef) sess.transactionRef = enteredRef;
    if (slipImg) sess.slipImg = slipImg;

    const shopBrand = getShopBrandTitle(db);
    const amtText =
      sess.currency === 'KHR'
        ? `${Math.round(sess.expectedAmount).toLocaleString()} ៛ ($${sess.expectedAmountUsd.toFixed(2)})`
        : `$${sess.expectedAmountUsd.toFixed(2)}`;
    const caption = [
      `💳 <b>${escapeTgHtml(shopBrand)} · ស្នើផ្ទៀងផ្ទាត់ការទូទាត់ KHQR</b>`,
      `🧾 វិក្កយបត្រ៖ <code>${escapeTgHtml(sess.billNumber)}</code>`,
      `💰 ត្រូវបង់គ្រប់៖ <b>${escapeTgHtml(amtText)}</b>`,
      `👤 អតិថិជន៖ ${escapeTgHtml(custName)} (${escapeTgHtml(custPhone)})`,
      enteredRef ? `🔖 លេខយោង៖ <code>${escapeTgHtml(enteredRef)}</code>` : '',
      orderSummary ? `☕ មុខទំនិញ៖ ${escapeTgHtml(orderSummary)}` : '',
      '',
      '👇 <i>សូមម្ចាស់ហាងពិនិត្យលុយចូលធនាគារ រួចចុចប៊ូតុងខាងក្រោម៖</i>',
    ]
      .filter(Boolean)
      .join('\n');

    const markup = {
      inline_keyboard: [
        [{ text: '✅ ទទួលលុយគ្រប់ (អនុញ្ញាតកម្ម៉ង់)', callback_data: `pay_ok:${sess.id}` }],
        [
          { text: '⚠️ ខ្វះចំនួនលុយ', callback_data: `pay_amt:${sess.id}` },
          { text: '❌ មិនទាន់ចូលទេ', callback_data: `pay_no:${sess.id}` },
        ],
      ],
    };

    let sent: { ok: boolean; messageId?: number } = { ok: false };
    let hasPhoto = false;
    if (slipImg) {
      sent = await sendTelegramBotPhoto(botToken, chatId, slipImg, caption, markup);
      hasPhoto = sent.ok;
    }
    if (!sent.ok) {
      sent = await sendTelegramBotMessage(botToken, chatId, caption, markup);
      hasPhoto = false;
    }

    if (!sent.ok) {
      return jsonResponse({ ok: false, error: 'មិនអាចផ្ញើសំណើទៅ Telegram ហាងបានទេ! សូមពិនិត្យ Bot Token & Chat ID' }, 502);
    }

    sess.status = 'awaiting_owner';
    sess.error = undefined;
    sess.telegramChatId = chatId;
    sess.telegramMessageId = sent.messageId;
    sess.telegramHasPhoto = hasPhoto;
    sess.telegramSentAt = Date.now();
    await kvPut(env, `pay:${sessionId}`, JSON.stringify(sess), 900);

    return jsonResponse({
      ok: true,
      status: 'awaiting_owner',
      message: 'បានផ្ញើទៅ Telegram ហាងរួចរាល់! កំពុងរង់ចាំម្ចាស់ហាងចុចបញ្ជាក់...',
    });
  }

  if (path === '/api/payments/khqr/verify-slip' && method === 'POST') {
    const ip = getClientIp(req);
    const rl = await checkRateLimit(env, `slip_auto_${ip}`, 12, 300);
    if (!rl.allowed) {
      return jsonResponse(
        { ok: false, error: `សូមរង់ចាំ ${rl.retryAfterSec} វិនាទី មុននឹងផ្ទៀងផ្ទាត់វិក្កយបត្រម្តងទៀត` },
        429
      );
    }

    const body = await readJsonBody(req);
    const sessionId = String(body.sessionId || '').trim();
    const sess = safeJsonParse<PaymentVerifySession>(sessionId ? await kvGet(env, `pay:${sessionId}`) : null);
    if (!sess || sess.expiresAt < Date.now()) {
      return jsonResponse({ ok: false, error: 'វគ្គទូទាត់ផុតកំណត់ហើយ សូមបង្កើត QR ថ្មី' }, 404);
    }

    if (sess.status === 'verified') {
      return jsonResponse({
        ok: true,
        status: 'verified',
        verified: true,
        verifiedBy: sess.verifiedBy || 'auto_slip_ocr',
        paidAmount: sess.paidAmount ?? sess.expectedAmount,
        currency: sess.paidCurrency || sess.currency,
        transactionRef: sess.transactionRef || sess.billNumber,
        bankName: sess.bankName,
        slipHash: sess.slipHash,
        proofToken: await signPaymentProofToken(db.sessionSecret, sess),
      });
    }

    const cleanRef = sanitizeText(body.paymentRef, 48);
    const slipImg =
      typeof body.slipImg === 'string' && body.slipImg.startsWith('data:image/')
        ? body.slipImg.slice(0, 750_000)
        : '';

    if (!slipImg) {
      return jsonResponse(
        {
          ok: false,
          error: 'ដើម្បីសុវត្ថិភាពខ្ពស់បំផុត សូម Upload រូបវិក្កយបត្រវេរលុយពីធនាគារ (Bank Slip Screenshot)!',
        },
        400
      );
    }

    const slipHash = await computeSlipSha256(slipImg);
    if (isPaymentRefUsed(db, `slip:${slipHash}`)) {
      sess.status = 'rejected';
      sess.error = 'រូបវិក្កយបត្រ (Slip) នេះធ្លាប់បានប្រើប្រាស់រួចហើយ! ហាមប្រើវិក្កយបត្រចាស់ម្តងទៀត។';
      await kvPut(env, `pay:${sessionId}`, JSON.stringify(sess), 900);
      return jsonResponse({ ok: false, status: 'rejected', error: sess.error }, 409);
    }

    const geminiKey = getEffectiveGeminiKey(env);
    if (!geminiKey && !env.AI) {
      return jsonResponse(
        {
          ok: false,
          needsOwnerReview: true,
          error:
            'ប្រព័ន្ធផ្ទៀងផ្ទាត់ស្វ័យប្រវត្តិមិនទាន់បើកដំណើរការទេ! សូមចុច «ផ្ញើទៅ Telegram ហាង» ដើម្បីឱ្យម្ចាស់ហាងចុចបញ្ជាក់ជូនភ្លាមៗ។',
        },
        503
      );
    }

    try {
      let ocr: AnalyzedSlipResult | null = null;
      let geminiErr: unknown = null;

      // Skip Gemini completely if this PoP is geo-blocked and Workers AI is bound
      const skipGeminiForGeo =
        Boolean(env.AI) &&
        (cachedGeminiGeoBlockedUntil > Date.now() || (await kvGet(env, 'ocr_geo_blocked')) === '1');

      if (geminiKey && !skipGeminiForGeo) {
        try {
          ocr = await analyzeBankSlipWithGeminiRest(geminiKey, slipImg, db, sess);
        } catch (err) {
          geminiErr = err;
          const msg = (err instanceof Error ? err.message : String(err || '')).toUpperCase();
          if (msg.includes('LOCATION') || msg.includes('FAILED_PRECONDITION')) {
            cachedGeminiGeoBlockedUntil = Date.now() + 3600_000;
            if (env.AI) {
              await kvPut(env, 'ocr_geo_blocked', '1', 3600);
            }
          }
        }
      }

      // Automatic fast fallback to Cloudflare Workers AI (never geo-blocked in Cambodia!)
      if (!ocr && env.AI) {
        try {
          ocr = await analyzeBankSlipWithWorkersAi(env.AI, slipImg, db, sess);
        } catch (cfErr) {
          const cfMsg = cfErr instanceof Error ? cfErr.message : String(cfErr || 'Workers AI failed');
          throw new Error(cfMsg);
        }
      }

      if (!ocr) {
        throw geminiErr || new Error('OCR service unavailable');
      }

      const verdict = validateReceiptAgainstSession(ocr, db, sess, slipHash, cleanRef);
      if (!verdict.ok) {
        sess.status = verdict.status;
        sess.error = verdict.error;
        await kvPut(env, `pay:${sessionId}`, JSON.stringify(sess), 900);
        return jsonResponse(
          {
            ok: false,
            status: verdict.status,
            error: verdict.error,
            detected: {
              bankName: ocr.bankName,
              paidAmount: ocr.paidAmount,
              currency: ocr.currency,
              transactionId: ocr.transactionId,
              transferStatus: ocr.transferStatus,
            },
          },
          verdict.httpStatus
        );
      }

      sess.status = 'verified';
      sess.verifiedBy = 'auto_slip_ocr';
      sess.paidAmount = verdict.paidAmount;
      sess.paidCurrency = verdict.paidCurrency;
      sess.transactionRef = verdict.effectiveRef;
      sess.bankName = verdict.bankName;
      sess.slipHash = slipHash;
      sess.slipImg = slipImg;
      sess.error = undefined;
      await kvPut(env, `pay:${sessionId}`, JSON.stringify(sess), 900);

      return jsonResponse({
        ok: true,
        status: 'verified',
        verified: true,
        verifiedBy: 'auto_slip_ocr',
        paidAmount: verdict.paidAmount,
        currency: verdict.paidCurrency,
        transactionRef: verdict.effectiveRef,
        bankName: verdict.bankName,
        slipHash,
        proofToken: await signPaymentProofToken(db.sessionSecret, sess),
      });
    } catch (err) {
      const mapped = formatGeminiSlipErrorMessage(err);
      return jsonResponse(
        {
          ok: false,
          needsOwnerReview: true,
          error: mapped.message,
        },
        mapped.httpStatus
      );
    }
  }

  if (path === '/api/payments/khqr/pending' && method === 'GET') {
    if (!(await requireAdmin(req, env, db))) {
      return jsonResponse({ ok: false, error: 'ទាមទារការអនុញ្ញាតពីម្ចាស់ហាង' }, 401);
    }
    const ids = await getPayIndexIds(env);
    const now = Date.now();
    const loaded = await Promise.all(ids.map((id) => kvGet(env, `pay:${id}`)));
    const pending = loaded
      .map((raw) => safeJsonParse<PaymentVerifySession>(raw))
      .filter(
        (s): s is PaymentVerifySession =>
          Boolean(s && s.expiresAt > now && (s.status === 'pending' || s.status === 'awaiting_owner'))
      )
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((s) => ({
        id: s.id,
        billNumber: s.billNumber,
        expectedAmountUsd: s.expectedAmountUsd,
        expectedAmount: s.expectedAmount,
        currency: s.currency,
        status: s.status,
        transactionRef: s.transactionRef,
        customerName: s.customerName,
        customerPhone: s.customerPhone,
        slipImg: s.slipImg,
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
      }));
    return jsonResponse({ ok: true, sessions: pending });
  }

  if (path === '/api/payments/khqr/admin-decide' && method === 'POST') {
    if (!(await requireAdmin(req, env, db))) {
      return jsonResponse({ ok: false, error: 'ទាមទារការអនុញ្ញាតពីម្ចាស់ហាង' }, 401);
    }
    const body = await readJsonBody(req);
    const sessionId = String(body.sessionId || '').trim();
    const decision = String(body.decision || '').trim();
    const sess = safeJsonParse<PaymentVerifySession>(sessionId ? await kvGet(env, `pay:${sessionId}`) : null);
    if (!sess || sess.expiresAt < Date.now()) {
      return jsonResponse({ ok: false, error: 'វគ្គទូទាត់នេះផុតកំណត់ ឬរួចរាល់ហើយ' }, 404);
    }

    const botToken = getEffectiveBotToken(env, db);
    if (decision === 'approve') {
      sess.status = 'verified';
      sess.verifiedBy = 'web_admin';
      sess.paidAmount = sess.expectedAmount;
      sess.transactionRef = sess.transactionRef || sess.billNumber;
      sess.error = undefined;
      await kvPut(env, `pay:${sessionId}`, JSON.stringify(sess), 900);
      if (botToken && sess.telegramMessageId) {
        await editTelegramPaymentMessage(
          botToken,
          db,
          sess,
          '✅ <b>ស្ថានភាព៖ បានបញ្ជាក់ទទួលលុយគ្រប់ (Website Admin)</b>'
        );
      }
      return jsonResponse({ ok: true, status: 'verified' });
    }

    if (decision === 'amount_mismatch') {
      sess.status = 'amount_mismatch';
      sess.error = 'ម្ចាស់ហាងជូនដំណឹងថា ចំនួនលុយវេរចូលមិនគ្រប់តាមវិក្កយបត្រទេ! សូមពិនិត្យម្តងទៀត។';
      await kvPut(env, `pay:${sessionId}`, JSON.stringify(sess), 900);
      if (botToken && sess.telegramMessageId) {
        await editTelegramPaymentMessage(
          botToken,
          db,
          sess,
          '⚠️ <b>ស្ថានភាព៖ លុយចូលមិនគ្រប់ចំនួន (Website Admin)</b>'
        );
      }
      return jsonResponse({ ok: true, status: 'amount_mismatch' });
    }

    sess.status = 'rejected';
    sess.error = 'ម្ចាស់ហាងជូនដំណឹងថា មិនទាន់ឃើញទឹកប្រាក់ចូលធនាគារទេ! សូមផ្ទៀងផ្ទាត់ម្តងទៀត។';
    await kvPut(env, `pay:${sessionId}`, JSON.stringify(sess), 900);
    if (botToken && sess.telegramMessageId) {
      await editTelegramPaymentMessage(
        botToken,
        db,
        sess,
        '❌ <b>ស្ថានភាព៖ មិនទាន់ទទួលបានប្រាក់ (Website Admin)</b>'
      );
    }
    return jsonResponse({ ok: true, status: 'rejected' });
  }

  // 7. Telegram WebApp Verify
  if (path === '/api/auth/telegram/verify-webapp' && method === 'POST') {
    const body = await readJsonBody(req);
    const initData = String(body.initData || '');
    const botToken = getEffectiveBotToken(env, db);
    if (!initData || !botToken) {
      return jsonResponse({ ok: false, error: 'Missing Telegram initData or Bot Token' }, 400);
    }
    try {
      const params = new URLSearchParams(initData);
      const hash = params.get('hash') || '';
      params.delete('hash');
      const dataCheckString = Array.from(params.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}=${v}`)
        .join('\n');

      const secretKeyBytes = await hmacSha256RawKey(encoder.encode('WebAppData'), botToken);
      const expectedHex = bytesToHex(
        await hmacSha256RawKey(new Uint8Array(secretKeyBytes).buffer, dataCheckString)
      );
      if (!safeEqualHex(hash, expectedHex)) {
        return jsonResponse({ ok: false, error: 'Telegram signature verification failed' }, 401);
      }
      const userRaw = params.get('user');
      const tgUser = userRaw
        ? (JSON.parse(userRaw) as {
            id: number;
            first_name?: string;
            last_name?: string;
            username?: string;
            photo_url?: string;
          })
        : null;
      if (!tgUser?.id) return jsonResponse({ ok: false, error: 'Invalid Telegram user payload' }, 400);

      const fullName = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ') || 'Telegram User';
      const upsertRes = upsertMember(db, {
        name: fullName,
        telegramId: String(tgUser.id),
        telegramUsername: tgUser.username ? `@${tgUser.username}` : '',
        telegramPhotoUrl: tgUser.photo_url,
        telegramVerified: true,
      });
      if (!upsertRes.ok) {
        return jsonResponse({ ok: false, error: upsertRes.error }, 409);
      }
      const member = upsertRes.member;
      await saveDb(env, db);
      const token = await signSessionToken(
        db.sessionSecret,
        member.id,
        'member',
        7 * 24 * 3600 * 1000,
        member.tokenVersion || 1
      );
      return jsonResponse({ ok: true, token, member: toPublicMember(member) });
    } catch {
      return jsonResponse({ ok: false, error: 'Failed to parse Telegram WebApp data' }, 400);
    }
  }

  // 8. Session Inspection, Profile Update & Logout
  if (path === '/api/auth/me' && method === 'GET') {
    const auth = await getAuthenticatedMember(req, env, db);
    if (!auth) return jsonResponse({ ok: false }, 401);
    return jsonResponse({ ok: true, member: toPublicMember(auth.member), expiresAt: auth.payload.exp });
  }

  if (path === '/api/auth/me' && method === 'PUT') {
    const auth = await getAuthenticatedMember(req, env, db);
    if (!auth) {
      return jsonResponse({ ok: false, error: 'សូមចូលគណនីជាមុនសិន' }, 401);
    }
    const { member, payload } = auth;

    const body = await readJsonBody(req);
    const rawName = body.name;
    const rawPhone = body.phone;
    const rawTg = body.telegramUsername;
    const rawPin = typeof body.pin === 'string' ? body.pin.trim() : '';
    const currentPin = typeof body.currentPin === 'string' ? body.currentPin.trim() : '';
    const clearPin = body.clearPin === true;

    if (clearPin && !member.telegramVerified && !member.phoneVerified) {
      return jsonResponse(
        { ok: false, error: 'គណនីចុះឈ្មោះតាមទូរស័ព្ទត្រូវតែរក្សាទុកកូដ PIN ដើម្បីការពារការបន្លំ!' },
        400
      );
    }

    const isChangingPhone =
      typeof rawPhone === 'string' &&
      ((!rawPhone.trim() && Boolean(member.phone)) ||
        (Boolean(rawPhone.trim()) && normalizePhone(rawPhone.trim()) !== member.phone));

    if ((rawPin || clearPin || isChangingPhone) && member.pinHash && member.pinSalt) {
      const editLockKey = `mbr_editlock:${member.id}`;
      const lock = safeJsonParse<{ failures: number; lockedUntil: number }>(await kvGet(env, editLockKey));
      if (lock && lock.lockedUntil > Date.now()) {
        const secs = Math.ceil((lock.lockedUntil - Date.now()) / 1000);
        return jsonResponse({ ok: false, error: `បញ្ចូល PIN ចាស់ខុសច្រើនដង! សូមរង់ចាំ ${secs} វិនាទី` }, 429);
      }

      const currentHash = await sha256Hex(`${member.pinSalt}:${currentPin}:${db.sessionSecret}`);
      if (!currentPin || !safeEqualHex(currentHash, member.pinHash)) {
        const failures = (lock?.failures || 0) + 1;
        if (failures >= 5) {
          await kvPut(env, editLockKey, JSON.stringify({ failures: 0, lockedUntil: Date.now() + 300_000 }), 360);
          await kvPut(env, `revoked:${payload.jti}`, '1', 7 * 24 * 3600);
          return jsonResponse(
            {
              ok: false,
              sessionRevoked: true,
              error: 'បញ្ចូលកូដ PIN ចាស់ខុស ៥ ដង! សម័យចូលត្រូវបានផ្តាច់ដើម្បីសុវត្ថិភាព',
            },
            401
          );
        }
        await kvPut(env, editLockKey, JSON.stringify({ failures, lockedUntil: 0 }), 360);
        return jsonResponse(
          { ok: false, error: `កូដ PIN ចាស់មិនត្រឹមត្រូវទេ (នៅសល់ ${5 - failures} ដង)!` },
          401
        );
      }
      await kvDelete(env, editLockKey);
    }

    if (rawPin) {
      if (!isValidMemberPin(rawPin)) {
        return jsonResponse({ ok: false, error: 'កូដ PIN ថ្មីត្រូវតែមានលេខ ៤ ដល់ ៨ ខ្ទង់' }, 400);
      }
      if (isWeakMemberPin(rawPin)) {
        return jsonResponse(
          { ok: false, error: 'កូដ PIN ថ្មីងាយទាយពេក! សូមជ្រើសរើសលេខផ្សេង (ជៀសវាង 1234 ឬលេខដូចគ្នា)' },
          400
        );
      }
    }

    if (typeof rawName === 'string') {
      const cleanName = sanitizeText(rawName, 60);
      if (!cleanName) {
        return jsonResponse({ ok: false, error: 'សូមបញ្ចូលឈ្មោះរបស់អ្នក' }, 400);
      }
      member.name = cleanName;
    }

    if (typeof rawPhone === 'string') {
      const trimmed = rawPhone.trim();
      if (!trimmed) {
        if (!member.telegramId) {
          return jsonResponse({ ok: false, error: 'សូមរក្សាទុកលេខទូរស័ព្ទយ៉ាងតិច ១ ខ្សែ' }, 400);
        }
        member.phone = '';
        member.phoneVerified = false;
      } else {
        const nextPhone = normalizePhone(trimmed);
        if (!isValidPhone(nextPhone)) {
          return jsonResponse({ ok: false, error: 'លេខទូរស័ព្ទមិនត្រឹមត្រូវទេ (ឧ. 012 345 678)' }, 400);
        }
        if (nextPhone !== member.phone) {
          const conflict = db.members.find((m) => m.id !== member.id && m.phone === nextPhone);
          if (conflict) {
            return jsonResponse({ ok: false, error: 'លេខទូរស័ព្ទនេះមានគណនីផ្សេងប្រើរួចហើយ!' }, 409);
          }
          member.phone = nextPhone;
          member.phoneVerified = false;
        }
      }
    }

    if (typeof rawTg === 'string') {
      const nextTg = normalizeTgUsername(rawTg);
      if (nextTg !== member.telegramUsername) {
        if (nextTg) {
          const conflict = db.members.find(
            (m) => m.id !== member.id && m.telegramUsername.toLowerCase() === nextTg.toLowerCase()
          );
          if (conflict) {
            return jsonResponse(
              { ok: false, error: 'Telegram @username នេះត្រូវបានភ្ជាប់ជាមួយគណនីផ្សេងរួចហើយ!' },
              409
            );
          }
        }
        member.telegramUsername = nextTg;
      }
    }

    let rotatedToken: string | undefined;
    if (clearPin) {
      delete member.pinHash;
      delete member.pinSalt;
      member.tokenVersion = (member.tokenVersion || 1) + 1;
      rotatedToken = await signSessionToken(
        db.sessionSecret,
        member.id,
        'member',
        7 * 24 * 3600 * 1000,
        member.tokenVersion
      );
    } else if (rawPin) {
      const salt = randomHex(16);
      member.pinSalt = salt;
      member.pinHash = await sha256Hex(`${salt}:${rawPin}:${db.sessionSecret}`);
      member.tokenVersion = (member.tokenVersion || 1) + 1;
      rotatedToken = await signSessionToken(
        db.sessionSecret,
        member.id,
        'member',
        7 * 24 * 3600 * 1000,
        member.tokenVersion
      );
    }

    member.lastLoginAt = Date.now();
    await saveDb(env, db);
    return jsonResponse({
      ok: true,
      member: toPublicMember(member),
      ...(rotatedToken ? { token: rotatedToken } : {}),
    });
  }

  if (path === '/api/auth/logout-all' && method === 'POST') {
    const auth = await getAuthenticatedMember(req, env, db);
    if (!auth) return jsonResponse({ ok: false, error: 'សូមចូលគណនីជាមុនសិន' }, 401);
    auth.member.tokenVersion = (auth.member.tokenVersion || 1) + 1;
    await kvPut(env, `revoked:${auth.payload.jti}`, '1', 7 * 24 * 3600);
    await saveDb(env, db);
    return jsonResponse({ ok: true });
  }

  if (path === '/api/auth/logout' && method === 'POST') {
    const payload = await verifySessionToken(env, db.sessionSecret, extractBearer(req));
    if (payload) await kvPut(env, `revoked:${payload.jti}`, '1', 7 * 24 * 3600);
    return jsonResponse({ ok: true });
  }

  // 9. Admin Verify PIN & Config
  if (path === '/api/admin/verify-pin' && method === 'POST') {
    const ip = getClientIp(req);
    const lockRaw = await kvGet(env, `pinlock:${ip}`);
    const lock = safeJsonParse<{ failures: number; lockedUntil: number }>(lockRaw);
    if (lock && lock.lockedUntil > Date.now()) {
      const secs = Math.ceil((lock.lockedUntil - Date.now()) / 1000);
      return jsonResponse({ ok: false, error: `បញ្ចូល PIN ខុសច្រើនដង! សូមរង់ចាំ ${secs} វិនាទី` }, 429);
    }
    const body = await readJsonBody(req);
    const submittedPin = String(body.pin || '').trim();
    const expectedPin = String(db.secrets.adminPin || '1234').trim();
    if (!constantTimeEqualStrings(submittedPin, expectedPin)) {
      const failures = (lock?.failures || 0) + 1;
      if (failures >= 5) {
        await kvPut(env, `pinlock:${ip}`, JSON.stringify({ failures: 0, lockedUntil: Date.now() + 60_000 }), 120);
        return jsonResponse({ ok: false, error: 'បញ្ចូល PIN ខុស ៥ ដង! ត្រូវបានចាក់សោ ៦០ វិនាទី' }, 429);
      }
      await kvPut(env, `pinlock:${ip}`, JSON.stringify({ failures, lockedUntil: 0 }), 300);
      return jsonResponse({ ok: false, error: `លេខកូដ PIN មិនត្រឹមត្រូវ (នៅសល់ ${5 - failures} ដង)` }, 401);
    }
    await kvDelete(env, `pinlock:${ip}`);
    const adminToken = await signSessionToken(db.sessionSecret, 'owner-admin', 'admin', 12 * 3600 * 1000);
    return jsonResponse({ ok: true, adminToken });
  }

  if (path === '/api/admin/config' && method === 'GET') {
    if (!(await requireAdmin(req, env, db))) {
      return jsonResponse({ ok: false, error: 'ទាមទារការអនុញ្ញាតពីម្ចាស់ហាង' }, 401);
    }
    return jsonResponse({ ok: true, secrets: db.secrets, members: db.members.map(toPublicMember) });
  }

  if (path === '/api/admin/config' && method === 'PUT') {
    if (!(await requireAdmin(req, env, db))) {
      return jsonResponse({ ok: false, error: 'ទាមទារការអនុញ្ញាតពីម្ចាស់ហាង' }, 401);
    }
    const body = await readJsonBody(req);
    const incoming = (body.secrets || {}) as Partial<AdminSecrets>;
    db.secrets = {
      adminPin: String(incoming.adminPin ?? db.secrets.adminPin).trim() || '1234',
      botToken: String(incoming.botToken ?? db.secrets.botToken).trim(),
      chatId: String(incoming.chatId ?? db.secrets.chatId).trim(),
      bakongToken: String(incoming.bakongToken ?? db.secrets.bakongToken).replace(/\s+/g, ''),
      bakongProxyUrl: String(incoming.bakongProxyUrl ?? db.secrets.bakongProxyUrl ?? '').trim(),
      telegramGatewayToken: String(incoming.telegramGatewayToken ?? db.secrets.telegramGatewayToken).trim(),
      twilioAccountSid: String(incoming.twilioAccountSid ?? db.secrets.twilioAccountSid).trim(),
      twilioAuthToken: String(incoming.twilioAuthToken ?? db.secrets.twilioAuthToken).trim(),
      twilioFromNumber: String(incoming.twilioFromNumber ?? db.secrets.twilioFromNumber).trim(),
      smsWebhookUrl: String(incoming.smsWebhookUrl ?? db.secrets.smsWebhookUrl).trim(),
      smsWebhookApiKey: String(incoming.smsWebhookApiKey ?? db.secrets.smsWebhookApiKey).trim(),
    };
    await saveDb(env, db);
    return jsonResponse({ ok: true, secrets: db.secrets });
  }

  if (path === '/api/admin/telegram/test' && method === 'POST') {
    if (!(await requireAdmin(req, env, db))) {
      return jsonResponse({ ok: false, error: 'ទាមទារការអនុញ្ញាតពីម្ចាស់ហាង' }, 401);
    }
    const body = await readJsonBody(req);
    const candidateToken = String(body.botToken ?? getEffectiveBotToken(env, db)).trim();
    const candidateGateway = String(body.telegramGatewayToken ?? getEffectiveGatewayToken(env, db)).trim();

    if (!candidateToken && !candidateGateway) {
      return jsonResponse(
        { ok: false, error: 'សូមបញ្ចូល Telegram Bot Token (@BotFather) ឬ Telegram Gateway Token ជាមុនសិន' },
        400
      );
    }

    let botUsername = '';
    let botFirstName = '';
    let detectedChatId = '';
    let detectedChatTitle = '';

    if (candidateToken) {
      try {
        const meRes = await fetchWithTimeout(
          `https://api.telegram.org/bot${candidateToken}/getMe`,
          {},
          5000
        );
        const meData = (await meRes.json()) as {
          ok?: boolean;
          description?: string;
          result?: { username?: string; first_name?: string };
        };
        if (!meData.ok || !meData.result?.username) {
          return jsonResponse(
            { ok: false, error: `Bot Token មិនត្រឹមត្រូវទេ៖ ${meData.description || 'Invalid Telegram Bot Token'}` },
            400
          );
        }
        botUsername = meData.result.username;
        botFirstName = meData.result.first_name || botUsername;
        botUsernameCache.set(candidateToken, botUsername);

        fetchWithTimeout(
          `https://api.telegram.org/bot${candidateToken}/setMyCommands`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              commands: [
                { command: 'start', description: 'ចាប់ផ្តើម & ផ្ទៀងផ្ទាត់គណនី' },
                { command: 'register', description: 'ចុះឈ្មោះសមាជិកហាង' },
              ],
            }),
          },
          3500
        ).catch(() => {});

        if (!getEffectiveChatId(env, db)) {
          try {
            const updRes = await fetchWithTimeout(
              `https://api.telegram.org/bot${candidateToken}/getUpdates?limit=10&timeout=0`,
              {},
              4000
            );
            const updData = (await updRes.json()) as {
              ok?: boolean;
              result?: Array<{
                message?: { chat?: { id?: number | string; title?: string; username?: string; first_name?: string } };
                my_chat_member?: { chat?: { id?: number | string; title?: string; username?: string; first_name?: string } };
              }>;
            };
            if (updData.ok && Array.isArray(updData.result)) {
              for (let i = updData.result.length - 1; i >= 0; i--) {
                const chat = updData.result[i]?.message?.chat || updData.result[i]?.my_chat_member?.chat;
                if (chat?.id !== undefined) {
                  detectedChatId = String(chat.id);
                  detectedChatTitle = chat.title || chat.first_name || chat.username || '';
                  break;
                }
              }
            }
          } catch {
            // optional
          }
        }
      } catch {
        return jsonResponse({ ok: false, error: 'មិនអាចភ្ជាប់ទៅ Telegram API (api.telegram.org) បានទេ' }, 502);
      }
    }

    return jsonResponse({
      ok: true,
      botValid: Boolean(botUsername),
      botUsername,
      botFirstName,
      detectedChatId,
      detectedChatTitle,
      gatewayConfigured: Boolean(candidateGateway),
    });
  }

  if (path === '/api/admin/bakong/test' && method === 'POST') {
    if (!(await requireAdmin(req, env, db))) {
      return jsonResponse({ ok: false, error: 'ទាមទារការអនុញ្ញាតពីម្ចាស់ហាង' }, 401);
    }
    const body = await readJsonBody(req);
    const candidateToken = String(body.bakongToken ?? getEffectiveBakongToken(env, db))
      .replace(/\s+/g, '')
      .replace(/^Bearer/i, '');
    if (!candidateToken) {
      return jsonResponse({ ok: false, error: 'សូមបិទភ្ជាប់ Bakong Open API Token ជាមុនសិន!' }, 400);
    }

    const parts = candidateToken.split('.');
    if (parts.length !== 3) {
      return jsonResponse(
        { ok: false, error: 'ទម្រង់ Bakong JWT Token មិនត្រឹមត្រូវទេ (ត្រូវមាន 3 ផ្នែកបំបែកដោយចំណុច .)' },
        400
      );
    }

    let expiresAt = '';
    let expired = false;
    try {
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      const bin = atob(padded);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const payload = JSON.parse(new TextDecoder().decode(bytes)) as { exp?: number };
      if (typeof payload.exp === 'number' && Number.isFinite(payload.exp)) {
        const expMs = payload.exp * 1000;
        expiresAt = new Date(expMs).toUTCString();
        if (Date.now() > expMs) expired = true;
      }
    } catch {
      return jsonResponse(
        { ok: false, error: 'មិនអាចអានទិន្នន័យ JWT Token បានទេ — សូមពិនិត្យការ Copy ម្តងទៀត' },
        400
      );
    }

    if (expired) {
      return jsonResponse(
        { ok: false, error: `Bakong Token នេះផុតកំណត់ហើយ (${expiresAt})`, expiresAt },
        400
      );
    }

    try {
      const checkEndpoint = resolveBakongCheckUrl(
        env,
        db,
        typeof body.bakongProxyUrl === 'string' ? body.bakongProxyUrl : undefined
      );
      const bRes = await fetchWithTimeout(
        checkEndpoint,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${candidateToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ md5: '00000000000000000000000000000000' }),
        },
        7000
      );

      if (bRes.status === 401) {
        return jsonResponse(
          { ok: false, error: 'Bakong Token មិនត្រឹមត្រូវ ឬត្រូវបានបិទ (401 Unauthorized)', expiresAt },
          400
        );
      }
      if (bRes.status === 403) {
        const bodyText = await bRes.text().catch(() => '');
        const cfServer = (bRes.headers.get('server') || '').toLowerCase();
        const isCloudFrontGeoBlock =
          cfServer.includes('cloudfront') ||
          bodyText.toLowerCase().includes('cloudfront') ||
          bodyText.includes('Request blocked');
        if (isCloudFrontGeoBlock) {
          return jsonResponse({
            ok: true,
            apiConnected: false,
            jwtValid: true,
            geoBlocked: true,
            expiresAt,
            responseMessage: 'AWS CloudFront Geo-Block (Non-Cambodia Server IP)',
          });
        }
        return jsonResponse(
          { ok: false, error: 'Bakong API បានបដិសេធការចូល (403 Forbidden) — ពិនិត្យ Token ឬ IP Server', expiresAt },
          400
        );
      }

      const bData = (await bRes.json().catch(() => null)) as {
        responseCode?: number;
        responseMessage?: string;
      } | null;

      if (bRes.ok && bData && (bData.responseCode === 0 || bData.responseCode === 1)) {
        return jsonResponse({
          ok: true,
          apiConnected: true,
          jwtValid: true,
          expiresAt,
          responseCode: bData.responseCode,
          responseMessage: bData.responseMessage || 'Authenticated',
        });
      }

      return jsonResponse(
        {
          ok: false,
          error: `Bakong API ឆ្លើយតប HTTP ${bRes.status}${bData?.responseMessage ? `: ${bData.responseMessage}` : ''}`,
          expiresAt,
        },
        400
      );
    } catch {
      return jsonResponse(
        {
          ok: false,
          jwtValid: true,
          expiresAt,
          error: `Token ត្រឹមត្រូវ (ផុតកំណត់ ${expiresAt || 'មិនដឹង'}) ប៉ុន្តែ Worker មិនអាចភ្ជាប់ទៅ api-bakong.nbc.gov.kh បានពេលនេះទេ`,
        },
        502
      );
    }
  }

  // 10. Dynamic OpenGraph Shop Image + Shop & Orders
  if (path === '/api/shop/og-image' && (method === 'GET' || method === 'HEAD')) {
    const candidates = [db.shopSettings?.bannerImg, db.shopSettings?.logoImg];
    for (const raw of candidates) {
      if (typeof raw !== 'string' || !raw.trim()) continue;
      const val = raw.trim();
      const m = val.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (m) {
        try {
          const bin = atob(m[2]);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          return new Response(method === 'HEAD' ? null : bytes, {
            status: 200,
            headers: {
              'Content-Type': m[1],
              'Cache-Control': 'public, max-age=300',
            },
          });
        } catch {
          // fallback below
        }
      }
      if (val.startsWith('https://') || val.startsWith('http://')) {
        return Response.redirect(val, 302);
      }
      if (val.startsWith('/') && !val.startsWith('/src/')) {
        return Response.redirect(`${url.origin}${val}`, 302);
      }
    }
    const brand = escapeHtmlAttr(getShopBrandTitle(db).slice(0, 28));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#09352C"/><stop offset="100%" stop-color="#0D4A3E"/></linearGradient></defs>
      <rect width="1200" height="630" fill="url(#g)"/>
      <circle cx="1020" cy="120" r="220" fill="#FBBF24" opacity="0.12"/>
      <text x="600" y="305" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="72" font-weight="700">${brand}</text>
      <text x="600" y="375" text-anchor="middle" fill="#FDE68A" font-family="sans-serif" font-size="30" font-weight="600">Specialty Coffee &amp; Online Ordering</text>
    </svg>`;
    return new Response(method === 'HEAD' ? null : svg, {
      status: 200,
      headers: {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      },
    });
  }

  if (path === '/api/shop' && method === 'GET') {
    return jsonResponse({
      ok: true,
      storagePersistent: Boolean(env.CAFE_KV),
      menuItems: db.menuItems,
      toppings: db.toppings,
      shopSettings: db.shopSettings,
    });
  }

  if (path === '/api/shop' && method === 'PUT') {
    if (!(await requireAdmin(req, env, db))) {
      return jsonResponse({ ok: false, error: 'ទាមទារការអនុញ្ញាតពីម្ចាស់ហាង' }, 401);
    }
    const body = await readJsonBody(req);
    if (Array.isArray(body.menuItems)) db.menuItems = body.menuItems as Record<string, unknown>[];
    if (Array.isArray(body.toppings)) db.toppings = body.toppings as Record<string, unknown>[];
    if (body.shopSettings && typeof body.shopSettings === 'object') {
      db.shopSettings = body.shopSettings as Record<string, unknown>;
    }
    await saveDb(env, db);
    return jsonResponse({ ok: true, storagePersistent: Boolean(env.CAFE_KV) });
  }

  if (path === '/api/orders' && method === 'GET') {
    const botToken = getEffectiveBotToken(env, db);
    if (botToken && url.searchParams.get('skipTg') !== '1' && Date.now() - lastOrdersTgPollAt >= 1200) {
      lastOrdersTgPollAt = Date.now();
      await processTelegramUpdates(env, db, botToken);
    }
    const sorted = [...db.orders].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
    return jsonResponse({ ok: true, orders: sorted });
  }

  if (path === '/api/orders' && method === 'POST') {
    const rawOrder = await readJsonBody(req);
    if (!rawOrder || typeof rawOrder.id !== 'string') {
      return jsonResponse({ ok: false, error: 'Invalid order payload' }, 400);
    }
    const idx = db.orders.findIndex((o) => o.id === rawOrder.id);
    const existingOrder = idx >= 0 ? db.orders[idx] : null;
    const isNew = !existingOrder;
    const order: Record<string, unknown> = existingOrder
      ? { ...existingOrder, ...rawOrder }
      : { ...rawOrder };

    const authMemberSession = await getAuthenticatedMember(req, env, db);
    const callerIsAdmin = (await verifySessionToken(env, db.sessionSecret, extractBearer(req)))?.role === 'admin';

    if (isNew) {
      if (!callerIsAdmin && db.shopSettings && typeof db.shopSettings === 'object') {
        const s = db.shopSettings as Record<string, unknown>;
        if (s.isOpen === false) {
          return jsonResponse({ ok: false, error: 'សូមអភ័យទោស! ហាងកំពុងបិទបណ្តោះអាសន្ន។' }, 400);
        }
        if (s.autoScheduleEnabled) {
          let weekday = 0;
          let minutes = 0;
          try {
            const parts = new Intl.DateTimeFormat('en-US', {
              timeZone: 'Asia/Phnom_Penh',
              weekday: 'short',
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            }).formatToParts(new Date());
            const wdMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
            weekday = wdMap[parts.find((p) => p.type === 'weekday')?.value || ''] ?? 0;
            const hh = parseInt(parts.find((p) => p.type === 'hour')?.value || '0', 10) % 24;
            const mm = parseInt(parts.find((p) => p.type === 'minute')?.value || '0', 10) % 60;
            minutes = hh * 60 + mm;
          } catch {
            const d = new Date(Date.now() + 7 * 3600 * 1000);
            weekday = d.getUTCDay();
            minutes = d.getUTCHours() * 60 + d.getUTCMinutes();
          }
          const closedDays = Array.isArray(s.closedDays) ? s.closedDays.map(Number) : [];
          const openTime = typeof s.openTime === 'string' && /^\d{2}:\d{2}$/.test(s.openTime) ? s.openTime : '07:00';
          const closeTime = typeof s.closeTime === 'string' && /^\d{2}:\d{2}$/.test(s.closeTime) ? s.closeTime : '20:30';
          if (closedDays.includes(weekday)) {
            return jsonResponse({ ok: false, error: 'សូមអភ័យទោស! ថ្ងៃនេះជាថ្ងៃឈប់សម្រាកប្រចាំសប្តាហ៍របស់ហាង។' }, 400);
          }
          const [oH, oM] = openTime.split(':').map((n) => parseInt(n, 10) || 0);
          const [cH, cM] = closeTime.split(':').map((n) => parseInt(n, 10) || 0);
          const openMin = oH * 60 + oM;
          const closeMin = cH * 60 + cM;
          const withinHours =
            openMin === closeMin
              ? true
              : openMin < closeMin
                ? minutes >= openMin && minutes < closeMin
                : minutes >= openMin || minutes < closeMin;
          if (!withinHours) {
            return jsonResponse(
              {
                ok: false,
                error: `សូមអភ័យទោស! ហាងបើកទទួលការកម្ម៉ង់ចាប់ពីម៉ោង ${openTime} ដល់ ${closeTime}។`,
              },
              400
            );
          }
        }
      }

      const rawCust =
        order.customer && typeof order.customer === 'object'
          ? { ...(order.customer as Record<string, unknown>) }
          : {};
      const rawPhoneStr = typeof rawCust.phone === 'string' ? rawCust.phone.trim() : '';
      const normCustPhone = rawPhoneStr ? normalizePhone(rawPhoneStr) : '';

      if (order.type === 'delivery' && !isValidPhone(normCustPhone)) {
        return jsonResponse(
          { ok: false, error: 'សូមបញ្ចូលលេខទូរស័ព្ទឲ្យបានត្រឹមត្រូវសម្រាប់ការដឹកជញ្ជូន (ឧ. 012 345 678)' },
          400
        );
      }
      if (normCustPhone) {
        rawCust.phone = normCustPhone;
        const phoneOwner = db.members.find((m) => m.phone === normCustPhone);
        if (
          phoneOwner &&
          (phoneOwner.phoneVerified || phoneOwner.pinHash || phoneOwner.telegramVerified) &&
          authMemberSession?.member.id !== phoneOwner.id
        ) {
          return jsonResponse(
            {
              ok: false,
              requiresPhoneAuth: true,
              phone: normCustPhone,
              error:
                'លេខទូរស័ព្ទនេះបានចុះឈ្មោះសមាជិករួចហើយ! សូមចូលគណនី (PIN / Telegram / OTP) ជាមុនសិន ដើម្បីការពារការបន្លំលេខទូរស័ព្ទ។',
            },
            403
          );
        }
      }

      if (authMemberSession) {
        rawCust.memberId = authMemberSession.member.id;
        rawCust.memberVerified = true;
        rawCust.phoneVerified = Boolean(
          authMemberSession.member.phoneVerified &&
            normCustPhone &&
            normCustPhone === authMemberSession.member.phone
        );
      } else {
        delete rawCust.memberId;
        rawCust.memberVerified = false;
        rawCust.phoneVerified = false;
      }
      order.customer = rawCust;

      const requestedLoyaltyPts = Math.round(Number(rawOrder.loyaltyPointsUsed || 0));
      if (requestedLoyaltyPts > 0) {
        const s = (db.shopSettings || {}) as Record<string, unknown>;
        const loyaltyEnabled = s.loyaltyEnabled !== false;
        const reqPts = Math.min(100, Math.max(1, Math.round(Number(s.loyaltyRewardPoints) || 10)));
        const rewardUsd = Math.min(50, Math.max(0.25, Number(s.loyaltyRewardAmountUsd) || 2.5));
        if (!loyaltyEnabled || !authMemberSession || (authMemberSession.member.points || 0) < reqPts) {
          return jsonResponse(
            {
              ok: false,
              error: 'ពិន្ទុសមាជិកមិនគ្រប់គ្រាន់ ឬត្រូវការចូលគណនីជាមុនសិនដើម្បីប្តូរពិន្ទុ!',
            },
            400
          );
        }
        const sub = Math.max(0, Number(order.subtotal || 0));
        const promoD = Math.max(0, Number(order.promoDisc || 0));
        const feeN = order.type === 'delivery' ? Math.max(0, Number(order.fee || 0)) : 0;
        const actualLoyaltyDisc = Number(Math.min(rewardUsd, Math.max(0, sub - promoD)).toFixed(2));
        order.loyaltyPointsUsed = reqPts;
        order.loyaltyDisc = actualLoyaltyDisc;
        order.grandTotal = Number(Math.max(0, sub - promoD - actualLoyaltyDisc + feeN).toFixed(2));
      } else {
        delete order.loyaltyPointsUsed;
        delete order.loyaltyDisc;
      }
    } else if (existingOrder && !callerIsAdmin) {
      const prevCust =
        existingOrder.customer && typeof existingOrder.customer === 'object'
          ? (existingOrder.customer as Record<string, unknown>)
          : {};
      const nextCust =
        order.customer && typeof order.customer === 'object'
          ? { ...(order.customer as Record<string, unknown>) }
          : { ...prevCust };
      if (prevCust.memberId !== undefined) nextCust.memberId = prevCust.memberId;
      else delete nextCust.memberId;
      nextCust.memberVerified = Boolean(prevCust.memberVerified);
      nextCust.phoneVerified = Boolean(prevCust.phoneVerified);
      order.customer = nextCust;

      order.grandTotal = existingOrder.grandTotal;
      order.paymentVerified = existingOrder.paymentVerified;
      order.paymentVerifiedBy = existingOrder.paymentVerifiedBy;
      order.paymentPaidAmount = existingOrder.paymentPaidAmount;
      order.paymentCurrency = existingOrder.paymentCurrency;
      order.paymentRef = existingOrder.paymentRef;
      order.paymentBankName = existingOrder.paymentBankName;
      order.paymentSlipHash = existingOrder.paymentSlipHash;
      order.paymentSlipImg = existingOrder.paymentSlipImg;
      order.paymentMd5 = existingOrder.paymentMd5;
      order.unpaidAlertAt = existingOrder.unpaidAlertAt;
      order.unpaidAlertCount = existingOrder.unpaidAlertCount;
    }
    if (existingOrder) {
      if (!order.tgMessageId && existingOrder.tgMessageId) order.tgMessageId = existingOrder.tgMessageId;
      if (!order.tgChatId && existingOrder.tgChatId) order.tgChatId = existingOrder.tgChatId;
      if (!order.paymentSlipImg && existingOrder.paymentSlipImg) order.paymentSlipImg = existingOrder.paymentSlipImg;
    }

    if (typeof order.paymentSlipImg === 'string') {
      order.paymentSlipImg = order.paymentSlipImg.startsWith('data:image/')
        ? order.paymentSlipImg.slice(0, 750_000)
        : undefined;
    }

    if (isNew && order.payment === 'KHQR / ABA' && Number(order.grandTotal || 0) > 0) {
      const proof = await verifyPaymentProofToken(db.sessionSecret, order.paymentProofToken);
      const expectedGrandTotal = Number(order.grandTotal || 0);
      if (!proof || proof.amtUsd + 0.02 < expectedGrandTotal) {
        return jsonResponse(
          {
            ok: false,
            error:
              'ការទូទាត់ KHQR មិនទាន់បានផ្ទៀងផ្ទាត់ ឬចំនួនទឹកប្រាក់មិនត្រឹមត្រូវទេ! សូមទូទាត់ និងផ្ទៀងផ្ទាត់ការបង់ប្រាក់ជាមុនសិន។',
          },
          402
        );
      }
      const refKey = proof.ref && proof.ref !== '-' ? `ref:${proof.ref.toLowerCase()}` : '';
      const md5Key = proof.by === 'bakong_md5' && proof.md5 ? `md5:${proof.md5}` : '';
      const slipKey = proof.slipHash ? `slip:${proof.slipHash}` : '';
      if (
        (md5Key && isPaymentRefUsed(db, md5Key)) ||
        (refKey && isPaymentRefUsed(db, refKey)) ||
        (slipKey && isPaymentRefUsed(db, slipKey))
      ) {
        return jsonResponse(
          { ok: false, error: 'ការទូទាត់ / វិក្កយបត្រ / លេខយោងប្រតិបត្តិការណ៍នេះត្រូវបានប្រើសម្រាប់ការកម្ម៉ង់មុនរួចហើយ!' },
          409
        );
      }
      const paySessBeforeDelete = safeJsonParse<PaymentVerifySession>(await kvGet(env, `pay:${proof.sid}`));
      if (!order.paymentSlipImg && typeof paySessBeforeDelete?.slipImg === 'string' && paySessBeforeDelete.slipImg.startsWith('data:image/')) {
        order.paymentSlipImg = paySessBeforeDelete.slipImg.slice(0, 750_000);
      }
      markPaymentRefUsed(db, [md5Key, refKey, slipKey]);
      await kvDelete(env, `pay:${proof.sid}`);

      order.paymentVerified = true;
      order.paymentVerifiedBy = proof.by;
      order.paymentPaidAmount = proof.amtCur;
      order.paymentCurrency = proof.cur;
      order.paymentRef = proof.ref;
      if (proof.bankName) order.paymentBankName = proof.bankName;
      if (proof.slipHash) order.paymentSlipHash = proof.slipHash;
      order.paymentMd5 = proof.md5;
    }
    delete order.paymentProofToken;

    if (isNew) {
      db.orders.unshift(order);
      const cust = (order.customer || {}) as Record<string, unknown>;
      const items = Array.isArray(order.items) ? (order.items as Array<Record<string, unknown>>) : [];
      const earnedPoints = items.reduce((sum, it) => sum + Math.max(1, Number(it.qty) || 1), 0);
      const usedLoyaltyPts = Math.round(Number(order.loyaltyPointsUsed || 0));
      if (usedLoyaltyPts > 0 && authMemberSession) {
        authMemberSession.member.points = Math.max(0, (authMemberSession.member.points || 0) - usedLoyaltyPts);
      }
      if (earnedPoints > 0) {
        let matched: MemberRecord | undefined = authMemberSession?.member;
        if (!matched && order.payment === 'KHQR / ABA' && order.paymentVerified) {
          const phoneNorm = typeof cust.phone === 'string' && cust.phone.trim() ? normalizePhone(cust.phone) : '';
          if (phoneNorm) matched = db.members.find((m) => m.phone && normalizePhone(m.phone) === phoneNorm);
        }
        if (matched) {
          matched.points = (matched.points || 0) + earnedPoints;
        }
      }

      if (items.length > 0 && Array.isArray(db.menuItems)) {
        const qtyByName = new Map<string, number>();
        for (const it of items) {
          const key = String(it.name || '').trim().toLowerCase();
          if (!key) continue;
          qtyByName.set(key, (qtyByName.get(key) || 0) + Math.max(1, Number(it.qty) || 1));
        }
        for (const m of db.menuItems as Array<Record<string, unknown>>) {
          if (typeof m.stockQty === 'number' && Number.isFinite(m.stockQty)) {
            const keyKm = String(m.name || '').trim().toLowerCase();
            const keyEn = String(m.nameEn || '').trim().toLowerCase();
            const orderedQty = (keyKm ? qtyByName.get(keyKm) || 0 : 0) + (keyEn && keyEn !== keyKm ? qtyByName.get(keyEn) || 0 : 0);
            if (orderedQty) {
              m.stockQty = Math.max(0, Math.round(m.stockQty) - orderedQty);
            }
          }
        }
      }
    } else {
      if (
        existingOrder &&
        existingOrder.status !== order.status &&
        !order.confirmedAt &&
        order.status !== 'Pending'
      ) {
        order.confirmedAt = Date.now();
        if (!order.confirmedBy) order.confirmedBy = 'website';
      }
      db.orders[idx] = order;
    }

    const botToken = getEffectiveBotToken(env, db);
    const chatId = getEffectiveChatId(env, db);

    if (isNew && botToken && chatId) {
      const msg = buildOrderTelegramMessageText(db, order);
      const markup = getOrderTelegramKeyboard(
        String(order.id),
        order.status,
        Boolean(order.paymentVerified)
      );
      const sent = await sendTelegramBotMessage(botToken, chatId, msg, markup);
      if (sent.ok && sent.messageId) {
        order.tgMessageId = sent.messageId;
        order.tgChatId = chatId;
      }
      if (typeof order.paymentSlipImg === 'string' && order.paymentSlipImg.startsWith('data:image/')) {
        const custObj = (order.customer || {}) as Record<string, unknown>;
        const slipCaption = [
          `🖼️ <b>រូបវិក្កយបត្រវេរប្រាក់ (Bank Slip)</b>`,
          `🧾 លេខកម្ម៉ង់៖ <code>${escapeTgHtml(order.id)}</code>`,
          `👤 ${escapeTgHtml(custObj.name || '-')} · 💰 <b>$${Number(order.grandTotal || 0).toFixed(2)}</b>`,
          order.paymentRef ? `🔖 Ref: <code>${escapeTgHtml(order.paymentRef)}</code>` : '',
        ]
          .filter(Boolean)
          .join('\n');
        await sendTelegramBotPhoto(botToken, chatId, order.paymentSlipImg, slipCaption);
      }
    } else if (!isNew && existingOrder && existingOrder.status !== order.status && botToken && order.tgMessageId) {
      const footer =
        order.status === 'Brewing'
          ? '✅ <b>ស្ថានភាព៖ បានបញ្ជាក់ &amp; កំពុងរៀបចំ (Website Admin)</b>'
          : order.status === 'Ready'
            ? '🚀 <b>ស្ថានភាព៖ រួចរាល់ / កំពុងដឹកជញ្ជូន (Website Admin)</b>'
            : order.status === 'Completed'
              ? '✔️ <b>ស្ថានភាព៖ បានបញ្ចប់រួចរាល់ (Website Admin)</b>'
              : undefined;
      await editTelegramOrderMessage(env, botToken, db, order, footer);
    }

    if (
      !isNew &&
      existingOrder &&
      callerIsAdmin &&
      botToken &&
      !existingOrder.paymentVerified &&
      order.paymentVerified &&
      order.tgMessageId
    ) {
      await editTelegramOrderMessage(
        env,
        botToken,
        db,
        order,
        '💵 <b>ស្ថានភាព៖ ទទួលប្រាក់រួចរាល់ (Website Admin)</b>'
      );
    }

    if (
      !isNew &&
      existingOrder &&
      callerIsAdmin &&
      botToken &&
      Number(order.unpaidAlertAt || 0) > Number(existingOrder.unpaidAlertAt || 0)
    ) {
      const cust = (order.customer || {}) as Record<string, unknown>;
      const locTxt =
        order.type === 'dinein'
          ? `🪑 តុលេខ ${escapeTgHtml(cust.tableNum || 1)}`
          : `🛵 ដឹកជញ្ជូន (${escapeTgHtml(cust.addressName || '-')})`;
      const shopTargetChat = String(chatId || order.tgChatId || '').trim();
      const shopBrand = getShopBrandTitle(db);
      const alertText = [
        `🚨 <b>ដាស់តឿនភ្ញៀវភ្លេចទូទាត់ប្រាក់! · ${escapeTgHtml(shopBrand)}</b>`,
        `🧾 កម្ម៉ង់៖ <code>${escapeTgHtml(order.id)}</code>`,
        locTxt,
        `👤 អតិថិជន៖ ${escapeTgHtml(cust.name || '-')} (${escapeTgHtml(cust.phone || '-')})`,
        `💰 ទឹកប្រាក់មិនទាន់បង់៖ <b>$${Number(order.grandTotal || 0).toFixed(2)}</b>`,
        `🔊 <i>បានបន្លឺសំលេងហៅនៅហាង &amp; បញ្ជូនសារដាស់តឿនទៅភ្ញៀវរួចរាល់!</i>`,
      ].join('\n');
      if (shopTargetChat) {
        await sendTelegramBotMessage(botToken, shopTargetChat, alertText);
      }
      const normPhone = typeof cust.phone === 'string' && cust.phone.trim() ? normalizePhone(cust.phone) : '';
      const linkedMember = db.members.find(
        (m) =>
          (cust.memberId !== undefined && String(m.id) === String(cust.memberId)) ||
          (normPhone && m.phone && normalizePhone(m.phone) === normPhone)
      );
      if (linkedMember?.telegramId) {
        const custAlert = [
          `🙏 <b>សូមអភ័យទោស ${escapeTgHtml(cust.name || linkedMember.name || 'អតិថិជន')}!</b>`,
          `ការកម្ម៉ង់លេខ <code>${escapeTgHtml(order.id)}</code> (${locTxt}) នៅ <b>${escapeTgHtml(shopBrand)}</b> មិនទាន់បានទូទាត់ប្រាក់ <b>$${Number(order.grandTotal || 0).toFixed(2)}</b> នៅឡើយទេ។`,
          `💳 សូមមេត្តាអញ្ជើញទូទាត់ប្រាក់នៅតុគិតលុយ ឬតាម KHQR ហាង។ សូមអរគុណ!`,
        ].join('\n\n');
        await sendTelegramBotMessage(botToken, String(linkedMember.telegramId), custAlert);
      }
    }

    await saveDb(env, db);
    return jsonResponse({ ok: true, order });
  }

  if (path.startsWith('/api/orders/') && path.endsWith('/send-telegram') && method === 'POST') {
    if (!(await requireAdmin(req, env, db))) {
      return jsonResponse({ ok: false, error: 'ទាមទារការអនុញ្ញាតពីម្ចាស់ហាង' }, 401);
    }
    const orderId = decodeURIComponent(
      path.slice('/api/orders/'.length, path.length - '/send-telegram'.length)
    ).trim();
    const idx = db.orders.findIndex((o) => o.id === orderId);
    if (idx === -1) {
      return jsonResponse({ ok: false, error: 'រកមិនឃើញការកម្ម៉ង់នេះទេ' }, 404);
    }
    const order = { ...db.orders[idx] };
    const botToken = getEffectiveBotToken(env, db);
    const chatId = getEffectiveChatId(env, db);
    if (!botToken || !chatId) {
      return jsonResponse(
        {
          ok: false,
          error: 'មិនទាន់បានកំណត់ Telegram Bot Token និង Group Chat ID ក្នុងការកំណត់ហាងទេ!',
        },
        400
      );
    }
    const msg = buildOrderTelegramMessageText(db, order);
    const markup = getOrderTelegramKeyboard(
      String(order.id),
      order.status,
      Boolean(order.paymentVerified)
    );
    const sent = await sendTelegramBotMessage(botToken, chatId, msg, markup);
    if (!sent.ok) {
      return jsonResponse(
        { ok: false, error: 'មិនអាចផ្ញើវិក្កយបត្រទៅ Telegram បានទេ! សូមពិនិត្យ Bot Token & Chat ID' },
        502
      );
    }
    if (sent.messageId) {
      order.tgMessageId = sent.messageId;
      order.tgChatId = chatId;
      db.orders[idx] = order;
      await saveDb(env, db);
    }
    let sentSlip = false;
    if (typeof order.paymentSlipImg === 'string' && order.paymentSlipImg.startsWith('data:image/')) {
      const custObj = (order.customer || {}) as Record<string, unknown>;
      const slipCaption = [
        `🖼️ <b>រូបវិក្កយបត្រវេរប្រាក់ (Bank Slip)</b>`,
        `🧾 លេខកម្ម៉ង់៖ <code>${escapeTgHtml(order.id)}</code>`,
        `👤 ${escapeTgHtml(custObj.name || '-')} · 💰 <b>$${Number(order.grandTotal || 0).toFixed(2)}</b>`,
        order.paymentRef ? `🔖 Ref: <code>${escapeTgHtml(order.paymentRef)}</code>` : '',
      ]
        .filter(Boolean)
        .join('\n');
      const photoSent = await sendTelegramBotPhoto(botToken, chatId, order.paymentSlipImg, slipCaption);
      sentSlip = photoSent.ok;
    }
    return jsonResponse({ ok: true, order, sentSlip });
  }

  if (path.startsWith('/api/orders/') && path.endsWith('/feedback') && method === 'POST') {
    const orderId = decodeURIComponent(
      path.slice('/api/orders/'.length, path.length - '/feedback'.length)
    ).trim();
    const idx = db.orders.findIndex((o) => o.id === orderId);
    if (idx === -1) {
      return jsonResponse({ ok: false, error: 'រកមិនឃើញការកម្ម៉ង់នេះទេ' }, 404);
    }
    const existing = db.orders[idx];
    if (existing.status !== 'Completed' && existing.paymentVerified !== true) {
      return jsonResponse({ ok: false, error: 'អាចវាយតម្លៃបានតែការកម្ម៉ង់ដែលបានបញ្ចប់ ឬទូទាត់ប្រាក់រួចប៉ុណ្ណោះ' }, 400);
    }

    const body = await readJsonBody(req);
    const rating = Math.round(Number(body.rating));
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      return jsonResponse({ ok: false, error: 'សូមជ្រើសរើសផ្កាយពី ១ ដល់ ៥' }, 400);
    }
    const comment = sanitizeText(body.comment, 500);
    const cust = (existing.customer || {}) as Record<string, unknown>;
    const customerName = sanitizeText(body.customerName || cust.name, 60) || undefined;

    const updated = {
      ...existing,
      feedback: {
        rating,
        comment,
        submittedAt: Date.now(),
        customerName,
      },
    };
    db.orders[idx] = updated;
    await saveDb(env, db);

    const botToken = getEffectiveBotToken(env, db);
    const chatId = getEffectiveChatId(env, db);
    if (botToken && chatId) {
      const stars = '⭐'.repeat(rating);
      const tgText = [
        `<b>${escapeTgHtml(getShopBrandTitle(db))} · ការវាយតម្លៃថ្មី</b>`,
        `🧾 វិក្កយបត្រ៖ <code>${escapeTgHtml(orderId)}</code>`,
        `👤 អតិថិជន៖ ${escapeTgHtml(customerName || 'ភ្ញៀវហាង')}`,
        `${stars} (<b>${rating}/5</b>)`,
        comment ? `💬 "${escapeTgHtml(comment)}"` : '',
      ]
        .filter(Boolean)
        .join('\n');
      await sendTelegramBotMessage(botToken, chatId, tgText).catch(() => {});
    }

    return jsonResponse({ ok: true, order: updated });
  }

  if (path === '/api/reviews' && method === 'GET') {
    const list = Array.isArray(db.reviews) ? [...db.reviews] : [];
    list.sort((a, b) => Number(b.submittedAt || 0) - Number(a.submittedAt || 0));
    return jsonResponse({ ok: true, reviews: list });
  }

  if (path === '/api/reviews' && method === 'POST') {
    const ip = getClientIp(req);
    const rl = await checkRateLimit(env, `shop_review_${ip}`, 10, 600);
    if (!rl.allowed) {
      return jsonResponse({ ok: false, error: 'សូមរង់ចាំបន្តិចមុននឹងផ្ញើការវាយតម្លៃម្តងទៀត' }, 429);
    }
    const body = await readJsonBody(req);
    const rating = Math.round(Number(body.rating));
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      return jsonResponse({ ok: false, error: 'សូមជ្រើសរើសផ្កាយពី ១ ដល់ ៥' }, 400);
    }
    const comment = sanitizeText(body.comment, 500);
    const authMember = await getAuthenticatedMember(req, env, db);
    const customerName =
      sanitizeText(body.customerName, 60) ||
      (authMember?.member?.name ? sanitizeText(authMember.member.name, 60) : '') ||
      'ភ្ញៀវហាង';
    const tags = Array.isArray(body.tags)
      ? body.tags
          .map((t: unknown) => sanitizeText(t, 40))
          .filter(Boolean)
          .slice(0, 6)
      : [];
    const orderId = sanitizeText(body.orderId, 40) || undefined;

    const review: ShopReviewRecord = {
      id: `REV-${Date.now()}-${randomHex(3).toUpperCase()}`,
      rating,
      comment,
      customerName,
      ...(orderId ? { orderId } : {}),
      ...(tags.length ? { tags } : {}),
      submittedAt: Date.now(),
    };

    if (!Array.isArray(db.reviews)) db.reviews = [];
    db.reviews.unshift(review);
    if (db.reviews.length > 200) db.reviews = db.reviews.slice(0, 200);
    await saveDb(env, db);

    const botToken = getEffectiveBotToken(env, db);
    const chatId = getEffectiveChatId(env, db);
    if (botToken && chatId) {
      const stars = '⭐'.repeat(rating);
      const tgText = [
        `<b>${escapeTgHtml(getShopBrandTitle(db))} · ការវាយតម្លៃហាងថ្មី</b>`,
        `👤 អតិថិជន៖ ${escapeTgHtml(customerName)}`,
        `${stars} (<b>${rating}/5</b>)`,
        tags.length ? `🏷️ ${escapeTgHtml(tags.join(' · '))}` : '',
        comment ? `💬 "${escapeTgHtml(comment)}"` : '',
      ]
        .filter(Boolean)
        .join('\n');
      await sendTelegramBotMessage(botToken, chatId, tgText).catch(() => {});
    }

    return jsonResponse({ ok: true, review });
  }

  if (path.startsWith('/api/reviews/') && method === 'DELETE') {
    if (!(await requireAdmin(req, env, db))) {
      return jsonResponse({ ok: false, error: 'ទាមទារការអនុញ្ញាតពីម្ចាស់ហាង' }, 401);
    }
    const revId = decodeURIComponent(path.slice('/api/reviews/'.length)).trim();
    if (!Array.isArray(db.reviews)) db.reviews = [];
    db.reviews = db.reviews.filter((r) => r.id !== revId);
    await saveDb(env, db);
    return jsonResponse({ ok: true });
  }

  if (path.startsWith('/api/admin/members/') && path.endsWith('/points') && method === 'POST') {
    if (!(await requireAdmin(req, env, db))) {
      return jsonResponse({ ok: false, error: 'ទាមទារការអនុញ្ញាតពីម្ចាស់ហាង' }, 401);
    }
    const idParam = decodeURIComponent(
      path.slice('/api/admin/members/'.length, path.length - '/points'.length)
    ).trim();
    const member = db.members.find((m) => String(m.id) === idParam);
    if (!member) {
      return jsonResponse({ ok: false, error: 'រកមិនឃើញគណនីសមាជិកទេ' }, 404);
    }
    const body = await readJsonBody(req);
    const delta = Math.round(Number(body.delta || 0));
    if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 500) {
      return jsonResponse({ ok: false, error: 'ចំនួនពិន្ទុមិនត្រឹមត្រូវ' }, 400);
    }
    member.points = Math.max(0, (member.points || 0) + delta);
    await saveDb(env, db);
    return jsonResponse({ ok: true, member: toPublicMember(member) });
  }

  if (path === '/api/admin/finance' && method === 'GET') {
    if (!(await requireAdmin(req, env, db))) {
      return jsonResponse({ ok: false, error: 'ទាមទារការអនុញ្ញាតពីម្ចាស់ហាង' }, 401);
    }
    const list = [...(Array.isArray(db.financeEntries) ? db.financeEntries : [])].sort(
      (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || Number(b.createdAt || 0) - Number(a.createdAt || 0)
    );
    return jsonResponse({ ok: true, entries: list });
  }

  if (path === '/api/admin/finance' && method === 'POST') {
    if (!(await requireAdmin(req, env, db))) {
      return jsonResponse({ ok: false, error: 'ទាមទារការអនុញ្ញាតពីម្ចាស់ហាង' }, 401);
    }
    const raw = await readJsonBody(req);
    const type = raw.type === 'income' ? 'income' : 'expense';
    const title = String(raw.title || '').trim().slice(0, 140);
    const category = String(raw.category || '').trim().slice(0, 80);
    const amount = Math.round(Number(raw.amount || 0) * 100) / 100;
    const dateRaw = String(raw.date || '').trim();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : new Date().toISOString().slice(0, 10);
    const paymentMethodRaw = String(raw.paymentMethod || 'Cash').trim();
    const paymentMethod: FinanceEntryRecord['paymentMethod'] =
      paymentMethodRaw === 'KHQR / ABA' || paymentMethodRaw === 'Bank Transfer' ? paymentMethodRaw : 'Cash';
    const currencyInput = raw.currencyInput === 'KHR' ? 'KHR' : 'USD';
    const amountKhr =
      currencyInput === 'KHR' && Number.isFinite(Number(raw.amountKhr)) && Number(raw.amountKhr) > 0
        ? Math.round(Number(raw.amountKhr))
        : undefined;
    const note = String(raw.note || '').trim().slice(0, 300) || undefined;

    if (!title || !category || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
      return jsonResponse({ ok: false, error: 'សូមបញ្ចូលប្រភេទ បរិយាយ និងទឹកប្រាក់ត្រឹមត្រូវ (> $0)' }, 400);
    }

    if (!Array.isArray(db.financeEntries)) db.financeEntries = [];
    const rawId = typeof raw.id === 'string' ? raw.id.trim().slice(0, 80) : '';
    const existingIdx = rawId ? db.financeEntries.findIndex((e) => e.id === rawId) : -1;
    const now = Date.now();

    const entry: FinanceEntryRecord = {
      id: rawId || `FIN-${now.toString(36).toUpperCase()}-${randomHex(2).toUpperCase()}`,
      type,
      category,
      title,
      amount,
      currencyInput,
      ...(amountKhr ? { amountKhr } : {}),
      paymentMethod,
      date,
      ...(note ? { note } : {}),
      createdAt: existingIdx >= 0 ? db.financeEntries[existingIdx].createdAt || now : now,
      updatedAt: existingIdx >= 0 ? now : undefined,
    };

    if (existingIdx >= 0) {
      db.financeEntries[existingIdx] = entry;
    } else {
      db.financeEntries.unshift(entry);
    }
    await saveDb(env, db);
    const sorted = [...db.financeEntries].sort(
      (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || Number(b.createdAt || 0) - Number(a.createdAt || 0)
    );
    return jsonResponse({ ok: true, entry, entries: sorted });
  }

  if (path.startsWith('/api/admin/finance/') && method === 'DELETE') {
    if (!(await requireAdmin(req, env, db))) {
      return jsonResponse({ ok: false, error: 'ទាមទារការអនុញ្ញាតពីម្ចាស់ហាង' }, 401);
    }
    const targetId = decodeURIComponent(path.slice('/api/admin/finance/'.length)).trim();
    if (!Array.isArray(db.financeEntries)) db.financeEntries = [];
    db.financeEntries = db.financeEntries.filter((e) => e.id !== targetId);
    await saveDb(env, db);
    const sorted = [...db.financeEntries].sort(
      (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || Number(b.createdAt || 0) - Number(a.createdAt || 0)
    );
    return jsonResponse({ ok: true, entries: sorted });
  }

  if (path === '/api/admin/ai/order-tts' && method === 'POST') {
    if (!(await requireAdmin(req, env, db))) {
      return jsonResponse({ ok: false, error: 'ទាមទារការអនុញ្ញាតពីម្ចាស់ហាង' }, 401);
    }
    const apiKey = getEffectiveGeminiKey(env);
    if (!apiKey) {
      return jsonResponse({ ok: false, error: 'GEMINI_API_KEY not configured on server' }, 503);
    }
    const raw = await readJsonBody(req);
    const text = String(raw.text || '').trim().slice(0, 320);
    if (!text) {
      return jsonResponse({ ok: false, error: 'Missing announcement text' }, 400);
    }

    const allowedVoices = new Set(['Kore', 'Charon', 'Puck', 'Fenrir', 'Zephyr']);
    const requestedVoice = String(raw.voiceName || 'Kore').trim();
    const voiceName = allowedVoices.has(requestedVoice) ? requestedVoice : 'Kore';
    const clarityMode = raw.clarityMode === 'normal' ? 'normal' : 'clear';
    const speechStyle =
      clarityMode === 'normal'
        ? 'Clear, warm, natural-paced cafe counter announcement with crisp articulation and clean pauses between the table number and each drink item.'
        : 'Speak slowly, very clearly, loudly, and articulately like a polite Cambodian cafe counter announcer reading an order aloud over background cafe noise, pausing distinctly between the table number and every drink name.';

    try {
      const res = await fetchWithTimeout(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-lite-tts:generateContent',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
            'User-Agent': 'aistudio-build',
          },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text,
                    speechMetadata: {
                      style: speechStyle,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
            },
          }),
        },
        12000
      );
      if (!res.ok) {
        return jsonResponse({ ok: false, error: 'Failed to synthesize voice announcement' }, 502);
      }
      const data = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> };
        }>;
      };
      const parts = data.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        if (part.inlineData?.data) {
          const mime = part.inlineData.mimeType || 'audio/wav';
          return jsonResponse({
            ok: true,
            audioDataUri: `data:${mime};base64,${part.inlineData.data}`,
          });
        }
      }
      return jsonResponse({ ok: false, error: 'TTS response returned no audio' }, 502);
    } catch {
      return jsonResponse({ ok: false, error: 'Failed to synthesize voice announcement' }, 502);
    }
  }

  const formatCambodiaDate = (ms: number): string => {
    const safeMs = Number.isFinite(ms) && ms > 0 ? ms : Date.now();
    return new Date(safeMs + 7 * 3600_000).toISOString().slice(0, 10);
  };

  const archiveOrderToFinanceWorker = (
    orderRaw: Record<string, unknown>,
    localDateOverride?: string
  ): FinanceEntryRecord | null => {
    const orderId = String(orderRaw.id || '').trim();
    const grandTotal = Math.round(Number(orderRaw.grandTotal || 0) * 100) / 100;
    if (!orderId || !Number.isFinite(grandTotal) || grandTotal <= 0) return null;

    if (!Array.isArray(db.financeEntries)) db.financeEntries = [];
    const cust = (orderRaw.customer || {}) as Record<string, unknown>;
    const custName = String(cust.name || 'អតិថិជន').trim();
    const itemsArr = Array.isArray(orderRaw.items) ? (orderRaw.items as Array<Record<string, unknown>>) : [];
    const itemsShort = itemsArr
      .slice(0, 3)
      .map((it) => `${Math.max(1, Number(it.qty) || 1)}x ${String(it.name || '').trim()}`)
      .join(', ');
    const extraCount = Math.max(0, itemsArr.length - 3);
    const title = `${orderId} · ${custName}${itemsShort ? ` (${itemsShort}${extraCount > 0 ? ` +${extraCount}` : ''})` : ''}`.slice(0, 140);
    const paymentRaw = String(orderRaw.payment || '');
    const paymentMethod: FinanceEntryRecord['paymentMethod'] =
      paymentRaw === 'KHQR / ABA' ? 'KHQR / ABA' : 'Cash';
    const createdAtNum = Number(orderRaw.createdAt || Date.now());
    const dateStr =
      localDateOverride && /^\d{4}-\d{2}-\d{2}$/.test(localDateOverride)
        ? localDateOverride
        : formatCambodiaDate(createdAtNum);
    const paidFlag = Boolean(orderRaw.paymentVerified);
    const typeText =
      orderRaw.type === 'dinein' ? `តុ ${String(cust.tableNum || '1')}` : 'ដឹកជញ្ជូន';
    const entryId = `FIN-ORD-${orderId}`;
    const entry: FinanceEntryRecord = {
      id: entryId,
      type: 'income',
      category: 'ការលក់ (Orders)',
      title,
      amount: grandTotal,
      currencyInput: 'USD',
      paymentMethod,
      date: dateStr,
      note: `${paidFlag ? 'ទូទាត់រួច' : 'រក្សាទុកពីការកម្ម៉ង់'} · ${typeText}`.slice(0, 300),
      entryKind: 'archived_order',
      sourceOrderId: orderId,
      orderPaid: paidFlag,
      createdAt: createdAtNum,
    };

    const existingIdx = db.financeEntries.findIndex(
      (e) => e.id === entryId || (e.entryKind === 'archived_order' && e.sourceOrderId === orderId)
    );
    if (existingIdx >= 0) {
      db.financeEntries[existingIdx] = entry;
    } else {
      db.financeEntries.unshift(entry);
    }
    return entry;
  };

  if (path.startsWith('/api/orders/') && method === 'DELETE') {
    if (!(await requireAdmin(req, env, db))) {
      return jsonResponse({ ok: false, error: 'ទាមទារការអនុញ្ញាតពីម្ចាស់ហាង' }, 401);
    }
    const orderId = decodeURIComponent(path.slice('/api/orders/'.length));
    const keepIncome = String(url.searchParams.get('keepIncome') ?? '1') !== '0';
    const dateOverride = String(url.searchParams.get('date') || '').trim();
    const existing = db.orders.find((o) => String(o.id || '') === orderId);
    let archivedEntry: FinanceEntryRecord | null = null;
    if (keepIncome && existing) {
      archivedEntry = archiveOrderToFinanceWorker(existing, dateOverride);
    }
    db.orders = db.orders.filter((o) => String(o.id || '') !== orderId);
    await saveDb(env, db);
    const sorted = [...(Array.isArray(db.financeEntries) ? db.financeEntries : [])].sort(
      (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || Number(b.createdAt || 0) - Number(a.createdAt || 0)
    );
    return jsonResponse({ ok: true, archivedEntry, entries: sorted });
  }

  if (path === '/api/admin/orders/clear-completed' && method === 'POST') {
    if (!(await requireAdmin(req, env, db))) {
      return jsonResponse({ ok: false, error: 'ទាមទារការអនុញ្ញាតពីម្ចាស់ហាង' }, 401);
    }
    const raw = await readJsonBody(req);
    const keepIncome = raw.keepIncome !== false;
    const dateOverride = typeof raw.localDate === 'string' ? raw.localDate.trim() : '';
    let clearedCount = 0;
    let archivedCount = 0;
    let archivedAmount = 0;

    const remaining: Record<string, unknown>[] = [];
    for (const order of db.orders) {
      if (String(order.status || '') === 'Completed') {
        clearedCount += 1;
        if (keepIncome) {
          const archived = archiveOrderToFinanceWorker(order, dateOverride);
          if (archived) {
            archivedCount += 1;
            archivedAmount += archived.amount;
          }
        }
      } else {
        remaining.push(order);
      }
    }
    db.orders = remaining;
    await saveDb(env, db);
    const sorted = [...(Array.isArray(db.financeEntries) ? db.financeEntries : [])].sort(
      (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || Number(b.createdAt || 0) - Number(a.createdAt || 0)
    );
    return jsonResponse({
      ok: true,
      clearedCount,
      archivedCount,
      archivedAmount: Math.round(archivedAmount * 100) / 100,
      entries: sorted,
    });
  }

  if (path === '/api/resolve-map-link' && method === 'GET') {
    const rawUrl = (url.searchParams.get('url') || '').trim();
    if (!rawUrl || rawUrl.length > 1000) {
      return jsonResponse({ ok: false, error: 'តំណរ Google Maps មិនត្រឹមត្រូវ' }, 400);
    }
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return jsonResponse({ ok: false, error: 'តំណរ Google Maps មិនត្រឹមត្រូវ' }, 400);
    }
    const allowedHosts = new Set([
      'maps.app.goo.gl',
      'goo.gl',
      'g.co',
      'maps.google.com',
      'google.com',
      'www.google.com',
    ]);
    if (
      (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
      !allowedHosts.has(parsed.hostname.toLowerCase())
    ) {
      return jsonResponse({ ok: false, error: 'គាំទ្រតែតំណរ Google Maps ប៉ុណ្ណោះ' }, 400);
    }

    const extractFromString = (txt: string): { lat: number; lng: number } | null => {
      let decoded = txt;
      try {
        decoded = decodeURIComponent(txt);
      } catch {
        // ignore
      }
      const patterns = [
        /!3d(-?\d{1,2}\.\d{3,})!4d(-?\d{1,3}\.\d{3,})/,
        /@(-?\d{1,2}\.\d{3,}),\s*(-?\d{1,3}\.\d{3,})/,
        /[?&](?:q|ll|destination|center|sll)=(-?\d{1,2}\.\d{3,}),\s*(-?\d{1,3}\.\d{3,})/,
        /https?:\/\/(?:www\.)?google\.[^"'\s]+\/@(-?\d{1,2}\.\d{3,}),(-?\d{1,3}\.\d{3,})/,
      ];
      for (const re of patterns) {
        const m = decoded.match(re) || txt.match(re);
        if (m) {
          const lat = parseFloat(m[1]);
          const lng = parseFloat(m[2]);
          if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
            return { lat, lng };
          }
        }
      }
      return null;
    };

    const direct = extractFromString(rawUrl);
    if (direct) {
      return jsonResponse({ ok: true, ...direct, resolvedUrl: rawUrl });
    }

    try {
      const resp = await fetchWithTimeout(
        parsed.toString(),
        {
          redirect: 'follow',
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; SuanCoffeeBot/1.0)',
          },
        },
        7000
      );
      const finalUrl = resp.url || rawUrl;
      const fromFinalUrl = extractFromString(finalUrl);
      if (fromFinalUrl) {
        return jsonResponse({ ok: true, ...fromFinalUrl, resolvedUrl: finalUrl });
      }
      const html = (await resp.text()).slice(0, 60000);
      const fromHtml = extractFromString(html);
      if (fromHtml) {
        return jsonResponse({ ok: true, ...fromHtml, resolvedUrl: finalUrl });
      }
      return jsonResponse({ ok: false, error: 'រកមិនឃើញកូអរដោនេក្នុង Link នេះទេ' }, 404);
    } catch {
      return jsonResponse({ ok: false, error: 'មិនអាចបើក Link Google Maps បានទេ' }, 502);
    }
  }

  return jsonResponse({ ok: false, error: 'API endpoint not found' }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApiRequest(request, env);
      } catch {
        return jsonResponse({ ok: false, error: 'ប្រព័ន្ធមានបញ្ហាបណ្តោះអាសន្ន សូមព្យាយាមម្តងទៀត' }, 500);
      }
    }
    const assetRes = await env.ASSETS.fetch(request);
    const contentType = assetRes.headers.get('content-type') || '';
    if (request.method === 'GET' && contentType.includes('text/html')) {
      try {
        const [rawHtml, db] = await Promise.all([assetRes.text(), loadDb(env)]);
        const transformed = injectShopMetaHtml(rawHtml, db, request.url);
        const headers = new Headers(assetRes.headers);
        headers.set('Content-Type', 'text/html; charset=utf-8');
        headers.set('Cache-Control', 'no-store, no-cache, must-revalidate');
        headers.set('Pragma', 'no-cache');
        headers.delete('Content-Length');
        return new Response(transformed, { status: assetRes.status, headers });
      } catch {
        return assetRes;
      }
    }
    return assetRes;
  },
};
