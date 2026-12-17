import 'dotenv/config';
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';

net.setDefaultAutoSelectFamily(false);
dns.setDefaultResultOrder('ipv4first');
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { SA_SAFE_ZONES } from './src/data/seedDeals';
import type {
  ChatMessage,
  Deal,
  DealCategory,
  FeeSplit,
  HandoverMode,
} from './src/types/escrow';
import {
  buildShareableDealLink,
  calculateFeeBreakdown,
  calculateTotalProtectedFunds,
  generateTotpCode,
  roundCurrency,
  verifyTotpCode,
} from './src/utils/escrowLogic';
import {
  analyzeChatScamRisk,
  analyzeDocumentOrImei,
  GeminiServiceError,
} from './server/geminiService';
import { getAllDeals, getDealById, saveDeal } from './server/store';

const PORT = Number(process.env.PORT || 3000);
const ALLOWED_CATEGORIES: DealCategory[] = ['Electronics', 'Vehicle', 'Appliance', 'General'];
const ALLOWED_HANDOVER: HandoverMode[] = ['In-Person Meetup', 'Courier (The Courier Guy)'];
const ALLOWED_FEE_SPLITS: FeeSplit[] = ['buyer_pays', 'seller_pays', 'split_50_50'];
const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);

function sanitizeDealForClient(deal: Deal): Omit<Deal, 'totpSecret'> {
  const { totpSecret: _omitted, ...safeDeal } = deal;
  return safeDeal;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/deals', (_req, res) => {
    const deals = getAllDeals();
    const summary = calculateTotalProtectedFunds(deals);
    res.json({
      deals: deals.map(sanitizeDealForClient),
      summary,
    });
  });

  app.post('/api/deals', (req, res) => {
    const {
      title,
      priceZar,
      category,
      imeiOrSerial,
      handoverMode,
      feeSplit,
      sellerName,
      buyerName,
      safeZoneId,
    } = req.body ?? {};

    if (typeof title !== 'string' || title.trim().length < 3 || title.trim().length > 100) {
      return res.status(400).json({ error: 'Item title must be between 3 and 100 characters.' });
    }

    const numericPrice = Number(priceZar);
    if (!Number.isFinite(numericPrice) || numericPrice < 50 || numericPrice > 2_000_000) {
      return res
        .status(400)
        .json({ error: 'Price in ZAR must be between R50.00 and R2,000,000.00.' });
    }

    if (!ALLOWED_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: 'Invalid deal category.' });
    }
    if (!ALLOWED_HANDOVER.includes(handoverMode)) {
      return res.status(400).json({ error: 'Invalid handover mode.' });
    }
    if (!ALLOWED_FEE_SPLITS.includes(feeSplit)) {
      return res.status(400).json({ error: 'Invalid fee split option.' });
    }

    const existingDeals = getAllDeals();
    let code = '';
    do {
      const rand = crypto.randomInt(1000, 9999);
      code = `RMT-${rand}`;
    } while (existingDeals.some((d) => d.code === code));

    const safeZone =
      SA_SAFE_ZONES.find((z) => z.id === safeZoneId) ?? SA_SAFE_ZONES[0];

    const newDeal: Deal = {
      id: `deal-${crypto.randomUUID().slice(0, 8)}`,
      code,
      title: title.trim(),
      priceZar: roundCurrency(numericPrice),
      category,
      imeiOrSerial:
        typeof imeiOrSerial === 'string' && imeiOrSerial.trim()
          ? imeiOrSerial.trim().slice(0, 40)
          : undefined,
      handoverMode,
      status: 'Funds Held',
      feeSplit,
      shareLink: buildShareableDealLink(code),
      sellerName:
        typeof sellerName === 'string' && sellerName.trim()
          ? sellerName.trim().slice(0, 60)
          : 'You (Seller)',
      buyerName:
        typeof buyerName === 'string' && buyerName.trim()
          ? buyerName.trim().slice(0, 60)
          : 'Verified SA Buyer',
      safeZone,
      totpSecret: crypto.randomBytes(16).toString('hex'),
      createdAt: new Date().toISOString(),
      fundedAt: new Date().toISOString(),
      messages: [
        {
          id: `msg-${crypto.randomUUID().slice(0, 8)}`,
          dealId: '',
          senderRole: 'seller',
          senderName:
            typeof sellerName === 'string' && sellerName.trim()
              ? sellerName.trim().slice(0, 60)
              : 'You (Seller)',
          text: `Escrow deal ${code} created for ${title.trim()}. Ready for verified ${handoverMode.toLowerCase()}.`,
          createdAt: new Date().toISOString(),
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
    newDeal.messages[0].dealId = newDeal.id;

    saveDeal(newDeal);
    const summary = calculateTotalProtectedFunds(getAllDeals());

    return res.status(201).json({
      deal: sanitizeDealForClient(newDeal),
      summary,
    });
  });

  app.get('/api/deals/:id/otp', (req, res) => {
    const deal = getDealById(req.params.id);
    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }
    const now = Date.now();
    const totp = generateTotpCode(deal.totpSecret, now);
    const qrPayload = JSON.stringify({
      platform: 'Vetto',
      dealCode: deal.code,
      otp: totp.code,
      window: totp.windowIndex,
      amountZar: deal.priceZar,
    });

    return res.json({
      dealId: deal.id,
      code: totp.code,
      secondsRemaining: totp.secondsRemaining,
      qrPayload,
    });
  });

  app.post('/api/deals/:id/fund', (req, res) => {
    const deal = getDealById(req.params.id);
    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }
    if (deal.status !== 'Awaiting Payment') {
      return res.status(400).json({ error: `Deal is already ${deal.status}.` });
    }
    const updated: Deal = {
      ...deal,
      status: deal.handoverMode === 'Courier (The Courier Guy)' ? 'In Transit' : 'Funds Held',
      fundedAt: new Date().toISOString(),
    };
    saveDeal(updated);
    return res.json({
      deal: sanitizeDealForClient(updated),
      summary: calculateTotalProtectedFunds(getAllDeals()),
    });
  });

  app.post('/api/deals/:id/safezone', (req, res) => {
    const deal = getDealById(req.params.id);
    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }
    const safeZone = SA_SAFE_ZONES.find((z) => z.id === req.body?.safeZoneId);
    if (!safeZone) {
      return res.status(400).json({ error: 'Invalid safe zone selected.' });
    }
    const updated: Deal = { ...deal, safeZone };
    saveDeal(updated);
    return res.json({ deal: sanitizeDealForClient(updated) });
  });

  app.post('/api/deals/:id/release', (req, res) => {
    const deal = getDealById(req.params.id);
    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }
    if (deal.status === 'Frozen') {
      return res.status(409).json({
        error: 'Funds are frozen due to an active dispute. Release is locked until resolved.',
      });
    }
    if (deal.status === 'Released') {
      return res.status(400).json({ error: 'Funds have already been released.' });
    }
    if (deal.status === 'Awaiting Payment') {
      return res.status(400).json({ error: 'Buyer must fund the escrow deal before release.' });
    }

    const otp = typeof req.body?.otp === 'string' ? req.body.otp.trim() : '';
    if (!verifyTotpCode(deal.totpSecret, otp, Date.now())) {
      return res.status(400).json({
        error: 'Invalid or expired 6-digit Handover OTP. Ask the seller for the active code.',
      });
    }

    const fees = calculateFeeBreakdown(deal.priceZar, deal.feeSplit);
    const nowIso = new Date().toISOString();
    const updated: Deal = {
      ...deal,
      status: 'Released',
      releasedAt: nowIso,
      payoutReceipt: {
        referenceId: `PSH-${crypto.randomInt(100000, 999999)}`,
        rail: fees.sellerNetPayoutZar <= 10000 ? 'PayShap Instant' : 'RTC (Real-Time Clearing)',
        grossAmountZar: deal.priceZar,
        feeDeductedZar: fees.sellerFeeZar,
        netPayoutZar: fees.sellerNetPayoutZar,
        recipientBank: 'FNB / Capitec Instant Proxy',
        settledAt: nowIso,
      },
    };

    saveDeal(updated);
    return res.json({
      deal: sanitizeDealForClient(updated),
      summary: calculateTotalProtectedFunds(getAllDeals()),
    });
  });

  app.post('/api/deals/:id/freeze', (req, res) => {
    const deal = getDealById(req.params.id);
    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }
    if (deal.status === 'Released') {
      return res.status(400).json({ error: 'Cannot freeze a deal that has already been released.' });
    }

    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 200)
        : 'Dispute opened during inspection — automated escrow release paused.';

    const updated: Deal = {
      ...deal,
      status: 'Frozen',
      frozenReason: reason,
    };
    saveDeal(updated);
    return res.json({
      deal: sanitizeDealForClient(updated),
      summary: calculateTotalProtectedFunds(getAllDeals()),
    });
  });

  app.post('/api/deals/:id/unfreeze', (req, res) => {
    const deal = getDealById(req.params.id);
    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }
    if (deal.status !== 'Frozen') {
      return res.status(400).json({ error: 'Deal is not currently frozen.' });
    }

    const updated: Deal = {
      ...deal,
      status: deal.handoverMode === 'Courier (The Courier Guy)' ? 'In Transit' : 'Funds Held',
      frozenReason: undefined,
    };
    saveDeal(updated);
    return res.json({
      deal: sanitizeDealForClient(updated),
      summary: calculateTotalProtectedFunds(getAllDeals()),
    });
  });

  app.post('/api/deals/:id/chat', async (req, res) => {
    const deal = getDealById(req.params.id);
    if (!deal) {
      return res.status(404).json({ error: 'Deal not found.' });
    }

    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const senderRole = req.body?.senderRole === 'seller' ? 'seller' : 'buyer';

    if (!text || text.length > 1000) {
      return res.status(400).json({ error: 'Message must be between 1 and 1000 characters.' });
    }

    try {
      const analysis = await analyzeChatScamRisk({
        message: text,
        senderRole,
        dealTitle: deal.title,
        priceZar: deal.priceZar,
        handoverMode: deal.handoverMode,
      });

      if (analysis.riskScore >= 70) {
        return res.status(200).json({
          blocked: true,
          analysis,
          deal: sanitizeDealForClient(deal),
        });
      }

      const newMessage: ChatMessage = {
        id: `msg-${crypto.randomUUID().slice(0, 8)}`,
        dealId: deal.id,
        senderRole,
        senderName: senderRole === 'seller' ? deal.sellerName : deal.buyerName,
        text,
        createdAt: new Date().toISOString(),
        analysis,
      };

      const updated: Deal = {
        ...deal,
        messages: [...deal.messages, newMessage],
      };
      saveDeal(updated);

      return res.status(201).json({
        blocked: false,
        message: newMessage,
        analysis,
        deal: sanitizeDealForClient(updated),
      });
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      return res.status(500).json({ error: 'Unexpected error analyzing chat message.' });
    }
  });

  app.post('/api/scanner/analyze', async (req, res) => {
    const { mimeType, dataBase64, expectedAmountZar, expectedBank, manualImei } = req.body ?? {};

    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return res.status(400).json({
        error: 'Unsupported file format. Upload a PNG, JPEG, WEBP image or PDF document.',
      });
    }

    if (typeof dataBase64 !== 'string' || dataBase64.length < 20) {
      return res.status(400).json({ error: 'Missing or invalid file data.' });
    }

    // ~10MB base64 guard
    if (dataBase64.length > 14_000_000) {
      return res.status(400).json({ error: 'File exceeds the 10MB upload limit.' });
    }

    try {
      const result = await analyzeDocumentOrImei({
        mimeType,
        dataBase64,
        expectedAmountZar:
          typeof expectedAmountZar === 'string' ? expectedAmountZar.trim().slice(0, 30) : undefined,
        expectedBank:
          typeof expectedBank === 'string' ? expectedBank.trim().slice(0, 40) : undefined,
        manualImei:
          typeof manualImei === 'string' ? manualImei.trim().slice(0, 25) : undefined,
      });

      return res.json(result);
    } catch (err) {
      if (err instanceof GeminiServiceError) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      return res.status(500).json({ error: 'Unexpected error analyzing document.' });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexPath = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  } else {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: { server: httpServer },
        watch: hmrDisabled ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Vetto server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Vetto server:', err);
  process.exit(1);
});
