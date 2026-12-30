import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);

declare global {
  interface Window {
    __TAXCALC_SW_REGISTERED__?: boolean;
  }
}

if (
  import.meta.env.PROD &&
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  !window.__TAXCALC_SW_REGISTERED__
) {
  window.__TAXCALC_SW_REGISTERED__ = true;

  window.addEventListener('load', () => {
    const notifyUpdateReady = (registration: ServiceWorkerRegistration) => {
      window.dispatchEvent(new CustomEvent('taxcalc-sw-update', { detail: registration }));
    };

    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        if (registration.waiting && navigator.serviceWorker.controller) {
          notifyUpdateReady(registration);
        }

        registration.addEventListener('updatefound', () => {
          const installingWorker = registration.installing;
          if (!installingWorker) return;
          installingWorker.addEventListener('statechange', () => {
            if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
              notifyUpdateReady(registration);
            }
          });
        });
      })
      .catch(() => {
        window.__TAXCALC_SW_REGISTERED__ = false;
      });
  });
}
