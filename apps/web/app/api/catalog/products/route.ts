import { ensureSeeded, prisma } from '@quickbasket/db';
import { jsonError, jsonOk } from '@/lib/server/apiResponse';

export async function GET(request: Request) {
  try {
    await ensureSeeded(prisma);
    const { searchParams } = new URL(request.url);
    const categorySlug = searchParams.get('categorySlug');
    const vendorId = searchParams.get('vendorId');
    const search = searchParams.get('search')?.trim().toLowerCase();

    const rows = await prisma.product.findMany({
      where: {
        ...(categorySlug ? { categorySlug } : {}),
        ...(vendorId ? { vendorId } : {}),
      },
      include: { variants: true },
    });

    const mapped = rows
      .map((p) => ({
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
      }))
      .filter((p) => {
        if (!search) return true;
        return (
          p.name.toLowerCase().includes(search) ||
          p.brand.toLowerCase().includes(search) ||
          p.tags.some((t) => t.toLowerCase().includes(search))
        );
      });

    return jsonOk(mapped);
  } catch (error) {
    return jsonError(error);
  }
}
