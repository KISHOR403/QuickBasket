import { prisma } from '@quickbasket/db';
import { getCustomerSession } from '@/lib/server/session';
import { jsonError, jsonOk } from '@/lib/server/apiResponse';

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  try {
    const session = getCustomerSession();
    if (!session) {
      return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const existing = await prisma.address.findFirst({
      where: { id: params.id, userId: session.userId },
    });
    if (!existing) {
      return Response.json({ success: false, error: 'Address not found' }, { status: 404 });
    }

    await prisma.address.delete({ where: { id: existing.id } });
    return jsonOk({ deleted: true });
  } catch (error) {
    return jsonError(error);
  }
}
