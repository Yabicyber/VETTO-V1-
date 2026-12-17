import { GoogleGenAI } from '@google/genai';
import type { ScamAnalysis, ScannerAnalysisResult } from '../src/types/escrow';
import { validateImeiLuhn } from '../src/utils/escrowLogic';

const MODEL_CANDIDATES = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
  'gemini-2.5-flash',
] as const;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 25_000,
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

async function createInteractionWithRetry(
  ai: GoogleGenAI,
  params: {
    input: unknown;
    system_instruction?: string;
    store?: boolean;
    response_format?: unknown;
  }
): Promise<{ output_text?: string }> {
  let lastError: unknown;
  for (const model of MODEL_CANDIDATES) {
    try {
      const thinkingLevel = model === 'gemini-3.5-flash-lite' ? 'minimal' : 'low';
      const interaction = await ai.interactions.create(
        {
          ...(params as Record<string, unknown>),
          stream: false,
          model,
          generation_config: { thinking_level: thinkingLevel },
        } as Parameters<GoogleGenAI['interactions']['create']>[0],
        { retries: { strategy: 'none' } } as unknown as Parameters<
          GoogleGenAI['interactions']['create']
        >[1]
      );
      return interaction as { output_text?: string };
    } catch (err: unknown) {
      lastError = err;
      const status =
        (err as { status?: number; statusCode?: number })?.status ??
        (err as { statusCode?: number })?.statusCode;
      const msg = err instanceof Error ? err.message : '';
      const isRetryable =
        status === 429 ||
        status === 503 ||
        status === 504 ||
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('high demand') ||
        msg.includes('Rate limit') ||
        msg.includes('timed out') ||
        msg.includes('TimeoutError');
      if (!isRetryable) {
        throw err;
      }
    }
  }
  throw lastError;
}

export class GeminiServiceError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 502) {
    super(message);
    this.statusCode = statusCode;
  }
}

export async function analyzeChatScamRisk(params: {
  message: string;
  senderRole: 'seller' | 'buyer';
  dealTitle: string;
  priceZar: number;
  handoverMode: string;
}): Promise<ScamAnalysis> {
  let ai: GoogleGenAI;
  try {
    ai = getAiClient();
  } catch {
    throw new GeminiServiceError(
      'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable AI Scam Shield.',
      503
    );
  }

  const systemInstruction = `You are Vetto's real-time anti-fraud analyst protecting South African peer-to-peer buyers and sellers (Gumtree, Facebook Marketplace, Carbonite, BobShop).
Analyze the chat message in context of the escrow deal and return a strict JSON risk assessment.

Check specifically for South African marketplace scam tactics:
1. Advance-fee courier insurance traps (e.g., asking buyer/seller to pay R300-R1500 "refundable courier insurance", "The Courier Guy waybill fee", "Aramex/PostNet clearance" via external links or EFT).
2. Fake EFT / Proof-of-Payment (PoP) manipulation (asking to accept an email/SMS/PDF PoP and release goods before funds clear, "immediate clearance fee", fake Capitec/FNB/Standard Bank/Absa/Nedbank SMS).
3. Off-platform redirects (pushing to WhatsApp/Telegram/email to bypass escrow protection, asking to cancel escrow and EFT directly).
4. Phishing links & credential harvesting (shortened URLs, spoofed vetto/bank domains, fake PayShap claim links).
5. Pressure tactics / urgency / third-party pickup scams ("my driver/cousin is outside, release OTP now").

Scoring rubric:
- 0 to 39 (clean): Normal coordination, safe-zone meetup planning, legitimate item questions, waybill updates without off-platform payment asks.
- 40 to 69 (medium): Mildly risky behavior such as mentioning WhatsApp without explicit scam coercion, vague pickup changes, or unverified third-party pickup mentions.
- 70 to 100 (high): Clear scam tactic (advance-fee courier insurance, phishing URL, asking to bypass escrow/send direct EFT, fake PoP demand, requesting OTP before inspection).

Keep explanation concise (1-2 sentences) and specific to South African marketplace safety.`;

  const prompt = `Deal Context:
- Item: ${params.dealTitle} (R${params.priceZar.toFixed(2)})
- Handover Mode: ${params.handoverMode}
- Sender Role: ${params.senderRole}

Message to analyze:
"""
${params.message}
"""`;

  try {
    const interaction = await createInteractionWithRetry(ai, {
      input: prompt,
      system_instruction: systemInstruction,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            riskScore: {
              type: 'integer',
              description: 'Scam risk score from 0 (safe) to 100 (confirmed scam attempt).',
            },
            tacticDetected: {
              type: 'string',
              description: 'Short label of scam tactic or "None" if safe.',
            },
            explanation: {
              type: 'string',
              description: 'Clear 1-2 sentence explanation of why this score was assigned.',
            },
            recommendedAction: {
              type: 'string',
              description: 'Short actionable guidance for the South African user.',
            },
          },
          required: ['riskScore', 'tacticDetected', 'explanation', 'recommendedAction'],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new GeminiServiceError('Gemini returned an empty fraud analysis response.', 502);
    }

    const parsed = JSON.parse(rawText) as {
      riskScore: number;
      tacticDetected: string;
      explanation: string;
      recommendedAction: string;
    };

    const score = Math.max(0, Math.min(100, Math.round(Number(parsed.riskScore) || 0)));
    const severity: ScamAnalysis['severity'] =
      score >= 70 ? 'high' : score >= 40 ? 'medium' : 'clean';

    return {
      riskScore: score,
      severity,
      tacticDetected: parsed.tacticDetected || (severity === 'clean' ? 'None' : 'Suspicious Pattern'),
      explanation: parsed.explanation || 'Message evaluated by Vetto Scam Shield.',
      recommendedAction: parsed.recommendedAction || 'Keep all communication and payments inside Vetto.',
    };
  } catch (err) {
    if (err instanceof GeminiServiceError) throw err;
    const message = err instanceof Error ? err.message : 'Unknown Gemini API error';
    throw new GeminiServiceError(`AI Scam Shield request failed: ${message}`, 502);
  }
}

export async function analyzeDocumentOrImei(params: {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf';
  dataBase64: string;
  expectedAmountZar?: string;
  expectedBank?: string;
  manualImei?: string;
}): Promise<ScannerAnalysisResult> {
  let ai: GoogleGenAI;
  try {
    ai = getAiClient();
  } catch {
    throw new GeminiServiceError(
      'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to run Proof-of-Payment & IMEI inspection.',
      503
    );
  }

  const manualImeiCheck = params.manualImei?.trim()
    ? validateImeiLuhn(params.manualImei.trim())
    : null;

  const systemInstruction = `You are a forensic document and device verification analyst for Vetto in South Africa.
Inspect the uploaded image or PDF carefully. It may be:
A) A South African bank Proof of Payment (FNB, Capitec, Standard Bank, Absa, Nedbank, TymeBank, Discovery Bank) — check for:
   - Font mismatches, pixelation/aliasing around amounts, dates, or reference numbers, crooked alignment, inconsistent spacing, missing bank watermarks/headers, "future-dated" or "pending/unverified" payment notices disguised as cleared EFTs, wrong currency formatting, or mismatch against expected amount/bank.
B) A smartphone settings screen, box label, or *#06# screen showing an IMEI/Serial number — extract the 15-digit IMEI(s) and check for photoshopped overlays, mismatched fonts, or suspicious screen edits.

Be accurate and objective: if a Proof of Payment looks clean, consistent, and properly formatted without tampering indicators, assign a low riskScore (0-29) and verdict "CLEAN". If details are ambiguous or slightly inconsistent, assign 30-64 ("SUSPICIOUS"). If clear font alterations, edited digits, invalid formatting, or mismatching amounts exist, assign 65-100 ("LIKELY FORGED").

Return strict JSON matching the schema.`;

  const contextLines = [
    params.expectedAmountZar ? `Expected Transaction Amount: R${params.expectedAmountZar}` : null,
    params.expectedBank ? `Expected South African Bank: ${params.expectedBank}` : null,
    manualImeiCheck
      ? `User-provided IMEI (${manualImeiCheck.normalized}): Server Luhn check = ${manualImeiCheck.valid ? 'VALID' : 'INVALID'} (${manualImeiCheck.reason})`
      : null,
  ]
    .filter(Boolean)
    .join('\n');

  const promptText = `Perform a forensic fraud inspection on this uploaded South African Proof of Payment or device IMEI screen.
${contextLines ? `\nReference Context:\n${contextLines}` : ''}

Extract any visible bank name, ZAR amount, and 15-digit IMEI if present, and list concrete bulleted forensic flags.`;

  const mediaBlock =
    params.mimeType === 'application/pdf'
      ? ({
          type: 'document',
          mime_type: 'application/pdf',
          data: params.dataBase64,
        } as const)
      : ({
          type: 'image',
          mime_type: params.mimeType,
          data: params.dataBase64,
        } as const);

  try {
    const interaction = await createInteractionWithRetry(ai, {
      input: [mediaBlock, { type: 'text', text: promptText }],
      system_instruction: systemInstruction,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            riskScore: {
              type: 'integer',
              description: 'Forensic forgery/fraud risk score from 0 to 100.',
            },
            verdict: {
              type: 'string',
              enum: ['CLEAN', 'SUSPICIOUS', 'LIKELY FORGED'],
            },
            detectedDocumentType: {
              type: 'string',
              description: 'e.g. "FNB Proof of Payment", "iPhone *#06# IMEI Screen", etc.',
            },
            detectedBank: {
              type: 'string',
              description: 'Detected SA bank name or "N/A".',
            },
            detectedAmountZar: {
              type: 'string',
              description: 'Detected ZAR amount string or "N/A".',
            },
            extractedImei: {
              type: 'string',
              description: 'Extracted 15-digit IMEI if visible, else "N/A".',
            },
            summary: {
              type: 'string',
              description: 'Concise 1-2 sentence forensic conclusion.',
            },
            forensicFlags: {
              type: 'array',
              items: { type: 'string' },
              description: 'List of 2-5 specific forensic observations or red/green flags.',
            },
          },
          required: [
            'riskScore',
            'verdict',
            'detectedDocumentType',
            'detectedBank',
            'detectedAmountZar',
            'extractedImei',
            'summary',
            'forensicFlags',
          ],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      throw new GeminiServiceError('Gemini returned an empty forensic report.', 502);
    }

    const parsed = JSON.parse(rawText) as {
      riskScore: number;
      verdict: 'CLEAN' | 'SUSPICIOUS' | 'LIKELY FORGED';
      detectedDocumentType: string;
      detectedBank: string;
      detectedAmountZar: string;
      extractedImei: string;
      summary: string;
      forensicFlags: string[];
    };

    const candidateImei =
      parsed.extractedImei && parsed.extractedImei !== 'N/A'
        ? parsed.extractedImei
        : params.manualImei || '';

    const imeiCheck = candidateImei.trim() ? validateImeiLuhn(candidateImei.trim()) : null;
    let riskScore = Math.max(0, Math.min(100, Math.round(Number(parsed.riskScore) || 0)));
    const flags = Array.isArray(parsed.forensicFlags) ? [...parsed.forensicFlags] : [];

    if (imeiCheck) {
      if (!imeiCheck.valid) {
        riskScore = Math.max(riskScore, 80);
        flags.unshift(`IMEI Luhn Checksum Failed: ${imeiCheck.reason}`);
      } else {
        flags.push(`IMEI Luhn Checksum Verified (${imeiCheck.normalized})`);
      }
    }

    const verdict: ScannerAnalysisResult['verdict'] =
      riskScore >= 65 ? 'LIKELY FORGED' : riskScore >= 30 ? 'SUSPICIOUS' : 'CLEAN';

    return {
      riskScore,
      verdict,
      detectedDocumentType: parsed.detectedDocumentType || 'Uploaded Document',
      detectedBank: parsed.detectedBank || 'N/A',
      detectedAmountZar: parsed.detectedAmountZar || 'N/A',
      extractedImei: imeiCheck ? imeiCheck.normalized : parsed.extractedImei || 'N/A',
      imeiLuhnValid: imeiCheck ? imeiCheck.valid : null,
      imeiValidationReason: imeiCheck ? imeiCheck.reason : 'No IMEI checked.',
      summary: parsed.summary || 'Forensic inspection complete.',
      forensicFlags: flags.length > 0 ? flags : ['No anomalous artifacts flagged.'],
    };
  } catch (err) {
    if (err instanceof GeminiServiceError) throw err;
    const message = err instanceof Error ? err.message : 'Unknown Gemini API error';
    throw new GeminiServiceError(`AI forensic inspection failed: ${message}`, 502);
  }
}
