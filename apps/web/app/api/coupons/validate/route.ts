import { ensureSeeded, prisma, validateCouponForSubtotal } from '@quickbasket/db';
import { couponValidateSchema } from '@quickbasket/validation';
import { jsonError, jsonOk } from '@/lib/server/apiResponse';

export async function POST(request: Request) {
  try {
    await ensureSeeded(prisma);
    const body = await request.json().catch(() => ({}));
    const { code, itemTotal } = couponValidateSchema.parse(body);

    const result = await validateCouponForSubtotal(prisma, code, itemTotal);
    return jsonOk(result);
  } catch (error) {
    return jsonError(error);
  }
}
