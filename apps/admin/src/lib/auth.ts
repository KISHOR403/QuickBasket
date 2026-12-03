export type AdminRole = 'super_admin' | 'store_manager' | 'inventory_lead';

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  storeId: string;
  storeName: string;
  avatar: string;
}

export interface SessionPayload {
  user: AdminUser;
  exp: number;
}

export const ADMIN_COOKIE_NAME = 'qb_admin_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const globalForSecret = globalThis as unknown as { __qbAdminDevSecret?: string };

function getSigningSecret(): string | null {
  const envSecret = process.env.ADMIN_AUTH_SECRET;
  if (envSecret && envSecret.length >= 32) {
    return envSecret;
  }
  if (process.env.NODE_ENV === 'production') {
    return null;
  }
  if (!globalForSecret.__qbAdminDevSecret) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    globalForSecret.__qbAdminDevSecret = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return globalForSecret.__qbAdminDevSecret;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(input: string): Uint8Array | null {
  try {
    const base64 = input.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

/**
 * Creates an HMAC-SHA256 signed, expiring session token.
 * Throws if ADMIN_AUTH_SECRET is missing or too short in production.
 */
export async function createSessionToken(
  user: AdminUser,
  ttlSeconds: number = SESSION_TTL_SECONDS
): Promise<string> {
  const secret = getSigningSecret();
  if (!secret) {
    throw new Error('ADMIN_AUTH_SECRET (minimum 32 characters) must be configured in production.');
  }

  const payload: SessionPayload = {
    user,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };

  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
  const payloadB64 = toBase64Url(payloadBytes);

  const key = await importHmacKey(secret);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64));
  const sigB64 = toBase64Url(new Uint8Array(signature));

  return `${payloadB64}.${sigB64}`;
}

/**
 * Verifies an HMAC-SHA256 signed session token and checks expiration.
 * Works in both Node.js Route Handlers and Next.js Edge Middleware.
 */
export async function verifySessionToken(token: string): Promise<AdminUser | null> {
  if (!token || !token.includes('.')) {
    return null;
  }
  const secret = getSigningSecret();
  if (!secret) {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [payloadB64, sigB64] = parts;
  const sigBytes = fromBase64Url(sigB64);
  const payloadBytes = fromBase64Url(payloadB64);
  if (!sigBytes || !payloadBytes) {
    return null;
  }

  try {
    const key = await importHmacKey(secret);
    const isValid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes.buffer as ArrayBuffer,
      new TextEncoder().encode(payloadB64)
    );
    if (!isValid) {
      return null;
    }

    const decoded = new TextDecoder().decode(payloadBytes);
    const parsed = JSON.parse(decoded) as SessionPayload;
    if (!parsed || typeof parsed.exp !== 'number' || !parsed.user?.id || !parsed.user?.role) {
      return null;
    }

    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    return parsed.user;
  } catch {
    return null;
  }
}

export function hasRole(user: AdminUser | null | undefined, allowedRoles: AdminRole[]): boolean {
  if (!user) return false;
  return allowedRoles.includes(user.role);
}
