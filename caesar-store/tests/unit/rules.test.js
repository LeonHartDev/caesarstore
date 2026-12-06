import { describe, expect, test } from 'vitest';
import {
  MIN_TOPUP, MAX_TOPUP, TOPUP_BONUS, SECOIN_RUPIAH,
  topupForShortfall, bonusFor, rupiahFor, formatSeCoin,
} from '../../src/config/secoin.js';
import {
  validateEmail, validateUsername, validatePassword, normalizeEmail,
  passwordStrength, GENERIC_AUTH_ERROR,
} from '../../src/lib/rules.js';

describe('SeCoin economics', () => {
  test('has one fixed rupiah value', () => {
    expect(SECOIN_RUPIAH).toBe(1000);
    expect(rupiahFor(50)).toBe(50000);
    expect(rupiahFor(0)).toBe(0);
    expect(rupiahFor(-5)).toBe(0);
  });

  test('shortfall top-up respects minimum, maximum and completed balances', () => {
    expect(topupForShortfall(50, 30)).toBe(20);
    expect(topupForShortfall(50, 49)).toBe(MIN_TOPUP);
    expect(topupForShortfall(MAX_TOPUP + 100, 0)).toBe(MAX_TOPUP);
    expect(topupForShortfall(10, 10)).toBe(MIN_TOPUP);
  });

  test('bonus tiers pick the highest reached threshold', () => {
    expect(TOPUP_BONUS.map((tier) => tier.min)).toEqual([500, 100, 50]);
    expect(bonusFor(10)).toBe(0);
    expect(bonusFor(49)).toBe(0);
    expect(bonusFor(50)).toBe(5);
    expect(bonusFor(99)).toBe(5);
    expect(bonusFor(100)).toBe(15);
    expect(bonusFor(499)).toBe(15);
    expect(bonusFor(500)).toBe(100);
  });

  test('formats grouped amounts and tolerates junk', () => {
    expect(formatSeCoin(12345)).toBe('12,345');
    expect(formatSeCoin(undefined)).toBe('0');
  });
});

describe('auth validation', () => {
  test('emails are normalised and validated', () => {
    expect(normalizeEmail('  Someone@Example.COM ')).toBe('someone@example.com');
    expect(validateEmail('someone@example.com')).toBe('');
    expect(validateEmail('')).not.toBe('');
    expect(validateEmail('not-an-email')).not.toBe('');
    expect(validateEmail(`${'a'.repeat(250)}@x.io`)).not.toBe('');
  });

  test('usernames are lowercase, 3-20 characters', () => {
    expect(validateUsername('putra')).toBe('');
    expect(validateUsername('ab')).not.toBe('');
    expect(validateUsername('Putra')).not.toBe('');
    expect(validateUsername('a'.repeat(21))).not.toBe('');
  });

  test('passwords need length and mixed case', () => {
    expect(validatePassword('short1A')).not.toBe('');
    expect(validatePassword('lowercaseonly1')).not.toBe('');
    expect(validatePassword('GoodPassword1')).toBe('');
    expect(validatePassword('Good Password 1')).toBe('');
  });

  test('strength grows with length and character classes', () => {
    expect(passwordStrength('abc')).toBe(0);
    expect(passwordStrength('GoodPassword1')).toBeGreaterThanOrEqual(2);
    expect(passwordStrength('VeryLongPassword123!')).toBe(4);
  });

  test('generic auth copy never confirms an account exists', () => {
    expect(GENERIC_AUTH_ERROR).not.toMatch(/not found|does not exist/i);
    expect(GENERIC_AUTH_ERROR).toMatch(/email and password/i);
  });
});
