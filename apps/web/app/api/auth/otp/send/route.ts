import { cookies } from 'next/headers';
import { otpSchema } from '@quickbasket/validation';
import {
  createOtpChallengeToken,
  generateOtpCode,
  OTP_CHALLENGE_COOKIE,
} from '@/lib/server/session';
import { checkRateLimit } from '@/lib/server/rateLimit';
import { jsonError, jsonOk } from '@/lib/server/apiResponse';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { phone } = otpSchema.pick({ phone: true }).parse(body);

    const rate = checkRateLimit(`otp:send:${phone}`, 5, 5 * 60 * 1000);
    if (!rate.allowed) {
      return Response.json(
        {
          success: false,
          error: `Too many OTP requests. Try again in ${rate.retryAfterSec}s.`,
        },
        { status: 429 }
      );
    }

    const otp = generateOtpCode();
    const challengeToken = createOtpChallengeToken(phone, otp);

    cookies().set({
      name: OTP_CHALLENGE_COOKIE,
      value: challengeToken,
      httpOnly: true,
      path: '/',
      sameSite: 'lax',
      maxAge: 300,
      secure: process.env.NODE_ENV === 'production',
    });

    // In production, dispatch via SMS provider (e.g. Twilio/MSG91) and never return devOtp.
    return jsonOk({
      sent: true,
      ...(process.env.NODE_ENV !== 'production' ? { devOtp: otp } : {}),
    });
  } catch (error) {
    return jsonError(error);
  }
}
