import { mapOrderRecord, prisma } from '@quickbasket/db';
import { getCustomerSession } from '@/lib/server/session';
import { jsonError, jsonOk } from '@/lib/server/apiResponse';

export async function GET(_request: Request, { params }: { params: { orderId: string } }) {
  try {
    const session = getCustomerSession();
    if (!session) {
      return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const row = await prisma.order.findUnique({
      where: { id: params.orderId },
      include: { items: true },
    });

    if (!row) {
      return Response.json({ success: false, error: 'Order not found' }, { status: 404 });
    }
    if (row.userId !== session.userId) {
      return Response.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }

    return jsonOk(mapOrderRecord(row));
  } catch (error) {
    return jsonError(error);
  }
}
