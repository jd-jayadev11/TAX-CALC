import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, Share, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { canInstall, hasNativePrompt, isIosSafari, promptInstall } = usePWAInstall();
  const [iosModalOpen, setIosModalOpen] = useState(false);

  useEffect(() => {
    if (!iosModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIosModalOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [iosModalOpen]);

  if (!canInstall) return null;

  const handleClick = async () => {
    if (hasNativePrompt) {
      await promptInstall();
    } else if (isIosSafari) {
      setIosModalOpen(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label="Install TAX CALC. offline app"
        title="Install TAX CALC. for offline use"
        className="inline-flex h-9 w-9 sm:w-auto lg:h-10 items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--accent)] bg-[var(--accent-soft)] sm:px-2.5 font-display text-[10px] font-bold tracking-wider uppercase leading-none text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-contrast)] transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        <span className="hidden md:inline">Install App</span>
      </button>

      {iosModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install TAX CALC. on iOS"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div className="theme-surface w-full max-w-sm rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg-surface)] p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="micro-label text-[10px] text-[var(--accent)]">
                  OFFLINE APP INSTALLATION · iOS SAFARI
                </div>
                <h2 className="mt-1 font-display text-base font-extrabold text-[var(--text-primary)]">
                  Install TAX CALC. on Home Screen
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIosModalOpen(false)}
                aria-label="Close install instructions"
                className="rounded p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <ol className="mt-4 space-y-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              <li className="flex items-start gap-2">
                <span className="font-display font-bold text-[var(--accent)]">1.</span>
                <span>
                  Tap the <Share className="inline h-3.5 w-3.5 mx-0.5 text-[var(--text-primary)]" strokeWidth={1.75} />{' '}
                  <strong className="text-[var(--text-primary)]">Share</strong> button in the Safari browser bar.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-display font-bold text-[var(--accent)]">2.</span>
                <span>
                  Scroll down and tap <strong className="text-[var(--text-primary)]">Add to Home Screen</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="font-display font-bold text-[var(--accent)]">3.</span>
                <span>
                  Tap <strong className="text-[var(--text-primary)]">Add</strong> to launch TAX CALC. fullscreen and 100% offline.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setIosModalOpen(false)}
              className="mt-5 w-full rounded-[var(--radius-control)] bg-[var(--accent)] py-2 font-display text-[11px] font-bold tracking-wider uppercase text-[var(--accent-contrast)]"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineStatusToast() {
  const isOnline = useOnlineStatus();
  const [swRegistration, setSwRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [swDismissed, setSwDismissed] = useState(false);

  useEffect(() => {
    const onSwUpdate = (event: Event) => {
      const customEvent = event as CustomEvent<ServiceWorkerRegistration>;
      if (customEvent.detail) {
        setSwRegistration(customEvent.detail);
        setSwDismissed(false);
      }
    };
    window.addEventListener('taxcalc-sw-update', onSwUpdate);
    return () => window.removeEventListener('taxcalc-sw-update', onSwUpdate);
  }, []);

  const handleRefreshApp = () => {
    if (!swRegistration) return;
    let reloaded = false;
    const onControllerChange = () => {
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange, { once: true });
    }
    if (swRegistration.waiting) {
      swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  };

  const showUpdateToast = Boolean(swRegistration && !swDismissed);
  if (isOnline && !showUpdateToast) return null;

  return (
    <div className="no-print fixed bottom-[116px] lg:bottom-20 xl:bottom-4 left-4 z-40 flex flex-col items-start gap-2">
      {showUpdateToast && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2.5 rounded-[var(--radius-control)] border border-[var(--accent)] bg-[var(--bg-surface)] px-3 py-2 shadow-lg"
        >
          <RefreshCw className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" strokeWidth={1.75} />
          <span className="font-display text-[10px] font-bold tracking-wider uppercase text-[var(--text-primary)] whitespace-nowrap">
            New Update Ready
          </span>
          <button
            type="button"
            onClick={handleRefreshApp}
            className="rounded-md bg-[var(--accent)] px-2.5 py-1 font-display text-[10px] font-bold tracking-wider uppercase text-[var(--accent-contrast)] hover:opacity-90 transition-opacity whitespace-nowrap"
          >
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setSwDismissed(true)}
            aria-label="Dismiss update notification"
            className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
      )}

      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--warning)] bg-[var(--bg-surface)] px-3.5 py-2 shadow-lg"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0 text-[var(--warning)]" strokeWidth={1.75} />
          <span className="font-display text-[10px] font-bold tracking-wider uppercase text-[var(--text-primary)]">
            Offline Mode · Local Tax Engine Active
          </span>
        </div>
      )}
    </div>
  );
}
