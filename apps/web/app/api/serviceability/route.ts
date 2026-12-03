import { ensureSeeded, prisma } from '@quickbasket/db';
import { pincodeSchema } from '@quickbasket/validation';
import { jsonError, jsonOk } from '@/lib/server/apiResponse';

export async function GET(request: Request) {
  try {
    await ensureSeeded(prisma);
    const { searchParams } = new URL(request.url);
    const { pincode } = pincodeSchema.parse({ pincode: searchParams.get('pincode') || '' });

    const vendors = await prisma.vendor.findMany({ where: { isOpen: true } });
    const matching = vendors.filter((v) => {
      const pincodes = JSON.parse(v.pincodesJson) as string[];
      return pincodes.includes(pincode);
    });

    return jsonOk({
      pincode,
      serviceable: matching.length > 0,
      etaMinutes: matching.length > 0 ? Math.min(...matching.map((v) => v.deliveryTimeMin)) : null,
      vendors: matching.map((v) => ({ id: v.id, name: v.name, deliveryTimeMin: v.deliveryTimeMin })),
    });
  } catch (error) {
    return jsonError(error);
  }
}
