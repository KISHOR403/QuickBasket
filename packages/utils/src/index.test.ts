import { describe, expect, it } from 'vitest';
import {
  calculateDiscount,
  calculateOrderTotals,
  formatCurrency,
  formatEta,
  FREE_DELIVERY_THRESHOLD,
  HANDLING_FEE,
  slugify,
  STANDARD_DELIVERY_FEE,
} from './index';

describe('formatCurrency', () => {
  it('formats INR amounts without decimals', () => {
    expect(formatCurrency(149)).toBe('₹149');
    expect(formatCurrency(1250)).toBe('₹1,250');
  });

  it('guards non-finite numbers', () => {
    expect(formatCurrency(Number.NaN)).toBe('₹0');
    expect(formatCurrency(Number.POSITIVE_INFINITY)).toBe('₹0');
  });
});

describe('formatEta', () => {
  it('handles singular and plural minutes and hours', () => {
    expect(formatEta(0)).toBe('0 mins');
    expect(formatEta(-5)).toBe('0 mins');
    expect(formatEta(1)).toBe('1 min');
    expect(formatEta(12)).toBe('12 mins');
    expect(formatEta(60)).toBe('1 hr');
    expect(formatEta(61)).toBe('1 hr 1 min');
    expect(formatEta(125)).toBe('2 hrs 5 mins');
  });
});

describe('slugify', () => {
  it('normalizes spaces, symbols, and trims edge hyphens', () => {
    expect(slugify('Fresh Fruits & Vegetables!')).toBe('fresh-fruits-vegetables');
    expect(slugify('---hello---')).toBe('hello');
  });
});

describe('calculateDiscount', () => {
  it('computes rounded discount percentage and guards invalid inputs', () => {
    expect(calculateDiscount(80, 100)).toBe(20);
    expect(calculateDiscount(100, 100)).toBe(0);
    expect(calculateDiscount(120, 100)).toBe(0);
    expect(calculateDiscount(-20, -10)).toBe(0);
    expect(calculateDiscount(50, 0)).toBe(0);
  });
});

describe('calculateOrderTotals', () => {
  it('returns zeroed totals for empty cart', () => {
    expect(calculateOrderTotals({ itemTotal: 0 })).toEqual({
      itemTotal: 0,
      discountAmount: 0,
      deliveryFee: 0,
      handlingFee: 0,
      taxesAndCharges: 0,
      tipAmount: 0,
      grandTotal: 0,
      amountForFreeDelivery: FREE_DELIVERY_THRESHOLD,
    });
  });

  it('applies delivery fee below threshold and waives at or above threshold', () => {
    const below = calculateOrderTotals({ itemTotal: 200, tipAmount: 20 });
    expect(below.deliveryFee).toBe(STANDARD_DELIVERY_FEE);
    expect(below.handlingFee).toBe(HANDLING_FEE);
    expect(below.taxesAndCharges).toBe(8);
    expect(below.grandTotal).toBe(200 + STANDARD_DELIVERY_FEE + HANDLING_FEE + 8 + 20);
    expect(below.amountForFreeDelivery).toBe(99);

    const atThreshold = calculateOrderTotals({ itemTotal: FREE_DELIVERY_THRESHOLD });
    expect(atThreshold.deliveryFee).toBe(0);
    expect(atThreshold.amountForFreeDelivery).toBe(0);
  });

  it('caps discount at itemTotal and computes post-discount delivery threshold', () => {
    const res = calculateOrderTotals({ itemTotal: 320, discountAmount: 50 });
    expect(res.discountAmount).toBe(50);
    expect(res.deliveryFee).toBe(STANDARD_DELIVERY_FEE);
    expect(res.amountForFreeDelivery).toBe(29);
  });
});
