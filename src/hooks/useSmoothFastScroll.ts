import { useEffect, type RefObject } from 'react';

const LINE_HEIGHT_PX = 36;
const WHEEL_SPEED_MULTIPLIER = 1.28;
const LERP_FACTOR = 0.26;
const TRACKPAD_DELTA_THRESHOLD = 48;
const STOP_EPSILON_PX = 0.5;
const DESKTOP_MIN_WIDTH = 1024;

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function hasScrollableAncestor(target: EventTarget | null, boundary: HTMLElement): boolean {
  if (!(target instanceof Node)) return false;
  let el: HTMLElement | null =
    target instanceof HTMLElement ? target : target.parentElement;

  while (el && el !== boundary) {
    const style = window.getComputedStyle(el);
    const overflowY = style.overflowY;
    const isScrollable =
      (overflowY === 'auto' || overflowY === 'scroll') &&
      el.scrollHeight > el.clientHeight + 1;
    if (isScrollable) {
      return true;
    }
    el = el.parentElement;
  }

  return false;
}

/**
 * Zero-dependency rAF smooth mouse-wheel accelerator for the desktop center workspace.
 * - Leaves precision laptop trackpads, mobile/tablet touch momentum, horizontal/zoom gestures,
 *   and nested scrollable containers completely untouched.
 * - Protects focused `<input type="number">` fields from accidental wheel mutations.
 * - Runs a framerate-independent lerp loop only while gliding (0% idle CPU).
 */
export function useSmoothFastScroll(
  containerRef: RefObject<HTMLElement | null>,
  activeTabKey: string,
): void {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const container = containerRef.current;
    if (!container) return;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reducedMotionQuery.matches) return;

    let rafId: number | null = null;
    let lastTime = 0;
    let targetScrollTop = container.scrollTop;

    const cancelGlide = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTime = 0;
    };

    // Reset smoothly to top on tab switch (cancel any in-flight wheel glide first)
    if (window.innerWidth >= DESKTOP_MIN_WIDTH) {
      cancelGlide();
      targetScrollTop = 0;
      container.scrollTop = 0;
    }

    const syncTarget = () => {
      targetScrollTop = container.scrollTop;
    };

    const tick = (now: number) => {
      if (lastTime === 0) {
        lastTime = now;
      }
      const dt = Math.min(64, Math.max(0, now - lastTime));
      lastTime = now;

      const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
      targetScrollTop = clamp(targetScrollTop, 0, maxScroll);

      const current = container.scrollTop;
      const diff = targetScrollTop - current;

      if (Math.abs(diff) < STOP_EPSILON_PX) {
        container.scrollTop = targetScrollTop;
        cancelGlide();
        return;
      }

      const alpha = 1 - Math.pow(1 - LERP_FACTOR, dt / 16.67);
      const next = current + diff * alpha;
      container.scrollTop = next;

      rafId = window.requestAnimationFrame(tick);
    };

    const startGlide = () => {
      if (rafId === null) {
        lastTime = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onWheel = (e: WheelEvent) => {
      // Respect reduced motion & leave mobile/tablet native touch momentum untouched
      if (reducedMotionQuery.matches || window.innerWidth < DESKTOP_MIN_WIDTH) {
        cancelGlide();
        syncTarget();
        return;
      }

      // Ignore zoom, shift-horizontal, and primarily horizontal wheel gestures
      if (e.ctrlKey || e.metaKey || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        return;
      }

      // Protect focused <input type="number"> so wheel scrolling never mutates tax figures
      const activeEl = document.activeElement;
      if (
        activeEl instanceof HTMLInputElement &&
        activeEl.type === 'number' &&
        e.target instanceof Node &&
        (activeEl === e.target || activeEl.contains(e.target))
      ) {
        activeEl.blur();
      }

      // Allow nested scrollable child containers (tables, code blocks, drawers) to scroll natively
      if (hasScrollableAncestor(e.target, container)) {
        return;
      }

      const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
      if (maxScroll <= 0) {
        return;
      }

      // Normalize delta to pixels
      const rawPx =
        e.deltaMode === 1
          ? e.deltaY * LINE_HEIGHT_PX
          : e.deltaMode === 2
            ? e.deltaY * container.clientHeight
            : e.deltaY;

      if (rawPx === 0) return;

      // Distinguish stepped mouse wheel vs fine precision trackpad inertia
      const isSteppedMouseWheel =
        e.deltaMode === 1 || Math.abs(e.deltaY) >= TRACKPAD_DELTA_THRESHOLD;

      if (!isSteppedMouseWheel) {
        // Precision trackpad: cancel any active rAF glide and let native 120fps inertia run
        cancelGlide();
        syncTarget();
        return;
      }

      // Stepped mouse wheel: 1.28x faster & smooth rAF lerp glide
      e.preventDefault();

      if (rafId === null) {
        targetScrollTop = container.scrollTop;
      }

      targetScrollTop = clamp(targetScrollTop + rawPx * WHEEL_SPEED_MULTIPLIER, 0, maxScroll);
      startGlide();
    };

    const onPointerDown = () => {
      // Sync target when user grabs scrollbar thumb or interacts directly
      cancelGlide();
      syncTarget();
    };

    const onScroll = () => {
      if (rafId === null) {
        syncTarget();
      }
    };

    const onReducedMotionChange = () => {
      if (reducedMotionQuery.matches) {
        cancelGlide();
        syncTarget();
      }
    };

    container.addEventListener('wheel', onWheel, { passive: false });
    container.addEventListener('pointerdown', onPointerDown, { passive: true });
    container.addEventListener('scroll', onScroll, { passive: true });
    reducedMotionQuery.addEventListener?.('change', onReducedMotionChange);

    return () => {
      cancelGlide();
      container.removeEventListener('wheel', onWheel);
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('scroll', onScroll);
      reducedMotionQuery.removeEventListener?.('change', onReducedMotionChange);
    };
  }, [containerRef, activeTabKey]);
}
