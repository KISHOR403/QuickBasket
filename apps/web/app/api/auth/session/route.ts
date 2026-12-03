import { prisma } from '@quickbasket/db';
import { getCustomerSession } from '@/lib/server/session';
import { jsonError, jsonOk } from '@/lib/server/apiResponse';

export async function GET() {
  try {
    const session = getCustomerSession();
    if (!session) {
      return jsonOk({ authenticated: false, user: null });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      include: { addresses: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] } },
    });

    if (!user) {
      return jsonOk({ authenticated: false, user: null });
    }

    return jsonOk({
      authenticated: true,
      user: {
        id: user.id,
        phone: user.phone,
        name: user.name ?? undefined,
        email: user.email ?? undefined,
        role: 'customer' as const,
        walletBalance: user.walletBalance,
        addresses: user.addresses,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
