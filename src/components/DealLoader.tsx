import { useEffect, useRef, useState } from 'react';
import { BRAND } from '../config/brand';
import { scrambleElement } from '../lib/motion';

interface DealLoaderProps {
  onComplete: () => void;
}

const LOUM_EASE = 'cubic-bezier(0.76, 0, 0.24, 1)';
const DECK_COUNT = 5;

function getVisibilityRank(el: HTMLElement): number {
  const r = el.getBoundingClientRect();
  if (r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight) {
    return 0;
  }
  if (r.right > 0 && r.bottom > 0 && r.left < window.innerWidth && r.top < window.innerHeight) {
    return 1;
  }
  return 2;
}

function getCenterDist(el: HTMLElement): number {
  const r = el.getBoundingClientRect();
  return Math.hypot(
    r.left + r.width / 2 - window.innerWidth / 2,
    r.top + r.height / 2 - window.innerHeight / 2
  );
}

/**
 * Faithful Studio Loum Loader.astro choreography:
 * 1. Reads the exact 5 visible center tiles straight from the live InfiniteCanvas underneath.
 * 2. Runs 000 -> 100 counter while rising a 3D tilted deck of those EXACT 5 photos.
 * 3. Deals every card from deck center straight to its real tile rect on the live grid.
 * 4. Radially blooms every surrounding tile open (`clip-path: inset(50%) -> inset(0%)`).
 * 5. Glides `KORA` onto the real header brand mark, reveals HUD/dock, scrambles captions.
 */
export function DealLoader({ onComplete }: DealLoaderProps) {
  const [count, setCount] = useState(0);
  const [phase, setPhase] = useState<'prep' | 'count' | 'deal' | 'done'>('prep');
  const [cardSrcs, setCardSrcs] = useState<string[]>([]);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const brandRef = useRef<HTMLSpanElement | null>(null);
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const finishedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const restoreRefsRef = useRef<{
    selectedTiles: HTMLElement[];
    otherMedias: HTMLElement[];
    otherCaps: HTMLElement[];
    selectedCaps: HTMLElement[];
  }>({ selectedTiles: [], otherMedias: [], otherCaps: [], selectedCaps: [] });

  const cleanupAndFinish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;

    const app = document.querySelector('[data-app]');
    app?.classList.remove('is-intro-active');
    document.documentElement.style.overflow = '';

    const { selectedTiles, otherMedias, otherCaps, selectedCaps } = restoreRefsRef.current;
    selectedTiles.forEach((t) => {
      t.style.opacity = '';
      t.style.transition = '';
    });
    otherMedias.forEach((m) => {
      m.style.clipPath = '';
      m.style.opacity = '';
      m.style.transition = '';
    });
    [...otherCaps, ...selectedCaps].forEach((c) => {
      c.style.opacity = '';
      c.style.transform = '';
      c.style.transition = '';
    });

    setPhase('done');
    onCompleteRef.current();
  };

  useEffect(() => {
    const app = document.querySelector('[data-app]');
    app?.classList.add('is-intro-active');
    document.documentElement.style.overflow = 'hidden';

    let rafId = 0;
    const timers: number[] = [];
    let cancelled = false;

    const failSafe = window.setTimeout(() => {
      if (!cancelled) cleanupAndFinish();
    }, 4600);
    timers.push(failSafe);

    const waitGridReady = new Promise<void>((resolve) => {
      if (document.querySelector('[data-grid][data-grid-ready]')) {
        resolve();
        return;
      }
      window.addEventListener('kora:grid-ready', () => resolve(), { once: true });
      window.setTimeout(resolve, 400);
    });

    const waitFonts = document.fonts ? document.fonts.ready : Promise.resolve();

    Promise.all([waitFonts, waitGridReady]).then(() => {
      if (cancelled || finishedRef.current) return;

      const allMedias = Array.from(document.querySelectorAll<HTMLElement>('[data-tile-media]'));
      const pickedMedias = allMedias
        .map((media) => ({
          media,
          vis: getVisibilityRank(media),
          dist: getCenterDist(media),
        }))
        .filter((x) => x.vis < 2)
        .sort((a, b) => a.vis - b.vis || a.dist - b.dist)
        .slice(0, DECK_COUNT)
        .map((x) => x.media)
        .reverse();

      const imgs = pickedMedias.map((m) => m.querySelector('img'));
      const srcs = imgs.map((img) => img?.getAttribute('src') ?? '').filter(Boolean);

      const selectedTiles = pickedMedias
        .map((m) => m.closest<HTMLElement>('[data-tile]'))
        .filter((el): el is HTMLElement => Boolean(el));

      const allTiles = Array.from(document.querySelectorAll<HTMLElement>('[data-tile]'));
      const otherTiles = allTiles.filter((t) => !selectedTiles.includes(t));
      const otherMedias = otherTiles
        .map((t) => t.querySelector<HTMLElement>('[data-tile-media]'))
        .filter((el): el is HTMLElement => Boolean(el));
      const otherCaps = otherTiles.flatMap((t) =>
        Array.from(t.querySelectorAll<HTMLElement>('[data-tile-cap]'))
      );
      const selectedCaps = selectedTiles.flatMap((t) =>
        Array.from(t.querySelectorAll<HTMLElement>('[data-tile-cap]'))
      );

      restoreRefsRef.current = { selectedTiles, otherMedias, otherCaps, selectedCaps };

      // Hide live grid tiles while cards rise & deal into their exact spots
      selectedTiles.forEach((t) => {
        t.style.opacity = '0';
      });
      otherMedias.forEach((m) => {
        m.style.clipPath = 'inset(50% 50% 50% 50%)';
        m.style.opacity = '0';
      });
      [...otherCaps, ...selectedCaps].forEach((c) => {
        c.style.opacity = '0';
        c.style.transform = 'translate3d(0, 60%, 0)';
      });

      setCardSrcs(srcs);
      // Paint cards in their tilted lower start pose first so 3D deck rise visibly animates
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          if (!cancelled && !finishedRef.current) setPhase('count');
        });
      });

      // Phase 1: 000 -> 100 counter (1250ms power2.inOut)
      const countStart = performance.now();
      const countDur = 1250;
      const tickCount = (now: number) => {
        if (cancelled || finishedRef.current) return;
        const p = Math.min(1, (now - countStart) / countDur);
        const eased = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        setCount(Math.round(eased * 100));

        if (p < 1) {
          rafId = window.requestAnimationFrame(tickCount);
        } else {
          // Wait briefly for stack to settle, then deal directly to real grid coordinates
          timers.push(
            window.setTimeout(() => {
              if (cancelled || finishedRef.current) return;
              setPhase('deal');

              const totalPicked = pickedMedias.length;
              pickedMedias.forEach((media, idx) => {
                const cardEl = cardRefs.current[idx];
                if (!cardEl) return;
                const dest = media.getBoundingClientRect();
                const stagger = (totalPicked - 1 - idx) * 65;
                cardEl.style.transition = `transform 980ms ${LOUM_EASE} ${stagger}ms, width 980ms ${LOUM_EASE} ${stagger}ms, height 980ms ${LOUM_EASE} ${stagger}ms`;
                cardEl.style.width = `${dest.width}px`;
                cardEl.style.height = `${dest.height}px`;
                cardEl.style.transform = `translate3d(${dest.left}px, ${dest.top}px, 0) rotate(0deg) rotateX(0deg) scale(1)`;
              });

              // Glide loader brand mark precisely onto header [data-brand] origin (0,0)
              if (brandRef.current) {
                brandRef.current.style.transition = `transform 950ms ${LOUM_EASE}`;
                brandRef.current.style.transform = 'translate3d(0, 0, 0)';
              }

              // Reveal drafting grid + radially bloom every other tile from center
              timers.push(
                window.setTimeout(() => {
                  if (cancelled || finishedRef.current) return;
                  app?.classList.remove('is-intro-active');

                  otherTiles.forEach((tile) => {
                    const dist = Math.min(getCenterDist(tile), 1500);
                    const delay = Math.round(dist * 0.42);
                    const m = tile.querySelector<HTMLElement>('[data-tile-media]');
                    if (m) {
                      m.style.transition = `clip-path 780ms ${LOUM_EASE} ${delay}ms, opacity 360ms ease ${delay}ms`;
                      m.style.opacity = '1';
                      m.style.clipPath = 'inset(0% 0% 0% 0%)';
                    }
                    tile.querySelectorAll<HTMLElement>('[data-tile-cap]').forEach((c) => {
                      c.style.transition = `opacity 520ms ease ${delay + 200}ms, transform 560ms cubic-bezier(0.22, 1, 0.36, 1) ${delay + 200}ms`;
                      c.style.opacity = '1';
                      c.style.transform = 'translate3d(0, 0, 0)';
                    });
                  });

                  // Scramble header tagline lines into view
                  document.querySelectorAll<HTMLElement>('[data-tagline-line]').forEach((el, i) => {
                    const txt = el.dataset.taglineLine ?? el.textContent ?? '';
                    el.textContent = '';
                    window.setTimeout(() => scrambleElement(el, txt, 760), i * 85);
                  });
                }, 240)
              );

              // Hand off seamlessly to real tiles once cards land
              timers.push(
                window.setTimeout(() => {
                  if (cancelled || finishedRef.current) return;
                  selectedTiles.forEach((t) => {
                    t.style.opacity = '1';
                    t.querySelectorAll<HTMLElement>('[data-tile-cap]').forEach((c, ci) => {
                      c.style.transition = `opacity 460ms ease ${ci * 40}ms, transform 500ms cubic-bezier(0.22, 1, 0.36, 1) ${ci * 40}ms`;
                      c.style.opacity = '1';
                      c.style.transform = 'translate3d(0, 0, 0)';
                      const txt = c.textContent?.trim() ?? '';
                      if (txt) scrambleElement(c, txt, 520);
                    });
                  });
                }, 1100)
              );

              timers.push(
                window.setTimeout(() => {
                  if (!cancelled) cleanupAndFinish();
                }, 1360)
              );
            }, 180)
          );
        }
      };

      rafId = window.requestAnimationFrame(tickCount);
    });

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      timers.forEach((t) => window.clearTimeout(t));
      if (!finishedRef.current) {
        const a = document.querySelector('[data-app]');
        a?.classList.remove('is-intro-active');
        document.documentElement.style.overflow = '';
      }
    };
  }, []);

  if (phase === 'done') return null;

  const tilts = [-5.5, 4.2, -3.4, 5, 0];
  const deckW = typeof window !== 'undefined' && window.innerWidth < 640 ? 128 : 162;
  const deckH = Math.round(deckW * 1.25);
  const startLeft = typeof window !== 'undefined' ? window.innerWidth / 2 - deckW / 2 : 0;
  const startTop = typeof window !== 'undefined' ? window.innerHeight / 2 - deckH / 2 : 0;

  return (
    <div
      ref={rootRef}
      data-loader=""
      onClick={cleanupAndFinish}
      className="fixed inset-0 z-[2800] flex cursor-pointer items-center justify-center overflow-hidden"
    >
      {/* Theme-safe opaque backdrop fading seamlessly in BOTH light & dark modes */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[var(--bg)]"
        style={{
          opacity: phase === 'deal' ? 0 : 1,
          transition: `opacity 720ms ${LOUM_EASE} 180ms`,
        }}
      />

      {/* Brand mark anchored at exact header origin, gliding up from mid-screen to (0,0) */}
      <span
        ref={brandRef}
        className="fixed left-4 top-3.5 text-[14px] font-bold uppercase leading-none tracking-[-0.03em] text-[var(--ink)] sm:left-6"
        style={{
          transform: phase === 'prep' || phase === 'count' ? 'translate3d(0, 42vh, 0)' : undefined,
        }}
      >
        {BRAND.shortMark}
      </span>

      {/* Numeric counter 000 -> 100 */}
      <div
        className="pointer-events-none relative flex flex-col items-center justify-center transition-opacity duration-300"
        style={{ opacity: phase === 'count' ? 1 : 0 }}
      >
        <div className="relative mb-3 flex h-4 w-4 items-center justify-center text-[var(--ink-muted)]">
          <span className="block h-px w-full bg-current" />
          <span className="absolute h-4 w-px bg-current" />
        </div>
        <span className="loum-tight text-[clamp(3.2rem,9vw,6.2rem)] tabular-nums text-[var(--ink)]">
          {String(count).padStart(3, '0')}
        </span>
      </div>

      {/* Exact 5 real center-tile clones rising in 3D stack & dealing straight onto the live canvas */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{ perspective: '1400px', WebkitPerspective: '1400px' }}
      >
        {cardSrcs.map((src, i) => {
          const isTop = i === cardSrcs.length - 1;
          const rot = isTop ? 0 : tilts[i] ?? 0;

          return (
            <div
              key={`${src}_${i}`}
              ref={(el) => {
                cardRefs.current[i] = el;
              }}
              className="absolute left-0 top-0 overflow-hidden bg-[var(--media-bg)] shadow-[0_24px_60px_-24px_rgba(0,0,0,0.28)]"
              style={{
                width: `${deckW}px`,
                height: `${deckH}px`,
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                opacity: phase === 'prep' ? 0 : 1,
                transform:
                  phase === 'prep'
                    ? `translate3d(${startLeft}px, ${startTop + 260}px, 0) rotateX(-55deg) rotate(${rot * 1.6}deg) scale(0.8)`
                    : `translate3d(${startLeft}px, ${startTop}px, 0) rotateX(0deg) rotate(${rot}deg) scale(1)`,
                transition: `transform 780ms ${LOUM_EASE} ${i * 110}ms, opacity 420ms ease ${i * 100}ms`,
              }}
            >
              <img src={src} alt="" className="h-full w-full object-cover" />
            </div>
          );
        })}
      </div>

      <span
        className="pointer-events-none fixed bottom-6 left-1/2 -translate-x-1/2 text-[10px] uppercase tracking-[0.04em] text-[var(--ink-muted)] transition-opacity duration-300"
        style={{ opacity: phase === 'deal' ? 0 : 1 }}
      >
        Tap to skip
      </span>
    </div>
  );
}
