import { ensureSeeded, prisma } from '@quickbasket/db';
import { jsonError, jsonOk } from '@/lib/server/apiResponse';

export async function GET() {
  try {
    await ensureSeeded(prisma);
    const rows = await prisma.vendor.findMany();
    const mapped = rows.map((v) => ({
      id: v.id,
      name: v.name,
      slug: v.slug,
      type: v.type,
      rating: v.rating,
      reviewsCount: v.reviewsCount,
      deliveryTimeMin: v.deliveryTimeMin,
      deliveryFee: v.deliveryFee,
      image: v.image,
      address: v.address,
      pincodes: JSON.parse(v.pincodesJson) as string[],
      isOpen: v.isOpen,
      featuredBadge: v.featuredBadge ?? undefined,
    }));
    return jsonOk(mapped);
  } catch (error) {
    return jsonError(error);
  }
}
