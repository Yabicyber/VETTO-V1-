import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  MapPin,
  QrCode,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { SA_SAFE_ZONES } from '../data/seedDeals';
import type { Deal, DealCategory, FeeSplit, HandoverMode } from '../types/escrow';
import {
  calculateFeeBreakdown,
  formatZAR,
  validateImeiLuhn,
} from '../utils/escrowLogic';

interface CreateDealViewProps {
  onDealCreated: (deal: Deal) => void;
  onOpenDealRoom: (dealId: string) => void;
}

const CATEGORIES: DealCategory[] = ['Electronics', 'Vehicle', 'Appliance', 'General'];

const FEE_OPTIONS: { id: FeeSplit; label: string; sub: string }[] = [
  { id: 'buyer_pays', label: 'Buyer Pays 1.5%', sub: 'Seller receives 100% of item price' },
  { id: 'seller_pays', label: 'Seller Pays 1.5%', sub: 'Buyer pays exact item price' },
  { id: 'split_50_50', label: '50/50 Split', sub: '0.75% buyer · 0.75% seller' },
];

export function CreateDealView({ onDealCreated, onOpenDealRoom }: CreateDealViewProps) {
  const [title, setTitle] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [category, setCategory] = useState<DealCategory>('Electronics');
  const [imeiOrSerial, setImeiOrSerial] = useState('');
  const [handoverMode, setHandoverMode] = useState<HandoverMode>('In-Person Meetup');
  const [feeSplit, setFeeSplit] = useState<FeeSplit>('split_50_50');
  const [safeZoneId, setSafeZoneId] = useState(SA_SAFE_ZONES[0].id);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdDeal, setCreatedDeal] = useState<Deal | null>(null);
  const [copied, setCopied] = useState(false);

  const numericPrice = useMemo(() => {
    const parsed = Number(priceInput);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }, [priceInput]);

  const feeBreakdown = useMemo(
    () => calculateFeeBreakdown(numericPrice, feeSplit),
    [numericPrice, feeSplit]
  );

  const imeiPreview = useMemo(() => {
    const trimmed = imeiOrSerial.trim();
    if (!trimmed || !/^\d+$/.test(trimmed.replace(/[\s-]/g, ''))) return null;
    if (trimmed.replace(/[\s-]/g, '').length < 14) return null;
    return validateImeiLuhn(trimmed);
  }, [imeiOrSerial]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (title.trim().length < 3) {
      setError('Enter an item title of at least 3 characters.');
      return;
    }
    if (!Number.isFinite(Number(priceInput)) || Number(priceInput) < 50) {
      setError('Enter a valid price in ZAR (minimum R50.00).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/deals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          priceZar: Number(priceInput),
          category,
          imeiOrSerial: imeiOrSerial.trim() || undefined,
          handoverMode,
          feeSplit,
          safeZoneId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create escrow deal.');
      }
      setCreatedDeal(data.deal);
      onDealCreated(data.deal);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create deal.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyLink(link: string) {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function handleResetForm() {
    setCreatedDeal(null);
    setTitle('');
    setPriceInput('');
    setImeiOrSerial('');
    setError(null);
    setCopied(false);
  }

  if (createdDeal) {
    return (
      <div className="max-w-2xl mx-auto">
        <div className="rounded-2xl bg-[#F6F8FA] border border-slate-200 p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-4">
            <span className="w-11 h-11 rounded-xl bg-[#0F8A5F]/15 text-[#0F8A5F] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <h1 className="text-xl sm:text-2xl font-bold text-[#0B1F3A]">
                Zero-Custody Deal Created
              </h1>
              <p className="text-sm text-slate-600">
                {createdDeal.title} · <span className="font-mono">{formatZAR(createdDeal.priceZar)}</span> · {createdDeal.handoverMode}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-2">
            <label
              htmlFor="share-deep-link"
              className="block text-xs font-semibold text-slate-500"
            >
              Shareable Deep Link
            </label>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                id="share-deep-link"
                type="text"
                readOnly
                value={createdDeal.shareLink}
                className="flex-1 min-h-[44px] px-3.5 py-2 rounded-lg bg-[#F6F8FA] border border-slate-200 font-mono text-sm text-[#0B1F3A] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => handleCopyLink(createdDeal.shareLink)}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132f57] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 text-[#0F8A5F]" aria-hidden="true" />
                    Copied Link
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" aria-hidden="true" />
                    Copy Link
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onOpenDealRoom(createdDeal.id)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F8A5F] hover:bg-[#0c724e] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              Open Live Deal Room
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleResetForm}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-[#0B1F3A] text-sm font-semibold cursor-pointer transition-colors"
            >
              Create Another Deal
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1F3A]">
          Create New Deal
        </h1>
        <p className="text-sm text-slate-600 max-w-2xl">
          Set up a zero-custody South African escrow link. Funds stay ring-fenced until handover OTP verification completes.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 rounded-2xl bg-[#F6F8FA] border border-slate-200 p-5 sm:p-6 space-y-5"
        >
          {error && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="deal-title" className="block text-sm font-semibold text-[#0B1F3A]">
              Item Title
            </label>
            <input
              id="deal-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. MacBook Air M3 (16GB / 512GB)"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F8A5F]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="deal-price" className="block text-sm font-semibold text-[#0B1F3A]">
                Price (ZAR)
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm font-semibold text-slate-500">
                  R
                </span>
                <input
                  id="deal-price"
                  type="number"
                  min={50}
                  step="0.01"
                  required
                  value={priceInput}
                  onChange={(e) => setPriceInput(e.target.value)}
                  placeholder="14500"
                  className="w-full min-h-[44px] pl-8 pr-3.5 py-2.5 rounded-xl bg-white border border-slate-200 font-mono tabular-nums text-sm text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F8A5F]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="deal-category" className="block text-sm font-semibold text-[#0B1F3A]">
                Category
              </label>
              <select
                id="deal-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as DealCategory)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-[#0B1F3A] focus:outline-none focus:border-[#0F8A5F]"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="deal-imei" className="block text-sm font-semibold text-[#0B1F3A]">
              IMEI / Serial Number <span className="font-normal text-slate-500">(Optional)</span>
            </label>
            <input
              id="deal-imei"
              type="text"
              value={imeiOrSerial}
              onChange={(e) => setImeiOrSerial(e.target.value)}
              placeholder="15-digit phone IMEI or appliance serial"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 font-mono text-sm text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F8A5F]"
            />
            {imeiPreview && (
              <p
                className={`text-xs font-medium ${
                  imeiPreview.valid ? 'text-[#0F8A5F]' : 'text-red-700'
                }`}
              >
                {imeiPreview.reason}
              </p>
            )}
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-[#0B1F3A]">Handover Mode</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setHandoverMode('In-Person Meetup')}
                aria-pressed={handoverMode === 'In-Person Meetup'}
                className={`min-h-[56px] p-3.5 rounded-xl border text-left flex items-start gap-3 transition-colors cursor-pointer ${
                  handoverMode === 'In-Person Meetup'
                    ? 'bg-white border-[#0F8A5F] ring-1 ring-[#0F8A5F]'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <QrCode
                  className={`w-5 h-5 mt-0.5 shrink-0 ${
                    handoverMode === 'In-Person Meetup' ? 'text-[#0F8A5F]' : 'text-slate-500'
                  }`}
                  aria-hidden="true"
                />
                <div>
                  <div className="text-sm font-semibold text-[#0B1F3A]">
                    In-Person QR Handover
                  </div>
                  <div className="text-xs text-slate-600">
                    Meet at a CCTV safe-zone with rotating 60s OTP
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setHandoverMode('Courier (The Courier Guy)')}
                aria-pressed={handoverMode === 'Courier (The Courier Guy)'}
                className={`min-h-[56px] p-3.5 rounded-xl border text-left flex items-start gap-3 transition-colors cursor-pointer ${
                  handoverMode === 'Courier (The Courier Guy)'
                    ? 'bg-white border-[#0F8A5F] ring-1 ring-[#0F8A5F]'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <Truck
                  className={`w-5 h-5 mt-0.5 shrink-0 ${
                    handoverMode === 'Courier (The Courier Guy)'
                      ? 'text-[#0F8A5F]'
                      : 'text-slate-500'
                  }`}
                  aria-hidden="true"
                />
                <div>
                  <div className="text-sm font-semibold text-[#0B1F3A]">
                    Courier Delivery
                  </div>
                  <div className="text-xs text-slate-600">
                    The Courier Guy locker-to-door OTP release
                  </div>
                </div>
              </button>
            </div>
          </fieldset>

          {handoverMode === 'In-Person Meetup' && (
            <div className="space-y-1.5">
              <label htmlFor="deal-safezone" className="block text-sm font-semibold text-[#0B1F3A]">
                Recommended SA CCTV Safe-Zone
              </label>
              <div className="relative">
                <MapPin
                  className="w-4 h-4 text-[#0F8A5F] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <select
                  id="deal-safezone"
                  value={safeZoneId}
                  onChange={(e) => setSafeZoneId(e.target.value)}
                  className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-[#0B1F3A] focus:outline-none focus:border-[#0F8A5F]"
                >
                  {SA_SAFE_ZONES.map((zone) => (
                    <option key={zone.id} value={zone.id}>
                      {zone.name} ({zone.city})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-[#0B1F3A]">Escrow Fee Split (1.5%)</legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {FEE_OPTIONS.map((opt) => {
                const selected = feeSplit === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFeeSplit(opt.id)}
                    aria-pressed={selected}
                    className={`min-h-[56px] p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#0B1F3A] border-[#0B1F3A] text-white'
                        : 'bg-white border-slate-200 text-[#0B1F3A] hover:border-slate-300'
                    }`}
                  >
                    <div className="text-xs font-semibold">{opt.label}</div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        selected ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {opt.sub}
                    </div>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#0F8A5F] hover:bg-[#0c724e] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            {submitting ? 'Generating Escrow Deal Link...' : 'Generate Zero-Custody Escrow Link'}
          </button>
        </form>

        {/* Live Fee & Protection Breakdown */}
        <aside className="lg:col-span-5 rounded-2xl bg-[#F6F8FA] border border-slate-200 p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#0F8A5F]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[#0B1F3A]">
              Live ZAR Fee Breakdown
            </h2>
          </div>

          <dl className="space-y-3 text-sm border-y border-slate-200 py-4">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-600">Item Price</dt>
              <dd className="font-mono tabular-nums font-semibold text-[#0B1F3A]">
                {formatZAR(feeBreakdown.itemPriceZar)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-600">Total Protection Fee (1.5%)</dt>
              <dd className="font-mono tabular-nums text-[#0B1F3A]">
                {formatZAR(feeBreakdown.totalFeeZar)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-600">Buyer Escrow Deposit</dt>
              <dd className="font-mono tabular-nums font-bold text-[#0B1F3A]">
                {formatZAR(feeBreakdown.buyerTotalZar)}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-slate-600">Seller Net PayShap Payout</dt>
              <dd className="font-mono tabular-nums font-bold text-[#0F8A5F]">
                {formatZAR(feeBreakdown.sellerNetPayoutZar)}
              </dd>
            </div>
          </dl>

          <div className="space-y-2 text-xs text-slate-600 leading-relaxed">
            <p className="font-semibold text-[#0B1F3A]">How Zero-Custody Protection Works</p>
            <p>
              1. Buyer funds are ring-fenced via instant EFT or PayShap without exposing banking details.
            </p>
            <p>
              2. Seller presents a rotating 60-second 6-digit OTP &amp; QR code during physical or courier handover.
            </p>
            <p>
              3. Funds release only when the buyer verifies the item and enters the active handover code.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
