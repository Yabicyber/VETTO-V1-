import {
  LayoutGrid,
  PlusCircle,
  QrCode,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';

export type AppView = 'dashboard' | 'create' | 'room' | 'scanner';

interface NavbarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  activeDealCode?: string;
}

const NAV_ITEMS: { id: AppView; label: string; mobileLabel: string; icon: typeof LayoutGrid }[] = [
  { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Deals', icon: LayoutGrid },
  { id: 'create', label: 'New Deal', mobileLabel: 'Create', icon: PlusCircle },
  { id: 'room', label: 'Deal Room', mobileLabel: 'Room', icon: QrCode },
  { id: 'scanner', label: 'AI Scanner', mobileLabel: 'Scanner', icon: ShieldAlert },
];

export function Navbar({ activeView, onNavigate, activeDealCode }: NavbarProps) {
  return (
    <>
      {/* Desktop & Mobile Top Header */}
      <header className="sticky top-0 z-30 h-13 md:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F8A5F] rounded-md"
          >
            <span className="w-8 h-8 rounded-lg bg-[#0B1F3A] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4.5 h-4.5 text-[#0F8A5F]" aria-hidden="true" />
            </span>
            <span className="text-base md:text-lg font-bold tracking-tight text-[#0B1F3A]">
              Vetto
            </span>
          </button>

          {/* Zone 2: Desktop Single-line Navigation */}
          <nav aria-label="Primary Navigation" className="hidden md:flex items-center gap-6">
            {NAV_ITEMS.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`py-2 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0F8A5F] ${
                    isActive
                      ? 'border-[#0F8A5F] text-[#0B1F3A] font-semibold'
                      : 'border-transparent text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  {item.label}
                  {item.id === 'room' && activeDealCode ? ` (${activeDealCode})` : ''}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('create')}
              className="px-4 py-2 min-h-[40px] rounded-lg bg-[#0F8A5F] hover:bg-[#0c724e] text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B1F3A]"
            >
              + New Deal
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom 4-Tab Bar (Height: 64px; combined sticky height 116px <= 15% of 844px) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 items-center px-1"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-1 rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0F8A5F] ${
                isActive ? 'text-[#0F8A5F] font-semibold' : 'text-slate-500 hover:text-[#0B1F3A]'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="text-[11px] leading-none whitespace-nowrap">
                {item.mobileLabel}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
