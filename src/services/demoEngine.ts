import { SA_SAFE_ZONES, SEED_DEALS } from '../data/seedDeals';
import type {
  ChatMessage,
  Deal,
  DealCategory,
  FeeSplit,
  HandoverMode,
  ProtectedFundsSummary,
  ScamAnalysis,
  ScannerAnalysisResult,
  UserRoleView,
} from '../types/escrow';
import {
  buildShareableDealLink,
  calculateFeeBreakdown,
  calculateTotalProtectedFunds,
  generateTotpCode,
  roundCurrency,
  validateImeiLuhn,
  verifyTotpCode,
} from '../utils/escrowLogic';

export const DEMO_STORAGE_KEY = 'vetto_pwa_demo_deals_v1';

const ALLOWED_CATEGORIES: DealCategory[] = ['Electronics', 'Vehicle', 'Appliance', 'General'];
const ALLOWED_HANDOVER: HandoverMode[] = ['In-Person Meetup', 'Courier (The Courier Guy)'];
const ALLOWED_FEE_SPLITS: FeeSplit[] = ['buyer_pays', 'seller_pays', 'split_50_50'];

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface CreateDealInput {
  title: string;
  priceZar: number;
  category: DealCategory;
  imeiOrSerial?: string;
  handoverMode: HandoverMode;
  feeSplit: FeeSplit;
  sellerName?: string;
  buyerName?: string;
  safeZoneId?: string;
}

export interface AnalyzeDocumentInput {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf';
  dataBase64: string;
  fileName?: string;
  expectedAmountZar?: string;
  expectedBank?: string;
  manualImei?: string;
}

export interface OtpResponse {
  dealId: string;
  code: string;
  secondsRemaining: number;
  qrPayload: string;
}

export interface ChatResponse {
  blocked: boolean;
  message?: ChatMessage;
  analysis: ScamAnalysis;
  deal: Deal;
}

function getDefaultStorage(): StorageLike | null {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

function randomId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function randomDigits(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function buildDemoShareLink(dealCode: string): string {
  const cleanCode = dealCode.trim().toUpperCase();
  if (typeof window !== 'undefined' && window.location && window.location.origin !== 'null') {
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    return `${baseUrl}?deal=${encodeURIComponent(cleanCode)}`;
  }
  return buildShareableDealLink(cleanCode);
}

function cloneSeedDeals(): Deal[] {
  return SEED_DEALS.map((deal) => ({
    ...deal,
    shareLink: buildDemoShareLink(deal.code),
    safeZone: { ...deal.safeZone },
    payoutReceipt: deal.payoutReceipt ? { ...deal.payoutReceipt } : undefined,
    messages: deal.messages.map((msg) => ({
      ...msg,
      analysis: { ...msg.analysis },
    })),
  }));
}

export function analyzeChatMessageDemo(text: string): ScamAnalysis {
  const normalized = text.trim();
  const lower = normalized.toLowerCase();

  const hasUrl = /(https?:\/\/|www\.|bit\.ly|tinyurl\.com|t\.co\/|shorturl)/i.test(normalized);
  const hasCourierTrap =
    /(courier\s+(insurance|fee|deposit|tax)|insurance\s+fee|refundable\s+(insurance|fee|deposit)|driver\s+fee|pay\s+r?\s?\d+\s*(for|to)?\s*(courier|insurance))/i.test(
      lower
    );
  const hasOtpHarvest =
    /(send|share|give|whatsapp|text)\s+(me\s+)?(the\s+|your\s+)?(otp|pin|code|cvv|handover\s+code)/i.test(
      lower
    ) || /(release\s+(the\s+)?funds?\s+(first|now|before)|bypass\s+escrow|cancel\s+escrow|skip\s+vetto)/i.test(lower);
  const hasFakePopRequest =
    /(eft\s+screenshot|pop\s+screenshot|proof\s+of\s+payment\s+on\s+whatsapp|send\s+(your\s+)?(fnb|capitec|absa|nedbank|standard\s+bank)\s+(eft|pop|screenshot)|pay\s+directly\s+to\s+my\s+(fnb|capitec|bank|account))/i.test(
      lower
    );
  const hasOffPlatform =
    /(whatsapp|telegram|signal|dm\s+me|inbox\s+me|call\s+me\s+on|my\s+number\s+is|\b0[678]\d[\s-]?\d{3}[\s-]?\d{4}\b)/i.test(
      lower
    );
  const hasUrgency =
    /(urgent|hurry|right\s+now|immediately|act\s+fast|someone\s+else\s+is\s+buying)/i.test(lower);

  const highSignals: string[] = [];
  let riskScore = 6;

  if (hasCourierTrap) {
    riskScore = Math.max(riskScore, 88);
    highSignals.push('Advance-Fee Courier Insurance Trap');
  }
  if (hasUrl) {
    riskScore = Math.max(riskScore, hasCourierTrap || hasFakePopRequest ? 95 : 82);
    highSignals.push('Suspicious External / Phishing Link');
  }
  if (hasOtpHarvest) {
    riskScore = Math.max(riskScore, 92);
    highSignals.push('Premature OTP / Escrow Release Coercion');
  }
  if (hasFakePopRequest) {
    riskScore = Math.max(riskScore, 86);
    highSignals.push('Fake EFT / Off-Platform PoP Request');
  }

  if (highSignals.length > 0) {
    if (hasOffPlatform) {
      riskScore = Math.min(99, riskScore + 4);
    }
    return {
      riskScore,
      severity: 'high',
      tacticDetected: highSignals.join(' + '),
      explanation:
        'This message matches a known South African marketplace fraud pattern (advance-fee courier insurance, external phishing link, fake EFT screenshot request, or premature OTP coercion).',
      recommendedAction:
        'Keep all payments and communication inside Vetto. Never click external payment links or share your 6-digit Handover OTP before inspecting the item.',
    };
  }

  if (hasOffPlatform || hasUrgency) {
    const score = hasOffPlatform && hasUrgency ? 62 : hasOffPlatform ? 54 : 46;
    return {
      riskScore: score,
      severity: 'medium',
      tacticDetected: hasOffPlatform
        ? 'Off-Platform Communication Redirect'
        : 'Artificial Urgency / Pressure Tactic',
      explanation: hasOffPlatform
        ? 'Moving chat to WhatsApp, phone, or private messaging removes Vetto Scam Shield monitoring and audit trails.'
        : 'High-pressure urgency is often used to rush buyers past proper IMEI and item inspection.',
      recommendedAction:
        'Stay inside the Vetto Deal Room and take your time inspecting the item at a verified CCTV Safe-Zone.',
    };
  }

  return {
    riskScore: 6,
    severity: 'clean',
    tacticDetected: 'None',
    explanation: 'Standard handover coordination with no South African marketplace scam markers detected.',
    recommendedAction: 'Proceed with in-person or courier inspection before releasing funds.',
  };
}

export function analyzeDocumentDemo(input: AnalyzeDocumentInput): ScannerAnalysisResult {
  const fileNameLower = (input.fileName || '').toLowerCase();
  const isCleanSample = fileNameLower.includes('sample-fnb-pop-clean');
  const isTamperedSample =
    fileNameLower.includes('sample-capitec-pop-tampered') ||
    fileNameLower.includes('tampered') ||
    fileNameLower.includes('forged');

  const imeiCheck = input.manualImei?.trim()
    ? validateImeiLuhn(input.manualImei.trim())
    : null;

  if (isTamperedSample) {
    const flags: string[] = [
      'Amount field ("R 14,500.00") uses a mismatched serif italic font rendered over a patched light-grey rectangle.',
      'Payment method states "Future-Dated / Pending Notification" rather than irrevocable Real-Time Clearing (RTC).',
      'Reference code "CAP-0000-EDIT" does not match valid Capitec Bank clearing reference formatting.',
      'Footer instructs waiting 48 hours after courier release — classic SA fake-PoP courier scam indicator.',
    ];

    if (imeiCheck) {
      flags.push(
        imeiCheck.valid
          ? `Provided IMEI ${imeiCheck.normalized} passed 15-digit Luhn checksum verification.`
          : `Provided IMEI ${imeiCheck.normalized || input.manualImei}: ${imeiCheck.reason}`
      );
    }

    const riskScore = imeiCheck && !imeiCheck.valid ? 96 : 89;

    return {
      riskScore,
      verdict: 'LIKELY FORGED',
      detectedDocumentType: 'SA Bank Proof of Payment (Capitec)',
      detectedBank: 'Capitec',
      detectedAmountZar: 'R 14,500.00',
      extractedImei: imeiCheck ? imeiCheck.normalized || 'Invalid' : 'Not Applicable',
      imeiLuhnValid: imeiCheck ? imeiCheck.valid : null,
      imeiValidationReason: imeiCheck ? imeiCheck.reason : 'No IMEI detected in document.',
      summary:
        'High-confidence visual tampering detected: mismatched serif typography over a masked amount patch and non-final future-dated EFT wording. Do not hand over goods based on this PoP.',
      forensicFlags: flags,
    };
  }

  if (isCleanSample) {
    const flags: string[] = [
      'Consistent sans-serif typography, baseline alignment, and universal FNB branch code (250655).',
      'Confirms Immediate Real-Time Clearing (RTC) settlement to Vetto Clearing Trust with reference FNB-RTC-8841209.',
    ];

    let riskScore = 11;
    let verdict: ScannerAnalysisResult['verdict'] = 'CLEAN';

    if (input.expectedBank && input.expectedBank.toLowerCase() !== 'fnb') {
      riskScore = Math.max(riskScore, 58);
      verdict = 'SUSPICIOUS';
      flags.push(
        `Bank mismatch: expected ${input.expectedBank}, but document header identifies First National Bank (FNB).`
      );
    }

    if (input.expectedAmountZar) {
      const expectedNum = Number(input.expectedAmountZar.replace(/[^\d.]/g, ''));
      if (Number.isFinite(expectedNum) && Math.abs(expectedNum - 14500) > 0.01) {
        riskScore = Math.max(riskScore, 64);
        verdict = 'SUSPICIOUS';
        flags.push(
          `Amount mismatch: expected R${expectedNum.toLocaleString('en-US', { minimumFractionDigits: 2 })}, document shows R 14,500.00.`
        );
      }
    }

    if (imeiCheck) {
      if (!imeiCheck.valid) {
        riskScore = Math.max(riskScore, 78);
        verdict = 'LIKELY FORGED';
        flags.push(`Manual IMEI failed Luhn checksum: ${imeiCheck.reason}`);
      } else {
        flags.push(`Manual IMEI ${imeiCheck.normalized} passed 15-digit Luhn checksum.`);
      }
    }

    return {
      riskScore,
      verdict,
      detectedDocumentType: 'SA Bank Proof of Payment (FNB RTC)',
      detectedBank: 'FNB',
      detectedAmountZar: 'R 14,500.00',
      extractedImei: imeiCheck ? imeiCheck.normalized || 'Invalid' : 'Not Applicable',
      imeiLuhnValid: imeiCheck ? imeiCheck.valid : null,
      imeiValidationReason: imeiCheck ? imeiCheck.reason : 'No IMEI detected in document.',
      summary:
        verdict === 'CLEAN'
          ? 'Document layout, FNB RTC reference structure, and cleared ZAR amount appear consistent with no obvious forgery indicators.'
          : 'Document structure looks consistent with FNB, but metadata discrepancies were flagged against your expected deal values.',
      forensicFlags: flags,
    };
  }

  // General user-uploaded file in offline/static GitHub Pages demo mode
  const detectedBank =
    input.expectedBank ||
    (fileNameLower.includes('fnb')
      ? 'FNB'
      : fileNameLower.includes('capitec')
        ? 'Capitec'
        : fileNameLower.includes('absa')
          ? 'Absa'
          : fileNameLower.includes('standard')
            ? 'Standard Bank'
            : fileNameLower.includes('nedbank')
              ? 'Nedbank'
              : 'Unverified SA Bank');

  const estimatedBytes = Math.round((input.dataBase64.length * 3) / 4);
  const isPdf = input.mimeType === 'application/pdf';
  const flags: string[] = [
    `Inspected ${isPdf ? 'PDF document' : input.mimeType.replace('image/', '').toUpperCase() + ' image'} (${Math.max(1, Math.round(estimatedBytes / 1024))} KB) in offline PWA demo mode.`,
    'Always confirm cleared funds directly inside your Vetto Deal Room rather than trusting standalone EFT screenshots.',
  ];

  let riskScore = 24;
  let verdict: ScannerAnalysisResult['verdict'] = 'CLEAN';

  if (imeiCheck) {
    if (!imeiCheck.valid) {
      riskScore = 82;
      verdict = 'LIKELY FORGED';
      flags.unshift(`IMEI check failed: ${imeiCheck.reason}`);
    } else {
      flags.unshift(`IMEI ${imeiCheck.normalized} passed 15-digit Luhn checksum validation.`);
    }
  } else if (estimatedBytes < 4096) {
    riskScore = 48;
    verdict = 'SUSPICIOUS';
    flags.unshift('Unusually small file size may indicate a cropped or heavily re-compressed screenshot.');
  }

  return {
    riskScore,
    verdict,
    detectedDocumentType: imeiCheck
      ? 'Device IMEI / Proof of Payment Upload'
      : isPdf
        ? 'Bank Notification PDF'
        : 'Proof of Payment Screenshot',
    detectedBank,
    detectedAmountZar: input.expectedAmountZar
      ? `R ${input.expectedAmountZar.replace(/^R\s*/i, '')}`
      : 'Verify in Deal Room',
    extractedImei: imeiCheck ? imeiCheck.normalized || 'Invalid' : 'Not Detected',
    imeiLuhnValid: imeiCheck ? imeiCheck.valid : null,
    imeiValidationReason: imeiCheck
      ? imeiCheck.reason
      : 'Enter a 15-digit IMEI above to run cryptographic Luhn validation.',
    summary:
      verdict === 'LIKELY FORGED'
        ? 'Invalid 15-digit IMEI Luhn checksum detected. Do not release escrow funds until the physical device IMEI (*#06#) is verified.'
        : 'Offline PWA demo scan complete. Try the built-in "Sample FNB PoP" or "Sample Tampered PoP" buttons to test full forgery detection, or connect the Node.js Gemini server for live multimodal OCR.',
    forensicFlags: flags,
  };
}

export class DemoEscrowEngine {
  private storage: StorageLike | null;
  private memoryFallback: Deal[] | null = null;

  constructor(storage?: StorageLike | null) {
    this.storage = storage === undefined ? getDefaultStorage() : storage;
  }

  private readDeals(): Deal[] {
    if (this.storage) {
      try {
        const raw = this.storage.getItem(DEMO_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed as Deal[];
          }
        }
      } catch {
        // Corrupted localStorage payload -> re-seed cleanly
      }
      const seeded = cloneSeedDeals();
      this.writeDeals(seeded);
      return seeded;
    }

    if (!this.memoryFallback) {
      this.memoryFallback = cloneSeedDeals();
    }
    return this.memoryFallback;
  }

  private writeDeals(deals: Deal[]): void {
    if (this.storage) {
      try {
        this.storage.setItem(DEMO_STORAGE_KEY, JSON.stringify(deals));
      } catch {
        this.memoryFallback = deals;
      }
    } else {
      this.memoryFallback = deals;
    }
  }

  getDeals(): { deals: Deal[]; summary: ProtectedFundsSummary } {
    const deals = this.readDeals();
    return {
      deals,
      summary: calculateTotalProtectedFunds(deals),
    };
  }

  resetDemoData(): { deals: Deal[]; summary: ProtectedFundsSummary } {
    const seeded = cloneSeedDeals();
    if (this.storage) {
      this.storage.removeItem(DEMO_STORAGE_KEY);
    }
    this.writeDeals(seeded);
    return {
      deals: seeded,
      summary: calculateTotalProtectedFunds(seeded),
    };
  }

  createDeal(input: CreateDealInput): { deal: Deal; summary: ProtectedFundsSummary } {
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    if (title.length < 3 || title.length > 100) {
      throw new Error('Item title must be between 3 and 100 characters.');
    }

    const numericPrice = Number(input.priceZar);
    if (!Number.isFinite(numericPrice) || numericPrice < 50 || numericPrice > 2_000_000) {
      throw new Error('Price in ZAR must be between R50.00 and R2,000,000.00.');
    }

    if (!ALLOWED_CATEGORIES.includes(input.category)) {
      throw new Error('Invalid deal category.');
    }
    if (!ALLOWED_HANDOVER.includes(input.handoverMode)) {
      throw new Error('Invalid handover mode.');
    }
    if (!ALLOWED_FEE_SPLITS.includes(input.feeSplit)) {
      throw new Error('Invalid fee split option.');
    }

    const existing = this.readDeals();
    let code = '';
    do {
      code = `RMT-${randomDigits(1000, 9999)}`;
    } while (existing.some((d) => d.code === code));

    const safeZone =
      SA_SAFE_ZONES.find((z) => z.id === input.safeZoneId) ?? SA_SAFE_ZONES[0];

    const dealId = randomId('deal');
    const sellerName = input.sellerName?.trim().slice(0, 60) || 'You (Seller)';
    const buyerName = input.buyerName?.trim().slice(0, 60) || 'Verified SA Buyer';
    const nowIso = new Date().toISOString();

    const newDeal: Deal = {
      id: dealId,
      code,
      title,
      priceZar: roundCurrency(numericPrice),
      category: input.category,
      imeiOrSerial: input.imeiOrSerial?.trim() ? input.imeiOrSerial.trim().slice(0, 40) : undefined,
      handoverMode: input.handoverMode,
      status: 'Funds Held',
      feeSplit: input.feeSplit,
      shareLink: buildDemoShareLink(code),
      sellerName,
      buyerName,
      safeZone: { ...safeZone },
      totpSecret: `demo-${code.toLowerCase()}-${randomId('sec')}`,
      createdAt: nowIso,
      fundedAt: nowIso,
      messages: [
        {
          id: randomId('msg'),
          dealId,
          senderRole: 'seller',
          senderName: sellerName,
          text: `Escrow deal ${code} created for ${title}. Ready for verified ${input.handoverMode.toLowerCase()}.`,
          createdAt: nowIso,
          analysis: {
            riskScore: 2,
            severity: 'clean',
            tacticDetected: 'None',
            explanation: 'Initial deal creation notice.',
            recommendedAction: 'Keep all handover coordination inside this Deal Room.',
          },
        },
      ],
    };

    const nextDeals = [newDeal, ...existing];
    this.writeDeals(nextDeals);
    return {
      deal: newDeal,
      summary: calculateTotalProtectedFunds(nextDeals),
    };
  }

  private getDealOrThrow(dealId: string): { deals: Deal[]; index: number; deal: Deal } {
    const deals = this.readDeals();
    const index = deals.findIndex((d) => d.id === dealId);
    if (index === -1) {
      throw new Error('Deal not found.');
    }
    return { deals, index, deal: deals[index] };
  }

  getOtp(dealId: string, nowMs: number = Date.now()): OtpResponse {
    const { deal } = this.getDealOrThrow(dealId);
    const totp = generateTotpCode(deal.totpSecret, nowMs);
    const qrPayload = JSON.stringify({
      platform: 'Vetto',
      dealCode: deal.code,
      otp: totp.code,
      window: totp.windowIndex,
      amountZar: deal.priceZar,
    });
    return {
      dealId: deal.id,
      code: totp.code,
      secondsRemaining: totp.secondsRemaining,
      qrPayload,
    };
  }

  fundDeal(dealId: string): { deal: Deal; summary: ProtectedFundsSummary } {
    const { deals, index, deal } = this.getDealOrThrow(dealId);
    if (deal.status !== 'Awaiting Payment') {
      throw new Error(`Deal is already ${deal.status}.`);
    }
    const updated: Deal = {
      ...deal,
      status: deal.handoverMode === 'Courier (The Courier Guy)' ? 'In Transit' : 'Funds Held',
      fundedAt: new Date().toISOString(),
    };
    const nextDeals = [...deals];
    nextDeals[index] = updated;
    this.writeDeals(nextDeals);
    return {
      deal: updated,
      summary: calculateTotalProtectedFunds(nextDeals),
    };
  }

  updateSafeZone(dealId: string, safeZoneId: string): { deal: Deal } {
    const { deals, index, deal } = this.getDealOrThrow(dealId);
    const safeZone = SA_SAFE_ZONES.find((z) => z.id === safeZoneId);
    if (!safeZone) {
      throw new Error('Invalid safe zone selected.');
    }
    const updated: Deal = { ...deal, safeZone: { ...safeZone } };
    const nextDeals = [...deals];
    nextDeals[index] = updated;
    this.writeDeals(nextDeals);
    return { deal: updated };
  }

  releaseDeal(
    dealId: string,
    otp: string,
    nowMs: number = Date.now()
  ): { deal: Deal; summary: ProtectedFundsSummary } {
    const { deals, index, deal } = this.getDealOrThrow(dealId);
    if (deal.status === 'Frozen') {
      throw new Error(
        'Funds are frozen due to an active dispute. Release is locked until resolved.'
      );
    }
    if (deal.status === 'Released') {
      throw new Error('Funds have already been released.');
    }
    if (deal.status === 'Awaiting Payment') {
      throw new Error('Buyer must fund the escrow deal before release.');
    }

    if (!verifyTotpCode(deal.totpSecret, otp.trim(), nowMs)) {
      throw new Error(
        'Invalid or expired 6-digit Handover OTP. Ask the seller for the active code.'
      );
    }

    const fees = calculateFeeBreakdown(deal.priceZar, deal.feeSplit);
    const nowIso = new Date().toISOString();
    const updated: Deal = {
      ...deal,
      status: 'Released',
      releasedAt: nowIso,
      payoutReceipt: {
        referenceId: `PSH-${randomDigits(100000, 999999)}`,
        rail: fees.sellerNetPayoutZar <= 10000 ? 'PayShap Instant' : 'RTC (Real-Time Clearing)',
        grossAmountZar: deal.priceZar,
        feeDeductedZar: fees.sellerFeeZar,
        netPayoutZar: fees.sellerNetPayoutZar,
        recipientBank: 'FNB / Capitec Instant Proxy',
        settledAt: nowIso,
      },
    };

    const nextDeals = [...deals];
    nextDeals[index] = updated;
    this.writeDeals(nextDeals);
    return {
      deal: updated,
      summary: calculateTotalProtectedFunds(nextDeals),
    };
  }

  freezeDeal(dealId: string, reason?: string): { deal: Deal; summary: ProtectedFundsSummary } {
    const { deals, index, deal } = this.getDealOrThrow(dealId);
    if (deal.status === 'Released') {
      throw new Error('Cannot freeze a deal that has already been released.');
    }
    const updated: Deal = {
      ...deal,
      status: 'Frozen',
      frozenReason:
        reason?.trim().slice(0, 200) ||
        'Dispute opened during inspection — automated escrow release paused.',
    };
    const nextDeals = [...deals];
    nextDeals[index] = updated;
    this.writeDeals(nextDeals);
    return {
      deal: updated,
      summary: calculateTotalProtectedFunds(nextDeals),
    };
  }

  unfreezeDeal(dealId: string): { deal: Deal; summary: ProtectedFundsSummary } {
    const { deals, index, deal } = this.getDealOrThrow(dealId);
    if (deal.status !== 'Frozen') {
      throw new Error('Deal is not currently frozen.');
    }
    const updated: Deal = {
      ...deal,
      status: deal.handoverMode === 'Courier (The Courier Guy)' ? 'In Transit' : 'Funds Held',
      frozenReason: undefined,
    };
    const nextDeals = [...deals];
    nextDeals[index] = updated;
    this.writeDeals(nextDeals);
    return {
      deal: updated,
      summary: calculateTotalProtectedFunds(nextDeals),
    };
  }

  sendChatMessage(dealId: string, text: string, senderRole: UserRoleView): ChatResponse {
    const { deals, index, deal } = this.getDealOrThrow(dealId);
    const cleanText = text.trim();
    if (!cleanText || cleanText.length > 1000) {
      throw new Error('Message must be between 1 and 1000 characters.');
    }

    const analysis = analyzeChatMessageDemo(cleanText);
    if (analysis.riskScore >= 70) {
      return {
        blocked: true,
        analysis,
        deal,
      };
    }

    const newMessage: ChatMessage = {
      id: randomId('msg'),
      dealId: deal.id,
      senderRole,
      senderName: senderRole === 'seller' ? deal.sellerName : deal.buyerName,
      text: cleanText,
      createdAt: new Date().toISOString(),
      analysis,
    };

    const updated: Deal = {
      ...deal,
      messages: [...deal.messages, newMessage],
    };

    const nextDeals = [...deals];
    nextDeals[index] = updated;
    this.writeDeals(nextDeals);

    return {
      blocked: false,
      message: newMessage,
      analysis,
      deal: updated,
    };
  }

  analyzeDocument(input: AnalyzeDocumentInput): ScannerAnalysisResult {
    return analyzeDocumentDemo(input);
  }
}

export const defaultDemoEngine = new DemoEscrowEngine();
