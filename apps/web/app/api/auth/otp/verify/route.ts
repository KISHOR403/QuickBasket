import { cookies } from 'next/headers';
import { ensureSeeded, prisma } from '@quickbasket/db';
import { otpSchema } from '@quickbasket/validation';
import {
  createCustomerSessionToken,
  CUSTOMER_COOKIE_NAME,
  CUSTOMER_SESSION_TTL,
  OTP_CHALLENGE_COOKIE,
  verifyOtpChallengeToken,
} from '@/lib/server/session';
import { checkRateLimit } from '@/lib/server/rateLimit';
import { jsonError, jsonOk } from '@/lib/server/apiResponse';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const parsed = otpSchema.parse(body);
    if (!parsed.otp) {
      return Response.json({ success: false, error: 'OTP is required.' }, { status: 400 });
    }

    const rate = checkRateLimit(`otp:verify:${parsed.phone}`, 8, 5 * 60 * 1000);
    if (!rate.allowed) {
      return Response.json(
        {
          success: false,
          error: `Too many verification attempts. Try again in ${rate.retryAfterSec}s.`,
        },
        { status: 429 }
      );
    }

    const challengeCookie = cookies().get(OTP_CHALLENGE_COOKIE)?.value;
    if (!challengeCookie || !verifyOtpChallengeToken(challengeCookie, parsed.phone, parsed.otp)) {
      return Response.json(
        { success: false, error: 'Invalid or expired OTP code.' },
        { status: 401 }
      );
    }

    await ensureSeeded(prisma);

    const user = await prisma.user.upsert({
      where: { phone: parsed.phone },
      update: {},
      create: {
        phone: parsed.phone,
        name: `Customer ${parsed.phone.slice(-4)}`,
        role: 'customer',
      },
      include: { addresses: true },
    });

    const sessionToken = createCustomerSessionToken(user.id, user.phone);
    cookies().delete(OTP_CHALLENGE_COOKIE);
    cookies().set({
      name: CUSTOMER_COOKIE_NAME,
      value: sessionToken,
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      maxAge: CUSTOMER_SESSION_TTL,
      secure: process.env.NODE_ENV === 'production',
    });

    return jsonOk({
      user: {
        id: user.id,
        phone: user.phone,
        name: user.name ?? undefined,
        email: user.email ?? undefined,
        role: 'customer' as const,
        addresses: user.addresses,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
