import type { PrismaClient } from '@prisma/client';
import { MOCK_CATEGORIES, MOCK_PRODUCTS, MOCK_VENDORS } from '@quickbasket/mocks';

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(db: PrismaClient): Promise<void> {
  const existingCount = await db.category.count();
  if (existingCount > 0) return;

  if (!seedPromise) {
    seedPromise = (async () => {
      const doubleCheck = await db.category.count();
      if (doubleCheck > 0) return;

      for (const v of MOCK_VENDORS) {
        await db.vendor.upsert({
          where: { id: v.id },
          update: {},
          create: {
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
            pincodesJson: JSON.stringify(v.pincodes),
            isOpen: v.isOpen,
            featuredBadge: v.featuredBadge ?? null,
          },
        });
      }

      for (const c of MOCK_CATEGORIES) {
        await db.category.upsert({
          where: { id: c.id },
          update: {},
          create: {
            id: c.id,
            name: c.name,
            slug: c.slug,
            iconName: c.iconName,
            imageUrl: c.imageUrl,
            itemCount: c.itemCount,
            accentColor: c.accentColor ?? null,
          },
        });
      }

      for (const p of MOCK_PRODUCTS) {
        await db.product.upsert({
          where: { id: p.id },
          update: {},
          create: {
            id: p.id,
            name: p.name,
            slug: p.slug,
            brand: p.brand,
            categoryId: p.categoryId,
            categorySlug: p.categorySlug,
            vendorId: p.vendorId,
            vendorName: p.vendorName,
            description: p.description,
            imagesJson: JSON.stringify(p.images),
            rating: p.rating,
            reviewCount: p.reviewCount,
            defaultVariantId: p.defaultVariantId,
            isExpress: p.isExpress,
            isOrganic: Boolean(p.isOrganic),
            tagsJson: JSON.stringify(p.tags),
          },
        });

        for (const variant of p.variants) {
          await db.productVariant.upsert({
            where: { id: variant.id },
            update: {},
            create: {
              id: variant.id,
              productId: p.id,
              name: variant.name,
              price: variant.price,
              mrp: variant.mrp,
              inStock: variant.inStock,
              stockCount: variant.stockCount,
              unit: variant.unit,
            },
          });
        }
      }

      await db.coupon.upsert({
        where: { code: 'QUICK50' },
        update: {},
        create: {
          code: 'QUICK50',
          discountType: 'flat',
          discountValue: 50,
          minOrderValue: 249,
          maxDiscount: 50,
          usageLimit: 1000,
          isActive: true,
        },
      });

      await db.coupon.upsert({
        where: { code: 'FRESH10' },
        update: {},
        create: {
          code: 'FRESH10',
          discountType: 'percentage',
          discountValue: 10,
          minOrderValue: 199,
          maxDiscount: 100,
          usageLimit: 1000,
          isActive: true,
        },
      });
    })().finally(() => {
      seedPromise = null;
    });
  }

  await seedPromise;
}
