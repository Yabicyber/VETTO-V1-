import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type { ScannerAnalysisResult } from '../types/escrow';
import { validateImeiLuhn } from '../utils/escrowLogic';

const SA_BANKS = [
  'Auto-Detect',
  'FNB',
  'Capitec',
  'Standard Bank',
  'Absa',
  'Nedbank',
  'TymeBank',
];

function VerdictBadge({ verdict }: { verdict: ScannerAnalysisResult['verdict'] }) {
  if (verdict === 'CLEAN') {
    return (
      <span
        data-testid="scanner-verdict-badge"
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-100 text-emerald-900 text-xs font-bold tracking-wide"
      >
        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
        CLEAN
      </span>
    );
  }
  if (verdict === 'SUSPICIOUS') {
    return (
      <span
        data-testid="scanner-verdict-badge"
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-100 text-amber-900 text-xs font-bold tracking-wide"
      >
        <AlertTriangle className="w-4 h-4" aria-hidden="true" />
        SUSPICIOUS
      </span>
    );
  }
  return (
    <span
      data-testid="scanner-verdict-badge"
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-red-100 text-red-900 text-xs font-bold tracking-wide"
    >
      <ShieldAlert className="w-4 h-4" aria-hidden="true" />
      LIKELY FORGED
    </span>
  );
}

function generateSampleDocumentDataUrl(kind: 'clean_fnb' | 'forged_capitec'): string {
  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 520;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (kind === 'clean_fnb') {
    ctx.fillStyle = '#009999';
    ctx.fillRect(0, 0, canvas.width, 72);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('First National Bank — Notification of Payment', 32, 44);

    ctx.fillStyle = '#0B1F3A';
    ctx.font = '16px sans-serif';
    const rows = [
      ['Date of Payment:', '16 December 2026 · 10:14 SAST'],
      ['Payment Reference:', 'FNB-RTC-8841209'],
      ['From Account:', 'Cheque Account (**4821)'],
      ['To Beneficiary:', 'Vetto Clearing Trust'],
      ['Branch Code:', '250655 (Universal)'],
      ['Payment Type:', 'Immediate Real-Time Clearing (RTC)'],
      ['Amount Cleared:', 'R 14,500.00'],
      ['Status:', 'SUCCESSFUL — IRREVOCABLE CLEARED EFT'],
    ];
    let y = 128;
    for (const [k, v] of rows) {
      ctx.fillStyle = '#475569';
      ctx.font = '15px sans-serif';
      ctx.fillText(k, 36, y);
      ctx.fillStyle = '#0B1F3A';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText(v, 240, y);
      y += 42;
    }
  } else {
    // Deliberately flawed / tampered PoP sample for forensic testing
    ctx.fillStyle = '#004B87';
    ctx.fillRect(0, 0, canvas.width, 64);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('CAPITEC BANK — PROOF OF PAYMENT', 32, 40);

    ctx.fillStyle = '#334155';
    ctx.font = '15px sans-serif';
    ctx.fillText('Date: 16/12/2026', 36, 118);
    ctx.fillText('To Account: Seller Personal Account', 36, 156);
    ctx.fillText('Payment Method: Future-Dated / Pending Notification', 36, 194);

    // Mismatched white patch + different font + misaligned amount
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(210, 212, 230, 38);
    ctx.fillStyle = '#111827';
    ctx.font = 'italic 25px serif';
    ctx.fillText('R 14,500.00', 224, 242);

    ctx.fillStyle = '#334155';
    ctx.font = '15px sans-serif';
    ctx.fillText('Amount:', 36, 238);
    ctx.fillText('Reference: CAP-0000-EDIT', 36, 290);
    ctx.fillText('Note: Funds will reflect in 48 hours after courier release.', 36, 336);
  }

  return canvas.toDataURL('image/png');
}

export function ScamScannerView() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fileName, setFileName] = useState<string>('');
  const [mimeType, setMimeType] = useState<
    'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf' | null
  >(null);
  const [dataBase64, setDataBase64] = useState<string>('');
  const [previewDataUrl, setPreviewDataUrl] = useState<string>('');

  const [expectedAmountZar, setExpectedAmountZar] = useState('');
  const [expectedBank, setExpectedBank] = useState('Auto-Detect');
  const [manualImei, setManualImei] = useState('');

  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScannerAnalysisResult | null>(null);

  const imeiQuickCheck = useMemo(() => {
    const trimmed = manualImei.trim();
    if (!trimmed) return null;
    return validateImeiLuhn(trimmed);
  }, [manualImei]);

  function handleFileSelected(file: File) {
    setError(null);
    setResult(null);

    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.type)) {
      setError('Upload a PNG, JPEG, WEBP image or PDF document.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError('File size must be under 8MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const base64Part = dataUrl.split(',')[1] || '';
      setFileName(file.name);
      setMimeType(
        file.type as 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf'
      );
      setDataBase64(base64Part);
      setPreviewDataUrl(dataUrl);
    };
    reader.readAsDataURL(file);
  }

  function loadSample(kind: 'clean_fnb' | 'forged_capitec') {
    setError(null);
    setResult(null);
    const dataUrl = generateSampleDocumentDataUrl(kind);
    const base64Part = dataUrl.split(',')[1] || '';
    setFileName(
      kind === 'clean_fnb' ? 'sample-fnb-pop-clean.png' : 'sample-capitec-pop-tampered.png'
    );
    setMimeType('image/png');
    setDataBase64(base64Part);
    setPreviewDataUrl(dataUrl);
    if (!expectedAmountZar) {
      setExpectedAmountZar('14500');
    }
  }

  function clearSelectedFile() {
    setFileName('');
    setMimeType(null);
    setDataBase64('');
    setPreviewDataUrl('');
    setResult(null);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function handleRunScan(e: React.FormEvent) {
    e.preventDefault();
    if (!mimeType || !dataBase64) {
      setError('Upload a Proof of Payment or IMEI screenshot first.');
      return;
    }

    setScanning(true);
    setError(null);

    try {
      const res = await fetch('/api/scanner/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mimeType,
          dataBase64,
          expectedAmountZar: expectedAmountZar.trim() || undefined,
          expectedBank: expectedBank !== 'Auto-Detect' ? expectedBank : undefined,
          manualImei: manualImei.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Forensic scan failed.');
      }
      setResult(data as ScannerAnalysisResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze document.');
    } finally {
      setScanning(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1F3A]">
          AI Proof-of-Payment &amp; IMEI Inspector
        </h1>
        <p className="text-sm text-slate-600 max-w-2xl">
          Upload a South African bank Proof of Payment (FNB, Capitec, Standard Bank, Absa, Nedbank) or a phone IMEI screen to inspect for forged fonts, altered amounts, or invalid 15-digit Luhn checksums.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Upload & Context Form */}
        <form
          onSubmit={handleRunScan}
          className="lg:col-span-6 rounded-2xl bg-[#F6F8FA] border border-slate-200 p-5 sm:p-6 space-y-5"
        >
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#0B1F3A]">
                Document or Screenshot
              </span>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => loadSample('clean_fnb')}
                  className="px-2.5 py-1 rounded-md bg-white border border-slate-200 hover:border-[#0F8A5F] text-[#0B1F3A] font-medium cursor-pointer"
                >
                  Sample FNB PoP
                </button>
                <button
                  type="button"
                  onClick={() => loadSample('forged_capitec')}
                  className="px-2.5 py-1 rounded-md bg-white border border-slate-200 hover:border-red-400 text-[#0B1F3A] font-medium cursor-pointer"
                >
                  Sample Tampered PoP
                </button>
              </div>
            </div>

            <input
              ref={fileInputRef}
              id="pop-file-upload"
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileSelected(file);
              }}
            />

            {!previewDataUrl ? (
              <label
                htmlFor="pop-file-upload"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleFileSelected(file);
                }}
                className="flex flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-slate-300 hover:border-[#0F8A5F] bg-white p-8 text-center cursor-pointer transition-colors"
              >
                <span className="w-11 h-11 rounded-xl bg-[#0F8A5F]/10 text-[#0F8A5F] flex items-center justify-center">
                  <Upload className="w-5 h-5" aria-hidden="true" />
                </span>
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-[#0B1F3A]">
                    Click to upload or drag &amp; drop
                  </div>
                  <div className="text-xs text-slate-500">
                    PNG, JPEG, WEBP or PDF (max 8MB)
                  </div>
                </div>
              </label>
            ) : (
              <div className="rounded-xl bg-white border border-slate-200 p-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-[#0F8A5F] shrink-0" aria-hidden="true" />
                    <span className="text-xs font-mono text-[#0B1F3A] truncate">
                      {fileName}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={clearSelectedFile}
                    aria-label="Remove uploaded file"
                    className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                {mimeType !== 'application/pdf' ? (
                  <img
                    src={previewDataUrl}
                    alt="Uploaded document preview"
                    referrerPolicy="no-referrer"
                    className="w-full max-h-56 object-contain rounded-lg bg-[#F6F8FA] border border-slate-100"
                  />
                ) : (
                  <div className="rounded-lg bg-[#F6F8FA] p-4 text-xs text-slate-600 text-center">
                    PDF ready for multimodal Gemini forensic inspection
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="expected-amount" className="block text-xs font-semibold text-[#0B1F3A]">
                Expected Amount (ZAR, Optional)
              </label>
              <input
                id="expected-amount"
                type="text"
                value={expectedAmountZar}
                onChange={(e) => setExpectedAmountZar(e.target.value)}
                placeholder="e.g. 14500"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 font-mono text-sm text-[#0B1F3A] focus:outline-none focus:border-[#0F8A5F]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="expected-bank" className="block text-xs font-semibold text-[#0B1F3A]">
                Expected SA Bank
              </label>
              <select
                id="expected-bank"
                value={expectedBank}
                onChange={(e) => setExpectedBank(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-sm text-[#0B1F3A] focus:outline-none focus:border-[#0F8A5F]"
              >
                {SA_BANKS.map((bank) => (
                  <option key={bank} value={bank}>
                    {bank}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="manual-imei" className="block text-xs font-semibold text-[#0B1F3A]">
              15-Digit Phone IMEI Check <span className="font-normal text-slate-500">(Optional Luhn Validation)</span>
            </label>
            <input
              id="manual-imei"
              type="text"
              value={manualImei}
              onChange={(e) => setManualImei(e.target.value)}
              placeholder="e.g. 356938035643809"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 font-mono text-sm text-[#0B1F3A] focus:outline-none focus:border-[#0F8A5F]"
            />
            {imeiQuickCheck && (
              <p
                className={`text-xs font-medium ${
                  imeiQuickCheck.valid ? 'text-[#0F8A5F]' : 'text-red-700'
                }`}
              >
                {imeiQuickCheck.reason}
              </p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={scanning || !dataBase64}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#0B1F3A] hover:bg-[#132f57] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <ScanSearch className="w-4 h-4 text-[#0F8A5F]" aria-hidden="true" />
            {scanning ? 'Inspecting Document with Gemini Vision...' : 'Run AI Forensic Scan'}
          </button>
        </form>

        {/* Forensic Results Panel */}
        <section
          aria-label="Forensic Inspection Report"
          className="lg:col-span-6 rounded-2xl bg-[#F6F8FA] border border-slate-200 p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <h2 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#0F8A5F]" aria-hidden="true" />
              Forensic Risk Report
            </h2>
            {result && <VerdictBadge verdict={result.verdict} />}
          </div>

          {scanning ? (
            <div className="space-y-4 py-6">
              <div className="h-10 rounded-xl bg-slate-200 animate-pulse" />
              <div className="h-24 rounded-xl bg-slate-200 animate-pulse" />
              <div className="h-28 rounded-xl bg-slate-200 animate-pulse" />
            </div>
          ) : !result ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm font-semibold text-[#0B1F3A]">
                Ready to Inspect Proof of Payment or IMEI
              </p>
              <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">
                Upload a bank EFT PDF/screenshot or load a sample receipt on the left to inspect font consistency, altered ZAR digits, and Luhn IMEI validity.
              </p>
            </div>
          ) : (
            <div data-testid="scanner-result" className="space-y-5">
              {/* Risk Score Gauge */}
              <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-2.5">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-xs font-semibold text-slate-600">
                    Forensic Fraud Risk Score
                  </span>
                  <span
                    data-testid="scanner-risk-score"
                    className={`font-mono tabular-nums text-2xl font-bold ${
                      result.riskScore >= 65
                        ? 'text-red-700'
                        : result.riskScore >= 30
                          ? 'text-amber-700'
                          : 'text-[#0F8A5F]'
                    }`}
                  >
                    {result.riskScore} / 100
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      result.riskScore >= 65
                        ? 'bg-red-600'
                        : result.riskScore >= 30
                          ? 'bg-amber-500'
                          : 'bg-[#0F8A5F]'
                    }`}
                    style={{ width: `${result.riskScore}%` }}
                  />
                </div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed pt-1">
                  {result.summary}
                </p>
              </div>

              {/* Extracted Metadata */}
              <dl className="rounded-xl bg-white border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-slate-500">Document Type</dt>
                  <dd className="font-semibold text-[#0B1F3A] mt-0.5">
                    {result.detectedDocumentType}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Detected Bank</dt>
                  <dd className="font-semibold text-[#0B1F3A] mt-0.5">
                    {result.detectedBank}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Detected Amount</dt>
                  <dd className="font-mono font-semibold text-[#0B1F3A] mt-0.5">
                    {result.detectedAmountZar}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Extracted IMEI / Luhn</dt>
                  <dd className="font-mono font-semibold text-[#0B1F3A] mt-0.5">
                    {result.extractedImei}
                    {result.imeiLuhnValid !== null &&
                      ` (${result.imeiLuhnValid ? 'Luhn Valid' : 'Luhn Invalid'})`}
                  </dd>
                </div>
              </dl>

              {/* Bulleted Forensic Flags */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-[#0B1F3A]">
                  Forensic Flags &amp; Observations
                </h3>
                <ul className="space-y-2">
                  {result.forensicFlags.map((flag, idx) => (
                    <li
                      key={idx}
                      className="rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 text-xs sm:text-sm text-slate-800 flex items-start gap-2.5"
                    >
                      <span className="font-mono text-xs font-bold text-[#0F8A5F] mt-0.5">
                        {String(idx + 1).padStart(2, '0')}.
                      </span>
                      <span>{flag}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
