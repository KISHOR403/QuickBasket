import { ensureSeeded, mapOrderRecord, placeOrderTransaction, prisma } from '@quickbasket/db';
import { placeOrderSchema } from '@quickbasket/validation';
import { getCustomerSession } from '@/lib/server/session';
import { checkRateLimit } from '@/lib/server/rateLimit';
import { jsonError, jsonOk } from '@/lib/server/apiResponse';

export async function GET() {
  try {
    const session = getCustomerSession();
    if (!session) {
      return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const rows = await prisma.order.findMany({
      where: { userId: session.userId },
      include: { items: true },
      orderBy: { createdAt: 'desc' },
    });

    return jsonOk(rows.map(mapOrderRecord));
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = getCustomerSession();
    if (!session) {
      return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const rate = checkRateLimit(`order:place:${session.userId}`, 15, 60 * 1000);
    if (!rate.allowed) {
      return Response.json(
        { success: false, error: `Too many order attempts. Retry in ${rate.retryAfterSec}s.` },
        { status: 429 }
      );
    }

    await ensureSeeded(prisma);
    const body = await request.json().catch(() => ({}));
    const input = placeOrderSchema.parse(body);

    const { order, idempotentReplay } = await placeOrderTransaction(prisma, session.userId, input);
    return jsonOk({ order, idempotentReplay }, idempotentReplay ? 200 : 201);
  } catch (error) {
    return jsonError(error);
  }
}
