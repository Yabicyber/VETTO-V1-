import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'hero' | 'subtle';
}

export function PWAInstallButton({ variant = 'hero' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Suppress button when already running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  const buttonClasses =
    variant === 'hero'
      ? 'min-h-[44px] px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-medium whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white'
      : 'min-h-[40px] px-3.5 py-2 rounded-lg bg-[#F6F8FA] border border-slate-200 hover:border-[#0B1F3A] text-[#0B1F3A] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer inline-flex items-center gap-1.5';

  if (isInstallable) {
    return (
      <button type="button" onClick={install} className={buttonClasses}>
        <Download className="w-4 h-4 text-[#0F8A5F]" aria-hidden="true" />
        Install App
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={buttonClasses}
      >
        {isIOS ? (
          <Share className="w-4 h-4 text-[#0F8A5F]" aria-hidden="true" />
        ) : (
          <Download className="w-4 h-4 text-[#0F8A5F]" aria-hidden="true" />
        )}
        {isIOS ? 'Install on iOS' : 'Install App'}
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white text-[#0B1F3A] border border-slate-200 p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h2
                id="pwa-install-guide-title"
                className="text-lg font-bold text-[#0B1F3A]"
              >
                {isIOS ? 'Install Vetto on iPhone / iPad' : 'Install Vetto App'}
              </h2>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2 text-sm text-slate-600 list-decimal list-inside">
                <li>
                  Tap the <strong className="text-[#0B1F3A]">Share</strong> button in the Safari toolbar.
                </li>
                <li>
                  Scroll down and tap <strong className="text-[#0B1F3A]">Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong className="text-[#0B1F3A]">Add</strong> to launch Vetto full-screen offline.
                </li>
              </ol>
            ) : (
              <ol className="space-y-2 text-sm text-slate-600 list-decimal list-inside">
                <li>
                  Open Vetto directly in Chrome, Edge, or Safari (outside an embedded preview frame).
                </li>
                <li>
                  Click the <strong className="text-[#0B1F3A]">Install</strong> icon in the browser address bar or menu (<strong className="text-[#0B1F3A]">Add to Home Screen</strong> on mobile).
                </li>
                <li>
                  Launch Vetto from your home screen with offline demo persistence.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-[#0B1F3A] hover:bg-[#132f57] text-white text-sm font-semibold cursor-pointer transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
