import type { Deal, ProtectedFundsSummary, ScannerAnalysisResult, UserRoleView } from '../types/escrow';
import {
  type AnalyzeDocumentInput,
  type ChatResponse,
  type CreateDealInput,
  defaultDemoEngine,
  type OtpResponse,
} from './demoEngine';

export type RuntimeMode = 'server' | 'demo';

let cachedMode: RuntimeMode | null = null;
let detectionPromise: Promise<RuntimeMode> | null = null;

function isForcedDemoFromUrl(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('demo') === '1' || params.get('mode') === 'demo';
  } catch {
    return false;
  }
}

export async function detectRuntimeMode(forceRefresh = false): Promise<RuntimeMode> {
  if (isForcedDemoFromUrl()) {
    cachedMode = 'demo';
    return 'demo';
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    cachedMode = 'demo';
    return 'demo';
  }

  if (!forceRefresh && cachedMode !== null) {
    return cachedMode;
  }

  if (!forceRefresh && detectionPromise) {
    return detectionPromise;
  }

  detectionPromise = (async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch('/api/health', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
      });
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        cachedMode = 'demo';
        return 'demo';
      }
      const data = await res.json();
      cachedMode = data?.ok === true ? 'server' : 'demo';
      return cachedMode;
    } catch {
      cachedMode = 'demo';
      return 'demo';
    } finally {
      clearTimeout(timeoutId);
      detectionPromise = null;
    }
  })();

  return detectionPromise;
}

export function getCachedRuntimeMode(): RuntimeMode {
  return cachedMode ?? 'demo';
}

async function parseJsonOrThrow<T>(res: Response, fallbackError: string): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(fallbackError);
  }
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || fallbackError);
  }
  return data as T;
}

export const escrowClient = {
  async fetchDeals(): Promise<{
    deals: Deal[];
    summary: ProtectedFundsSummary;
    mode: RuntimeMode;
  }> {
    const mode = await detectRuntimeMode();
    if (mode === 'demo') {
      const result = defaultDemoEngine.getDeals();
      return { ...result, mode: 'demo' };
    }
    const res = await fetch('/api/deals');
    const data = await parseJsonOrThrow<{
      deals: Deal[];
      summary: ProtectedFundsSummary;
    }>(res, 'Failed to load escrow deals.');
    return { ...data, mode: 'server' };
  },

  async createDeal(input: CreateDealInput): Promise<{
    deal: Deal;
    summary: ProtectedFundsSummary;
  }> {
    const mode = await detectRuntimeMode();
    if (mode === 'demo') {
      return defaultDemoEngine.createDeal(input);
    }
    const res = await fetch('/api/deals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    return parseJsonOrThrow<{ deal: Deal; summary: ProtectedFundsSummary }>(
      res,
      'Failed to create escrow deal.'
    );
  },

  async fetchOtp(dealId: string): Promise<OtpResponse> {
    const mode = await detectRuntimeMode();
    if (mode === 'demo') {
      return defaultDemoEngine.getOtp(dealId);
    }
    const res = await fetch(`/api/deals/${encodeURIComponent(dealId)}/otp`);
    return parseJsonOrThrow<OtpResponse>(res, 'Could not fetch handover OTP.');
  },

  async fundDeal(dealId: string): Promise<{ deal: Deal }> {
    const mode = await detectRuntimeMode();
    if (mode === 'demo') {
      return defaultDemoEngine.fundDeal(dealId);
    }
    const res = await fetch(`/api/deals/${encodeURIComponent(dealId)}/fund`, {
      method: 'POST',
    });
    return parseJsonOrThrow<{ deal: Deal }>(res, 'Could not fund deal.');
  },

  async updateSafeZone(dealId: string, safeZoneId: string): Promise<{ deal: Deal }> {
    const mode = await detectRuntimeMode();
    if (mode === 'demo') {
      return defaultDemoEngine.updateSafeZone(dealId, safeZoneId);
    }
    const res = await fetch(`/api/deals/${encodeURIComponent(dealId)}/safezone`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ safeZoneId }),
    });
    return parseJsonOrThrow<{ deal: Deal }>(res, 'Could not update safe-zone.');
  },

  async releaseDeal(dealId: string, otp: string): Promise<{ deal: Deal }> {
    const mode = await detectRuntimeMode();
    if (mode === 'demo') {
      return defaultDemoEngine.releaseDeal(dealId, otp);
    }
    const res = await fetch(`/api/deals/${encodeURIComponent(dealId)}/release`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ otp }),
    });
    return parseJsonOrThrow<{ deal: Deal }>(res, 'OTP validation failed.');
  },

  async freezeDeal(dealId: string, reason: string): Promise<{ deal: Deal }> {
    const mode = await detectRuntimeMode();
    if (mode === 'demo') {
      return defaultDemoEngine.freezeDeal(dealId, reason);
    }
    const res = await fetch(`/api/deals/${encodeURIComponent(dealId)}/freeze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    });
    return parseJsonOrThrow<{ deal: Deal }>(res, 'Could not freeze deal.');
  },

  async unfreezeDeal(dealId: string): Promise<{ deal: Deal }> {
    const mode = await detectRuntimeMode();
    if (mode === 'demo') {
      return defaultDemoEngine.unfreezeDeal(dealId);
    }
    const res = await fetch(`/api/deals/${encodeURIComponent(dealId)}/unfreeze`, {
      method: 'POST',
    });
    return parseJsonOrThrow<{ deal: Deal }>(res, 'Could not unfreeze deal.');
  },

  async sendChatMessage(
    dealId: string,
    text: string,
    senderRole: UserRoleView
  ): Promise<ChatResponse> {
    const mode = await detectRuntimeMode();
    if (mode === 'demo') {
      return defaultDemoEngine.sendChatMessage(dealId, text, senderRole);
    }
    const res = await fetch(`/api/deals/${encodeURIComponent(dealId)}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, senderRole }),
    });
    return parseJsonOrThrow<ChatResponse>(res, 'Scam Shield failed to analyze message.');
  },

  async analyzeDocument(input: AnalyzeDocumentInput): Promise<ScannerAnalysisResult> {
    const mode = await detectRuntimeMode();
    if (mode === 'demo') {
      return defaultDemoEngine.analyzeDocument(input);
    }
    const res = await fetch('/api/scanner/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mimeType: input.mimeType,
        dataBase64: input.dataBase64,
        expectedAmountZar: input.expectedAmountZar,
        expectedBank: input.expectedBank,
        manualImei: input.manualImei,
      }),
    });
    return parseJsonOrThrow<ScannerAnalysisResult>(res, 'Forensic scan failed.');
  },

  resetDemo(): { deals: Deal[]; summary: ProtectedFundsSummary } {
    return defaultDemoEngine.resetDemoData();
  },
};
