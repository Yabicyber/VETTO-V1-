import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Lock,
  MapPin,
  Receipt,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Timer,
} from 'lucide-react';
import { SA_SAFE_ZONES } from '../data/seedDeals';
import type { Deal, ScamAnalysis, UserRoleView } from '../types/escrow';
import {
  calculateFeeBreakdown,
  formatZAR,
  getDealProgressStep,
} from '../utils/escrowLogic';
import { StatusIndicator } from './DashboardView';

interface DealRoomViewProps {
  deals: Deal[];
  activeDeal: Deal | undefined;
  onSelectDeal: (dealId: string) => void;
  onDealUpdated: (deal: Deal) => void;
}

export function DealRoomView({
  deals,
  activeDeal,
  onSelectDeal,
  onDealUpdated,
}: DealRoomViewProps) {
  const [roleView, setRoleView] = useState<UserRoleView>('seller');
  const [otpCode, setOtpCode] = useState<string>('------');
  const [secondsLeft, setSecondsLeft] = useState<number>(60);
  const [qrSvg, setQrSvg] = useState<string>('');
  const [buyerOtpInput, setBuyerOtpInput] = useState<string>('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Chat state
  const [chatInput, setChatInput] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [blockedScamAlert, setBlockedScamAlert] = useState<{
    text: string;
    analysis: ScamAnalysis;
  } | null>(null);
  const [cautionAlert, setCautionAlert] = useState<ScamAnalysis | null>(null);

  const fetchActiveOtp = useCallback(async (dealId: string) => {
    try {
      const res = await fetch(`/api/deals/${encodeURIComponent(dealId)}/otp`);
      if (!res.ok) return;
      const data = await res.json();
      setOtpCode(data.code);
      setSecondsLeft(data.secondsRemaining);
      const svg = await QRCode.toString(data.qrPayload, {
        type: 'svg',
        margin: 1,
        width: 176,
        color: { dark: '#0B1F3A', light: '#FFFFFF' },
      });
      setQrSvg(svg);
    } catch {
      // ignore transient poll error
    }
  }, []);

  useEffect(() => {
    if (!activeDeal) return;
    setActionError(null);
    setBlockedScamAlert(null);
    setCautionAlert(null);
    setBuyerOtpInput('');
    fetchActiveOtp(activeDeal.id);
  }, [activeDeal?.id, fetchActiveOtp]);

  useEffect(() => {
    if (!activeDeal) return;
    if (activeDeal.status !== 'Funds Held' && activeDeal.status !== 'In Transit') {
      return;
    }

    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          fetchActiveOtp(activeDeal.id);
          return 60;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [activeDeal?.id, activeDeal?.status, fetchActiveOtp]);

  if (!activeDeal) {
    return (
      <div className="rounded-2xl bg-[#F6F8FA] border border-slate-200 p-8 text-center space-y-2">
        <h1 className="text-xl font-bold text-[#0B1F3A]">No Active Deal Selected</h1>
        <p className="text-sm text-slate-600">
          Select a deal from your dashboard or create a new escrow transaction.
        </p>
      </div>
    );
  }

  const currentStep = getDealProgressStep(activeDeal.status);
  const fees = calculateFeeBreakdown(activeDeal.priceZar, activeDeal.feeSplit);

  async function handleCopyShareLink() {
    if (!activeDeal) return;
    try {
      await navigator.clipboard.writeText(activeDeal.shareLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopiedLink(false);
    }
  }

  async function handleFundDeal() {
    if (!activeDeal) return;
    setActionLoading(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/deals/${encodeURIComponent(activeDeal.id)}/fund`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not fund deal.');
      onDealUpdated(data.deal);
      fetchActiveOtp(activeDeal.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Funding failed.');
    } finally {
      setActionLoading(false);
    }
  }

  async function handleReleaseFunds(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDeal) return;
    setActionLoading(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/deals/${encodeURIComponent(activeDeal.id)}/release`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otp: buyerOtpInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'OTP validation failed.');
      onDealUpdated(data.deal);
      setBuyerOtpInput('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Release failed.');
    } finally {
      setActionLoading(false);
    }
  }

  async function handleFreezeDeal() {
    if (!activeDeal) return;
    setActionLoading(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/deals/${encodeURIComponent(activeDeal.id)}/freeze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: 'Dispute opened during handover inspection — escrow payout frozen.',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not freeze deal.');
      onDealUpdated(data.deal);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Freeze failed.');
    } finally {
      setActionLoading(false);
    }
  }

  async function handleUnfreezeDeal() {
    if (!activeDeal) return;
    setActionLoading(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/deals/${encodeURIComponent(activeDeal.id)}/unfreeze`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not unfreeze deal.');
      onDealUpdated(data.deal);
      fetchActiveOtp(activeDeal.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unfreeze failed.');
    } finally {
      setActionLoading(false);
    }
  }

  async function handleSafeZoneChange(safeZoneId: string) {
    if (!activeDeal) return;
    try {
      const res = await fetch(`/api/deals/${encodeURIComponent(activeDeal.id)}/safezone`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ safeZoneId }),
      });
      const data = await res.json();
      if (res.ok && data.deal) {
        onDealUpdated(data.deal);
      }
    } catch {
      // ignore
    }
  }

  async function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDeal || !chatInput.trim()) return;

    const outgoingText = chatInput.trim();
    setChatSending(true);
    setChatError(null);
    setBlockedScamAlert(null);
    setCautionAlert(null);

    try {
      const res = await fetch(`/api/deals/${encodeURIComponent(activeDeal.id)}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: outgoingText,
          senderRole: roleView,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Scam Shield failed to analyze message.');
      }

      if (data.blocked) {
        setBlockedScamAlert({ text: outgoingText, analysis: data.analysis });
        return;
      }

      if (data.analysis?.severity === 'medium') {
        setCautionAlert(data.analysis);
      }

      if (data.deal) {
        onDealUpdated(data.deal);
      }
      setChatInput('');
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setChatSending(false);
    }
  }

  const steps = [
    { num: 1, label: '1. Funded' },
    { num: 2, label: '2. Handover' },
    { num: 3, label: '3. Released' },
  ];

  return (
    <div className="space-y-6">
      {/* Deal Header + Role View Switcher */}
      <section className="rounded-2xl bg-[#F6F8FA] border border-slate-200 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <StatusIndicator status={activeDeal.status} />
              <span className="text-xs font-mono text-slate-600">{activeDeal.code}</span>
              <span className="text-xs text-slate-500">·</span>
              <span className="text-xs text-slate-600">{activeDeal.handoverMode}</span>
            </div>
            <div className="flex flex-wrap items-baseline gap-3">
              <h1 className="text-xl sm:text-2xl font-bold text-[#0B1F3A]">
                {activeDeal.title}
              </h1>
              <span className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#0F8A5F]">
                {formatZAR(activeDeal.priceZar)}
              </span>
            </div>
            {activeDeal.imeiOrSerial && (
              <p className="text-xs text-slate-600 font-mono">
                IMEI / Serial: {activeDeal.imeiOrSerial}
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {/* Switch active deal quickly */}
            <div>
              <label htmlFor="deal-room-switcher" className="sr-only">
                Switch active deal
              </label>
              <select
                id="deal-room-switcher"
                value={activeDeal.id}
                onChange={(e) => onSelectDeal(e.target.value)}
                className="w-full sm:w-auto min-h-[44px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm font-medium text-[#0B1F3A] focus:outline-none focus:border-[#0F8A5F]"
              >
                {deals.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.title}
                  </option>
                ))}
              </select>
            </div>

            {/* Seller View / Buyer View Segmented Control */}
            <div
              role="group"
              aria-label="Test perspective toggle"
              className="inline-flex p-1 rounded-xl bg-slate-200/80 shrink-0"
            >
              <button
                type="button"
                onClick={() => setRoleView('seller')}
                aria-pressed={roleView === 'seller'}
                className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  roleView === 'seller'
                    ? 'bg-[#0B1F3A] text-white shadow-sm'
                    : 'text-slate-700 hover:text-[#0B1F3A]'
                }`}
              >
                Seller View
              </button>
              <button
                type="button"
                onClick={() => setRoleView('buyer')}
                aria-pressed={roleView === 'buyer'}
                className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  roleView === 'buyer'
                    ? 'bg-[#0F8A5F] text-white shadow-sm'
                    : 'text-slate-700 hover:text-[#0B1F3A]'
                }`}
              >
                Buyer View
              </button>
            </div>
          </div>
        </div>

        {/* 3-Step Visual Progress Bar */}
        <div aria-label="Escrow progress" className="pt-2">
          <div className="grid grid-cols-3 gap-2 sm:gap-4">
            {steps.map((step) => {
              const isCompleted =
                activeDeal.status === 'Released'
                  ? true
                  : step.num < currentStep;
              const isCurrent =
                activeDeal.status !== 'Released' && step.num === currentStep;
              const isFrozenHere = activeDeal.status === 'Frozen' && step.num === 2;

              return (
                <div key={step.num} className="space-y-2">
                  <div
                    className={`h-2 rounded-full transition-colors ${
                      isFrozenHere
                        ? 'bg-red-600'
                        : isCompleted || isCurrent
                          ? 'bg-[#0F8A5F]'
                          : 'bg-slate-200'
                    }`}
                  />
                  <div
                    className={`text-xs sm:text-sm font-semibold ${
                      isFrozenHere
                        ? 'text-red-700'
                        : isCompleted || isCurrent
                          ? 'text-[#0B1F3A]'
                          : 'text-slate-400'
                    }`}
                  >
                    {step.label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Handover Verification, Safe-Zone, Receipt & Dispute */}
        <div className="lg:col-span-7 space-y-5">
          {actionError && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-800 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{actionError}</span>
            </div>
          )}

          {/* Frozen State */}
          {activeDeal.status === 'Frozen' && (
            <div className="rounded-2xl bg-red-50 border border-red-200 p-6 space-y-4">
              <div className="flex items-start gap-3">
                <ShieldOff className="w-6 h-6 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <h2 className="text-lg font-bold text-red-900">
                    Escrow Funds Frozen — Release Paused
                  </h2>
                  <p className="text-sm text-red-800">
                    {activeDeal.frozenReason ||
                      'A dispute was opened during handover. Automated release is locked.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={actionLoading}
                onClick={handleUnfreezeDeal}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#132f57] text-white text-sm font-semibold cursor-pointer transition-colors"
              >
                {actionLoading ? 'Updating...' : 'Resolve Dispute & Resume Handover'}
              </button>
            </div>
          )}

          {/* Released State -> Instant PayShap / RTC Payout Receipt */}
          {activeDeal.status === 'Released' && activeDeal.payoutReceipt && (
            <div
              data-testid="payout-receipt"
              className="rounded-2xl bg-[#F6F8FA] border border-[#0F8A5F]/40 p-6 space-y-5"
            >
              <div className="flex items-start gap-3.5">
                <span className="w-11 h-11 rounded-xl bg-[#0F8A5F] text-white flex items-center justify-center shrink-0">
                  <Receipt className="w-5 h-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-lg font-bold text-[#0B1F3A]">
                    Instant Payout Settled ({activeDeal.payoutReceipt.rail})
                  </h2>
                  <p className="text-sm text-slate-600">
                    Buyer confirmed inspection via rotating Handover OTP. Funds cleared immediately.
                  </p>
                </div>
              </div>

              <dl className="rounded-xl bg-white border border-slate-200 p-4 space-y-2.5 text-sm">
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-600">Settlement Reference</dt>
                  <dd className="font-mono font-semibold text-[#0B1F3A]">
                    {activeDeal.payoutReceipt.referenceId}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-600">Gross Deal Value</dt>
                  <dd className="font-mono tabular-nums text-[#0B1F3A]">
                    {formatZAR(activeDeal.payoutReceipt.grossAmountZar)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <dt className="text-slate-600">Seller Escrow Fee Deducted</dt>
                  <dd className="font-mono tabular-nums text-slate-700">
                    -{formatZAR(activeDeal.payoutReceipt.feeDeductedZar)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 pt-2 border-t border-slate-200">
                  <dt className="font-semibold text-[#0B1F3A]">Net Instant Payout</dt>
                  <dd className="font-mono tabular-nums text-lg font-bold text-[#0F8A5F]">
                    {formatZAR(activeDeal.payoutReceipt.netPayoutZar)}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {/* Awaiting Payment State */}
          {activeDeal.status === 'Awaiting Payment' && (
            <div className="rounded-2xl bg-[#F6F8FA] border border-slate-200 p-6 space-y-4">
              <h2 className="text-lg font-bold text-[#0B1F3A]">
                {roleView === 'buyer'
                  ? 'Deposit Funds to Activate Handover OTP'
                  : 'Waiting for Buyer Escrow Deposit'}
              </h2>
              <p className="text-sm text-slate-600">
                {roleView === 'buyer'
                  ? `Deposit ${formatZAR(fees.buyerTotalZar)} into Vetto zero-custody protection before meeting ${activeDeal.sellerName}.`
                  : `Once ${activeDeal.buyerName} completes the ${formatZAR(fees.buyerTotalZar)} deposit, your rotating 60-second QR & OTP code activates.`}
              </p>
              {roleView === 'buyer' && (
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={handleFundDeal}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F8A5F] hover:bg-[#0c724e] text-white text-sm font-semibold cursor-pointer transition-colors"
                >
                  {actionLoading
                    ? 'Processing Deposit...'
                    : `Fund Deal Now (${formatZAR(fees.buyerTotalZar)})`}
                </button>
              )}
            </div>
          )}

          {/* Active Handover: Seller View vs Buyer View */}
          {(activeDeal.status === 'Funds Held' || activeDeal.status === 'In Transit') && (
            <>
              {roleView === 'seller' ? (
                <div className="rounded-2xl bg-[#F6F8FA] border border-slate-200 p-5 sm:p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-bold text-[#0B1F3A]">
                        Seller Handover QR &amp; Rotating OTP
                      </h2>
                      <p className="text-xs sm:text-sm text-slate-600">
                        Show this code to the buyer only after inspecting goods together.
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-mono tabular-nums shrink-0">
                      <Timer className="w-3.5 h-3.5 text-[#0F8A5F]" aria-hidden="true" />
                      Refreshes in {secondsLeft}s
                    </div>
                  </div>

                  {/* Countdown Progress Strip */}
                  <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full bg-[#0F8A5F] transition-all duration-500"
                      style={{ width: `${Math.round((secondsLeft / 60) * 100)}%` }}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-center pt-1">
                    <div className="rounded-xl bg-white p-3.5 flex flex-col items-center justify-center">
                      {qrSvg ? (
                        <div
                          aria-label="Handover QR code"
                          className="w-40 h-40 flex items-center justify-center"
                          dangerouslySetInnerHTML={{ __html: qrSvg }}
                        />
                      ) : (
                        <div className="w-40 h-40 bg-slate-100 rounded-lg animate-pulse" />
                      )}
                      <span className="mt-1.5 text-[11px] font-mono text-slate-500">
                        {activeDeal.code} · Rotating TOTP
                      </span>
                    </div>

                    <div className="space-y-3">
                      <div className="space-y-1">
                        <span className="text-xs font-medium text-slate-500">
                          Active 6-Digit Handover OTP
                        </span>
                        <div
                          data-testid="seller-otp-code"
                          className="font-mono tabular-nums text-3xl sm:text-4xl font-bold tracking-[0.18em] text-[#0B1F3A]"
                        >
                          {otpCode}
                        </div>
                      </div>

                      <div className="text-xs text-slate-600 space-y-1 pt-3 border-t border-slate-200">
                        <p className="font-semibold text-[#0B1F3A]">
                          Net Payout on Release: {formatZAR(fees.sellerNetPayoutZar)}
                        </p>
                        <p>
                          Never share this OTP over WhatsApp or phone calls before handover is complete.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Recommended SA CCTV Safe-Zone */}
                  <div className="pt-4 border-t border-slate-200 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#0B1F3A]">
                        <MapPin className="w-4 h-4 text-[#0F8A5F]" aria-hidden="true" />
                        Recommended CCTV Safe-Zone
                      </div>
                      <label htmlFor="safezone-select" className="sr-only">
                        Select CCTV Safe-Zone
                      </label>
                      <select
                        id="safezone-select"
                        value={activeDeal.safeZone.id}
                        onChange={(e) => handleSafeZoneChange(e.target.value)}
                        className="min-h-[36px] px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-medium text-[#0B1F3A]"
                      >
                        {SA_SAFE_ZONES.map((z) => (
                          <option key={z.id} value={z.id}>
                            {z.city} — {z.area}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="text-sm font-semibold text-[#0B1F3A]">
                      {activeDeal.safeZone.name}
                    </div>
                    <div className="text-xs text-slate-600">
                      {activeDeal.safeZone.city} · {activeDeal.safeZone.securityNote}
                    </div>
                  </div>
                </div>
              ) : (
                /* Buyer View */
                <form
                  onSubmit={handleReleaseFunds}
                  className="rounded-2xl bg-[#F6F8FA] border border-slate-200 p-5 sm:p-6 space-y-5"
                >
                  <div className="space-y-1">
                    <h2 className="text-lg font-bold text-[#0B1F3A]">
                      Buyer Inspection &amp; Funds Release
                    </h2>
                    <p className="text-sm text-slate-600">
                      Inspect the item carefully (check serial/IMEI, condition, and accessories). Enter the seller&apos;s active 6-digit OTP to release {formatZAR(activeDeal.priceZar)}.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="buyer-otp-input"
                      className="block text-sm font-semibold text-[#0B1F3A]"
                    >
                      Seller&apos;s 6-Digit Handover OTP
                    </label>
                    <input
                      id="buyer-otp-input"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={buyerOtpInput}
                      onChange={(e) =>
                        setBuyerOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder="Enter 6-digit code (e.g. 482910)"
                      className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-white border border-slate-200 font-mono tabular-nums text-xl tracking-[0.2em] text-[#0B1F3A] placeholder:text-slate-400 placeholder:text-sm placeholder:tracking-normal focus:outline-none focus:border-[#0F8A5F]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={actionLoading || buyerOtpInput.length !== 6}
                    className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#0F8A5F] hover:bg-[#0c724e] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    {actionLoading
                      ? 'Verifying OTP & Settling PayShap...'
                      : 'Confirm Inspection & Release Funds'}
                  </button>
                </form>
              )}
            </>
          )}

          {/* Share Link & Dispute Controls */}
          <div className="rounded-2xl bg-[#F6F8FA] border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#0B1F3A] text-[#0B1F3A] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              {copiedLink ? (
                <>
                  <Check className="w-4 h-4 text-[#0F8A5F]" aria-hidden="true" />
                  Copied {activeDeal.code} Link
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" aria-hidden="true" />
                  Copy Deal Link ({activeDeal.code})
                </>
              )}
            </button>

            {activeDeal.status !== 'Released' && activeDeal.status !== 'Frozen' && (
              <button
                type="button"
                disabled={actionLoading}
                onClick={handleFreezeDeal}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-red-50 border border-red-200 hover:bg-red-100 text-red-800 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Lock className="w-4 h-4" aria-hidden="true" />
                Open Dispute / Freeze Funds
              </button>
            )}
          </div>
        </div>

        {/* Right Column: In-Deal Chat + Gemini AI Scam Shield */}
        <section
          aria-label="In-Deal Chat and AI Scam Shield"
          className="lg:col-span-5 rounded-2xl bg-[#F6F8FA] border border-slate-200 p-5 flex flex-col gap-4"
        >
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
                <ShieldCheck className="w-4.5 h-4.5 text-[#0F8A5F]" aria-hidden="true" />
                In-Deal Chat · AI Scam Shield
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Sending as <span className="font-semibold">{roleView === 'seller' ? 'Seller' : 'Buyer'}</span> · Protected by Gemini real-time fraud screening
              </p>
            </div>
          </div>

          {/* Red Blocked Fraud Alert Banner (score >= 70) */}
          {blockedScamAlert && (
            <div
              role="alert"
              data-testid="scam-blocked-banner"
              className="rounded-xl bg-red-50 border border-red-300 p-4 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-red-800">
                  <ShieldAlert className="w-4 h-4" aria-hidden="true" />
                  MESSAGE BLOCKED · HIGH SCAM RISK
                </span>
                <span className="font-mono tabular-nums text-xs font-bold text-red-800">
                  Risk {blockedScamAlert.analysis.riskScore}/100
                </span>
              </div>
              <p className="text-xs font-semibold text-red-900">
                Tactic: {blockedScamAlert.analysis.tacticDetected}
              </p>
              <p className="text-xs text-red-800 leading-relaxed">
                {blockedScamAlert.analysis.explanation}
              </p>
              <p className="text-[11px] text-red-700">
                {blockedScamAlert.analysis.recommendedAction}
              </p>
            </div>
          )}

          {/* Yellow Warning Banner (score 40-69) */}
          {cautionAlert && (
            <div
              role="status"
              data-testid="scam-warning-banner"
              className="rounded-xl bg-amber-50 border border-amber-300 p-3.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-900">
                  <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                  SAFETY WARNING
                </span>
                <span className="font-mono tabular-nums text-xs font-bold text-amber-900">
                  Risk {cautionAlert.riskScore}/100
                </span>
              </div>
              <p className="text-xs text-amber-900 leading-relaxed">
                {cautionAlert.explanation}
              </p>
            </div>
          )}

          {chatError && (
            <div
              role="alert"
              className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-800"
            >
              {chatError}
            </div>
          )}

          {/* Message Feed */}
          <div
            data-testid="deal-chat-messages"
            className="space-y-3 max-h-[340px] overflow-y-auto pr-1"
          >
            {activeDeal.messages.map((msg) => {
              const isSeller = msg.senderRole === 'seller';
              const isCaution = msg.analysis.severity === 'medium';
              return (
                <div
                  key={msg.id}
                  className={`rounded-xl p-3.5 border text-sm space-y-1.5 ${
                    isCaution
                      ? 'bg-amber-50 border-amber-200'
                      : isSeller
                        ? 'bg-white border-slate-200'
                        : 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span
                      className={`font-semibold ${
                        isCaution
                          ? 'text-amber-900'
                          : isSeller
                            ? 'text-[#0B1F3A]'
                            : 'text-slate-200'
                      }`}
                    >
                      {msg.senderName.includes('(')
                        ? msg.senderName
                        : `${msg.senderName} · ${msg.senderRole === 'seller' ? 'Seller' : 'Buyer'}`}
                    </span>
                    <span
                      className={`font-mono tabular-nums ${
                        isCaution
                          ? 'text-amber-800'
                          : isSeller
                            ? 'text-slate-500'
                            : 'text-slate-300'
                      }`}
                    >
                      Risk {msg.analysis.riskScore}/100
                    </span>
                  </div>
                  <p
                    className={`leading-relaxed text-xs sm:text-sm ${
                      isCaution
                        ? 'text-amber-950'
                        : isSeller
                          ? 'text-slate-800'
                          : 'text-white'
                    }`}
                  >
                    {msg.text}
                  </p>
                  {isCaution && (
                    <p className="text-[11px] font-medium text-amber-800 pt-1 border-t border-amber-200/80">
                      Caution: {msg.analysis.explanation}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Quick Test Presets & Input */}
          <form onSubmit={handleSendChat} className="space-y-2.5 pt-2 border-t border-slate-200">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-slate-500">Quick test:</span>
              <button
                type="button"
                onClick={() =>
                  setChatInput(
                    'Hi, I am at the Sandton City Protea Court security desk now. Ready for inspection.'
                  )
                }
                className="px-2 py-1 rounded-md bg-white border border-slate-200 hover:border-[#0F8A5F] text-slate-700 cursor-pointer"
              >
                Safe Meetup Msg
              </button>
              <button
                type="button"
                onClick={() =>
                  setChatInput(
                    'Please pay R450 courier insurance via http://bit.ly/tcg-sa-claim and send your FNB EFT screenshot on WhatsApp first.'
                  )
                }
                className="px-2 py-1 rounded-md bg-white border border-slate-200 hover:border-red-400 text-slate-700 cursor-pointer"
              >
                Courier Trap Msg
              </button>
            </div>

            <div className="flex items-end gap-2">
              <label htmlFor="deal-chat-input" className="sr-only">
                Message in deal chat
              </label>
              <textarea
                id="deal-chat-input"
                rows={2}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Type a message to coordinate handover..."
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-[#0B1F3A] placeholder:text-slate-400 resize-none focus:outline-none focus:border-[#0F8A5F]"
              />
              <button
                type="submit"
                disabled={chatSending || !chatInput.trim()}
                aria-label="Send message"
                className="min-h-[44px] min-w-[44px] px-4 py-2.5 rounded-xl bg-[#0F8A5F] hover:bg-[#0c724e] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {chatSending ? 'Scanning...' : 'Send'}
                </span>
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
