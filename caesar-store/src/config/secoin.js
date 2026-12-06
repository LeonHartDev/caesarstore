// SeCoin economics. The database is the source of truth (app_config.secoin_rupiah);
// this mirrors it for instant UI feedback and is asserted by tests.
export const SECOIN_RUPIAH = 1000;

export const MIN_TOPUP = 10;
export const MAX_TOPUP = 100000;
export const TOPUP_PRESETS = [25, 50, 100, 250];

// Tiered top-up bonus, mirrored from app_config.topup_bonus (lowest threshold wins).
export const TOPUP_BONUS = [
  { min: 500, bonus: 100 },
  { min: 100, bonus: 15 },
  { min: 50, bonus: 5 },
];

export const VOUCHER_MAX_PER_USER = 1;

export function bonusFor(amount) {
  const tier = TOPUP_BONUS.find((t) => Number(amount) >= t.min);
  return tier?.bonus ?? 0;
}

export function rupiahFor(secoin) {
  return Math.max(0, Math.round(Number(secoin) || 0)) * SECOIN_RUPIAH;
}

// How much to top up so a purchase can go through; never below the minimum.
export function topupForShortfall(price, balance) {
  const short = Math.max(0, Number(price || 0) - Number(balance || 0));
  return Math.min(MAX_TOPUP, Math.max(MIN_TOPUP, short));
}

export function formatSeCoin(value) {
  return new Intl.NumberFormat('en-US').format(Number(value) || 0);
}
