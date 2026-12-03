import type { PrismaClient } from '@prisma/client';
import type { Address, Order, OrderItem, OrderStatus, PaymentMethod, PaymentStatus } from '@quickbasket/types';
import { calculateOrderTotals } from '@quickbasket/utils';
import type { PlaceOrderInput } from '@quickbasket/validation';

export class DomainError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly code: string = 'DOMAIN_ERROR'
  ) {
    super(message);
    this.name = 'DomainError';
  }
}

export function mapOrderRecord(record: {
  id: string;
  orderNumber: string;
  idempotencyKey: string;
  userId: string;
  vendorId: string;
  vendorName: string;
  status: string;
  deliveryAddressJson: string;
  itemTotal: number;
  deliveryFee: number;
  handlingFee: number;
  taxesAndCharges: number;
  tipAmount: number;
  discount: number;
  couponCode: string | null;
  grandTotal: number;
  paymentMethod: string;
  paymentStatus: string;
  deliverySlotId: string;
  deliveryNotes: string | null;
  estimatedDeliveryMinutes: number;
  riderJson: string | null;
  createdAt: Date;
  deliveredAt: Date | null;
  cancelledAt: Date | null;
  cancelledBy: string | null;
  cancellationReason: string | null;
  items: Array<{
    productId: string;
    variantId: string;
    productName: string;
    variantName: string;
    unitPrice: number;
    quantity: number;
    image: string;
    vendorName: string;
  }>;
}): Order {
  return {
    id: record.id,
    orderNumber: record.orderNumber,
    idempotencyKey: record.idempotencyKey,
    userId: record.userId,
    items: record.items.map((i): OrderItem => ({
      productId: i.productId,
      variantId: i.variantId,
      productName: i.productName,
      variantName: i.variantName,
      unitPrice: i.unitPrice,
      quantity: i.quantity,
      image: i.image,
      vendorName: i.vendorName,
    })),
    vendorId: record.vendorId,
    vendorName: record.vendorName,
    status: record.status as OrderStatus,
    deliveryAddress: JSON.parse(record.deliveryAddressJson) as Address,
    itemTotal: record.itemTotal,
    deliveryFee: record.deliveryFee,
    handlingFee: record.handlingFee,
    taxesAndCharges: record.taxesAndCharges,
    tipAmount: record.tipAmount,
    discount: record.discount,
    couponCode: record.couponCode ?? undefined,
    grandTotal: record.grandTotal,
    paymentMethod: record.paymentMethod as PaymentMethod,
    paymentStatus: record.paymentStatus as PaymentStatus,
    deliverySlotId: record.deliverySlotId,
    deliveryNotes: record.deliveryNotes ?? undefined,
    estimatedDeliveryMinutes: record.estimatedDeliveryMinutes,
    rider: record.riderJson ? JSON.parse(record.riderJson) : undefined,
    createdAt: record.createdAt.toISOString(),
    deliveredAt: record.deliveredAt?.toISOString(),
    cancelledAt: record.cancelledAt?.toISOString(),
    cancelledBy: (record.cancelledBy as Order['cancelledBy']) ?? undefined,
    cancellationReason: record.cancellationReason ?? undefined,
  };
}

export async function validateCouponForSubtotal(
  db: PrismaClient,
  code: string,
  itemTotal: number
): Promise<{ couponId: string; code: string; discountAmount: number }> {
  const normalized = code.trim().toUpperCase();
  const coupon = await db.coupon.findUnique({ where: { code: normalized } });

  if (!coupon || !coupon.isActive) {
    throw new DomainError(400, `Coupon "${normalized}" is invalid or inactive.`, 'INVALID_COUPON');
  }
  if (coupon.expiresAt && coupon.expiresAt.getTime() < Date.now()) {
    throw new DomainError(400, `Coupon "${normalized}" has expired.`, 'COUPON_EXPIRED');
  }
  if (coupon.usedCount >= coupon.usageLimit) {
    throw new DomainError(400, `Coupon "${normalized}" usage limit reached.`, 'COUPON_LIMIT');
  }
  if (itemTotal < coupon.minOrderValue) {
    throw new DomainError(
      400,
      `Minimum order of ₹${coupon.minOrderValue} required for ${normalized}.`,
      'COUPON_MIN_ORDER'
    );
  }

  let discountAmount =
    coupon.discountType === 'percentage'
      ? Math.round((itemTotal * coupon.discountValue) / 100)
      : coupon.discountValue;

  if (coupon.maxDiscount !== null && coupon.maxDiscount !== undefined) {
    discountAmount = Math.min(discountAmount, coupon.maxDiscount);
  }
  discountAmount = Math.min(discountAmount, itemTotal);

  return { couponId: coupon.id, code: coupon.code, discountAmount };
}

export async function placeOrderTransaction(
  db: PrismaClient,
  userId: string,
  input: PlaceOrderInput
): Promise<{ order: Order; idempotentReplay: boolean }> {
  const existing = await db.order.findUnique({
    where: {
      userId_idempotencyKey: {
        userId,
        idempotencyKey: input.idempotencyKey,
      },
    },
    include: { items: true },
  });

  if (existing) {
    return { order: mapOrderRecord(existing), idempotentReplay: true };
  }

  const created = await db.$transaction(async (tx) => {
    let deliveryAddress: Address | undefined = input.deliveryAddress as Address | undefined;

    if (!deliveryAddress && input.addressId) {
      const addr = await tx.address.findFirst({
        where: { id: input.addressId, userId },
      });
      if (!addr) {
        throw new DomainError(404, 'Selected delivery address not found.', 'ADDRESS_NOT_FOUND');
      }
      deliveryAddress = {
        id: addr.id,
        type: addr.type as Address['type'],
        label: addr.label ?? undefined,
        flatNo: addr.flatNo,
        building: addr.building,
        area: addr.area,
        landmark: addr.landmark ?? undefined,
        city: addr.city,
        pincode: addr.pincode,
        isDefault: addr.isDefault,
        latitude: addr.latitude ?? undefined,
        longitude: addr.longitude ?? undefined,
      };
    }

    if (!deliveryAddress) {
      throw new DomainError(400, 'A valid delivery address is required.', 'ADDRESS_REQUIRED');
    }

    const variantIds = input.items.map((i) => i.variantId);
    const variants = await tx.productVariant.findMany({
      where: { id: { in: variantIds } },
      include: { product: { include: { vendor: true } } },
    });
    const variantMap = new Map(variants.map((v) => [v.id, v]));

    let vendorId: string | null = null;
    let vendorName = '';
    let vendorEta = 12;
    let itemTotal = 0;

    const orderItemsData: Array<{
      productId: string;
      variantId: string;
      productName: string;
      variantName: string;
      unitPrice: number;
      quantity: number;
      image: string;
      vendorName: string;
    }> = [];

    for (const reqItem of input.items) {
      const variant = variantMap.get(reqItem.variantId);
      if (!variant || variant.productId !== reqItem.productId) {
        throw new DomainError(404, `Product variant ${reqItem.variantId} not found.`, 'VARIANT_NOT_FOUND');
      }

      if (!vendorId) {
        vendorId = variant.product.vendorId;
        vendorName = variant.product.vendorName;
        vendorEta = variant.product.vendor.deliveryTimeMin;
        const pincodes = JSON.parse(variant.product.vendor.pincodesJson) as string[];
        if (!pincodes.includes(deliveryAddress.pincode)) {
          throw new DomainError(
            400,
            `Pincode ${deliveryAddress.pincode} is outside ${vendorName}'s delivery zone.`,
            'UNSERVICEABLE_PINCODE'
          );
        }
      } else if (variant.product.vendorId !== vendorId) {
        throw new DomainError(
          400,
          'All items in an order must belong to the same fulfillment store.',
          'MULTI_VENDOR_NOT_SUPPORTED'
        );
      }

      const decremented = await tx.productVariant.updateMany({
        where: {
          id: variant.id,
          inStock: true,
          stockCount: { gte: reqItem.quantity },
        },
        data: {
          stockCount: { decrement: reqItem.quantity },
          version: { increment: 1 },
        },
      });

      if (decremented.count === 0) {
        throw new DomainError(
          409,
          `Insufficient stock for ${variant.product.name} (${variant.name}).`,
          'OUT_OF_STOCK'
        );
      }

      const refreshed = await tx.productVariant.findUnique({ where: { id: variant.id } });
      if (refreshed && refreshed.stockCount <= 0) {
        await tx.productVariant.update({
          where: { id: variant.id },
          data: { inStock: false, stockCount: 0 },
        });
      }

      const images = JSON.parse(variant.product.imagesJson) as string[];
      itemTotal += variant.price * reqItem.quantity;

      orderItemsData.push({
        productId: variant.productId,
        variantId: variant.id,
        productName: variant.product.name,
        variantName: variant.name,
        unitPrice: variant.price,
        quantity: reqItem.quantity,
        image: images[0] || '',
        vendorName: variant.product.vendorName,
      });
    }

    if (!vendorId) {
      throw new DomainError(400, 'Cart is empty.', 'EMPTY_CART');
    }

    let discountAmount = 0;
    let appliedCouponCode: string | null = null;
    if (input.couponCode) {
      const coupon = await tx.coupon.findUnique({
        where: { code: input.couponCode.trim().toUpperCase() },
      });
      if (!coupon || !coupon.isActive) {
        throw new DomainError(400, 'Invalid or inactive coupon code.', 'INVALID_COUPON');
      }
      if (coupon.expiresAt && coupon.expiresAt.getTime() < Date.now()) {
        throw new DomainError(400, 'Coupon has expired.', 'COUPON_EXPIRED');
      }
      if (itemTotal < coupon.minOrderValue) {
        throw new DomainError(
          400,
          `Minimum order of ₹${coupon.minOrderValue} required for ${coupon.code}.`,
          'COUPON_MIN_ORDER'
        );
      }

      const couponUpdate = await tx.coupon.updateMany({
        where: { id: coupon.id, isActive: true, usedCount: { lt: coupon.usageLimit } },
        data: { usedCount: { increment: 1 } },
      });
      if (couponUpdate.count === 0) {
        throw new DomainError(400, 'Coupon usage limit reached.', 'COUPON_LIMIT');
      }

      discountAmount =
        coupon.discountType === 'percentage'
          ? Math.round((itemTotal * coupon.discountValue) / 100)
          : coupon.discountValue;
      if (coupon.maxDiscount !== null && coupon.maxDiscount !== undefined) {
        discountAmount = Math.min(discountAmount, coupon.maxDiscount);
      }
      discountAmount = Math.min(discountAmount, itemTotal);
      appliedCouponCode = coupon.code;
    }

    const totals = calculateOrderTotals({
      itemTotal,
      discountAmount,
      tipAmount: input.tipAmount ?? 0,
      includeTaxes: true,
    });

    const orderNumber = `QB-${Math.floor(100000 + Math.random() * 900000)}`;
    const paymentStatus: PaymentStatus = input.paymentMethod === 'cod' ? 'cod_pending' : 'paid';

    return tx.order.create({
      data: {
        orderNumber,
        idempotencyKey: input.idempotencyKey,
        userId,
        vendorId,
        vendorName,
        status: 'placed',
        deliveryAddressJson: JSON.stringify(deliveryAddress),
        itemTotal: totals.itemTotal,
        deliveryFee: totals.deliveryFee,
        handlingFee: totals.handlingFee,
        taxesAndCharges: totals.taxesAndCharges,
        tipAmount: totals.tipAmount,
        discount: totals.discountAmount,
        couponCode: appliedCouponCode,
        grandTotal: totals.grandTotal,
        paymentMethod: input.paymentMethod,
        paymentStatus,
        deliverySlotId: input.deliverySlotId,
        deliveryNotes: input.deliveryNotes ?? null,
        estimatedDeliveryMinutes: vendorEta,
        items: {
          create: orderItemsData,
        },
      },
      include: { items: true },
    });
  });

  return { order: mapOrderRecord(created), idempotentReplay: false };
}

export async function cancelOrderTransaction(
  db: PrismaClient,
  orderId: string,
  actorId: string,
  actorRole: 'user' | 'admin',
  reason: string
): Promise<Order> {
  const updated = await db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });

    if (!order) {
      throw new DomainError(404, 'Order not found.', 'ORDER_NOT_FOUND');
    }

    if (actorRole !== 'admin' && order.userId !== actorId) {
      throw new DomainError(403, 'You do not have permission to cancel this order.', 'FORBIDDEN');
    }

    if (order.status === 'delivered' || order.status === 'cancelled') {
      throw new DomainError(
        409,
        `Order cannot be cancelled while in "${order.status}" state.`,
        'INVALID_STATE'
      );
    }

    for (const item of order.items) {
      await tx.productVariant.updateMany({
        where: { id: item.variantId },
        data: {
          stockCount: { increment: item.quantity },
          inStock: true,
          version: { increment: 1 },
        },
      });
    }

    const nextPaymentStatus: PaymentStatus =
      order.paymentStatus === 'paid' ? 'refunded' : (order.paymentStatus as PaymentStatus);

    return tx.order.update({
      where: { id: order.id },
      data: {
        status: 'cancelled',
        paymentStatus: nextPaymentStatus,
        cancelledAt: new Date(),
        cancelledBy: actorRole,
        cancellationReason: reason,
      },
      include: { items: true },
    });
  });

  return mapOrderRecord(updated);
}
