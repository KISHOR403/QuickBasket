import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { timingSafeEqual, scryptSync } from 'crypto';
import {
  ADMIN_COOKIE_NAME,
  ADMIN_USER_AVATAR,
  SESSION_TTL_SECONDS,
} from './auth-constants';
import { AdminUser, createSessionToken } from '@/lib/auth';

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function verifyPassword(inputPassword: string): boolean {
  const passwordHash = process.env.ADMIN_PASSWORD_HASH;
  if (passwordHash && passwordHash.includes(':')) {
    const [salt, expectedHex] = passwordHash.split(':');
    const derived = scryptSync(inputPassword, salt, 64).toString('hex');
    return safeCompare(derived, expectedHex);
  }

  const devPassword = process.env.ADMIN_PASSWORD;
  if (process.env.NODE_ENV !== 'production' && devPassword) {
    return safeCompare(inputPassword, devPassword);
  }

  return false;
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    const expectedUsername = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
    const expectedEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const hasConfiguredPassword = Boolean(
      process.env.ADMIN_PASSWORD_HASH ||
        (process.env.NODE_ENV !== 'production' && process.env.ADMIN_PASSWORD)
    );

    if ((!expectedUsername && !expectedEmail) || !hasConfiguredPassword) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Admin authentication is not configured. Set ADMIN_USERNAME/ADMIN_EMAIL and ADMIN_PASSWORD_HASH.',
        },
        { status: 503 }
      );
    }

    const identifier = username || email;
    const isIdentifierValid =
      Boolean(identifier) &&
      ((Boolean(expectedUsername) && identifier === expectedUsername) ||
        (Boolean(expectedEmail) && identifier === expectedEmail));

    const isPasswordValid = Boolean(password) && verifyPassword(password);

    if (!isIdentifierValid || !isPasswordValid) {
      return NextResponse.json(
        { success: false, error: 'Invalid administrator username or password.' },
        { status: 401 }
      );
    }

    const user: AdminUser = {
      id: 'adm-01',
      name: process.env.ADMIN_USERNAME || 'Administrator',
      email: process.env.ADMIN_EMAIL || 'admin@quickbasket.local',
      role: 'super_admin',
      storeId: 'vendor-1',
      storeName: 'Dark Store #04 (Sector 18 Hub)',
      avatar: ADMIN_USER_AVATAR,
    };

    const token = await createSessionToken(user, SESSION_TTL_SECONDS);

    cookies().set({
      name: ADMIN_COOKIE_NAME,
      value: token,
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      maxAge: SESSION_TTL_SECONDS,
      secure: process.env.NODE_ENV === 'production',
    });

    return NextResponse.json({ success: true, user });
  } catch {
    return NextResponse.json(
      { success: false, error: 'Authentication processing failed' },
      { status: 500 }
    );
  }
}
