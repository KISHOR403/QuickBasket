import { prisma } from '@quickbasket/db';
import { addressSchema } from '@quickbasket/validation';
import { getCustomerSession } from '@/lib/server/session';
import { jsonError, jsonOk } from '@/lib/server/apiResponse';

export async function GET() {
  try {
    const session = getCustomerSession();
    if (!session) {
      return Response.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const addresses = await prisma.address.findMany({
      where: { userId: session.userId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
    return jsonOk(addresses);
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

    const body = await request.json().catch(() => ({}));
    const input = addressSchema.parse(body);

    const created = await prisma.$transaction(async (tx) => {
      if (input.isDefault) {
        await tx.address.updateMany({
          where: { userId: session.userId },
          data: { isDefault: false },
        });
      }
      return tx.address.create({
        data: {
          userId: session.userId,
          type: input.type,
          label: input.label ?? null,
          flatNo: input.flatNo,
          building: input.building,
          area: input.area,
          landmark: input.landmark ?? null,
          city: input.city,
          pincode: input.pincode,
          isDefault: input.isDefault,
        },
      });
    });

    return jsonOk(created, 201);
  } catch (error) {
    return jsonError(error);
  }
}
