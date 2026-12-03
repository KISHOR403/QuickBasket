import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ensureSeeded, prisma } from '@quickbasket/db';
import { ADMIN_COOKIE_NAME, hasRole, verifySessionToken } from '@/lib/auth';

const adjustStockSchema = z.object({
  productId: z.string().min(1),
  variantId: z.string().min(1),
  delta: z.number().int().refine((v) => v !== 0, 'Delta must be non-zero'),
  reason: z.string().trim().min(2).max(200),
});

export async function PATCH(request: Request) {
  const token = cookies().get(ADMIN_COOKIE_NAME)?.value;
  const user = token ? await verifySessionToken(token) : null;
  if (!user || !hasRole(user, ['super_admin', 'store_manager', 'inventory_lead'])) {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
  }

  try {
    await ensureSeeded(prisma);
    const body = await request.json().catch(() => ({}));
    const { productId, variantId, delta, reason } = adjustStockSchema.parse(body);

    const updated = await prisma.$transaction(async (tx) => {
      const variant = await tx.productVariant.findFirst({
        where: { id: variantId, productId },
      });
      if (!variant) {
        throw new Error('VARIANT_NOT_FOUND');
      }

      const nextStock = Math.max(0, variant.stockCount + delta);
      const res = await tx.productVariant.update({
        where: { id: variant.id },
        data: {
          stockCount: nextStock,
          inStock: nextStock > 0,
          version: { increment: 1 },
        },
      });

      await tx.inventoryAdjustment.create({
        data: {
          productId,
          variantId,
          delta,
          reason,
          actorId: user.id,
        },
      });

      return res;
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, error: error.issues[0]?.message || 'Validation failed' },
        { status: 400 }
      );
    }
    if (error instanceof Error && error.message === 'VARIANT_NOT_FOUND') {
      return NextResponse.json({ success: false, error: 'Variant not found' }, { status: 404 });
    }
    return NextResponse.json({ success: false, error: 'Failed to update inventory' }, { status: 500 });
  }
}
