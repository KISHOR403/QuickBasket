import { cancelOrderTransaction, prisma } from '@quickbasket/db';
import { cancelOrderSchema } from '@quickbasket/validation';
import { getCustomerSession } from '@/lib/server/session';
import { jsonError, jsonOk } from '@/lib/server/apiResponse';

export async function POST(request: Request, { params }: { params: { orderId: string } }) {
  try {
    const session = getCustomerSession();
    if (!session) {
      return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const { reason } = cancelOrderSchema.parse(body);

    const cancelled = await cancelOrderTransaction(
      prisma,
      params.orderId,
      session.userId,
      'user',
      reason
    );

    return jsonOk(cancelled);
  } catch (error) {
    return jsonError(error);
  }
}
