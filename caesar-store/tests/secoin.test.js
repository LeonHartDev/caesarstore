import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MIN_TOPUP, MAX_TOPUP, SECOIN_ENABLED, SECOIN_CHECKOUT_ENABLED, topupForShortfall } from '../src/config/secoin.js';

test('shortfall respects top-up limits', () => {
  assert.equal(topupForShortfall(50, 30), 20);
  assert.equal(topupForShortfall(50, 49), MIN_TOPUP);
  assert.equal(topupForShortfall(MAX_TOPUP + 100, 0), MAX_TOPUP);
});

test('money flows remain disabled until reviewed', () => {
  assert.equal(SECOIN_ENABLED, false);
  assert.equal(SECOIN_CHECKOUT_ENABLED, false);
});
