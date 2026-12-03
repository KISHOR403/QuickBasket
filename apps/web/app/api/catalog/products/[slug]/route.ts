import { ensureSeeded, prisma } from '@quickbasket/db';
import { jsonError, jsonOk } from '@/lib/server/apiResponse';

export async function GET(_request: Request, { params }: { params: { slug: string } }) {
  try {
    await ensureSeeded(prisma);
    const p = await prisma.product.findUnique({
      where: { slug: params.slug },
      include: { variants: true },
    });

    if (!p) {
      return Response.json({ success: false, error: 'Product not found' }, { status: 404 });
    }

    return jsonOk({
      id: p.id,
      name: p.name,
      slug: p.slug,
      brand: p.brand,
      categoryId: p.categoryId,
      categorySlug: p.categorySlug,
      vendorId: p.vendorId,
      vendorName: p.vendorName,
      description: p.description,
      images: JSON.parse(p.imagesJson) as string[],
      rating: p.rating,
      reviewCount: p.reviewCount,
      variants: p.variants,
      defaultVariantId: p.defaultVariantId,
      isExpress: p.isExpress,
      isOrganic: p.isOrganic,
      tags: JSON.parse(p.tagsJson) as string[],
    });
  } catch (error) {
    return jsonError(error);
  }
}
