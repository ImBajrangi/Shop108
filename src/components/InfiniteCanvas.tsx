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
const BASE_COLS = 8;
const BASE_ROWS = 8;
const BASE_PERIOD_X = BASE_COLS * CELL; // 2240
const BASE_PERIOD_Y = BASE_ROWS * CELL; // 2240
const WRAP_PAD = CELL * 1.3; // 364px offscreen cushion on EVERY edge
const LERP_CAM = 0.09;
const LERP_PARALLAX = 0.055;
const PARALLAX_AMP = 50;
const MOBILE_SCALE = 0.66;
const TABLET_SCALE = 0.84;
const MIN_USER_ZOOM = 0.6;
const MAX_USER_ZOOM = 2.0;
const DRAG_THRESHOLD = 6;
const CAM_KEY = 'kora:camera';

// Full 8x8 Latin-square row shifts — every SKU appears ONCE per row & column, zero clustering anywhere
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

function calcCopies(vw: number, vh: number, scale: number): { cx: number; cy: number } {
  const worldW = vw / scale;
  const worldH = vh / scale;
  const cx = Math.min(3, Math.max(1, Math.ceil((worldW + WRAP_PAD * 2) / BASE_PERIOD_X)));
  const cy = Math.min(3, Math.max(1, Math.ceil((worldH + WRAP_PAD * 2) / BASE_PERIOD_Y)));
  return { cx, cy };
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
  const tileNodesRef = useRef<Array<{ el: HTMLElement; x: number; y: number }>>([]);
  const movedRef = useRef(false);
  const readyRef = useRef(ready);
  const gridAnnouncedRef = useRef(false);

  // Persistent camera state so dynamic copy-count changes at deep zoom-out NEVER jump or reset
  const userZoomRef = useRef(1);
  const camRef = useRef<{
    targetX: number;
    targetY: number;
    currentX: number;
    currentY: number;
    initialized: boolean;
  }>({ targetX: 0, targetY: 0, currentX: 0, currentY: 0, initialized: false });

  const zoomApiRef = useRef<{ setZoom: (z: number) => void } | null>(null);
  const [zoomPct, setZoomPct] = useState(100);
  const [copies, setCopies] = useState<{ cx: number; cy: number }>(() => {
    if (typeof window === 'undefined') return { cx: 1, cy: 1 };
    const s = getBaseScale(window.innerWidth);
    return calcCopies(window.innerWidth, window.innerHeight, s);
  });

  useEffect(() => {
    readyRef.current = ready;
  }, [ready]);

  const periodX = copies.cx * BASE_PERIOD_X;
  const periodY = copies.cy * BASE_PERIOD_Y;

  const tiles = useMemo<TileSpec[]>(() => {
    const list: TileSpec[] = [];
    for (let repY = 0; repY < copies.cy; repY++) {
      for (let repX = 0; repX < copies.cx; repX++) {
        for (let ry = 0; ry < BASE_ROWS; ry++) {
          const shift = ROW_SHIFTS[ry % ROW_SHIFTS.length];
          for (let col = 0; col < BASE_COLS; col++) {
            const seed = col * 37 + ry * 91 + 17;
            const pIdx = (col + shift) % products.length;
            const product = products[pIdx];
            const w = Math.round(128 + seeded(seed + 1) * 32); // 128px – 160px
            const h = Math.round(w * 1.25);
            const jitterX = (seeded(seed + 2) - 0.5) * 24;
            const jitterY = (seeded(seed + 3) - 0.5) * 22;
            const x = repX * BASE_PERIOD_X + col * CELL + (CELL - w) / 2 + jitterX;
            const y = repY * BASE_PERIOD_Y + ry * CELL + (CELL - h) / 2 + jitterY;
            const serialNum = ((ry * BASE_COLS + col) % 64) + 1;
            const bulk = product.tiers.find((t) => t.tier === '50')?.unitPriceInr ?? 0;

            list.push({
              id: `${repX}_${repY}_${col}_${ry}`,
              product,
              serial: `N°${String(serialNum).padStart(3, '0')}`,
              w,
              x,
              y,
              dimBar: `${formatInr(bulk)} / unit`,
            });
          }
        }
      }
    }
    return list;
  }, [products, copies.cx, copies.cy]);

  useEffect(() => {
    const mainEl = mainRef.current;
    const bgEl = bgRef.current;
    const worldEl = worldRef.current;
    if (!mainEl || !bgEl || !worldEl) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let scale = getBaseScale(window.innerWidth) * userZoomRef.current;
    const center = {
      x: window.innerWidth / scale / 2 - BASE_PERIOD_X / 2,
      y: window.innerHeight / scale / 2 - BASE_PERIOD_Y / 2,
    };

    const applyScale = () => {
      scale = getBaseScale(window.innerWidth) * userZoomRef.current;
      center.x = window.innerWidth / scale / 2 - BASE_PERIOD_X / 2;
      center.y = window.innerHeight / scale / 2 - BASE_PERIOD_Y / 2;
      worldEl.style.transform = `scale(${scale})`;
      bgEl.style.backgroundSize = `${CELL * scale}px ${CELL * scale}px`;

      const needed = calcCopies(window.innerWidth, window.innerHeight, scale);
      setCopies((prev) => (prev.cx === needed.cx && prev.cy === needed.cy ? prev : needed));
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
    const lastDelta = { x: 0, y: 0, time: 0 };
    let pointer: { x: number; y: number; id: number } | null = null;
    let isDragging = false;
    let prevSpeed = -1;
    let rafId = 0;
    let sleeping = false;

    tileNodesRef.current = Array.from(worldEl.querySelectorAll<HTMLElement>('[data-tile]')).map(
      (el) => ({
        el,
        x: Number(el.dataset.x ?? '0'),
        y: Number(el.dataset.y ?? '0'),
      })
    );

    const renderOnce = () => {
      const cam = camRef.current;
      const prevX = cam.currentX;
      const prevY = cam.currentY;
      cam.currentX += (cam.targetX - cam.currentX) * (reducedMotion ? 1 : LERP_CAM);
      cam.currentY += (cam.targetY - cam.currentY) * (reducedMotion ? 1 : LERP_CAM);
      parallax.x += (parallax.tx - parallax.x) * (reducedMotion ? 1 : LERP_PARALLAX);
      parallax.y += (parallax.ty - parallax.y) * (reducedMotion ? 1 : LERP_PARALLAX);

      const ox = cam.currentX + parallax.x;
      const oy = cam.currentY + parallax.y;

      for (const node of tileNodesRef.current) {
        const tx = mod(node.x + ox + WRAP_PAD, periodX) - WRAP_PAD;
        const ty = mod(node.y + oy + WRAP_PAD, periodY) - WRAP_PAD;
        node.el.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
      }

      bgEl.style.backgroundPosition = `${(ox - CELL / 2) * scale}px ${(oy - CELL / 2) * scale}px`;
      if (coordXRef.current) coordXRef.current.textContent = formatLoumCoord(center.x - ox);
      if (coordYRef.current) coordYRef.current.textContent = formatLoumCoord(center.y - oy);

      const speed = Math.round(Math.hypot(cam.currentX - prevX, cam.currentY - prevY) * 10) / 10;
      if (speedRef.current && speed !== prevSpeed) {
        speedRef.current.textContent = speed.toFixed(1).padStart(4, '0');
        prevSpeed = speed;
      }
    };

    const tick = () => {
      if (document.hidden) {
        sleeping = true;
        rafId = 0;
        return;
      }
      renderOnce();
      const cam = camRef.current;
      const camErr = Math.hypot(cam.targetX - cam.currentX, cam.targetY - cam.currentY);
      const parErr = Math.hypot(parallax.tx - parallax.x, parallax.ty - parallax.y);
      if (!isDragging && camErr < 0.08 && parErr < 0.08) {
        cam.currentX = cam.targetX;
        cam.currentY = cam.targetY;
        parallax.x = parallax.tx;
        parallax.y = parallax.ty;
        renderOnce();
        sleeping = true;
        rafId = 0;
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const wake = () => {
      if (sleeping || !rafId) {
        sleeping = false;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    renderOnce();
    if (!gridAnnouncedRef.current) {
      gridAnnouncedRef.current = true;
      mainEl.setAttribute('data-grid-ready', 'true');
      window.dispatchEvent(new Event('kora:grid-ready'));
    }
    wake();

    zoomApiRef.current = {
      setZoom: (nextZ: number) => {
        const clamped = clamp(MIN_USER_ZOOM, MAX_USER_ZOOM, Number(nextZ.toFixed(3)));
        const oldScale = scale;
        const newScale = getBaseScale(window.innerWidth) * clamped;
        const cx = window.innerWidth / 2;
        const cy = window.innerHeight / 2;
        const cam = camRef.current;
        cam.targetX = cx / newScale - (cx / oldScale - cam.targetX);
        cam.targetY = cy / newScale - (cy / oldScale - cam.targetY);
        cam.currentX = cam.targetX;
        cam.currentY = cam.targetY;
        userZoomRef.current = clamped;
        applyScale();
        setZoomPct(Math.round(clamped * 100));
        renderOnce();
        wake();
      },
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

    const onResize = () => {
      applyScale();
      renderOnce();
      wake();
    };
    const onVisibility = () => {
      if (!document.hidden) wake();
    };
    const onPointerDown = (e: PointerEvent) => {
      movedRef.current = false;
      if (!readyRef.current) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      pointer = { x: e.clientX, y: e.clientY, id: e.pointerId };
      lastDelta.x = 0;
      lastDelta.y = 0;
      wake();
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!readyRef.current) return;
      if (e.pointerType === 'mouse' && !reducedMotion) {
        parallax.tx = -(e.clientX / window.innerWidth - 0.5) * PARALLAX_AMP;
        parallax.ty = -(e.clientY / window.innerHeight - 0.5) * PARALLAX_AMP;
        wake();
      }
      if (!pointer) return;
      if (!isDragging) {
        if (Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y) < DRAG_THRESHOLD) return;
        isDragging = true;
        try {
          mainEl.setPointerCapture(pointer.id);
        } catch {
          // ignore
        }
        mainEl.classList.add('is-dragging');
        onDraggingChange(true);
      }
      const dx = e.clientX - pointer.x;
      const dy = e.clientY - pointer.y;
      camRef.current.targetX += dx / scale;
      camRef.current.targetY += dy / scale;
      lastDelta.x = clamp(-40, 40, dx);
      lastDelta.y = clamp(-40, 40, dy);
      lastDelta.time = performance.now();
      pointer = { ...pointer, x: e.clientX, y: e.clientY };
      wake();
    };
    const onPointerUp = () => {
      if (isDragging) {
        movedRef.current = true;
        mainEl.classList.remove('is-dragging');
        onDraggingChange(false);
        if (!reducedMotion && performance.now() - lastDelta.time < 90) {
          camRef.current.targetX += (lastDelta.x * 10) / scale;
          camRef.current.targetY += (lastDelta.y * 10) / scale;
        }
        saveCamera();
        wake();
      }
      pointer = null;
      isDragging = false;
    };

    const activeTouches = new Map<number, { x: number; y: number }>();
    let pinchStartDist = 0;
    let pinchStartZoom = 1;
    const onTouchStart = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        activeTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
      }
      if (activeTouches.size === 2) {
        const pts = Array.from(activeTouches.values());
        pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        pinchStartZoom = userZoomRef.current;
        isDragging = false;
        pointer = null;
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (activeTouches.has(t.identifier)) {
          activeTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
        }
      }
      if (activeTouches.size === 2 && pinchStartDist > 10) {
        e.preventDefault();
        const pts = Array.from(activeTouches.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        zoomApiRef.current?.setZoom(pinchStartZoom * (dist / pinchStartDist));
      }
    };
    const onTouchEnd = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) activeTouches.delete(t.identifier);
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (!readyRef.current) return;
      if (e.ctrlKey || e.metaKey) {
        zoomApiRef.current?.setZoom(userZoomRef.current + (e.deltaY < 0 ? 0.14 : -0.14));
        return;
      }
      const mult = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? window.innerHeight * 0.85 : 1;
      camRef.current.targetX -= (e.deltaX * mult) / scale;
      camRef.current.targetY -= (e.deltaY * mult) / scale;
      wake();
    };

    mainEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    mainEl.addEventListener('touchstart', onTouchStart, { passive: true });
    mainEl.addEventListener('touchmove', onTouchMove, { passive: false });
    mainEl.addEventListener('touchend', onTouchEnd, { passive: true });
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
      mainEl.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [tiles, periodX, periodY, onDraggingChange]);

  const handleTileEnter = useCallback((e: React.PointerEvent<HTMLButtonElement>, title: string) => {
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
      {/* Architectural crosshair drafting table */}
      <div ref={bgRef} data-grid-bg="" className="loum-grid-bg pointer-events-none fixed inset-0" />

      {/* Center + crosshair */}
      <div
        data-hud=""
        aria-hidden="true"
        className="pointer-events-none fixed left-1/2 top-1/2 z-10 h-3 w-3 -translate-x-1/2 -translate-y-1/2 text-[var(--ink)] opacity-45"
      >
        <span className="absolute left-0 right-0 top-1/2 h-px -translate-y-1/2 bg-current" />
        <span className="absolute bottom-0 left-1/2 top-0 w-px -translate-x-1/2 bg-current" />
      </div>

      {/* Seamless Infinite Torus World — zero empty bottom rows at ANY zoom or aspect ratio */}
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

      {/* Quiet mobile reset pill — shown strictly when zoomed away from 100% */}
      {zoomPct !== 100 ? (
        <button
          type="button"
          onClick={() => zoomApiRef.current?.setZoom(1)}
          className="pointer-events-auto fixed right-4 top-[calc(var(--header-h)+8px)] z-30 rounded-full bg-[var(--menu-bg)] px-3 py-1.5 text-[11px] font-bold uppercase tabular-nums text-[var(--ink)] shadow-[var(--menu-shadow)] md:hidden"
        >
          {zoomPct}% · Reset
        </button>
      ) : null}

      {/* Whisper-clean bottom scrim so corner HUD readouts stay sharp over dark tiles */}
      <div
        aria-hidden="true"
        className="kora-footer-scrim pointer-events-none fixed inset-x-0 bottom-0 z-10 hidden h-16 md:block"
      />

      {/* Razor-legible corner HUD (theme-aware var(--ink-subtle), zero jagged blend-mode splits) */}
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
          type="button"
          onClick={() => zoomApiRef.current?.setZoom(1)}
          title="Reset canvas zoom to 100%"
          className="cursor-pointer underline-offset-4 hover:text-[var(--ink)] hover:underline"
        >
          {zoomPct}%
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
