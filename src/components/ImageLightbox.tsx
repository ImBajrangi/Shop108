import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { X, Minus, Plus, RotateCcw, ChevronLeft, ChevronRight } from 'lucide-react';

export interface LightboxSlide {
  src: string;
  label: string;
  spec: string;
}

interface ImageLightboxProps {
  slides: LightboxSlide[];
  initialIndex: number;
  sourceRect?: DOMRect | null;
  onClose: () => void;
}

const LOUM_EASE = 'cubic-bezier(0.76, 0, 0.24, 1)';
const SLIDE_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const MIN_ZOOM = 1;
const MAX_ZOOM = 3.5;

function clamp(min: number, max: number, v: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Museum-grade Studio Loum zoom lightbox:
 * - Shared-element morph open/close straight from clicked photo rect
 * - Smooth horizontal carousel track (`translate3d`) for arrows, dots, keyboard, AND 1:1 mobile swipe
 * - Pure full-bleed --bg canvas with subtle corner viewfinder crop marks (at 100%)
 * - Concentric floating pill controls matching Bottom Dock (zero square boxes, zero blue tap flash)
 * - Two-finger mobile pinch-to-zoom, cursor-anchored double-tap zoom, clamped pan
 */
export function ImageLightbox({ slides, initialIndex, sourceRect, onClose }: ImageLightboxProps) {
  const [index, setIndex] = useState(initialIndex);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [swipeDx, setSwipeDx] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [phase, setPhase] = useState<'enter' | 'open' | 'exit'>('enter');

  const stageRef = useRef<HTMLDivElement | null>(null);
  const activeImgRef = useRef<HTMLImageElement | null>(null);
  const imgRefs = useRef<Array<HTMLImageElement | null>>([]);
  const morphRef = useRef<HTMLDivElement | null>(null);
  const panDragRef = useRef({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const swipeRef = useRef({ active: false, startX: 0, startY: 0, startTime: 0, lockedAxis: '' as '' | 'x' | 'y' });
  const touchesRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef({ startDist: 0, startZoom: 1 });
  const closingRef = useRef(false);
  const didDragRef = useRef(false);

  const slide = slides[index] ?? slides[0];
  activeImgRef.current = imgRefs.current[index] ?? null;

  const clampPan = useCallback((x: number, y: number, z: number) => {
    const img = activeImgRef.current;
    if (!img || z <= 1) return { x: 0, y: 0 };
    const maxX = Math.max(0, (img.offsetWidth * z - img.offsetWidth) / 2 + 48);
    const maxY = Math.max(0, (img.offsetHeight * z - img.offsetHeight) / 2 + 48);
    return { x: clamp(-maxX, maxX, x), y: clamp(-maxY, maxY, y) };
  }, []);

  const applyZoom = useCallback(
    (nextZoom: number, nextPan?: { x: number; y: number }) => {
      const z = clamp(MIN_ZOOM, MAX_ZOOM, Number(nextZoom.toFixed(2)));
      setZoom(z);
      if (z <= 1) {
        setPan({ x: 0, y: 0 });
      } else if (nextPan) {
        setPan(clampPan(nextPan.x, nextPan.y, z));
      } else {
        setPan((prev) => clampPan(prev.x, prev.y, z));
      }
    },
    [clampPan]
  );

  const resetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const goToSlide = useCallback(
    (nextIdx: number) => {
      const wrapped = (nextIdx + slides.length) % slides.length;
      if (wrapped === index) return;
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setSwipeDx(0);
      setIndex(wrapped);
    },
    [slides.length, index]
  );

  const handleClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const morph = morphRef.current;
    const img = activeImgRef.current;
    if (reduced || !sourceRect || !morph || !img || zoom > 1.05 || index !== initialIndex) {
      setPhase('exit');
      window.setTimeout(onClose, reduced ? 0 : 220);
      return;
    }

    const curr = img.getBoundingClientRect();
    morph.style.transition = 'none';
    morph.style.left = `${curr.left}px`;
    morph.style.top = `${curr.top}px`;
    morph.style.width = `${curr.width}px`;
    morph.style.height = `${curr.height}px`;
    morph.style.opacity = '1';
    morph.style.transform = 'translate3d(0, 0, 0)';
    setPhase('exit');

    void morph.offsetWidth;
    const dx = sourceRect.left - curr.left;
    const dy = sourceRect.top - curr.top;
    morph.style.transition = [
      `transform 380ms ${LOUM_EASE}`,
      `width 380ms ${LOUM_EASE}`,
      `height 380ms ${LOUM_EASE}`,
    ].join(', ');
    morph.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    morph.style.width = `${sourceRect.width}px`;
    morph.style.height = `${sourceRect.height}px`;

    window.setTimeout(onClose, 400);
  }, [sourceRect, zoom, index, initialIndex, onClose]);

  // Shared-element entrance morph directly from clicked photo rect
  useLayoutEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const img = imgRefs.current[initialIndex];
    if (reduced || !sourceRect || !morphRef.current || !img) {
      const r = window.requestAnimationFrame(() => setPhase('open'));
      return () => window.cancelAnimationFrame(r);
    }

    const morph = morphRef.current;
    const dest = img.getBoundingClientRect();
    morph.style.transition = 'none';
    morph.style.left = `${sourceRect.left}px`;
    morph.style.top = `${sourceRect.top}px`;
    morph.style.width = `${sourceRect.width}px`;
    morph.style.height = `${sourceRect.height}px`;
    morph.style.opacity = '1';
    morph.style.transform = 'translate3d(0, 0, 0)';

    void morph.offsetWidth;
    const dx = dest.left - sourceRect.left;
    const dy = dest.top - sourceRect.top;
    morph.style.transition = [
      `transform 440ms ${LOUM_EASE}`,
      `width 440ms ${LOUM_EASE}`,
      `height 440ms ${LOUM_EASE}`,
    ].join(', ');
    morph.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    morph.style.width = `${dest.width}px`;
    morph.style.height = `${dest.height}px`;

    const t = window.setTimeout(() => {
      setPhase('open');
      if (morphRef.current) morphRef.current.style.opacity = '0';
    }, 450);
    return () => window.clearTimeout(t);
  }, [sourceRect, initialIndex]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
      if (e.key === 'ArrowRight' && slides.length > 1) goToSlide(index + 1);
      if (e.key === 'ArrowLeft' && slides.length > 1) goToSlide(index - 1);
      if (e.key === '+' || e.key === '=') applyZoom(zoom + 0.5);
      if (e.key === '-') applyZoom(zoom - 0.5);
      if (e.key === '0') resetView();
    };

    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [handleClose, slides.length, index, goToSlide, zoom, applyZoom, resetView]);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    applyZoom(zoom + delta);
  };

  // Unified pointer handler: pan when zoomed, smooth 1:1 horizontal swipe between slides at 100%
  const handlePointerDown = (e: React.PointerEvent) => {
    didDragRef.current = false;
    if (e.pointerType === 'touch' && touchesRef.current.size >= 2) return;

    if (zoom > 1.02) {
      panDragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        origX: pan.x,
        origY: pan.y,
      };
      setDragging(true);
    } else if (slides.length > 1) {
      swipeRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        startTime: performance.now(),
        lockedAxis: '',
      };
      setIsSwiping(true);
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' && touchesRef.current.size >= 2) return;

    if (panDragRef.current.active) {
      const dx = e.clientX - panDragRef.current.startX;
      const dy = e.clientY - panDragRef.current.startY;
      if (Math.hypot(dx, dy) > 5) didDragRef.current = true;
      setPan(clampPan(panDragRef.current.origX + dx, panDragRef.current.origY + dy, zoom));
      return;
    }

    if (swipeRef.current.active) {
      const dx = e.clientX - swipeRef.current.startX;
      const dy = e.clientY - swipeRef.current.startY;
      if (!swipeRef.current.lockedAxis && Math.hypot(dx, dy) > 8) {
        swipeRef.current.lockedAxis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      }
      if (swipeRef.current.lockedAxis === 'x') {
        didDragRef.current = true;
        // Soft rubber-band resistance at first & last slide edges
        const atEdge = (index === 0 && dx > 0) || (index === slides.length - 1 && dx < 0);
        setSwipeDx(atEdge ? dx * 0.28 : dx);
      }
    }
  };

  const handlePointerUp = () => {
    if (panDragRef.current.active) {
      panDragRef.current.active = false;
      setDragging(false);
    }
    if (swipeRef.current.active) {
      const dx = swipeDx;
      const dt = Math.max(16, performance.now() - swipeRef.current.startTime);
      const velocity = Math.abs(dx) / dt;
      const threshold = Math.min(90, window.innerWidth * 0.18);

      swipeRef.current.active = false;
      swipeRef.current.lockedAxis = '';
      setIsSwiping(false);
      setSwipeDx(0);

      if ((Math.abs(dx) > threshold || (Math.abs(dx) > 36 && velocity > 0.45)) && slides.length > 1) {
        if (dx < 0 && index < slides.length - 1) goToSlide(index + 1);
        else if (dx > 0 && index > 0) goToSlide(index - 1);
      }
    }
  };

  // Real two-finger mobile pinch-to-zoom
  const handleTouchStart = (e: React.TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      touchesRef.current.set(t.identifier, { x: t.clientX, y: t.clientY });
    }
    if (touchesRef.current.size === 2) {
      panDragRef.current.active = false;
      swipeRef.current.active = false;
      setDragging(false);
      setIsSwiping(false);
      setSwipeDx(0);
      const pts = Array.from(touchesRef.current.values());
      pinchRef.current = {
        startDist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
        startZoom: zoom,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      if (touchesRef.current.has(t.identifier)) {
        touchesRef.current.set(t.identifier, { x: t.clientX, y: t.clientY });
      }
    }
    if (touchesRef.current.size === 2 && pinchRef.current.startDist > 12) {
      const pts = Array.from(touchesRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      applyZoom(pinchRef.current.startZoom * (dist / pinchRef.current.startDist));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      touchesRef.current.delete(t.identifier);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    if (zoom > 1.05) {
      resetView();
      return;
    }
    const img = activeImgRef.current;
    if (!img) {
      applyZoom(2);
      return;
    }
    const r = img.getBoundingClientRect();
    const ox = e.clientX - (r.left + r.width / 2);
    const oy = e.clientY - (r.top + r.height / 2);
    applyZoom(2.1, { x: -ox * 0.9, y: -oy * 0.9 });
  };

  const chromeVisible = phase === 'open';
  const backdropOpacity = phase === 'exit' ? 0 : 1;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Zoom view: ${slide.label}`}
      className="fixed inset-0 z-[3200] flex flex-col select-none text-[var(--ink)]"
    >
      {/* Pure solid full-bleed canvas fading smoothly (zero GPU blur) */}
      <div
        aria-hidden="true"
        onClick={() => zoom <= 1 && !didDragRef.current && handleClose()}
        className="pointer-events-auto fixed inset-0 bg-[var(--bg)] transition-opacity duration-300 ease-out"
        style={{ opacity: backdropOpacity }}
      />

      {/* Shared-element morph clone flying smoothly in & out */}
      <div
        ref={morphRef}
        aria-hidden="true"
        className="pointer-events-none fixed z-[3220] overflow-hidden opacity-0 will-change-[transform,width,height]"
      >
        <img src={slide.src} alt="" decoding="sync" className="h-full w-full object-contain" />
      </div>

      {/* Borderless floating header with smooth slide title fade */}
      <header
        className="pointer-events-none relative z-[3210] flex shrink-0 items-start justify-between px-4 pb-2 pt-4 transition-opacity duration-200 sm:px-6 sm:pt-5"
        style={{ opacity: chromeVisible ? 1 : 0 }}
      >
        <div key={slide.src} className="min-w-0 pr-4 transition-opacity duration-200">
          <div className="truncate text-[13px] font-bold uppercase tracking-[0.01em] text-[var(--ink)] sm:text-[14px]">
            {slide.label}
          </div>
          <div className="mt-0.5 text-[11px] uppercase tabular-nums tracking-[0.02em] text-[var(--ink-muted)]">
            {slide.spec}
            {slides.length > 1
              ? ` · ${String(index + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')}`
              : ''}
          </div>
        </div>

        <button
          type="button"
          onClick={handleClose}
          aria-label="Close zoom viewer"
          className="pointer-events-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--menu-bg)] text-[var(--ink)] shadow-[var(--menu-shadow)] transition-opacity hover:opacity-75"
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      {/* Main horizontal carousel track — smooth slide on arrow, dot, keyboard & mobile swipe! */}
      <div
        ref={stageRef}
        className={`relative z-[3205] flex flex-1 touch-none items-center overflow-hidden ${
          zoom > 1 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
        }`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onDoubleClick={handleDoubleClick}
      >
        <div
          className="flex h-full w-full items-center will-change-transform"
          style={{
            transform: `translate3d(calc(${-index * 100}% + ${swipeDx}px), 0, 0)`,
            transition: isSwiping ? 'none' : `transform 380ms ${SLIDE_EASE}`,
          }}
        >
          {slides.map((s, i) => {
            const isActive = i === index;
            const imgScale = isActive ? zoom : 1;
            const imgX = isActive ? pan.x : 0;
            const imgY = isActive ? pan.y : 0;
            return (
              <div
                key={s.src}
                className="flex h-full w-full shrink-0 items-center justify-center px-6 py-4 sm:px-16"
                onClick={(e) => {
                  if (e.target === e.currentTarget && zoom <= 1 && !didDragRef.current) {
                    handleClose();
                  }
                }}
              >
                <div
                  className={`crop-host relative inline-flex max-h-full max-w-full items-center justify-center ${
                    chromeVisible && isActive && zoom <= 1.02 && !isSwiping ? 'marks-on' : ''
                  }`}
                >
                  <img
                    ref={(el) => {
                      imgRefs.current[i] = el;
                    }}
                    src={s.src}
                    alt={s.label}
                    draggable={false}
                    decoding="sync"
                    style={{
                      opacity: phase === 'open' ? (isActive ? 1 : 0.72) : 0,
                      transform: `translate3d(${imgX}px, ${imgY}px, 0) scale(${imgScale})`,
                      transition: dragging
                        ? 'none'
                        : `transform 260ms ${SLIDE_EASE}, opacity 240ms ease`,
                    }}
                    className="max-h-[72dvh] max-w-[84vw] object-contain sm:max-h-[76dvh] sm:max-w-[78vw]"
                  />
                  <span className="crop crop-tl" aria-hidden="true" />
                  <span className="crop crop-tr" aria-hidden="true" />
                  <span className="crop crop-bl" aria-hidden="true" />
                  <span className="crop crop-br" aria-hidden="true" />
                </div>
              </div>
            );
          })}
        </div>

        {/* End carousel track */}
      </div>

      {/* Floating circular Prev / Next arrows rendered OUTSIDE stageRef so pointer capture never steals clicks! */}
      {slides.length > 1 ? (
        <>
          <button
            type="button"
            aria-label="Previous image"
            style={{ opacity: chromeVisible ? 1 : 0 }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              goToSlide(index - 1);
            }}
            className="fixed left-3 top-1/2 z-[3215] flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--menu-bg)] text-[var(--ink)] shadow-[var(--menu-shadow)] transition-opacity hover:opacity-80 sm:left-6 sm:h-11 sm:w-11"
          >
            <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5" />
          </button>
          <button
            type="button"
            aria-label="Next image"
            style={{ opacity: chromeVisible ? 1 : 0 }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              goToSlide(index + 1);
            }}
            className="fixed right-3 top-1/2 z-[3215] flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--menu-bg)] text-[var(--ink)] shadow-[var(--menu-shadow)] transition-opacity hover:opacity-80 sm:right-6 sm:h-11 sm:w-11"
          >
            <ChevronRight className="h-4 w-4 sm:h-5 sm:w-5" />
          </button>
        </>
      ) : null}

      {/* Matching floating concentric bottom pill controls */}
      <div
        className="pointer-events-none relative z-[3210] flex shrink-0 justify-center px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-2 transition-opacity duration-200"
        style={{ opacity: chromeVisible ? 1 : 0 }}
      >
        <div className="pointer-events-auto inline-flex items-center gap-1 rounded-full bg-[var(--menu-bg)] p-1.5 shadow-[var(--menu-shadow)]">
          <button
            type="button"
            aria-label="Zoom out"
            disabled={zoom <= MIN_ZOOM}
            onClick={() => applyZoom(zoom - 0.5)}
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--ink)] transition-colors hover:bg-[var(--neutral-100)] disabled:opacity-30"
          >
            <Minus className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => (zoom > 1.05 ? resetView() : applyZoom(2))}
            title={zoom > 1.05 ? 'Reset to 100%' : 'Zoom to 200%'}
            className="min-w-[4.2rem] rounded-full px-3 py-1.5 text-center text-[12px] font-bold tabular-nums text-[var(--ink)] transition-colors hover:bg-[var(--neutral-100)]"
          >
            {Math.round(zoom * 100)}%
          </button>

          <button
            type="button"
            aria-label="Zoom in"
            disabled={zoom >= MAX_ZOOM}
            onClick={() => applyZoom(zoom + 0.5)}
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--ink)] transition-colors hover:bg-[var(--neutral-100)] disabled:opacity-30"
          >
            <Plus className="h-4 w-4" />
          </button>

          {zoom > 1.05 ? (
            <>
              <span className="mx-0.5 h-4 w-px bg-[var(--rule-strong)]" aria-hidden="true" />
              <button
                type="button"
                aria-label="Reset zoom"
                onClick={resetView}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--neutral-100)] hover:text-[var(--ink)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </>
          ) : null}

          {slides.length > 1 ? (
            <>
              <span className="mx-0.5 h-4 w-px bg-[var(--rule-strong)]" aria-hidden="true" />
              <div className="flex items-center gap-1.5 px-2.5">
                {slides.map((s, i) => (
                  <button
                    key={s.src}
                    type="button"
                    aria-label={`View image ${i + 1}`}
                    onClick={() => goToSlide(i)}
                    className={`h-1.5 rounded-full transition-[width,background-color] duration-200 ${
                      i === index ? 'w-4 bg-[var(--ink)]' : 'w-1.5 bg-[var(--rule-strong)]'
                    }`}
                  />
                ))}
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>,
    document.body
  );
}
