import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, WifiOff, X } from 'lucide-react';

export function PwaStatusBanner() {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const isReloadingRef = useRef(false);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return undefined;
    }

    let activeRegistration: ServiceWorkerRegistration | null = null;
    let trackedInstalling: ServiceWorker | null = null;

    const markWaiting = (worker: ServiceWorker | null) => {
      if (!worker) return;
      setWaitingWorker(worker);
      setDismissed(false);
    };

    const handleInstallingStateChange = () => {
      if (
        trackedInstalling &&
        trackedInstalling.state === 'installed' &&
        navigator.serviceWorker.controller
      ) {
        markWaiting(trackedInstalling);
      }
    };

    const handleUpdateFound = () => {
      if (!activeRegistration) return;
      if (trackedInstalling) {
        trackedInstalling.removeEventListener('statechange', handleInstallingStateChange);
      }
      trackedInstalling = activeRegistration.installing;
      if (trackedInstalling) {
        trackedInstalling.addEventListener('statechange', handleInstallingStateChange);
      }
    };

    const attachRegistration = (reg: ServiceWorkerRegistration) => {
      if (activeRegistration === reg) return;
      if (activeRegistration) {
        activeRegistration.removeEventListener('updatefound', handleUpdateFound);
      }
      activeRegistration = reg;
      if (reg.waiting && navigator.serviceWorker.controller) {
        markWaiting(reg.waiting);
      }
      reg.addEventListener('updatefound', handleUpdateFound);
    };

    const onCustomSwUpdate = (event: Event) => {
      const customEvent = event as CustomEvent<ServiceWorkerRegistration>;
      if (customEvent.detail) {
        attachRegistration(customEvent.detail);
      }
    };

    const onControllerChange = () => {
      if (isReloadingRef.current) return;
      isReloadingRef.current = true;
      window.location.reload();
    };

    window.addEventListener('taxcalc-sw-update', onCustomSwUpdate);
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (reg) attachRegistration(reg);
      })
      .catch(() => undefined);

    return () => {
      window.removeEventListener('taxcalc-sw-update', onCustomSwUpdate);
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      if (activeRegistration) {
        activeRegistration.removeEventListener('updatefound', handleUpdateFound);
      }
      if (trackedInstalling) {
        trackedInstalling.removeEventListener('statechange', handleInstallingStateChange);
      }
    };
  }, []);

  const handleUpdate = () => {
    if (!waitingWorker) {
      window.location.reload();
      return;
    }
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  };

  const showUpdateToast = Boolean(waitingWorker && !dismissed);
  if (isOnline && !showUpdateToast) return null;

  return (
    <div className="no-print fixed right-4 z-50 flex flex-col items-end gap-2 bottom-[calc(env(safe-area-inset-bottom,0px)+5rem)] lg:bottom-[calc(env(safe-area-inset-bottom,0px)+1rem)]">
      {showUpdateToast && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2.5 rounded-[var(--radius-control)] border border-emerald-500/40 bg-[#0B1410] px-3.5 py-2 text-emerald-50 shadow-2xl"
        >
          <RefreshCw className="h-3.5 w-3.5 shrink-0 text-emerald-400" strokeWidth={2} />
          <span className="font-display text-[11px] font-bold tracking-wider uppercase whitespace-nowrap">
            New version ready
          </span>
          <button
            type="button"
            onClick={handleUpdate}
            className="rounded-md bg-emerald-500 px-2.5 py-1 font-display text-[10px] font-bold tracking-wider uppercase text-[#07110C] hover:bg-emerald-400 transition-colors whitespace-nowrap"
          >
            Update
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss update notification"
            className="inline-flex h-6 w-6 items-center justify-center rounded text-emerald-200/70 hover:bg-emerald-900/60 hover:text-emerald-50 transition-colors"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        </div>
      )}

      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-[var(--radius-control)] border border-amber-500/40 bg-[#0B0F0D]/95 px-3 py-1.5 text-amber-100 shadow-lg backdrop-blur-sm"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-400" strokeWidth={1.75} />
          <span className="font-display text-[10px] font-bold tracking-wider uppercase whitespace-nowrap">
            Offline Mode · Local Vault Active
          </span>
        </div>
      )}
    </div>
  );
}
