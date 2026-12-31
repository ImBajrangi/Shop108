/**
 * Hybrid 120fps scroll engine:
 * - Mobile touch & smooth trackpads stay 100% native compositor scroll (zero `touchmove`
 *   preventDefault, zero stiffness, zero stuck momentum).
 * - Discrete desktop mouse-wheel notches (`|deltaY| >= 50` on non-drawer content) glide
 *   with responsive `lerp: 0.16` inertia so Catalog and Product Info feel just as silky
 *   as the Gallery canvas without ever feeling sluggish.
 * - All subscribers coalesce into a single `requestAnimationFrame` per paint.
 */

type ScrollListener = (scrollY: number, velocity: number) => void;

const listeners = new Set<ScrollListener>();
let activeCount = 0;
let pausedCount = 0;
let rafId = 0;
let wheelRafId = 0;
let currentY = 0;
let targetY = 0;
let lastY = 0;
let lastTime = 0;
let isInternalSet = false;
let attached = false;

const WHEEL_LERP = 0.16;

function isReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getMaxScroll(): number {
  return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
}

function isPrevented(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest('[data-lenis-prevent], [role="dialog"], input, textarea, select, [data-grid]')
  );
}

function flush() {
  rafId = 0;
  if (pausedCount > 0) return;
  const now = performance.now();
  const y = window.scrollY;
  const dt = Math.max(8, now - lastTime);
  const vel = ((y - lastY) / dt) * 16.67;
  lastY = y;
  lastTime = now;
  listeners.forEach((fn) => fn(y, vel));
}

function tickWheel() {
  wheelRafId = 0;
  if (pausedCount > 0 || activeCount === 0) return;
  const max = getMaxScroll();
  targetY = Math.max(0, Math.min(max, targetY));
  const diff = targetY - currentY;
  if (Math.abs(diff) < 0.8) {
    currentY = targetY;
    isInternalSet = true;
    window.scrollTo({ top: currentY, behavior: 'instant' as ScrollBehavior });
    isInternalSet = false;
    flush();
    return;
  }
  currentY += diff * WHEEL_LERP;
  isInternalSet = true;
  window.scrollTo({ top: currentY, behavior: 'instant' as ScrollBehavior });
  isInternalSet = false;
  flush();
  wheelRafId = window.requestAnimationFrame(tickWheel);
}

function onWheel(e: WheelEvent) {
  if (activeCount === 0 || pausedCount > 0 || isReducedMotion()) return;
  if (e.ctrlKey || e.metaKey || isPrevented(e.target)) return;
  if (Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;

  const mult = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? window.innerHeight * 0.85 : 1;
  const delta = e.deltaY * mult;

  // Let fine trackpad gestures flow 100% natively at 120Hz; smooth discrete mouse-wheel notches
  if (Math.abs(delta) < 50 && e.deltaMode === 0) {
    if (wheelRafId) {
      window.cancelAnimationFrame(wheelRafId);
      wheelRafId = 0;
    }
    return;
  }

  const max = getMaxScroll();
  if (!wheelRafId) {
    currentY = targetY = window.scrollY;
  }
  if ((targetY <= 0 && delta < 0) || (targetY >= max && delta > 0)) return;

  e.preventDefault();
  targetY = Math.max(0, Math.min(max, targetY + delta));
  if (!wheelRafId) wheelRafId = window.requestAnimationFrame(tickWheel);
}

function onScroll() {
  if (isInternalSet) return;
  if (wheelRafId) {
    window.cancelAnimationFrame(wheelRafId);
    wheelRafId = 0;
  }
  currentY = targetY = window.scrollY;
  if (pausedCount > 0 || rafId) return;
  rafId = window.requestAnimationFrame(flush);
}

function ensureAttached() {
  if (attached) return;
  attached = true;
  currentY = targetY = lastY = window.scrollY;
  lastTime = performance.now();
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('wheel', onWheel, { passive: false });
}

function detachIfUnused() {
  if (!attached || activeCount > 0 || listeners.size > 0) return;
  if (rafId) {
    window.cancelAnimationFrame(rafId);
    rafId = 0;
  }
  if (wheelRafId) {
    window.cancelAnimationFrame(wheelRafId);
    wheelRafId = 0;
  }
  window.removeEventListener('scroll', onScroll);
  window.removeEventListener('wheel', onWheel);
  attached = false;
}

export function enableSmoothScroll(): () => void {
  activeCount++;
  ensureAttached();
  return () => {
    activeCount = Math.max(0, activeCount - 1);
    detachIfUnused();
  };
}

export function pauseSmoothScroll(paused: boolean): void {
  pausedCount = Math.max(0, pausedCount + (paused ? 1 : -1));
  if (paused) {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (wheelRafId) {
      window.cancelAnimationFrame(wheelRafId);
      wheelRafId = 0;
    }
  } else {
    currentY = targetY = lastY = window.scrollY;
    lastTime = performance.now();
  }
}

export function scrollToImmediate(y: number): void {
  if (wheelRafId) {
    window.cancelAnimationFrame(wheelRafId);
    wheelRafId = 0;
  }
  const top = Math.max(0, y);
  currentY = targetY = lastY = top;
  lastTime = performance.now();
  isInternalSet = true;
  window.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
  isInternalSet = false;
  listeners.forEach((fn) => fn(top, 0));
}

export function subscribeSmoothScroll(fn: ScrollListener): () => void {
  listeners.add(fn);
  ensureAttached();
  fn(window.scrollY, 0);
  return () => {
    listeners.delete(fn);
    detachIfUnused();
  };
}
