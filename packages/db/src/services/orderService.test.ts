import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { ensureSeeded } from '../seed';
import {
  cancelOrderTransaction,
  DomainError,
  placeOrderTransaction,
  validateCouponForSubtotal,
} from './orderService';

const dbPath = path.resolve(__dirname, '../../prisma/dev.db').replace(/\\/g, '/');
const testDb = new PrismaClient({
  datasources: { db: { url: `file:${dbPath}` } },
});

const sampleAddress = {
  id: 'addr-test-1',
  type: 'home' as const,
  flatNo: 'A-101',
  building: 'Test Heights',
  area: 'Connaught Place',
  city: 'New Delhi',
  pincode: '110001',
  isDefault: true,
};

describe('orderService transactional integrity', () => {
  let targetProductId = '';
  let targetVariantId = '';

  beforeAll(async () => {
    await ensureSeeded(testDb);

    await testDb.user.upsert({
      where: { id: 'test-usr-1' },
      update: {},
      create: { id: 'test-usr-1', phone: '9999000001', name: 'User One', role: 'customer' },
    });
    await testDb.user.upsert({
      where: { id: 'test-usr-2' },
      update: {},
      create: { id: 'test-usr-2', phone: '9999000002', name: 'User Two', role: 'customer' },
    });

    const prod = await testDb.product.findFirst({
      include: { variants: true },
    });
    if (!prod || prod.variants.length === 0) {
      throw new Error('Seeded product with variant required for integration test');
    }
    targetProductId = prod.id;
    targetVariantId = prod.variants[0].id;
  });

  it('prevents overselling when two users race for the last item', async () => {
    await testDb.productVariant.update({
      where: { id: targetVariantId },
      data: { stockCount: 1, inStock: true },
    });

    const req1 = placeOrderTransaction(testDb, 'test-usr-1', {
      idempotencyKey: `race-1-${Date.now()}`,
      items: [{ productId: targetProductId, variantId: targetVariantId, quantity: 1 }],
      deliveryAddress: sampleAddress,
      paymentMethod: 'upi',
      deliverySlotId: 'slot-instant',
      tipAmount: 0,
    });

    const req2 = placeOrderTransaction(testDb, 'test-usr-2', {
      idempotencyKey: `race-2-${Date.now()}`,
      items: [{ productId: targetProductId, variantId: targetVariantId, quantity: 1 }],
      deliveryAddress: sampleAddress,
      paymentMethod: 'upi',
      deliverySlotId: 'slot-instant',
      tipAmount: 0,
    });

    const results = await Promise.allSettled([req1, req2]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(DomainError);
    expect((rejected[0].reason as DomainError).statusCode).toBe(409);

    const variant = await testDb.productVariant.findUnique({ where: { id: targetVariantId } });
    expect(variant?.stockCount).toBe(0);
    expect(variant?.inStock).toBe(false);
  });

  it('returns idempotent replay on duplicate checkout without double-deducting stock', async () => {
    await testDb.productVariant.update({
      where: { id: targetVariantId },
      data: { stockCount: 5, inStock: true },
    });

    const idemKey = `idem-${Date.now()}`;
    const payload = {
      idempotencyKey: idemKey,
      items: [{ productId: targetProductId, variantId: targetVariantId, quantity: 2 }],
      deliveryAddress: sampleAddress,
      paymentMethod: 'upi' as const,
      deliverySlotId: 'slot-instant',
      tipAmount: 10,
    };

    const first = await placeOrderTransaction(testDb, 'test-usr-1', payload);
    const second = await placeOrderTransaction(testDb, 'test-usr-1', payload);

    expect(first.idempotentReplay).toBe(false);
    expect(second.idempotentReplay).toBe(true);
    expect(second.order.id).toBe(first.order.id);

    const variant = await testDb.productVariant.findUnique({ where: { id: targetVariantId } });
    expect(variant?.stockCount).toBe(3);
  });

  it('blocks another customer from cancelling an order and restores stock on owner cancel', async () => {
    await testDb.productVariant.update({
      where: { id: targetVariantId },
      data: { stockCount: 4, inStock: true },
    });

    const { order } = await placeOrderTransaction(testDb, 'test-usr-1', {
      idempotencyKey: `cancel-${Date.now()}`,
      items: [{ productId: targetProductId, variantId: targetVariantId, quantity: 2 }],
      deliveryAddress: sampleAddress,
      paymentMethod: 'upi',
      deliverySlotId: 'slot-instant',
      tipAmount: 0,
    });

    await expect(
      cancelOrderTransaction(testDb, order.id, 'test-usr-2', 'user', 'Unauthorized test')
    ).rejects.toMatchObject({ statusCode: 403 });

    const cancelled = await cancelOrderTransaction(
      testDb,
      order.id,
      'test-usr-1',
      'user',
      'Changed my mind'
    );

    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.paymentStatus).toBe('refunded');

    const variant = await testDb.productVariant.findUnique({ where: { id: targetVariantId } });
    expect(variant?.stockCount).toBe(4);
    expect(variant?.inStock).toBe(true);
  });

  it('rejects invalid coupons and enforces minimum order value', async () => {
    await expect(validateCouponForSubtotal(testDb, 'DOES_NOT_EXIST', 500)).rejects.toMatchObject({
      statusCode: 400,
    });
    await expect(validateCouponForSubtotal(testDb, 'QUICK50', 100)).rejects.toMatchObject({
      statusCode: 400,
    });
    const valid = await validateCouponForSubtotal(testDb, 'QUICK50', 300);
    expect(valid.discountAmount).toBe(50);
  });
});
