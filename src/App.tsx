import { useCallback, useEffect, useMemo, useState } from 'react';
import { CreateDealView } from './components/CreateDealView';
import { DashboardView } from './components/DashboardView';
import { DealRoomView } from './components/DealRoomView';
import { type AppView, Navbar } from './components/Navbar';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ScamScannerView } from './components/ScamScannerView';
import { escrowClient, type RuntimeMode } from './services/escrowClient';
import type { Deal, ProtectedFundsSummary } from './types/escrow';
import { calculateTotalProtectedFunds } from './utils/escrowLogic';

const EMPTY_SUMMARY: ProtectedFundsSummary = {
  totalProtected: 0,
  heldTotal: 0,
  inTransitTotal: 0,
  frozenTotal: 0,
  awaitingTotal: 0,
  releasedTotal: 0,
};

function getRequestedDealCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const queryDeal = params.get('deal');
    if (queryDeal && queryDeal.trim()) {
      return queryDeal.trim().toUpperCase();
    }
    const hashMatch = window.location.hash.match(/#\/d\/([A-Za-z0-9-]+)/);
    if (hashMatch?.[1]) {
      return hashMatch[1].trim().toUpperCase();
    }
  } catch {
    return null;
  }
  return null;
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [deals, setDeals] = useState<Deal[]>([]);
  const [selectedDealId, setSelectedDealId] = useState<string>('');
  const [runtimeMode, setRuntimeMode] = useState<RuntimeMode>('server');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadDeals = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { deals: fetchedDeals, mode } = await escrowClient.fetchDeals();
      setRuntimeMode(mode);
      setDeals(fetchedDeals);

      const requestedCode = getRequestedDealCodeFromUrl();
      const matchedDeepLink = requestedCode
        ? fetchedDeals.find(
            (d) =>
              d.code.toUpperCase() === requestedCode ||
              d.id.toUpperCase() === requestedCode
          )
        : undefined;

      if (matchedDeepLink) {
        setSelectedDealId(matchedDeepLink.id);
        setActiveView('room');
      } else {
        setSelectedDealId((prev) =>
          prev && fetchedDeals.some((d) => d.id === prev)
            ? prev
            : fetchedDeals[0]?.id || ''
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Vetto server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDeals();
  }, [loadDeals]);

  const summary = useMemo(
    () => (deals.length > 0 ? calculateTotalProtectedFunds(deals) : EMPTY_SUMMARY),
    [deals]
  );

  const activeDeal = useMemo(
    () => deals.find((d) => d.id === selectedDealId) ?? deals[0],
    [deals, selectedDealId]
  );

  function handleSelectDeal(dealId: string) {
    setSelectedDealId(dealId);
    setActiveView('room');
  }

  function handleDealCreated(newDeal: Deal) {
    setDeals((prev) => [newDeal, ...prev.filter((d) => d.id !== newDeal.id)]);
    setSelectedDealId(newDeal.id);
  }

  function handleDealUpdated(updated: Deal) {
    setDeals((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
  }

  function handleResetDemo() {
    const { deals: seeded } = escrowClient.resetDemo();
    setDeals(seeded);
    setSelectedDealId(seeded[0]?.id || '');
  }

  return (
    <div className="min-h-screen bg-white text-[#0B1F3A] flex flex-col">
      <Navbar
        activeView={activeView}
        onNavigate={setActiveView}
        activeDealCode={activeDeal?.code}
      />

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-12">
        {activeView === 'dashboard' && (
          <DashboardView
            deals={deals}
            summary={summary}
            loading={loading}
            error={error}
            runtimeMode={runtimeMode}
            onSelectDeal={handleSelectDeal}
            onCreateDeal={() => setActiveView('create')}
            onOpenScanner={() => setActiveView('scanner')}
            onRetry={loadDeals}
            onResetDemo={handleResetDemo}
          />
        )}

        {activeView === 'create' && (
          <CreateDealView
            onDealCreated={handleDealCreated}
            onOpenDealRoom={(dealId) => {
              setSelectedDealId(dealId);
              setActiveView('room');
            }}
          />
        )}

        {activeView === 'room' && (
          <DealRoomView
            deals={deals}
            activeDeal={activeDeal}
            onSelectDeal={(dealId) => setSelectedDealId(dealId)}
            onDealUpdated={handleDealUpdated}
          />
        )}

        {activeView === 'scanner' && <ScamScannerView />}
      </main>

      <OfflineIndicator />
    </div>
  );
}
