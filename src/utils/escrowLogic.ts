import type { Deal, FeeSplit, ProtectedFundsSummary } from '../types/escrow';

export const ESCROW_FEE_RATE = 0.015; // 1.5%
export const TOTP_INTERVAL_MS = 60_000; // 60 seconds

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatZAR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = Math.abs(safe).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return safe < 0 ? `-R${formatted}` : `R${formatted}`;
}

export interface FeeBreakdown {
  itemPriceZar: number;
  totalFeeZar: number;
  buyerFeeZar: number;
  sellerFeeZar: number;
  buyerTotalZar: number;
  sellerNetPayoutZar: number;
}

export function calculateFeeBreakdown(priceZar: number, feeSplit: FeeSplit): FeeBreakdown {
  const safePrice = Math.max(0, roundCurrency(priceZar));
  const totalFeeZar = roundCurrency(safePrice * ESCROW_FEE_RATE);

  let buyerFeeZar = 0;
  let sellerFeeZar = 0;

  if (feeSplit === 'buyer_pays') {
    buyerFeeZar = totalFeeZar;
  } else if (feeSplit === 'seller_pays') {
    sellerFeeZar = totalFeeZar;
  } else {
    buyerFeeZar = roundCurrency(totalFeeZar / 2);
    sellerFeeZar = roundCurrency(totalFeeZar - buyerFeeZar);
  }

  return {
    itemPriceZar: safePrice,
    totalFeeZar,
    buyerFeeZar,
    sellerFeeZar,
    buyerTotalZar: roundCurrency(safePrice + buyerFeeZar),
    sellerNetPayoutZar: roundCurrency(safePrice - sellerFeeZar),
  };
}

export function calculateTotalProtectedFunds(deals: Deal[]): ProtectedFundsSummary {
  let heldTotal = 0;
  let inTransitTotal = 0;
  let frozenTotal = 0;
  let awaitingTotal = 0;
  let releasedTotal = 0;

  for (const deal of deals) {
    const amount = Number.isFinite(deal.priceZar) ? deal.priceZar : 0;
    switch (deal.status) {
      case 'Funds Held':
        heldTotal += amount;
        break;
      case 'In Transit':
        inTransitTotal += amount;
        break;
      case 'Frozen':
        frozenTotal += amount;
        break;
      case 'Awaiting Payment':
        awaitingTotal += amount;
        break;
      case 'Released':
        releasedTotal += amount;
        break;
    }
  }

  return {
    totalProtected: roundCurrency(heldTotal + inTransitTotal + frozenTotal),
    heldTotal: roundCurrency(heldTotal),
    inTransitTotal: roundCurrency(inTransitTotal),
    frozenTotal: roundCurrency(frozenTotal),
    awaitingTotal: roundCurrency(awaitingTotal),
    releasedTotal: roundCurrency(releasedTotal),
  };
}

export function validateImeiLuhn(rawImei: string): {
  valid: boolean;
  normalized: string;
  reason: string;
} {
  const normalized = rawImei.replace(/[\s-]/g, '').trim();
  if (!normalized) {
    return { valid: false, normalized: '', reason: 'No IMEI provided.' };
  }
  if (!/^\d{15}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      reason: `Expected 15 numeric digits (received ${normalized.length}).`,
    };
  }

  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let digit = Number(normalized[i]);
    // Standard IMEI Luhn doubles every second digit from the right (indices 1, 3, ..., 13)
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
  }

  const valid = sum % 10 === 0;
  return {
    valid,
    normalized,
    reason: valid
      ? 'Valid 15-digit IMEI Luhn checksum.'
      : 'Failed 15-digit IMEI Luhn checksum — potential tampered or invalid serial.',
  };
}

function hashWindow(secret: string, windowIndex: number): number {
  const input = `${secret}::${windowIndex}::vetto-sa`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  const combined = (h1 ^ ((h2 << 13) | (h2 >>> 19))) >>> 0;
  return combined % 1_000_000;
}

export function generateTotpCode(
  secret: string,
  timestampMs: number = Date.now()
): { code: string; secondsRemaining: number; windowIndex: number } {
  const windowIndex = Math.floor(timestampMs / TOTP_INTERVAL_MS);
  const elapsedInWindowMs = timestampMs % TOTP_INTERVAL_MS;
  const secondsRemaining = Math.max(
    1,
    60 - Math.floor(elapsedInWindowMs / 1000)
  );
  const code = String(hashWindow(secret, windowIndex)).padStart(6, '0');

  return { code, secondsRemaining, windowIndex };
}

export function verifyTotpCode(
  secret: string,
  candidateCode: string,
  timestampMs: number = Date.now()
): boolean {
  const cleaned = candidateCode.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(cleaned)) {
    return false;
  }

  const current = generateTotpCode(secret, timestampMs);
  if (cleaned === current.code) {
    return true;
  }

  // Allow 5s grace period at the start of a new 60s window
  const elapsedInWindowMs = timestampMs % TOTP_INTERVAL_MS;
  if (elapsedInWindowMs <= 5000 && current.windowIndex > 0) {
    const prevCode = String(hashWindow(secret, current.windowIndex - 1)).padStart(6, '0');
    return cleaned === prevCode;
  }

  return false;
}

export function buildShareableDealLink(dealCode: string): string {
  const cleanCode = dealCode.trim().toUpperCase();
  return `https://vetto.co.za/d/${cleanCode}`;
}

export function getDealProgressStep(status: Deal['status']): 1 | 2 | 3 {
  if (status === 'Released') return 3;
  if (status === 'Funds Held' || status === 'In Transit' || status === 'Frozen') return 2;
  return 1;
}
