import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export interface MorphRequest {
  id: number;
  src: string;
  productId: string;
  from: { left: number; top: number; width: number; height: number; radius?: number };
  targetSelector: 'hero' | 'tile' | 'card';
  durationMs?: number;
  /** Keep document scroll locked to y=0 during morph handoff (prevents momentum lag-back) */
  lockScrollTop?: boolean;
}

interface MorphLayerProps {
  request: MorphRequest | null;
  onComplete: (req: MorphRequest) => void;
}

const LOUM_EASE = 'cubic-bezier(0.76, 0, 0.24, 1)';

function findTargetEl(req: MorphRequest): HTMLElement | null {
  if (req.targetSelector === 'hero') {
    return document.querySelector<HTMLElement>('[data-hero-media]');
  }
  if (req.targetSelector === 'card') {
    return document.querySelector<HTMLElement>(
      `[data-card-media][data-product-id="${req.productId}"]`
    );
  }
  // Gallery tile: pick visible matching tile closest to viewport center (exact InfiniteGrid.astro logic)
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>(
      `[data-tile-media][data-product-id="${req.productId}"]`
    )
  );
  if (candidates.length === 0) return null;
  const cx = window.innerWidth / 2;
  const cy = window.innerHeight / 2;
  let best = candidates[0];
  let bestDist = Infinity;
  for (const el of candidates) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const d = Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy);
    if (d < bestDist) {
      bestDist = d;
      best = el;
    }
  }
  return best;
}

/**
 * Universal GPU shared-element FLIP photo morpher (Chromium, Safari WebKit, Firefox Gecko).
 * Keeps ONE physical photograph moving continuously across Gallery <-> Product <-> Next Product.
 */
export interface FlyToQuoteRequest {
  id: number;
  src: string;
  from: { left: number; top: number; width: number; height: number };
  onLand?: () => void;
}

interface FlyToQuoteLayerProps {
  request: FlyToQuoteRequest | null;
  onComplete: (req: FlyToQuoteRequest) => void;
}

/**
 * Curved-arc Fly-to-Quote shared thumbnail morph:
 * Flies a small sharp copy of the product photo along a smooth bezier arc
 * directly from the hero image into the `Quote` button in the bottom dock,
 * calling `onLand` at impact so the count increments +1 right on contact.
 */
export function FlyToQuoteLayer({ request, onComplete }: FlyToQuoteLayerProps) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useLayoutEffect(() => {
    if (!request) return;
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      request.onLand?.();
      onCompleteRef.current(request);
      return;
    }

    const quoteBtn = document.querySelector<HTMLElement>('[data-quote-target]');
    const dest = quoteBtn?.getBoundingClientRect() ?? {
      left: window.innerWidth * 0.52,
      top: window.innerHeight - 48,
      width: 64,
      height: 40,
    };

    const startSize = Math.min(92, Math.max(64, request.from.width * 0.24));
    const startH = Math.round(startSize * 1.25);
    const startX = request.from.left + request.from.width / 2 - startSize / 2;
    const startY = request.from.top + request.from.height / 2 - startH / 2;
    const endX = dest.left + dest.width / 2 - startSize / 2;
    const endY = dest.top + dest.height / 2 - startH / 2;

    outer.style.left = `${startX}px`;
    outer.style.top = `${startY}px`;
    outer.style.width = `${startSize}px`;
    outer.style.height = `${startH}px`;
    outer.style.transform = 'translate3d(0, 0, 0)';
    inner.style.transform = 'translate3d(0, 0, 0) scale(1)';
    inner.style.borderRadius = '6px';
    inner.style.opacity = '1';

    void outer.offsetWidth;

    const dur = 620;
    const dx = endX - startX;
    const dy = endY - startY;

    // Separate X (smooth ease-out) and Y (gentle gravity-curve ease-in) creates a natural studio arc!
    outer.style.transition = `transform ${dur}ms cubic-bezier(0.22, 1, 0.36, 1)`;
    outer.style.transform = `translate3d(${dx}px, 0, 0)`;

    inner.style.transition = [
      `transform ${dur}ms cubic-bezier(0.45, 0.02, 0.55, 1)`,
      `border-radius ${dur}ms cubic-bezier(0.22, 1, 0.36, 1)`,
      `opacity 180ms ease ${dur - 160}ms`,
    ].join(', ');
    inner.style.transform = `translate3d(0, ${dy}px, 0) scale(0.32)`;
    inner.style.borderRadius = '9999px';
    inner.style.opacity = '0';

    const landTimer = window.setTimeout(() => {
      request.onLand?.();
    }, dur - 110);

    const endTimer = window.setTimeout(() => {
      onCompleteRef.current(request);
    }, dur + 40);

    return () => {
      window.clearTimeout(landTimer);
      window.clearTimeout(endTimer);
    };
  }, [request]);

  if (!request) return null;

  return createPortal(
    <div
      ref={outerRef}
      data-fly-quote=""
      aria-hidden="true"
      className="pointer-events-none fixed z-[2700] will-change-transform"
    >
      <div
        ref={innerRef}
        className="h-full w-full overflow-hidden bg-[var(--media-bg)] shadow-[0_18px_42px_-10px_rgba(0,0,0,0.34)] will-change-transform"
      >
        <img src={request.src} alt="" decoding="sync" className="h-full w-full object-cover" />
      </div>
    </div>,
    document.body
  );
}

export function MorphLayer({ request, onComplete }: MorphLayerProps) {
  const cloneRef = useRef<HTMLDivElement | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useLayoutEffect(() => {
    if (!request) return;
    const clone = cloneRef.current;
    if (!clone) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      onCompleteRef.current(request);
      return;
    }

    const dur = request.durationMs ?? 640;
    let raf1 = 0;
    let raf2 = 0;
    let lockRaf = 0;
    let doneTimer = 0;
    let hiddenTarget: HTMLElement | null = null;
    let cancelled = false;
    const prevOverflow = document.documentElement.style.overflow;

    // Frame-0 hide of hero target so zero double-image flash occurs before raf2
    if (request.targetSelector === 'hero') {
      document.documentElement.setAttribute('data-morph-target', 'hero');
    }

    // Brief momentum-cancel scroll lock matching Studio Loum `_slug_.astro` W(e)
    const lockUntil = request.lockScrollTop ? performance.now() + dur + 140 : 0;
    if (request.lockScrollTop) {
      document.documentElement.style.overflow = 'hidden';
      const holdTop = () => {
        if (cancelled) return;
        if (window.scrollY !== 0) {
          window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        }
        if (performance.now() < lockUntil) {
          lockRaf = window.requestAnimationFrame(holdTop);
        }
      };
      holdTop();
    }

    // Place clone at exact source rectangle immediately before first paint
    clone.style.transition = 'none';
    clone.style.left = `${request.from.left}px`;
    clone.style.top = `${request.from.top}px`;
    clone.style.width = `${request.from.width}px`;
    clone.style.height = `${request.from.height}px`;
    clone.style.borderRadius = `${request.from.radius ?? 0}px`;
    clone.style.opacity = '1';
    clone.style.transform = 'translate3d(0, 0, 0) scale(1)';

    // Wait 2 RAFs so destination view (and InfiniteCanvas renderOnce) has exact final rects
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        if (cancelled) return;
        const targetEl = findTargetEl(request);
        if (!targetEl) {
          clone.style.transition = 'opacity 220ms ease';
          clone.style.opacity = '0';
          doneTimer = window.setTimeout(() => onCompleteRef.current(request), 230);
          return;
        }

        const dest = targetEl.getBoundingClientRect();
        hiddenTarget = targetEl;
        targetEl.style.opacity = '0';

        // GPU-only FLIP feel via clean transition on geometry + zero flicker
        const dx = dest.left - request.from.left;
        const dy = dest.top - request.from.top;

        // Force style commit before triggering transition
        void clone.offsetWidth;

        clone.style.transition = [
          `transform ${dur}ms ${LOUM_EASE}`,
          `width ${dur}ms ${LOUM_EASE}`,
          `height ${dur}ms ${LOUM_EASE}`,
          `border-radius ${dur}ms ${LOUM_EASE}`,
        ].join(', ');
        clone.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        clone.style.width = `${dest.width}px`;
        clone.style.height = `${dest.height}px`;
        clone.style.borderRadius = '0px';

        doneTimer = window.setTimeout(() => {
          if (cancelled) return;
          if (hiddenTarget) hiddenTarget.style.opacity = '';
          document.documentElement.removeAttribute('data-morph-target');
          if (request.lockScrollTop) document.documentElement.style.overflow = prevOverflow;
          onCompleteRef.current(request);
        }, dur + 30);
      });
    });

    return () => {
      cancelled = true;
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      if (lockRaf) window.cancelAnimationFrame(lockRaf);
      if (doneTimer) window.clearTimeout(doneTimer);
      if (hiddenTarget) hiddenTarget.style.opacity = '';
      document.documentElement.removeAttribute('data-morph-target');
      if (request.lockScrollTop) document.documentElement.style.overflow = prevOverflow;
    };
  }, [request]);

  useEffect(() => {
    if (!request) return;
    // Failsafe guarantee: never leave scroll locked or target hidden
    const guard = window.setTimeout(() => {
      document.documentElement.style.overflow = '';
    }, (request.durationMs ?? 640) + 450);
    return () => window.clearTimeout(guard);
  }, [request]);

  if (!request) return null;

  return createPortal(
    <div
      ref={cloneRef}
      data-morph-clone=""
      aria-hidden="true"
      className="pointer-events-none fixed z-[2600] overflow-hidden bg-[var(--media-bg)] will-change-[transform,width,height]"
      style={{
        left: `${request.from.left}px`,
        top: `${request.from.top}px`,
        width: `${request.from.width}px`,
        height: `${request.from.height}px`,
      }}
    >
      <img
        src={request.src}
        alt=""
        decoding="sync"
        className="h-full w-full object-cover"
      />
    </div>,
    document.body
  );
}
