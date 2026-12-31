import React, { useRef, useEffect, useMemo, useCallback, useState } from 'react';
import type { ProductItem } from '../types';
import { clamp, formatLoumCoord, mod, scrambleElement } from '../lib/motion';
import { formatInr } from '../lib/pricing';

interface InfiniteCanvasProps {
  products: ProductItem[];
  onOpenProduct: (productId: string, sourceRect?: DOMRect) => void;
  onDraggingChange: (dragging: boolean) => void;
  ready: boolean;
}

const CELL = 280;
const WRAP_PAD = 300;
const MOBILE_SCALE = 0.66;
const TABLET_SCALE = 0.84;
const MIN_USER_ZOOM = 0.6;
const MAX_USER_ZOOM = 2.0;
const DRAG_THRESHOLD = 6;
const PARALLAX_AMP = 46;
const CAM_KEY = 'kora:camera';

// Latin-square row shifts — zero horizontal/vertical duplicate adjacency across torus seams
const ROW_SHIFTS = [0, 3, 6, 1, 4, 7, 2, 5];

function seeded(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function getBaseScale(vw: number): number {
  if (vw < 640) return MOBILE_SCALE;
  if (vw < 1024) return TABLET_SCALE;
  return 1;
}

/**
 * Fixed pool computed strictly for the deepest zoom-out (MIN_USER_ZOOM) so pinching
 * on mobile NEVER changes tile count, NEVER re-renders React, and NEVER drops frames.
 */
function calcPoolDims(vw: number, vh: number): { cols: number; rows: number } {
  const minScale = getBaseScale(vw) * MIN_USER_ZOOM;
  const cols = Math.min(14, Math.max(6, Math.ceil((vw / minScale + WRAP_PAD * 2) / CELL)));
  const rows = Math.min(12, Math.max(7, Math.ceil((vh / minScale + WRAP_PAD * 2) / CELL)));
  return { cols, rows };
}

interface TileSpec {
  id: string;
  product: ProductItem;
  serial: string;
  w: number;
  x: number;
  y: number;
  dimBar: string;
}

interface VelocitySample {
  x: number;
  y: number;
  t: number;
}

export function InfiniteCanvas({
  products,
  onOpenProduct,
  onDraggingChange,
  ready,
}: InfiniteCanvasProps) {
  const mainRef = useRef<HTMLElement | null>(null);
  const bgRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const coordXRef = useRef<HTMLSpanElement | null>(null);
  const coordYRef = useRef<HTMLSpanElement | null>(null);
  const speedRef = useRef<HTMLSpanElement | null>(null);
  const desktopZoomRef = useRef<HTMLButtonElement | null>(null);
  const mobileZoomTextRef = useRef<HTMLSpanElement | null>(null);
  const tileNodesRef = useRef<Array<{ el: HTMLElement; x: number; y: number }>>([]);
  const movedRef = useRef(false);
  const readyRef = useRef(ready);
  const gridAnnouncedRef = useRef(false);

  const userZoomRef = useRef(1);
  const isZoomedRef = useRef(false);
  const camRef = useRef<{
    targetX: number;
    targetY: number;
    currentX: number;
    currentY: number;
    initialized: boolean;
  }>({ targetX: 0, targetY: 0, currentX: 0, currentY: 0, initialized: false });

  const zoomApiRef = useRef<{ setZoom: (z: number, anchorX?: number, anchorY?: number) => void } | null>(null);

  // Boolean state ONLY flips once when crossing 100% — zero React re-renders during pinch!
  const [isZoomed, setIsZoomed] = useState(false);

  const [dims, setDims] = useState<{ cols: number; rows: number }>(() => {
    if (typeof window === 'undefined') return { cols: 8, rows: 8 };
    return calcPoolDims(window.innerWidth, window.innerHeight);
  });

  useEffect(() => {
    readyRef.current = ready;
  }, [ready]);

  const periodX = dims.cols * CELL;
  const periodY = dims.rows * CELL;

  const tiles = useMemo<TileSpec[]>(() => {
    const list: TileSpec[] = [];
    for (let ry = 0; ry < dims.rows; ry++) {
      const shift = ROW_SHIFTS[ry % ROW_SHIFTS.length];
      for (let col = 0; col < dims.cols; col++) {
        const seed = col * 37 + ry * 91 + 17;
        const pIdx = (col + shift) % products.length;
        const product = products[pIdx];
        const w = Math.round(128 + seeded(seed + 1) * 32);
        const h = Math.round(w * 1.25);
        const jitterX = (seeded(seed + 2) - 0.5) * 24;
        const jitterY = (seeded(seed + 3) - 0.5) * 22;
        const x = col * CELL + (CELL - w) / 2 + jitterX;
        const y = ry * CELL + (CELL - h) / 2 + jitterY;
        const serialNum = ((ry * dims.cols + col) % 64) + 1;
        const bulk = product.tiers.find((t) => t.tier === '50')?.unitPriceInr ?? 0;

        list.push({
          id: `${col}_${ry}`,
          product,
          serial: `N°${String(serialNum).padStart(3, '0')}`,
          w,
          x,
          y,
          dimBar: `${formatInr(bulk)} / unit`,
        });
      }
    }
    return list;
  }, [products, dims.cols, dims.rows]);

  useEffect(() => {
    const mainEl = mainRef.current;
    const bgEl = bgRef.current;
    const worldEl = worldRef.current;
    if (!mainEl || !bgEl || !worldEl) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let isDesktop = window.innerWidth >= 768;
    let lastResizeW = window.innerWidth;
    let lastResizeH = window.innerHeight;

    let scale = getBaseScale(window.innerWidth) * userZoomRef.current;
    const center = {
      x: window.innerWidth / scale / 2 - periodX / 2,
      y: window.innerHeight / scale / 2 - periodY / 2,
    };

    const syncZoomLabels = (z: number) => {
      const pct = `${Math.round(z * 100)}%`;
      if (desktopZoomRef.current) desktopZoomRef.current.textContent = pct;
      if (mobileZoomTextRef.current) mobileZoomTextRef.current.textContent = `${pct} · Reset`;
      const zoomedNow = Math.abs(z - 1) > 0.015;
      if (zoomedNow !== isZoomedRef.current) {
        isZoomedRef.current = zoomedNow;
        setIsZoomed(zoomedNow);
      }
    };

    // Pure GPU transform on oversized (-840px) grid background layer — zero repaint per frame,
    // pixel-locked to world cell crosshairs across 60%–200% zoom with >= 280px bleed margin!
    const BG_PAD = 840;
    const applyGridTransform = (ox: number, oy: number) => {
      const cellScaled = CELL * scale;
      const gx = mod((ox - CELL / 2) * scale + BG_PAD, cellScaled) - cellScaled;
      const gy = mod((oy - CELL / 2) * scale + BG_PAD, cellScaled) - cellScaled;
      bgEl.style.transform = `translate3d(${gx}px, ${gy}px, 0)`;
    };

    const applyScale = () => {
      scale = getBaseScale(window.innerWidth) * userZoomRef.current;
      isDesktop = window.innerWidth >= 768;
      center.x = window.innerWidth / scale / 2 - periodX / 2;
      center.y = window.innerHeight / scale / 2 - periodY / 2;
      worldEl.style.transform = `scale(${scale})`;
      // Scale background SVG cell cleanly only when zoom changes (never during pan)
      bgEl.style.backgroundSize = `${CELL * scale}px ${CELL * scale}px`;
      syncZoomLabels(userZoomRef.current);
    };
    applyScale();

    if (!camRef.current.initialized) {
      let saved: { x: number; y: number } | null = null;
      try {
        const raw = window.sessionStorage.getItem(CAM_KEY);
        if (raw) saved = JSON.parse(raw) as { x: number; y: number };
      } catch {
        saved = null;
      }
      const start = saved ?? center;
      camRef.current = {
        targetX: start.x,
        targetY: start.y,
        currentX: start.x,
        currentY: start.y,
        initialized: true,
      };
    }

    const parallax = { x: 0, y: 0, tx: 0, ty: 0 };
    const inertia = { vx: 0, vy: 0 };
    let samples: VelocitySample[] = [];
    let mousePointer: { x: number; y: number; id: number } | null = null;
    let isMouseDragging = false;
    let isTouchActive = false;
    let isTouchDragging = false;
    let touchStartPos = { x: 0, y: 0 };
    let touchPrevPos = { x: 0, y: 0 };
    let prevPinchDist = 0;
    let prevPinchMid = { x: 0, y: 0 };
    let zoomAnimTarget: number | null = null;
    let zoomAnimAnchor = { x: window.innerWidth / 2, y: window.innerHeight / 2 };

    let prevSpeed = -1;
    let rafId = 0;
    let lastTick = performance.now();
    let sleeping = false;

    tileNodesRef.current = Array.from(worldEl.querySelectorAll<HTMLElement>('[data-tile]')).map(
      (el) => ({
        el,
        x: Number(el.dataset.x ?? '0'),
        y: Number(el.dataset.y ?? '0'),
      })
    );

    const commitZoomAt = (nextZ: number, anchorX: number, anchorY: number) => {
      const clamped = clamp(MIN_USER_ZOOM, MAX_USER_ZOOM, nextZ);
      const oldScale = scale;
      const newScale = getBaseScale(window.innerWidth) * clamped;
      if (Math.abs(newScale - oldScale) < 0.0001) return;

      const cam = camRef.current;
      // Anchor zoom strictly under the user's fingers / cursor (zero viewport jump!)
      const worldX = anchorX / oldScale - cam.currentX;
      const worldY = anchorY / oldScale - cam.currentY;
      cam.currentX = anchorX / newScale - worldX;
      cam.currentY = anchorY / newScale - worldY;
      cam.targetX = cam.currentX;
      cam.targetY = cam.currentY;
      userZoomRef.current = clamped;
      scale = newScale;

      worldEl.style.transform = `scale(${scale})`;
      bgEl.style.backgroundSize = `${CELL * scale}px ${CELL * scale}px`;
      syncZoomLabels(clamped);
    };

    const renderFrame = (dt: number) => {
      const cam = camRef.current;
      const prevX = cam.currentX;
      const prevY = cam.currentY;

      // Smooth animated zoom (used for button clicks, Ctrl+Wheel, and double-tap reset)
      if (zoomAnimTarget !== null) {
        const zFactor = reducedMotion ? 1 : 1 - Math.exp(-14 * dt);
        const diff = zoomAnimTarget - userZoomRef.current;
        if (Math.abs(diff) < 0.002) {
          commitZoomAt(zoomAnimTarget, zoomAnimAnchor.x, zoomAnimAnchor.y);
          zoomAnimTarget = null;
        } else {
          commitZoomAt(userZoomRef.current + diff * zFactor, zoomAnimAnchor.x, zoomAnimAnchor.y);
        }
      }

      const activeFinger = isTouchDragging || isMouseDragging;

      // Native exponential inertia decay after finger/mouse release (60Hz/90Hz/120Hz identical!)
      if (!activeFinger && (Math.abs(inertia.vx) > 0.01 || Math.abs(inertia.vy) > 0.01)) {
        cam.targetX += inertia.vx * dt;
        cam.targetY += inertia.vy * dt;
        cam.currentX = cam.targetX;
        cam.currentY = cam.targetY;
        const decay = Math.exp(-4.6 * dt);
        inertia.vx *= decay;
        inertia.vy *= decay;
        if (Math.hypot(inertia.vx, inertia.vy) < 12) {
          inertia.vx = 0;
          inertia.vy = 0;
          saveCamera();
        }
      } else if (activeFinger || reducedMotion) {
        // Direct 1:1 locked thumb tracking — zero rubbery lag behind finger!
        cam.currentX = cam.targetX;
        cam.currentY = cam.targetY;
      } else {
        // Crisp wheel interpolation (frame-rate independent)
        const cFactor = 1 - Math.exp(-10 * dt);
        cam.currentX += (cam.targetX - cam.currentX) * cFactor;
        cam.currentY += (cam.targetY - cam.currentY) * cFactor;
      }

      if (isDesktop && !reducedMotion) {
        const pFactor = 1 - Math.exp(-3.4 * dt);
        parallax.x += (parallax.tx - parallax.x) * pFactor;
        parallax.y += (parallax.ty - parallax.y) * pFactor;
      } else {
        parallax.x = 0;
        parallax.y = 0;
      }

      const ox = cam.currentX + parallax.x;
      const oy = cam.currentY + parallax.y;

      for (const node of tileNodesRef.current) {
        const tx = mod(node.x + ox + WRAP_PAD, periodX) - WRAP_PAD;
        const ty = mod(node.y + oy + WRAP_PAD, periodY) - WRAP_PAD;
        node.el.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
      }

      applyGridTransform(ox, oy);

      // Skip DOM text writes completely on mobile (HUD is display:none there!)
      if (isDesktop) {
        if (coordXRef.current) coordXRef.current.textContent = formatLoumCoord(center.x - ox);
        if (coordYRef.current) coordYRef.current.textContent = formatLoumCoord(center.y - oy);
        const speed = Math.round(Math.hypot(cam.currentX - prevX, cam.currentY - prevY) * 10) / 10;
        if (speedRef.current && speed !== prevSpeed) {
          speedRef.current.textContent = speed.toFixed(1).padStart(4, '0');
          prevSpeed = speed;
        }
      }
    };

    const tick = (now: number) => {
      if (document.hidden) {
        sleeping = true;
        rafId = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTick) / 1000));
      lastTick = now;

      renderFrame(dt);

      const cam = camRef.current;
      const camErr = Math.hypot(cam.targetX - cam.currentX, cam.targetY - cam.currentY);
      const parErr = isDesktop ? Math.hypot(parallax.tx - parallax.x, parallax.ty - parallax.y) : 0;
      const moving = Math.hypot(inertia.vx, inertia.vy) > 0;
      const animatingZoom = zoomAnimTarget !== null;

      if (!isTouchActive && !isMouseDragging && !moving && !animatingZoom && camErr < 0.08 && parErr < 0.08) {
        cam.currentX = cam.targetX;
        cam.currentY = cam.targetY;
        parallax.x = parallax.tx;
        parallax.y = parallax.ty;
        renderFrame(dt);
        sleeping = true;
        rafId = 0;
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const wake = () => {
      if (sleeping || !rafId) {
        sleeping = false;
        lastTick = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const saveCamera = () => {
      try {
        window.sessionStorage.setItem(
          CAM_KEY,
          JSON.stringify({ x: camRef.current.targetX, y: camRef.current.targetY })
        );
      } catch {
        // ignore
      }
    };

    const pushSample = (x: number, y: number) => {
      const now = performance.now();
      samples.push({ x, y, t: now });
      const cutoff = now - 110;
      while (samples.length > 2 && samples[0].t < cutoff) samples.shift();
    };

    const computeReleaseVelocity = (): { vx: number; vy: number } => {
      if (reducedMotion || samples.length < 2) return { vx: 0, vy: 0 };
      const first = samples[0];
      const last = samples[samples.length - 1];
      const dt = (last.t - first.t) / 1000;
      if (dt < 0.008) return { vx: 0, vy: 0 };
      // World units per second, smoothly clamped to prevent crazy flings
      const rawVx = (last.x - first.x) / dt / scale;
      const rawVy = (last.y - first.y) / dt / scale;
      const maxV = 2600 / scale;
      return {
        vx: clamp(-maxV, maxV, rawVx * 0.92),
        vy: clamp(-maxV, maxV, rawVy * 0.92),
      };
    };

    renderFrame(0.016);
    if (!gridAnnouncedRef.current) {
      gridAnnouncedRef.current = true;
      mainEl.setAttribute('data-grid-ready', 'true');
      window.dispatchEvent(new Event('kora:grid-ready'));
    }

    zoomApiRef.current = {
      setZoom: (nextZ: number, anchorX?: number, anchorY?: number) => {
        zoomAnimAnchor = {
          x: anchorX ?? window.innerWidth / 2,
          y: anchorY ?? window.innerHeight / 2,
        };
        zoomAnimTarget = clamp(MIN_USER_ZOOM, MAX_USER_ZOOM, nextZ);
        inertia.vx = 0;
        inertia.vy = 0;
        wake();
      },
    };

    // --- DESKTOP MOUSE / PEN HANDLERS (strictly ignores touch!) ---
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      movedRef.current = false;
      if (!readyRef.current || e.button !== 0) return;
      zoomAnimTarget = null;
      inertia.vx = 0;
      inertia.vy = 0;
      samples = [];
      pushSample(e.clientX, e.clientY);
      mousePointer = { x: e.clientX, y: e.clientY, id: e.pointerId };
      wake();
    };
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || !readyRef.current) return;
      if (isDesktop && !reducedMotion) {
        parallax.tx = -(e.clientX / window.innerWidth - 0.5) * PARALLAX_AMP;
        parallax.ty = -(e.clientY / window.innerHeight - 0.5) * PARALLAX_AMP;
        wake();
      }
      if (!mousePointer) return;
      if (!isMouseDragging) {
        if (Math.hypot(e.clientX - mousePointer.x, e.clientY - mousePointer.y) < DRAG_THRESHOLD) return;
        isMouseDragging = true;
        try {
          mainEl.setPointerCapture(mousePointer.id);
        } catch {
          // ignore
        }
        mainEl.classList.add('is-dragging');
        onDraggingChange(true);
      }
      const dx = e.clientX - mousePointer.x;
      const dy = e.clientY - mousePointer.y;
      camRef.current.targetX += dx / scale;
      camRef.current.targetY += dy / scale;
      pushSample(e.clientX, e.clientY);
      mousePointer = { ...mousePointer, x: e.clientX, y: e.clientY };
      wake();
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (isMouseDragging) {
        movedRef.current = true;
        mainEl.classList.remove('is-dragging');
        onDraggingChange(false);
        const vel = computeReleaseVelocity();
        inertia.vx = vel.vx;
        inertia.vy = vel.vy;
        saveCamera();
        wake();
      }
      mousePointer = null;
      isMouseDragging = false;
      samples = [];
    };

    // --- DEDICATED NATIVE MOBILE TOUCH STATE MACHINE (1-finger 1:1 pan + flick + 2-finger anchored pinch-pan!) ---
    const touchMap = new Map<number, { x: number; y: number }>();

    const onTouchStart = (e: TouchEvent) => {
      if (!readyRef.current) return;
      for (const t of Array.from(e.changedTouches)) {
        touchMap.set(t.identifier, { x: t.clientX, y: t.clientY });
      }
      zoomAnimTarget = null;
      inertia.vx = 0;
      inertia.vy = 0;
      isTouchActive = true;

      if (touchMap.size === 1) {
        const pt = Array.from(touchMap.values())[0];
        movedRef.current = false;
        isTouchDragging = false;
        touchStartPos = { x: pt.x, y: pt.y };
        touchPrevPos = { x: pt.x, y: pt.y };
        samples = [];
        pushSample(pt.x, pt.y);
      } else if (touchMap.size >= 2) {
        // Switching seamlessly into two-finger pinch anchored between fingers!
        movedRef.current = true;
        isTouchDragging = true;
        mainEl.classList.add('is-dragging');
        onDraggingChange(true);
        const pts = Array.from(touchMap.values());
        prevPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        prevPinchMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        samples = [];
      }
      wake();
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!readyRef.current) return;
      for (const t of Array.from(e.changedTouches)) {
        if (touchMap.has(t.identifier)) {
          touchMap.set(t.identifier, { x: t.clientX, y: t.clientY });
        }
      }
      if (touchMap.size >= 2) {
        e.preventDefault();
        const pts = Array.from(touchMap.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };

        // 1. Two-finger pan first (keeps gallery glued smoothly between fingers)
        camRef.current.targetX += (mid.x - prevPinchMid.x) / scale;
        camRef.current.targetY += (mid.y - prevPinchMid.y) / scale;
        camRef.current.currentX = camRef.current.targetX;
        camRef.current.currentY = camRef.current.targetY;

        // 2. Two-finger incremental zoom strictly anchored at finger midpoint
        if (prevPinchDist > 8 && dist > 8) {
          const factor = dist / prevPinchDist;
          commitZoomAt(userZoomRef.current * factor, mid.x, mid.y);
        }

        prevPinchDist = dist;
        prevPinchMid = mid;
        wake();
        return;
      }

      if (touchMap.size === 1) {
        const pt = Array.from(touchMap.values())[0];
        if (!isTouchDragging) {
          if (Math.hypot(pt.x - touchStartPos.x, pt.y - touchStartPos.y) < DRAG_THRESHOLD) return;
          isTouchDragging = true;
          movedRef.current = true;
          mainEl.classList.add('is-dragging');
          onDraggingChange(true);
        }
        e.preventDefault();
        const dx = pt.x - touchPrevPos.x;
        const dy = pt.y - touchPrevPos.y;
        camRef.current.targetX += dx / scale;
        camRef.current.targetY += dy / scale;
        touchPrevPos = { x: pt.x, y: pt.y };
        pushSample(pt.x, pt.y);
        wake();
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        touchMap.delete(t.identifier);
      }

      if (touchMap.size === 1) {
        // User lifted one finger after pinching -> seamlessly resume 1-finger pan with zero jump!
        const pt = Array.from(touchMap.values())[0];
        touchPrevPos = { x: pt.x, y: pt.y };
        prevPinchDist = 0;
        samples = [];
        pushSample(pt.x, pt.y);
        return;
      }

      if (touchMap.size === 0) {
        isTouchActive = false;
        prevPinchDist = 0;
        if (isTouchDragging) {
          mainEl.classList.remove('is-dragging');
          onDraggingChange(false);
          const vel = computeReleaseVelocity();
          inertia.vx = vel.vx;
          inertia.vy = vel.vy;
          saveCamera();
          // Keep movedRef true briefly to block accidental ghost click right after drag
          window.setTimeout(() => {
            movedRef.current = false;
          }, 80);
          wake();
        }
        isTouchDragging = false;
        samples = [];
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (!readyRef.current) return;
      inertia.vx = 0;
      inertia.vy = 0;
      if (e.ctrlKey || e.metaKey) {
        const base = zoomAnimTarget ?? userZoomRef.current;
        const next = base * Math.exp(-e.deltaY * 0.0022);
        zoomApiRef.current?.setZoom(next, e.clientX, e.clientY);
        return;
      }
      const mult = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? window.innerHeight * 0.85 : 1;
      camRef.current.targetX -= (e.deltaX * mult) / scale;
      camRef.current.targetY -= (e.deltaY * mult) / scale;
      wake();
    };

    const onResize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      // Ignore tiny mobile URL-bar height shifts so canvas never resets or flickers
      if (Math.abs(vw - lastResizeW) < 40 && Math.abs(vh - lastResizeH) < 90) return;
      lastResizeW = vw;
      lastResizeH = vh;
      const nextDims = calcPoolDims(vw, vh);
      applyScale();
      setDims((prev) =>
        prev.cols === nextDims.cols && prev.rows === nextDims.rows ? prev : nextDims
      );
      wake();
    };

    const onVisibility = () => {
      if (!document.hidden) wake();
    };

    mainEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    mainEl.addEventListener('touchstart', onTouchStart, { passive: true });
    mainEl.addEventListener('touchmove', onTouchMove, { passive: false });
    mainEl.addEventListener('touchend', onTouchEnd, { passive: true });
    mainEl.addEventListener('touchcancel', onTouchEnd, { passive: true });
    mainEl.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      zoomApiRef.current = null;
      saveCamera();
      mainEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      mainEl.removeEventListener('touchstart', onTouchStart);
      mainEl.removeEventListener('touchmove', onTouchMove);
      mainEl.removeEventListener('touchend', onTouchEnd);
      mainEl.removeEventListener('touchcancel', onTouchEnd);
      mainEl.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [tiles, periodX, periodY, onDraggingChange]);

  const handleTileEnter = useCallback((e: React.PointerEvent<HTMLButtonElement>, title: string) => {
    if (e.pointerType === 'touch') return;
    const label = e.currentTarget.querySelector<HTMLElement>('[data-tile-title]');
    scrambleElement(label, title, 480);
  }, []);

  const stepZoom = (delta: number) => {
    zoomApiRef.current?.setZoom(userZoomRef.current + delta);
  };

  return (
    <main
      ref={mainRef}
      data-grid=""
      className="fixed inset-0 select-none overflow-hidden bg-[var(--bg)]"
      aria-label="Infinite product gallery — drag, pinch, or tap any piece"
    >
      {/* Oversized GPU-translated drafting grid — zero full-screen repaint per frame! */}
      <div
        ref={bgRef}
        data-grid-bg=""
        className="loum-grid-bg pointer-events-none fixed -inset-[840px]"
      />

      {/* Center + crosshair */}
      <div
        data-hud=""
        aria-hidden="true"
        className="pointer-events-none fixed left-1/2 top-1/2 z-10 h-3 w-3 -translate-x-1/2 -translate-y-1/2 text-[var(--ink)] opacity-45"
      >
        <span className="absolute left-0 right-0 top-1/2 h-px -translate-y-1/2 bg-current" />
        <span className="absolute bottom-0 left-1/2 top-0 w-px -translate-x-1/2 bg-current" />
      </div>

      {/* Seamless Infinite Torus World — zero React re-renders during drag or pinch! */}
      <div ref={worldRef} className="pointer-events-none fixed inset-0 origin-top-left">
        {tiles.map((t) => (
          <button
            key={t.id}
            type="button"
            data-tile=""
            data-x={t.x}
            data-y={t.y}
            data-cursor-label="View piece"
            style={{ width: `${t.w}px` }}
            className="loum-tile marks-hover pointer-events-auto absolute left-0 top-0 block text-left"
            onPointerEnter={(e) => handleTileEnter(e, t.product.shortTitle)}
            onClick={(e) => {
              if (!movedRef.current) {
                const media = e.currentTarget.querySelector<HTMLElement>('[data-tile-media]');
                onOpenProduct(t.product.id, media?.getBoundingClientRect());
              }
              movedRef.current = false;
            }}
          >
            <figure className="m-0">
              <figcaption className="mb-2 flex items-baseline justify-between gap-2 whitespace-nowrap text-[10px] leading-none tracking-[0.01em] uppercase max-sm:text-[11px]">
                <span data-tile-cap="" className="shrink-0 tabular-nums text-[var(--ink-muted)]">
                  {t.serial}
                </span>
                <span data-tile-cap="" data-tile-title="" className="loum-tile-title">
                  {t.product.shortTitle}
                </span>
              </figcaption>

              <div className="relative">
                <div
                  data-tile-media=""
                  data-product-id={t.product.id}
                  className="relative aspect-[4/5] w-full overflow-hidden bg-[var(--media-bg)]"
                >
                  <img
                    src={t.product.image}
                    alt={t.product.title}
                    loading="eager"
                    decoding="async"
                    draggable={false}
                    className="h-full w-full object-cover"
                  />
                </div>
                <span className="crop crop-tl" aria-hidden="true" />
                <span className="crop crop-tr" aria-hidden="true" />
                <span className="crop crop-bl" aria-hidden="true" />
                <span className="crop crop-br" aria-hidden="true" />
                <span className="tick tick-t" aria-hidden="true" />
                <span className="tick tick-b" aria-hidden="true" />
                <span className="tick tick-l" aria-hidden="true" />
                <span className="tick tick-r" aria-hidden="true" />
                <div className="dim" aria-hidden="true">
                  <span>{t.dimBar}</span>
                </div>
              </div>
            </figure>
          </button>
        ))}
      </div>

      {/* Quiet mobile reset pill — boolean mounted once, label updated via ref (0 re-renders!) */}
      {isZoomed ? (
        <button
          type="button"
          onClick={() => zoomApiRef.current?.setZoom(1)}
          className="pointer-events-auto fixed right-4 top-[calc(var(--header-h)+8px)] z-30 rounded-full bg-[var(--menu-bg)] px-3 py-1.5 text-[11px] font-bold uppercase tabular-nums text-[var(--ink)] shadow-[var(--menu-shadow)] md:hidden"
        >
          <span ref={mobileZoomTextRef}>{Math.round(userZoomRef.current * 100)}% · Reset</span>
        </button>
      ) : null}

      {/* Whisper-clean bottom scrim so corner HUD readouts stay sharp over dark tiles */}
      <div
        aria-hidden="true"
        className="kora-footer-scrim pointer-events-none fixed inset-x-0 bottom-0 z-10 hidden h-16 md:block"
      />

      {/* Razor-legible corner HUD (desktop only) */}
      <div
        data-hud=""
        className="pointer-events-none fixed left-4 top-[calc(var(--header-h)-14px)] z-40 hidden text-[10px] uppercase leading-none tracking-[0.02em] text-[var(--ink-muted)] tabular-nums md:block"
      >
        X <span ref={coordXRef}>+0000.00</span>
      </div>
      <div
        data-hud=""
        className="pointer-events-none fixed right-4 top-[calc(var(--header-h)-14px)] z-40 hidden text-[10px] uppercase leading-none tracking-[0.02em] text-[var(--ink-muted)] tabular-nums md:block"
      >
        Y <span ref={coordYRef}>+0000.00</span>
      </div>

      <div
        data-hud=""
        className="pointer-events-none fixed bottom-4 left-4 z-20 hidden flex-col gap-1 text-[10px] uppercase leading-none tracking-[0.02em] text-[var(--ink-subtle)] md:flex"
      >
        <span className="block h-[5px] w-[100px] border-x border-b border-current opacity-65" />
        <span>Drag to explore · Scroll to pan</span>
      </div>

      <div
        data-hud=""
        className="pointer-events-auto fixed bottom-4 right-4 z-20 hidden items-center gap-2.5 text-[10px] uppercase leading-none tracking-[0.02em] text-[var(--ink-subtle)] tabular-nums md:flex"
      >
        <button
          type="button"
          aria-label="Zoom out canvas"
          onClick={() => stepZoom(-0.2)}
          className="cursor-pointer px-1 text-[13px] leading-none hover:text-[var(--ink)]"
        >
          −
        </button>
        <button
          ref={desktopZoomRef}
          type="button"
          onClick={() => zoomApiRef.current?.setZoom(1)}
          title="Reset canvas zoom to 100%"
          className="cursor-pointer underline-offset-4 hover:text-[var(--ink)] hover:underline"
        >
          100%
        </button>
        <button
          type="button"
          aria-label="Zoom in canvas"
          onClick={() => stepZoom(0.2)}
          className="cursor-pointer px-1 text-[13px] leading-none hover:text-[var(--ink)]"
        >
          +
        </button>
        <span className="ml-1.5 text-[var(--ink-muted)]">
          Speed <span ref={speedRef}>00.0</span>
        </span>
      </div>
    </main>
  );
}
