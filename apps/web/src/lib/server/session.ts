import { createHmac, randomInt, randomBytes, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';

export const CUSTOMER_COOKIE_NAME = 'qb_customer_session';
export const OTP_CHALLENGE_COOKIE = 'qb_otp_challenge';
export const CUSTOMER_SESSION_TTL = 60 * 60 * 24 * 14; // 14 days

export interface CustomerSession {
  userId: string;
  phone: string;
  role: 'customer';
  exp: number;
}

interface OtpChallengePayload {
  phone: string;
  otpHash: string;
  exp: number;
}

const globalForCustomerSecret = globalThis as unknown as { __qbCustomerDevSecret?: string };

function getCustomerSecret(): string | null {
  const envSecret = process.env.CUSTOMER_AUTH_SECRET || process.env.ADMIN_AUTH_SECRET;
  if (envSecret && envSecret.length >= 32) {
    return envSecret;
  }
  if (process.env.NODE_ENV === 'production') {
    return null;
  }
  if (!globalForCustomerSecret.__qbCustomerDevSecret) {
    globalForCustomerSecret.__qbCustomerDevSecret = randomBytes(32).toString('hex');
  }
  return globalForCustomerSecret.__qbCustomerDevSecret;
}

function signPayload(payloadB64: string, secret: string): string {
  return createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

function encodeSigned<T>(payload: T): string {
  const secret = getCustomerSecret();
  if (!secret) {
    throw new Error('CUSTOMER_AUTH_SECRET (minimum 32 chars) must be configured in production.');
  }
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = signPayload(payloadB64, secret);
  return `${payloadB64}.${sig}`;
}

function decodeSigned<T extends { exp: number }>(token: string): T | null {
  const secret = getCustomerSecret();
  if (!secret || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sig] = parts;
  const expectedSig = signPayload(payloadB64, secret);
  const bufA = Buffer.from(sig);
  const bufB = Buffer.from(expectedSig);
  if (bufA.length !== bufB.length || !timingSafeEqual(bufA, bufB)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as T;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function generateOtpCode(): string {
  return String(randomInt(1000, 10000));
}

export function createOtpChallengeToken(phone: string, otp: string): string {
  const secret = getCustomerSecret();
  if (!secret) {
    throw new Error('CUSTOMER_AUTH_SECRET must be configured in production.');
  }
  const otpHash = createHmac('sha256', secret).update(`${phone}:${otp}`).digest('hex');
  return encodeSigned<OtpChallengePayload>({
    phone,
    otpHash,
    exp: Math.floor(Date.now() / 1000) + 300, // 5 minutes
  });
}

export function verifyOtpChallengeToken(token: string, phone: string, otp: string): boolean {
  const secret = getCustomerSecret();
  if (!secret) return false;
  const payload = decodeSigned<OtpChallengePayload>(token);
  if (!payload || payload.phone !== phone) return false;
  const actualHash = createHmac('sha256', secret).update(`${phone}:${otp}`).digest('hex');
  const bufA = Buffer.from(payload.otpHash);
  const bufB = Buffer.from(actualHash);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export function createCustomerSessionToken(userId: string, phone: string): string {
  return encodeSigned<CustomerSession>({
    userId,
    phone,
    role: 'customer',
    exp: Math.floor(Date.now() / 1000) + CUSTOMER_SESSION_TTL,
  });
}

export function getCustomerSession(): CustomerSession | null {
  const token = cookies().get(CUSTOMER_COOKIE_NAME)?.value;
  if (!token) return null;
  return decodeSigned<CustomerSession>(token);
}
