import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildShareableDealLink,
  calculateFeeBreakdown,
  calculateTotalProtectedFunds,
  formatZAR,
  generateTotpCode,
  getDealProgressStep,
  validateImeiLuhn,
  verifyTotpCode,
} from './escrowLogic';
import { SEED_DEALS } from '../data/seedDeals';

test('formatZAR formats South African Rand with comma separators and two decimals', () => {
  assert.equal(formatZAR(14500), 'R14,500.00');
  assert.equal(formatZAR(6200.5), 'R6,200.50');
  assert.equal(formatZAR(0), 'R0.00');
});

test('calculateFeeBreakdown computes 1.5% escrow fee across all three fee split modes', () => {
  const buyerPays = calculateFeeBreakdown(10000, 'buyer_pays');
  assert.equal(buyerPays.totalFeeZar, 150);
  assert.equal(buyerPays.buyerTotalZar, 10150);
  assert.equal(buyerPays.sellerNetPayoutZar, 10000);

  const sellerPays = calculateFeeBreakdown(10000, 'seller_pays');
  assert.equal(sellerPays.totalFeeZar, 150);
  assert.equal(sellerPays.buyerTotalZar, 10000);
  assert.equal(sellerPays.sellerNetPayoutZar, 9850);

  const split = calculateFeeBreakdown(10000, 'split_50_50');
  assert.equal(split.totalFeeZar, 150);
  assert.equal(split.buyerFeeZar, 75);
  assert.equal(split.sellerFeeZar, 75);
  assert.equal(split.buyerTotalZar, 10075);
  assert.equal(split.sellerNetPayoutZar, 9925);
});

test('calculateTotalProtectedFunds aggregates held and in-transit deals excluding awaiting payment and released', () => {
  const summary = calculateTotalProtectedFunds(SEED_DEALS);
  assert.equal(summary.heldTotal, 14500);
  assert.equal(summary.inTransitTotal, 6200);
  assert.equal(summary.awaitingTotal, 7800);
  assert.equal(summary.totalProtected, 20700);
});

test('validateImeiLuhn verifies valid 15-digit IMEI and rejects tampered checksums', () => {
  const valid = validateImeiLuhn('356938035643809');
  assert.equal(valid.valid, true);
  assert.equal(valid.normalized, '356938035643809');

  const tampered = validateImeiLuhn('356938035643800');
  assert.equal(tampered.valid, false);

  const short = validateImeiLuhn('1234567890');
  assert.equal(short.valid, false);
});

test('generateTotpCode and verifyTotpCode rotate every 60s and allow 5s rollover grace', () => {
  const secret = 'secret-rmt-4082';
  const t0 = Math.floor(1_760_000_000_000 / 60_000) * 60_000; // aligned to window boundary
  const first = generateTotpCode(secret, t0 + 10_000);
  assert.match(first.code, /^\d{6}$/);
  assert.equal(first.secondsRemaining, 50);
  assert.equal(verifyTotpCode(secret, first.code, t0 + 12_000), true);
  assert.equal(verifyTotpCode(secret, '000000', t0 + 12_000), first.code === '000000');

  // Next 60s window
  const nextWindowTime = t0 + 60_000;
  const second = generateTotpCode(secret, nextWindowTime + 2_000);
  assert.notEqual(second.code, first.code);
  // Grace period within first 5 seconds of new window
  assert.equal(verifyTotpCode(secret, first.code, nextWindowTime + 2_000), true);
  // Outside 5s grace period
  assert.equal(verifyTotpCode(secret, first.code, nextWindowTime + 10_000), false);
});

test('buildShareableDealLink and getDealProgressStep return expected values', () => {
  assert.equal(buildShareableDealLink('rmt-8921'), 'https://vetto.co.za/d/RMT-8921');
  assert.equal(getDealProgressStep('Awaiting Payment'), 1);
  assert.equal(getDealProgressStep('Funds Held'), 2);
  assert.equal(getDealProgressStep('Released'), 3);
});
