export const SECOIN_RUPIAH = 1000;
export const MIN_TOPUP = 10;
export const MAX_TOPUP = 100000;
export const TOPUP_PRESETS = [10, 25, 50, 100];

// Keep money flows off until ledger, fulfillment and concurrency are tested together.
export const SECOIN_ENABLED = false;

// Checkout is separately gated until private delivery and database tests are complete.
export const SECOIN_CHECKOUT_ENABLED = false;

export function topupForShortfall(price, balance) {
  return Math.max(MIN_TOPUP, Math.min(MAX_TOPUP, Math.max(0, price - balance)));
}
