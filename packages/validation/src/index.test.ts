import { describe, expect, it } from 'vitest';
import { addressSchema, checkoutSchema, otpSchema, pincodeSchema } from './index';

describe('pincodeSchema', () => {
  it('accepts valid 6-digit Indian pincodes and rejects invalid ones', () => {
    expect(pincodeSchema.safeParse({ pincode: '110001' }).success).toBe(true);
    expect(pincodeSchema.safeParse({ pincode: '010001' }).success).toBe(false);
    expect(pincodeSchema.safeParse({ pincode: '1100' }).success).toBe(false);
  });
});

describe('otpSchema', () => {
  it('validates Indian mobile numbers', () => {
    expect(otpSchema.safeParse({ phone: '9876543210' }).success).toBe(true);
    expect(otpSchema.safeParse({ phone: '1234567890' }).success).toBe(false);
  });
});

describe('addressSchema', () => {
  it('requires flatNo, area, city, and valid pincode', () => {
    const valid = addressSchema.safeParse({
      type: 'home',
      flatNo: 'A-402',
      building: 'Regency Towers',
      area: 'Connaught Place',
      city: 'New Delhi',
      pincode: '110001',
    });
    expect(valid.success).toBe(true);

    const invalid = addressSchema.safeParse({
      type: 'home',
      flatNo: '',
      area: 'CP',
      city: 'New Delhi',
      pincode: '110001',
    });
    expect(invalid.success).toBe(false);
  });
});

describe('checkoutSchema', () => {
  it('validates payment method and non-negative tip', () => {
    expect(
      checkoutSchema.safeParse({
        addressId: 'addr-1',
        paymentMethod: 'upi',
        deliverySlotId: 'slot-1',
        tipAmount: 20,
      }).success
    ).toBe(true);

    expect(
      checkoutSchema.safeParse({
        addressId: 'addr-1',
        paymentMethod: 'upi',
        deliverySlotId: 'slot-1',
        tipAmount: -5,
      }).success
    ).toBe(false);
  });
});
