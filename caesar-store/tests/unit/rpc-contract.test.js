import { describe, expect, test, vi, beforeEach } from 'vitest';

// The SeCoin helpers must hit the exact RPC signatures the database exposes.
const rpc = vi.fn();
const getSession = vi.fn();

vi.mock('../../src/lib/supabase.js', () => ({
  supabase: { rpc: (...args) => rpc(...args), auth: { getSession: (...args) => getSession(...args) } },
}));

vi.mock('../../src/lib/captcha.js', () => ({
  getCaptchaProof: vi.fn(async () => '11111111-1111-4111-8111-111111111111'),
}));

const { requestTopUp, buyProduct, readPrompt, explainRpcError } = await import('../../src/lib/secoin.js');
const { getCaptchaProof } = await import('../../src/lib/captcha.js');

beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: { ok: true }, error: null });
});

describe('SeCoin RPC contract', () => {
  test('top-up sends amount, method and a single-use proof', async () => {
    await requestTopUp({ amount: 50, method: 'qris', requestId: 'req-1' });
    expect(getCaptchaProof).toHaveBeenCalledWith('topup');
    expect(rpc).toHaveBeenCalledWith('secoin_topup_request', {
      p_amount: 50,
      p_method: 'qris',
      p_request: 'req-1',
      p_captcha: '11111111-1111-4111-8111-111111111111',
    });
  });

  test('checkout uses the product uuid and omits an empty voucher', async () => {
    await buyProduct({ productId: 'p-1', requestId: 'req-2', voucher: '' });
    expect(getCaptchaProof).toHaveBeenCalledWith('checkout');
    expect(rpc).toHaveBeenCalledWith('secoin_checkout', {
      p_product: 'p-1',
      p_request: 'req-2',
      p_captcha: '11111111-1111-4111-8111-111111111111',
      p_voucher: null,
    });
  });

  test('prompt reads go through purchase_prompt', async () => {
    await readPrompt('p-1');
    expect(rpc).toHaveBeenCalledWith('purchase_prompt', { p_product: 'p-1' });
  });
});

describe('RPC error copy', () => {
  test('maps database errors to calm messages without leaking details', () => {
    expect(explainRpcError({ message: 'email_not_verified' })).toMatch(/verify your email/i);
    expect(explainRpcError({ message: 'captcha_required' })).toMatch(/verification expired/i);
    expect(explainRpcError({ message: 'insufficient_balance' })).toMatch(/balance is too low/i);
    expect(explainRpcError({ message: 'rate_limited' })).toMatch(/too many attempts/i);
    expect(explainRpcError({ message: 'voucher_invalid' })).toMatch(/voucher/i);
    expect(explainRpcError({ message: 'authentication_required' })).toMatch(/sign in/i);
    expect(explainRpcError({ message: 'whatever' })).toMatch(/something went wrong/i);
    // Never echo SQL or internal identifiers back to the user.
    expect(explainRpcError({ message: 'duplicate key value violates unique constraint' })).not.toMatch(/constraint/i);
  });
});
