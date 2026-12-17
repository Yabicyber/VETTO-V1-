import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Lock,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import type { RuntimeMode } from '../services/escrowClient';
import type { Deal, DealStatus, ProtectedFundsSummary } from '../types/escrow';
import { formatZAR } from '../utils/escrowLogic';
import { PWAInstallButton } from './PWAInstallButton';

interface DashboardViewProps {
  deals: Deal[];
  summary: ProtectedFundsSummary;
  loading: boolean;
  error: string | null;
  runtimeMode?: RuntimeMode;
  onSelectDeal: (dealId: string) => void;
  onCreateDeal: () => void;
  onOpenScanner: () => void;
  onRetry: () => void;
  onResetDemo?: () => void;
}

const STATUS_FILTERS: Array<'All' | DealStatus> = [
  'All',
  'Funds Held',
  'In Transit',
  'Awaiting Payment',
  'Released',
  'Frozen',
];

export function StatusIndicator({ status }: { status: DealStatus }) {
  switch (status) {
    case 'Funds Held':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0F8A5F]/10 text-[#0F8A5F] text-xs font-semibold whitespace-nowrap">
          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
          Funds Held
        </span>
      );
    case 'In Transit':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#0B1F3A]/10 text-[#0B1F3A] text-xs font-semibold whitespace-nowrap">
          <Truck className="w-3.5 h-3.5" aria-hidden="true" />
          In Transit
        </span>
      );
    case 'Awaiting Payment':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-100 text-amber-800 text-xs font-semibold whitespace-nowrap">
          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
          Awaiting Payment
        </span>
      );
    case 'Released':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-100 text-emerald-800 text-xs font-semibold whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          Released
        </span>
      );
    case 'Frozen':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-100 text-red-800 text-xs font-semibold whitespace-nowrap">
          <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
          Frozen
        </span>
      );
  }
}

export function DashboardView({
  deals,
  summary,
  loading,
  error,
  runtimeMode = 'server',
  onSelectDeal,
  onCreateDeal,
  onOpenScanner,
  onRetry,
  onResetDemo,
}: DashboardViewProps) {
  const [statusFilter, setStatusFilter] = useState<'All' | DealStatus>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredDeals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return deals.filter((deal) => {
      if (statusFilter !== 'All' && deal.status !== statusFilter) return false;
      if (!q) return true;
      return (
        deal.title.toLowerCase().includes(q) ||
        deal.code.toLowerCase().includes(q) ||
        deal.category.toLowerCase().includes(q) ||
        deal.handoverMode.toLowerCase().includes(q)
      );
    });
  }, [deals, statusFilter, searchQuery]);

  return (
    <div className="space-y-8">
      {/* Primary Escrow Summary Banner */}
      <section
        aria-label="Protected Funds Summary"
        className="rounded-2xl bg-[#0B1F3A] text-white p-6 sm:p-8"
      >
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-300">
              Total Protected Funds (ZAR Escrow)
            </p>
            <h1
              data-testid="total-protected-funds"
              className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight font-mono tabular-nums text-white"
            >
              {formatZAR(summary.totalProtected)}
            </h1>
            <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-slate-300 tabular-nums">
              <span>Funds Held: {formatZAR(summary.heldTotal)}</span>
              <span aria-hidden="true">·</span>
              <span>In Transit: {formatZAR(summary.inTransitTotal)}</span>
              <span aria-hidden="true">·</span>
              <span>Awaiting Payment: {formatZAR(summary.awaitingTotal)}</span>
              {summary.frozenTotal > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-red-300">Frozen: {formatZAR(summary.frozenTotal)}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onCreateDeal}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F8A5F] hover:bg-[#0c724e] text-white text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Create Escrow Deal
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onOpenScanner}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-medium whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <ShieldCheck className="w-4 h-4 text-[#0F8A5F]" aria-hidden="true" />
              Scan PoP / IMEI
            </button>
            <PWAInstallButton variant="hero" />
          </div>
        </div>
      </section>

      {/* Active Deals Section */}
      <section aria-label="Active Escrow Deals" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-[#0B1F3A]">
              Active Deals
            </h2>
            <p className="text-sm text-slate-600">
              Select any transaction to open its Live Deal Room, rotating QR code, and AI Scam Shield.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
            {runtimeMode === 'demo' && onResetDemo && (
              <button
                type="button"
                data-testid="reset-demo-button"
                onClick={onResetDemo}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F6F8FA] border border-slate-200 hover:border-[#0B1F3A] text-xs sm:text-sm font-semibold text-[#0B1F3A] whitespace-nowrap inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#0F8A5F]" aria-hidden="true" />
                Reset Demo
              </button>
            )}

            <div className="relative w-full sm:w-72">
              <label htmlFor="deal-search" className="sr-only">
                Search deals
              </label>
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="deal-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search item, code, or courier..."
                className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-[#F6F8FA] border border-slate-200 text-sm text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none focus:border-[#0F8A5F] focus:bg-white transition-colors"
              />
            </div>
          </div>
        </div>

        {/* Interactive Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filter deals by status"
          className="flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          {STATUS_FILTERS.map((status) => {
            const active = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(status)}
                className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0B1F3A] text-white'
                    : 'bg-[#F6F8FA] text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-200/70'
                }`}
              >
                {status}
              </button>
            );
          })}
        </div>

        {/* Loading, Error, Empty, or Populated State */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-44 rounded-2xl bg-[#F6F8FA] border border-slate-200 p-5 animate-pulse"
              />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-2xl bg-[#F6F8FA] border border-red-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-red-900">
                Could not load escrow deals
              </h3>
              <p className="text-sm text-red-700 mt-1">{error}</p>
            </div>
            <button
              type="button"
              onClick={onRetry}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-sm font-semibold whitespace-nowrap cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : filteredDeals.length === 0 ? (
          <div className="rounded-2xl bg-[#F6F8FA] border border-slate-200 p-8 text-center space-y-3">
            <h3 className="text-base font-semibold text-[#0B1F3A]">
              No matching deals found
            </h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Adjust your search filter or create a new zero-custody escrow deal to get started.
            </p>
            <button
              type="button"
              onClick={onCreateDeal}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0F8A5F] text-white text-sm font-semibold cursor-pointer"
            >
              Create New Deal
            </button>
          </div>
        ) : (
          <div
            data-testid="deals-list"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
          >
            {filteredDeals.map((deal) => (
              <button
                key={deal.id}
                type="button"
                onClick={() => onSelectDeal(deal.id)}
                className="group text-left rounded-2xl bg-[#F6F8FA] hover:bg-white border border-slate-200 hover:border-[#0F8A5F] p-5 flex flex-col justify-between gap-5 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F8A5F]"
              >
                <div className="space-y-2.5 w-full">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-base font-bold text-[#0B1F3A] group-hover:text-[#0F8A5F] transition-colors leading-snug">
                      {deal.title}
                    </h3>
                    <span className="font-mono tabular-nums text-base font-bold text-[#0B1F3A] whitespace-nowrap shrink-0">
                      {formatZAR(deal.priceZar)}
                    </span>
                  </div>

                  {/* Clean unboxed metadata with typographic separators */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                    <span>{deal.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{deal.handoverMode}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{deal.code}</span>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-200/80 w-full flex items-center justify-between gap-3">
                  <StatusIndicator status={deal.status} />
                  <span className="text-xs font-semibold text-[#0B1F3A] group-hover:text-[#0F8A5F] inline-flex items-center gap-1 whitespace-nowrap">
                    Open Deal Room
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
