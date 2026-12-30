import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';

export type DeviceClass = 'phone' | 'tablet' | 'compact-laptop' | 'desktop';
export type DensityMode = 'compact' | 'comfortable';

export interface AdaptiveDeviceMetrics {
  deviceClass: DeviceClass;
  isTouchPrimary: boolean;
  isShortViewport: boolean;
  viewportWidth: number;
  viewportHeight: number;
  paneWidth: number;
  effectiveZoom: number;
}

export interface DeviceErgonomics {
  preferredSidebarCollapsed: boolean;
  densityMode: DensityMode;
}

interface StoredDeviceErgonomicsEntry {
  preferredSidebarCollapsed: boolean;
  densityMode: DensityMode;
  userOverridden?: boolean;
  updatedAt: string;
}

type DeviceErgonomicsStore = Record<string, StoredDeviceErgonomicsEntry>;

export const DEVICE_ERGONOMICS_STORAGE_KEY = 'taxcalc_device_ergonomics_v1';

export function classifyDeviceClass(viewportWidth: number): DeviceClass {
  if (viewportWidth < 640) return 'phone';
  if (viewportWidth < 1024) return 'tablet';
  if (viewportWidth < 1400) return 'compact-laptop';
  return 'desktop';
}

export function getDeviceErgonomicsKey(
  deviceClass: DeviceClass,
  isTouchPrimary: boolean,
): string {
  return `${deviceClass}:${isTouchPrimary ? 'touch' : 'pointer'}`;
}

export function computeDensityMode(
  isShortViewport: boolean,
  paneWidth: number,
): DensityMode {
  return isShortViewport || paneWidth < 680 ? 'compact' : 'comfortable';
}

export function computeAdaptiveRootFontSize(
  viewportWidth: number,
  viewportHeight: number,
  deviceClass: DeviceClass,
): string {
  if (viewportWidth < 400 || (deviceClass === 'compact-laptop' && viewportHeight <= 768)) {
    return '14.5px';
  }
  if (viewportWidth >= 1800) return '16.5px';
  if (viewportWidth >= 1200) return '15.75px';
  if (viewportWidth >= 768) return '15.25px';
  return '14.5px';
}

export function computeAdaptiveFieldMinWidth(paneWidth: number): string {
  if (paneWidth < 520) return '100%';
  if (paneWidth < 860) return '245px';
  return '270px';
}

export function computeAdaptiveKpiMinWidth(paneWidth: number): string {
  return paneWidth < 460 ? '145px' : '175px';
}

export function computeAdaptiveRootConfig(
  metrics: AdaptiveDeviceMetrics,
  ergonomics: DeviceErgonomics,
): {
  attributes: Record<string, string>;
  cssVars: Record<string, string>;
  rootFontSize: string;
} {
  const rootFontSize = computeAdaptiveRootFontSize(
    metrics.viewportWidth,
    metrics.viewportHeight,
    metrics.deviceClass,
  );
  return {
    rootFontSize,
    attributes: {
      'data-device-class': metrics.deviceClass,
      'data-pointer': metrics.isTouchPrimary ? 'coarse' : 'fine',
      'data-density': ergonomics.densityMode,
    },
    cssVars: {
      '--adaptive-root-font-size': rootFontSize,
      '--live-pane-width': `${Math.round(metrics.paneWidth)}px`,
      '--adaptive-card-pad': 'clamp(0.875rem, 1.8cqi, 1.5rem)',
      '--adaptive-section-gap': 'clamp(0.875rem, 2cqi, 1.5rem)',
      '--adaptive-grid-gap': ergonomics.densityMode === 'compact' ? '0.75rem' : '1rem',
      '--adaptive-input-h': metrics.isTouchPrimary ? '2.75rem' : '2.45rem',
      '--adaptive-control-min-h': metrics.isTouchPrimary ? '44px' : '38px',
      '--adaptive-field-min-w': computeAdaptiveFieldMinWidth(metrics.paneWidth),
      '--adaptive-kpi-min-w': computeAdaptiveKpiMinWidth(metrics.paneWidth),
    },
  };
}

export function resolveDeviceErgonomics(
  metrics: AdaptiveDeviceMetrics,
  storedEntry: StoredDeviceErgonomicsEntry | undefined,
): DeviceErgonomics {
  const densityMode = computeDensityMode(metrics.isShortViewport, metrics.paneWidth);

  if (storedEntry?.userOverridden) {
    return {
      preferredSidebarCollapsed: Boolean(storedEntry.preferredSidebarCollapsed),
      densityMode,
    };
  }

  // Auto-collapse on compact laptops with narrow center panes unless the user overrides it.
  // Once auto-learned in storedEntry, hold it so collapsing the sidebar doesn't oscillate back open.
  if (metrics.deviceClass === 'compact-laptop') {
    if (storedEntry && typeof storedEntry.preferredSidebarCollapsed === 'boolean') {
      return {
        preferredSidebarCollapsed: storedEntry.preferredSidebarCollapsed,
        densityMode,
      };
    }
    return {
      preferredSidebarCollapsed: metrics.paneWidth < 640,
      densityMode,
    };
  }

  return {
    preferredSidebarCollapsed: storedEntry?.preferredSidebarCollapsed ?? false,
    densityMode,
  };
}

function loadErgonomicsStore(): DeviceErgonomicsStore {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(DEVICE_ERGONOMICS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as DeviceErgonomicsStore;
  } catch {
    return {};
  }
}

function saveErgonomicsStore(store: DeviceErgonomicsStore): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(DEVICE_ERGONOMICS_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

function readViewportMetrics(paneWidthFallback?: number): AdaptiveDeviceMetrics {
  if (typeof window === 'undefined') {
    return {
      deviceClass: 'desktop',
      isTouchPrimary: false,
      isShortViewport: false,
      viewportWidth: 1280,
      viewportHeight: 800,
      paneWidth: paneWidthFallback ?? 820,
      effectiveZoom: 100,
    };
  }
  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 800;
  const isTouchPrimary =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  return {
    deviceClass: classifyDeviceClass(vw),
    isTouchPrimary,
    isShortViewport: vh <= 800,
    viewportWidth: vw,
    viewportHeight: vh,
    paneWidth: Math.round(paneWidthFallback ?? vw),
    effectiveZoom: Math.round((window.devicePixelRatio || 1) * 100),
  };
}

function applyConfigToRoot(
  metrics: AdaptiveDeviceMetrics,
  ergonomics: DeviceErgonomics,
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const { attributes, cssVars, rootFontSize } = computeAdaptiveRootConfig(metrics, ergonomics);
  for (const [k, v] of Object.entries(attributes)) {
    root.setAttribute(k, v);
  }
  for (const [k, v] of Object.entries(cssVars)) {
    root.style.setProperty(k, v);
  }
  root.style.fontSize = rootFontSize;
}

export interface AdaptiveDeviceEngineResult {
  metrics: AdaptiveDeviceMetrics;
  ergonomics: DeviceErgonomics;
  deviceKey: string;
  recordSidebarPreference: (collapsed: boolean) => void;
}

/**
 * Continuously senses <main> container width, pointer type, viewport height, and DPR zoom,
 * injecting live data-* attributes and --adaptive-* CSS custom properties onto <html>
 * while learning per-device sidebar ergonomics in localStorage.
 */
export function useAdaptiveDeviceEngine(
  mainRef: RefObject<HTMLElement | null>,
): AdaptiveDeviceEngineResult {
  const storeRef = useRef<DeviceErgonomicsStore>(loadErgonomicsStore());
  const rafRef = useRef<number | null>(null);
  const resizeDebounceRef = useRef<number | null>(null);

  const [state, setState] = useState<{
    metrics: AdaptiveDeviceMetrics;
    ergonomics: DeviceErgonomics;
    deviceKey: string;
  }>(() => {
    const metrics = readViewportMetrics();
    const deviceKey = getDeviceErgonomicsKey(metrics.deviceClass, metrics.isTouchPrimary);
    const ergonomics = resolveDeviceErgonomics(metrics, storeRef.current[deviceKey]);
    return { metrics, ergonomics, deviceKey };
  });

  const syncNow = useCallback((explicitPaneWidth?: number) => {
    const el = mainRef.current;
    const measuredWidth =
      typeof explicitPaneWidth === 'number' && explicitPaneWidth > 0
        ? explicitPaneWidth
        : el
          ? el.getBoundingClientRect().width
          : typeof window !== 'undefined'
            ? window.innerWidth
            : 820;

    const metrics = readViewportMetrics(measuredWidth);
    const deviceKey = getDeviceErgonomicsKey(metrics.deviceClass, metrics.isTouchPrimary);
    const existing = storeRef.current[deviceKey];
    const ergonomics = resolveDeviceErgonomics(metrics, existing);

    // Lock in auto-learned compact-laptop collapse once triggered so widening <main> doesn't oscillate.
    if (
      metrics.deviceClass === 'compact-laptop' &&
      !existing?.userOverridden &&
      !existing &&
      ergonomics.preferredSidebarCollapsed
    ) {
      storeRef.current = {
        ...storeRef.current,
        [deviceKey]: {
          preferredSidebarCollapsed: true,
          densityMode: ergonomics.densityMode,
          userOverridden: false,
          updatedAt: new Date().toISOString(),
        },
      };
      saveErgonomicsStore(storeRef.current);
    }

    applyConfigToRoot(metrics, ergonomics);

    setState((prev) => {
      if (
        prev.deviceKey === deviceKey &&
        prev.metrics.deviceClass === metrics.deviceClass &&
        prev.metrics.isTouchPrimary === metrics.isTouchPrimary &&
        prev.metrics.isShortViewport === metrics.isShortViewport &&
        prev.metrics.viewportWidth === metrics.viewportWidth &&
        prev.metrics.viewportHeight === metrics.viewportHeight &&
        prev.metrics.paneWidth === metrics.paneWidth &&
        prev.metrics.effectiveZoom === metrics.effectiveZoom &&
        prev.ergonomics.preferredSidebarCollapsed === ergonomics.preferredSidebarCollapsed &&
        prev.ergonomics.densityMode === ergonomics.densityMode
      ) {
        return prev;
      }
      return { metrics, ergonomics, deviceKey };
    });
  }, [mainRef]);

  const scheduleSync = useCallback((explicitPaneWidth?: number) => {
    if (typeof window === 'undefined') return;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
    }
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      syncNow(explicitPaneWidth);
    });
  }, [syncNow]);

  useEffect(() => {
    syncNow();

    const el = mainRef.current;
    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver((entries) => {
        const width = entries[0]?.contentRect?.width;
        if (resizeDebounceRef.current !== null) {
          window.clearTimeout(resizeDebounceRef.current);
        }
        resizeDebounceRef.current = window.setTimeout(() => {
          resizeDebounceRef.current = null;
          scheduleSync(width);
        }, 220);
      });
      observer.observe(el);
    }

    const onResize = () => scheduleSync();
    window.addEventListener('resize', onResize, { passive: true });

    const mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)')
        : null;
    const onPointerChange = () => scheduleSync();
    if (mq) {
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onPointerChange);
      } else if (typeof mq.addListener === 'function') {
        mq.addListener(onPointerChange);
      }
    }

    return () => {
      if (observer) observer.disconnect();
      window.removeEventListener('resize', onResize);
      if (mq) {
        if (typeof mq.removeEventListener === 'function') {
          mq.removeEventListener('change', onPointerChange);
        } else if (typeof mq.removeListener === 'function') {
          mq.removeListener(onPointerChange);
        }
      }
      if (resizeDebounceRef.current !== null) {
        window.clearTimeout(resizeDebounceRef.current);
        resizeDebounceRef.current = null;
      }
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [mainRef, scheduleSync, syncNow]);

  const recordSidebarPreference = useCallback(
    (collapsed: boolean) => {
      const currentMetrics = readViewportMetrics(
        mainRef.current?.getBoundingClientRect().width ?? state.metrics.paneWidth,
      );
      const key = getDeviceErgonomicsKey(
        currentMetrics.deviceClass,
        currentMetrics.isTouchPrimary,
      );
      const densityMode = computeDensityMode(
        currentMetrics.isShortViewport,
        currentMetrics.paneWidth,
      );
      const nextEntry: StoredDeviceErgonomicsEntry = {
        preferredSidebarCollapsed: collapsed,
        densityMode,
        userOverridden: true,
        updatedAt: new Date().toISOString(),
      };
      storeRef.current = {
        ...storeRef.current,
        [key]: nextEntry,
      };
      saveErgonomicsStore(storeRef.current);

      const nextErgonomics: DeviceErgonomics = {
        preferredSidebarCollapsed: collapsed,
        densityMode,
      };
      applyConfigToRoot(currentMetrics, nextErgonomics);
      setState({
        metrics: currentMetrics,
        ergonomics: nextErgonomics,
        deviceKey: key,
      });
    },
    [mainRef, state.metrics.paneWidth],
  );

  return {
    metrics: state.metrics,
    ergonomics: state.ergonomics,
    deviceKey: state.deviceKey,
    recordSidebarPreference,
  };
}
