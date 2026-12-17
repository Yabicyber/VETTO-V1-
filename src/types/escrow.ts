export type DealCategory = 'Electronics' | 'Vehicle' | 'Appliance' | 'General';

export type HandoverMode = 'In-Person Meetup' | 'Courier (The Courier Guy)';

export type DealStatus =
  | 'Awaiting Payment'
  | 'Funds Held'
  | 'In Transit'
  | 'Released'
  | 'Frozen';

export type FeeSplit = 'buyer_pays' | 'seller_pays' | 'split_50_50';

export type UserRoleView = 'seller' | 'buyer';

export interface SafeZoneLocation {
  id: string;
  name: string;
  city: string;
  area: string;
  securityNote: string;
}

export interface ScamAnalysis {
  riskScore: number;
  severity: 'clean' | 'medium' | 'high';
  tacticDetected: string;
  explanation: string;
  recommendedAction: string;
}

export interface ChatMessage {
  id: string;
  dealId: string;
  senderRole: UserRoleView;
  senderName: string;
  text: string;
  createdAt: string;
  analysis: ScamAnalysis;
}

export interface PayShapReceipt {
  referenceId: string;
  rail: 'PayShap Instant' | 'RTC (Real-Time Clearing)';
  grossAmountZar: number;
  feeDeductedZar: number;
  netPayoutZar: number;
  recipientBank: string;
  settledAt: string;
}

export interface Deal {
  id: string;
  code: string;
  title: string;
  priceZar: number;
  category: DealCategory;
  imeiOrSerial?: string;
  handoverMode: HandoverMode;
  status: DealStatus;
  feeSplit: FeeSplit;
  shareLink: string;
  sellerName: string;
  buyerName: string;
  safeZone: SafeZoneLocation;
  totpSecret: string;
  createdAt: string;
  fundedAt?: string;
  releasedAt?: string;
  frozenReason?: string;
  payoutReceipt?: PayShapReceipt;
  messages: ChatMessage[];
}

export interface ProtectedFundsSummary {
  totalProtected: number;
  heldTotal: number;
  inTransitTotal: number;
  frozenTotal: number;
  awaitingTotal: number;
  releasedTotal: number;
}

export interface ScannerAnalysisResult {
  riskScore: number;
  verdict: 'CLEAN' | 'SUSPICIOUS' | 'LIKELY FORGED';
  detectedDocumentType: string;
  detectedBank: string;
  detectedAmountZar: string;
  extractedImei: string;
  imeiLuhnValid: boolean | null;
  imeiValidationReason: string;
  summary: string;
  forensicFlags: string[];
}
