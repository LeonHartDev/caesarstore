import { supabase } from './supabase.js';
import { getCaptchaProof } from './captcha.js';

// All SeCoin mutations happen through RPCs that lock the wallet, check the email,
// consume a captcha proof and write an immutable ledger row. The browser never
// sends a balance.

export async function requestTopUp({ amount, method, requestId }) {
  const proof = await getCaptchaProof('topup');
  const { data, error } = await supabase.rpc('secoin_topup_request', {
    p_amount: amount,
    p_method: method,
    p_request: requestId,
    p_captcha: proof,
  });
  return { data, error };
}

export async function buyProduct({ productId, requestId, voucher }) {
  const proof = await getCaptchaProof('checkout');
  const { data, error } = await supabase.rpc('secoin_checkout', {
    p_product: productId,
    p_request: requestId,
    p_captcha: proof,
    p_voucher: voucher || null,
  });
  return { data, error };
}

export async function readPrompt(productId) {
  const { data, error } = await supabase.rpc('purchase_prompt', { p_product: productId });
  return { data, error };
}

export async function loadLedger(limit = 100) {
  const { data, error } = await supabase
    .from('secoin_transactions')
    .select('id,type,amount,status,reference,reason,created_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  return { data: data ?? [], error };
}

export async function loadTopUps() {
  const { data, error } = await supabase
    .from('payment_orders')
    .select('id,reference,secoin_amount,bonus_secoin,rupiah_amount,method,status,created_at,expires_at')
    .order('created_at', { ascending: false })
    .limit(50);
  return { data: data ?? [], error };
}

// Maps database error codes to calm, non-leaky UI copy.
export function explainRpcError(error) {
  const message = error?.message ?? '';
  if (/email_not_verified/.test(message)) return 'Verify your email before you can buy or top up.';
  if (/captcha_required|captcha_invalid/.test(message)) return 'Human verification expired. Please try again.';
  if (/insufficient_balance|insufficient balance/.test(message)) return 'Your SeCoin balance is too low for this order.';
  if (/rate_limited|rate limit/.test(message)) return 'Too many attempts. Wait a moment, then retry.';
  if (/voucher_invalid/.test(message)) return 'That voucher is not valid for this order.';
  if (/product_unavailable/.test(message)) return 'This product is not available anymore.';
  if (/too_many_pending/.test(message)) return 'You already have three open top-ups. Finish one first.';
  if (/invalid_amount/.test(message)) return 'Enter an amount inside the allowed range.';
  if (/authentication_required/.test(message)) return 'Sign in to continue.';
  if (/invalid_method/.test(message)) return 'Choose QRIS or WhatsApp.';
  return 'Something went wrong. Please try again.';
}
