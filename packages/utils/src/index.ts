export const FREE_DELIVERY_THRESHOLD = 299;
export const STANDARD_DELIVERY_FEE = 15;
export const HANDLING_FEE = 4;
export const TAX_RATE = 0.04;

export interface OrderTotalsInput {
  itemTotal: number;
  discountAmount?: number;
  tipAmount?: number;
  includeTaxes?: boolean;
}

export interface OrderTotalsResult {
  itemTotal: number;
  discountAmount: number;
  deliveryFee: number;
  handlingFee: number;
  taxesAndCharges: number;
  tipAmount: number;
  grandTotal: number;
  amountForFreeDelivery: number;
}

/**
 * Computes consistent order totals across cart, checkout, and order creation.
 */
export function calculateOrderTotals({
  itemTotal,
  discountAmount = 0,
  tipAmount = 0,
  includeTaxes = true,
}: OrderTotalsInput): OrderTotalsResult {
  const safeItemTotal = Number.isFinite(itemTotal) && itemTotal > 0 ? Math.round(itemTotal) : 0;
  const safeDiscount =
    Number.isFinite(discountAmount) && discountAmount > 0
      ? Math.min(Math.round(discountAmount), safeItemTotal)
      : 0;
  const safeTip = Number.isFinite(tipAmount) && tipAmount > 0 ? Math.round(tipAmount) : 0;

  if (safeItemTotal === 0) {
    return {
      itemTotal: 0,
      discountAmount: 0,
      deliveryFee: 0,
      handlingFee: 0,
      taxesAndCharges: 0,
      tipAmount: 0,
      grandTotal: 0,
      amountForFreeDelivery: FREE_DELIVERY_THRESHOLD,
    };
  }

  const discountedSubtotal = Math.max(0, safeItemTotal - safeDiscount);
  const deliveryFee = discountedSubtotal >= FREE_DELIVERY_THRESHOLD ? 0 : STANDARD_DELIVERY_FEE;
  const handlingFee = HANDLING_FEE;
  const taxesAndCharges = includeTaxes ? Math.round(discountedSubtotal * TAX_RATE) : 0;
  const grandTotal = discountedSubtotal + deliveryFee + handlingFee + taxesAndCharges + safeTip;
  const amountForFreeDelivery = Math.max(0, FREE_DELIVERY_THRESHOLD - discountedSubtotal);

  return {
    itemTotal: safeItemTotal,
    discountAmount: safeDiscount,
    deliveryFee,
    handlingFee,
    taxesAndCharges,
    tipAmount: safeTip,
    grandTotal,
    amountForFreeDelivery,
  };
}

/**
 * Formats a number to Indian Rupee (INR) string.
 * e.g. 149 => "₹149", 1250 => "₹1,250"
 */
export function formatCurrency(amount: number): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(safeAmount);
}

/**
 * Formats estimated time in minutes into a human-readable string.
 * e.g. 1 => "1 min", 12 => "12 mins", 60 => "1 hr", 65 => "1 hr 5 mins"
 */
export function formatEta(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return '0 mins';
  }
  const rounded = Math.round(minutes);
  if (rounded < 60) {
    return `${rounded} ${rounded === 1 ? 'min' : 'mins'}`;
  }
  const hrs = Math.floor(rounded / 60);
  const mins = rounded % 60;
  const hrLabel = `${hrs} ${hrs === 1 ? 'hr' : 'hrs'}`;
  if (mins === 0) {
    return hrLabel;
  }
  return `${hrLabel} ${mins} ${mins === 1 ? 'min' : 'mins'}`;
}

/**
 * Convert string to URL-safe slug.
 */
export function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]+/g, '')
    .replace(/--+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Calculate discount percentage from MRP and Selling Price.
 */
export function calculateDiscount(price: number, mrp: number): number {
  if (!Number.isFinite(price) || !Number.isFinite(mrp) || price < 0 || mrp <= 0 || mrp <= price) {
    return 0;
  }
  return Math.round(((mrp - price) / mrp) * 100);
}
