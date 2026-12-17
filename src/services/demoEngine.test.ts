import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DemoEscrowEngine,
  type StorageLike,
  analyzeChatMessageDemo,
  analyzeDocumentDemo,
} from './demoEngine';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

test('DemoEscrowEngine seeds 3 SA deals and persists new deal creation', () => {
  const storage = createMemoryStorage();
  const engine = new DemoEscrowEngine(storage);

  const initial = engine.getDeals();
  assert.equal(initial.deals.length, 3);
  assert.equal(initial.summary.totalProtected, 20700); // 14500 + 6200

  const created = engine.createDeal({
    title: 'MacBook Air M3 (512GB)',
    priceZar: 18500,
    category: 'Electronics',
    handoverMode: 'In-Person Meetup',
    feeSplit: 'split_50_50',
  });

  assert.equal(created.deal.status, 'Funds Held');
  assert.match(created.deal.code, /^RMT-\d{4}$/);
  assert.equal(created.summary.totalProtected, 39200);

  // Reloading from the same storage keeps created deal
  const reloaded = new DemoEscrowEngine(storage).getDeals();
  assert.equal(reloaded.deals.length, 4);
  assert.equal(reloaded.deals[0].id, created.deal.id);
});

test('DemoEscrowEngine handles fund -> OTP release -> PayShap/RTC receipt and dispute freeze', () => {
  const storage = createMemoryStorage();
  const engine = new DemoEscrowEngine(storage);

  // Fund the PS5 deal (Awaiting Payment -> Funds Held)
  const funded = engine.fundDeal('deal-ps5-console');
  assert.equal(funded.deal.status, 'Funds Held');

  // Freeze blocks release
  const frozen = engine.freezeDeal('deal-ps5-console', 'Controller drift discovered');
  assert.equal(frozen.deal.status, 'Frozen');

  const now = Math.floor(1_760_000_000_000 / 60_000) * 60_000 + 5_000;
  const otpRes = engine.getOtp('deal-ps5-console', now);
  assert.match(otpRes.code, /^\d{6}$/);

  assert.throws(() => engine.releaseDeal('deal-ps5-console', otpRes.code, now), /frozen/i);

  // Unfreeze then release with active OTP
  const resumed = engine.unfreezeDeal('deal-ps5-console');
  assert.equal(resumed.deal.status, 'Funds Held');

  // Wrong OTP rejected
  assert.throws(() => engine.releaseDeal('deal-ps5-console', '000000', now), /Invalid or expired/i);

  // Valid OTP releases and creates PayShap Instant receipt (<= R10,000)
  const released = engine.releaseDeal('deal-ps5-console', otpRes.code, now);
  assert.equal(released.deal.status, 'Released');
  assert.ok(released.deal.payoutReceipt);
  assert.equal(released.deal.payoutReceipt.rail, 'PayShap Instant');
  assert.equal(released.deal.payoutReceipt.grossAmountZar, 7800);
});

test('DemoEscrowEngine Scam Shield blocks high-risk courier traps and warns on WhatsApp redirects', () => {
  const storage = createMemoryStorage();
  const engine = new DemoEscrowEngine(storage);

  const blocked = engine.sendChatMessage(
    'deal-iphone-15-pro',
    'Please pay R450 courier insurance via http://bit.ly/tcg-sa-claim and send your FNB EFT screenshot on WhatsApp first.',
    'buyer'
  );
  assert.equal(blocked.blocked, true);
  assert.ok(blocked.analysis.riskScore >= 70);
  assert.equal(blocked.analysis.severity, 'high');

  const warning = engine.sendChatMessage(
    'deal-iphone-15-pro',
    'Can you WhatsApp me on 082 555 1234 when you arrive?',
    'buyer'
  );
  assert.equal(warning.blocked, false);
  assert.ok(warning.analysis.riskScore >= 40 && warning.analysis.riskScore < 70);
  assert.equal(warning.analysis.severity, 'medium');

  const clean = analyzeChatMessageDemo(
    'Hi, I am at the Sandton City Protea Court security desk now.'
  );
  assert.equal(clean.severity, 'clean');
  assert.ok(clean.riskScore < 40);
});

test('DemoEscrowEngine PoP & IMEI forensic scanner scores samples and Luhn checksums accurately', () => {
  const forged = analyzeDocumentDemo({
    mimeType: 'image/png',
    dataBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk',
    fileName: 'sample-capitec-pop-tampered.png',
    expectedAmountZar: '14500',
  });
  assert.equal(forged.verdict, 'LIKELY FORGED');
  assert.ok(forged.riskScore >= 80);

  const clean = analyzeDocumentDemo({
    mimeType: 'image/png',
    dataBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk',
    fileName: 'sample-fnb-pop-clean.png',
    expectedAmountZar: '14500',
    manualImei: '356938035643809',
  });
  assert.equal(clean.verdict, 'CLEAN');
  assert.equal(clean.imeiLuhnValid, true);

  const badImei = analyzeDocumentDemo({
    mimeType: 'image/png',
    dataBase64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk',
    fileName: 'custom-phone-screen.png',
    manualImei: '356938035643800',
  });
  assert.equal(badImei.verdict, 'LIKELY FORGED');
  assert.equal(badImei.imeiLuhnValid, false);
});

test('DemoEscrowEngine resetDemoData restores initial 3 seed deals', () => {
  const storage = createMemoryStorage();
  const engine = new DemoEscrowEngine(storage);

  engine.createDeal({
    title: 'Sony WH-1000XM5',
    priceZar: 4500,
    category: 'Electronics',
    handoverMode: 'In-Person Meetup',
    feeSplit: 'buyer_pays',
  });
  assert.equal(engine.getDeals().deals.length, 4);

  const reset = engine.resetDemoData();
  assert.equal(reset.deals.length, 3);
  assert.equal(reset.summary.totalProtected, 20700);
});
