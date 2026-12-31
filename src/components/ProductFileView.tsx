import { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react';
import type { OrderTierKey, ProductItem } from '../types';
import { AsyncButton } from './AsyncButton';
import { ImageLightbox, type LightboxSlide } from './ImageLightbox';
import { calculateLine, formatInr } from '../lib/pricing';
import { scrambleElement } from '../lib/motion';
import { scrollToImmediate, subscribeSmoothScroll } from '../lib/smoothScroll';

interface ProductFileViewProps {
  product: ProductItem;
  prevProduct: ProductItem;
  nextProduct: ProductItem;
  onOpenProduct: (productId: string, sourceRect?: DOMRect, isNextMorph?: boolean) => void;
  onAddToBag: (payload: {
    productId: string;
    tier: OrderTierKey;
    qty: number;
    colorId: string;
    customLogo: boolean;
    logoNote: string;
    heroRect?: DOMRect;
  }) => Promise<void>;
  showMarginMode: boolean;
  isMorphing?: boolean;
  onLightboxChange?: (open: boolean) => void;
  forceCloseLightboxSeq?: number;
}

/**
 * Calm, museum-clean editorial Product File synced to our Lenis-equivalent
 * smooth inertia scroll (`lerp: 0.09`):
 * - SplitText-style hero title rise + scrambled SKU metadata
 * - Hero photo framed cleanly above the floating dock even at y=0 (1440x900)
 * - Continuous scroll-driven clip-path reveals for editorial plates (never stuck blank)
 * - Smooth sticky Next Piece scrub advancing seamlessly into the next product
 */
export function ProductFileView({
  product,
  prevProduct,
  nextProduct,
  onOpenProduct,
  onAddToBag,
  showMarginMode,
  isMorphing = false,
  onLightboxChange,
  forceCloseLightboxSeq = 0,
}: ProductFileViewProps) {
  const [tier, setTier] = useState<OrderTierKey>('100');
  const [qty, setQty] = useState(100);
  const [colorId, setColorId] = useState(product.colors[0]?.id ?? '');
  const [customLogo, setCustomLogo] = useState(true);
  const [lightbox, setLightbox] = useState<{ index: number; rect: DOMRect | null } | null>(null);

  const heroMediaRef = useRef<HTMLDivElement | null>(null);
  const tierTrackRef = useRef<HTMLDivElement | null>(null);
  const tierBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [tierPill, setTierPill] = useState({ left: 0, width: 0, ready: false });

  const metaCodeRef = useRef<HTMLSpanElement | null>(null);
  const metaIndexRef = useRef<HTMLSpanElement | null>(null);
  const figureRefs = useRef<Array<HTMLElement | null>>([]);
  const nextZoneRef = useRef<HTMLElement | null>(null);
  const nextMediaRef = useRef<HTMLDivElement | null>(null);
  const nextBarRef = useRef<HTMLDivElement | null>(null);
  const nextPctRef = useRef<HTMLSpanElement | null>(null);
  const nextTitleRef = useRef<HTMLSpanElement | null>(null);
  const triggeredRef = useRef(false);
  const isMorphingRef = useRef(isMorphing);
  isMorphingRef.current = isMorphing;

  const slides = useMemo<LightboxSlide[]>(() => {
    const base: LightboxSlide[] = [
      { src: product.image, label: product.title, spec: product.dimensionBar },
    ];
    for (const f of product.figures) {
      if (!base.some((s) => s.src === f.image)) {
        base.push({ src: f.image, label: f.label, spec: f.specBar });
      }
    }
    return base;
  }, [product]);

  const measureTierPill = useCallback(() => {
    const btn = tierBtnRefs.current[tier];
    if (!btn) return;
    setTierPill({ left: btn.offsetLeft, width: btn.offsetWidth, ready: true });
  }, [tier]);

  useLayoutEffect(() => {
    measureTierPill();
  }, [measureTierPill, product.id]);

  useEffect(() => {
    const track = tierTrackRef.current;
    if (!track) return;
    const ro = new ResizeObserver(measureTierPill);
    ro.observe(track);
    return () => ro.disconnect();
  }, [measureTierPill]);

  useEffect(() => {
    onLightboxChange?.(lightbox !== null);
  }, [lightbox, onLightboxChange]);

  // OS Back button closes an open lightbox cleanly without leaving the product page
  const lastForceSeqRef = useRef(forceCloseLightboxSeq);
  useEffect(() => {
    if (forceCloseLightboxSeq !== lastForceSeqRef.current) {
      lastForceSeqRef.current = forceCloseLightboxSeq;
      setLightbox(null);
    }
  }, [forceCloseLightboxSeq]);

  useEffect(() => {
    setTier('100');
    setQty(100);
    setColorId(product.colors[0]?.id ?? '');
    setCustomLogo(true);
    setLightbox(null);
    triggeredRef.current = false;
    if (nextPctRef.current) nextPctRef.current.textContent = '000%';
    if (nextBarRef.current) nextBarRef.current.style.transform = 'scaleX(0)';
    if (nextMediaRef.current) {
      nextMediaRef.current.style.clipPath = window.innerWidth < 768
        ? 'inset(12% 10% 12% 10%)'
        : 'inset(22% 18% 22% 18%)';
    }
    scrollToImmediate(0);
    scrambleElement(metaCodeRef.current, `${product.code} — ${product.categoryLabel}`, 580);
    scrambleElement(metaIndexRef.current, product.indexLabel, 500);
  }, [product.id, product.code, product.categoryLabel, product.indexLabel, product.colors]);

  const triggerNextMorph = () => {
    if (triggeredRef.current) return;
    triggeredRef.current = true;
    const rect = nextMediaRef.current?.getBoundingClientRect();
    onOpenProduct(nextProduct.id, rect, true);
  };

  useEffect(() => {
    if (lightbox !== null) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight') onOpenProduct(nextProduct.id);
      if (e.key === 'ArrowLeft') onOpenProduct(prevProduct.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox, nextProduct.id, prevProduct.id, onOpenProduct]);

  // Zero-re-render GPU scroll reveals + seamless infinite Next auto-morph (zero lag-back!)
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let prevPct = -1;
    let canTrigger = false;

    const updateOnScroll = () => {
      if (isMorphingRef.current || triggeredRef.current) return;
      const vh = window.innerHeight;
      const isMobile = window.innerWidth < 768;

      // 1. Editorial plate reveals (gentle, brisk, never blank)
      figureRefs.current.forEach((figEl) => {
        if (!figEl) return;
        const media = figEl.querySelector<HTMLElement>('[data-fig-media]');
        const cap = figEl.querySelector<HTMLElement>('[data-fig-cap]');
        if (reduced) {
          if (media) {
            media.style.clipPath = 'inset(0% 0% 0% 0%)';
            media.style.opacity = '1';
          }
          if (cap) {
            cap.style.opacity = '1';
            cap.style.transform = 'translate3d(0, 0, 0)';
          }
          return;
        }
        const rect = figEl.getBoundingClientRect();
        const raw = (vh * 1.02 - rect.top) / (vh * 0.44);
        const p = Math.max(0, Math.min(1, raw));
        const eased = 1 - Math.pow(1 - p, 3);
        const insetTop = (1 - eased) * 16;
        if (media) {
          media.style.clipPath = `inset(${insetTop}% 0% 0% 0%)`;
          media.style.opacity = String(0.55 + eased * 0.45);
        }
        if (cap) {
          cap.style.opacity = String(Math.max(0, Math.min(1, eased * 1.2)));
          cap.style.transform = `translate3d(0, ${(1 - eased) * 8}px, 0)`;
        }
      });

      // 2. Smooth sticky Next Item scrub -> auto-morphs seamlessly into next product at 97%!
      const zone = nextZoneRef.current;
      if (!zone) return;
      const rect = zone.getBoundingClientRect();
      const scrollable = zone.offsetHeight - vh;
      if (scrollable <= 0) return;
      const progress = Math.max(0, Math.min(1, -rect.top / scrollable));
      if (progress < 0.45) canTrigger = true;

      const pct = Math.round(progress * 100);
      if (pct !== prevPct && nextPctRef.current) {
        nextPctRef.current.textContent = `${String(pct).padStart(3, '0')}%`;
        prevPct = pct;
      }

      if (nextMediaRef.current) {
        const iy = reduced ? 0 : (1 - progress) * (isMobile ? 12 : 22);
        const ix = reduced ? 0 : (1 - progress) * (isMobile ? 10 : 18);
        nextMediaRef.current.style.clipPath = `inset(${iy}% ${ix}% ${iy}% ${ix}%)`;
      }
      if (nextBarRef.current) {
        nextBarRef.current.style.transform = `scaleX(${progress})`;
      }
      if (nextTitleRef.current) {
        nextTitleRef.current.style.transform = reduced
          ? 'translate3d(0, 0, 0)'
          : `translate3d(0, ${(1 - progress) * 16}px, 0)`;
        nextTitleRef.current.style.opacity = String(reduced ? 1 : 0.65 + progress * 0.35);
      }

      if (canTrigger && progress >= 0.97 && !triggeredRef.current && !isMorphingRef.current) {
        triggeredRef.current = true;
        const fromRect = nextMediaRef.current?.getBoundingClientRect();
        onOpenProduct(nextProduct.id, fromRect, true);
      }
    };

    const unsub = subscribeSmoothScroll(updateOnScroll);
    window.addEventListener('resize', updateOnScroll, { passive: true });
    updateOnScroll();
    return () => {
      unsub();
      window.removeEventListener('resize', updateOnScroll);
    };
  }, [nextProduct.id, onOpenProduct]);

  const calc = useMemo(() => calculateLine(product, qty, tier, customLogo), [product, qty, tier, customLogo]);
  const titleWords = useMemo(() => product.title.split(' '), [product.title]);

  return (
    <main className="view-enter min-h-dvh bg-[var(--bg)] pt-16 sm:pt-20">
      {/* HERO: Balanced proportions so hero + Tap to zoom sit completely clear of bottom dock */}
      <section className="mx-auto max-w-[1440px] px-4 pb-20 sm:px-6 lg:min-h-[calc(100svh-5rem)] lg:pb-24">
        <div className="mb-6 flex items-baseline justify-between text-[11px] uppercase tracking-[0.03em] text-[var(--ink-muted)] sm:mb-8">
          <span ref={metaCodeRef}>
            {product.code} — {product.categoryLabel}
          </span>
          <span ref={metaIndexRef} className="tabular-nums">
            {product.indexLabel}
          </span>
        </div>

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
          {/* LEFT: SplitText-masked Display Title + 4 Crisp Specs */}
          <div className="order-2 flex flex-col justify-between gap-8 lg:order-1 lg:col-span-4">
            <div>
              <h1
                key={product.id}
                className="loum-tight text-[clamp(2.5rem,4.5vw,4.2rem)] text-[var(--ink)]"
              >
                {titleWords.map((word, idx) => (
                  <span key={`${word}_${idx}`} className="mr-[0.22em] inline-block overflow-hidden align-top">
                    <span
                      className="split-line-enter"
                      style={{ animationDelay: `${idx * 65}ms` }}
                    >
                      {word}
                    </span>
                  </span>
                ))}
              </h1>
              <div className="mt-4 text-[28px] font-bold leading-none tabular-nums text-[var(--ink)]">
                {formatInr(calc.unitTotalInr)}
                <span className="ml-2 text-[14px] font-normal text-[var(--ink-muted)]">/ unit</span>
              </div>
              <p className="loum-copy mt-4 max-w-sm text-[15px] text-[var(--ink-subtle)]">
                {product.summary}
              </p>
            </div>

            <dl className="border-t border-[var(--rule)] text-[13px]">
              {[
                ['Min. Order', product.moqLabel],
                ['Dispatch', product.dispatchLabel],
                ['Compliance', product.isLowFriction ? 'No BIS license needed' : 'Phase 2 · Verify QCO'],
                ['HS Code', product.hsCode],
              ].map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between gap-4 border-b border-[var(--rule)] py-3">
                  <dt className="text-[var(--ink-muted)]">{k}</dt>
                  <dd className="text-right tabular-nums text-[var(--ink)]">{v}</dd>
                </div>
              ))}
            </dl>
          </div>

          {/* CENTER: Unobstructed Hero Photo sized cleanly above bottom dock */}
          <div className="order-1 flex justify-center lg:order-2 lg:col-span-5">
            <button
              type="button"
              data-cursor-label="Zoom photo"
              onClick={() =>
                setLightbox({
                  index: 0,
                  rect: heroMediaRef.current?.getBoundingClientRect() ?? null,
                })
              }
              className="crop-host marks-on block w-full max-w-[440px] cursor-zoom-in text-left lg:max-w-[420px]"
              aria-label={`Open full-screen zoom for ${product.title}`}
            >
              <div
                ref={heroMediaRef}
                data-hero-media=""
                className="relative aspect-[4/5] w-full overflow-hidden bg-[var(--media-bg)]"
              >
                <img
                  src={product.image}
                  alt={product.title}
                  loading="eager"
                  decoding="async"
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
                <span>Tap to zoom</span>
              </div>
            </button>
          </div>

          {/* RIGHT: Clear, Effortless Order Configurator */}
          <aside className="order-3 flex flex-col gap-6 lg:col-span-3 lg:pt-1">
            <div>
              <div className="mb-2.5 text-[12px] uppercase tracking-[0.03em] text-[var(--ink-muted)]">
                Choose Quantity
              </div>
              <div ref={tierTrackRef} className="kora-seg-track flex-wrap sm:flex-nowrap">
                <span
                  aria-hidden="true"
                  className="kora-seg-indicator"
                  style={{
                    transform: `translate3d(${tierPill.left}px, 0, 0)`,
                    width: `${tierPill.width}px`,
                    opacity: tierPill.ready ? 1 : 0,
                  }}
                />
                {product.tiers.map((t) => {
                  const active = tier === t.tier;
                  return (
                    <button
                      key={t.tier}
                      ref={(el) => {
                        tierBtnRefs.current[t.tier] = el;
                      }}
                      type="button"
                      onClick={() => {
                        setTier(t.tier);
                        setQty(t.minQty);
                      }}
                      className={`relative z-10 min-h-[34px] whitespace-nowrap rounded-full px-3 text-[12px] font-bold tabular-nums transition-colors ${
                        active ? 'text-[var(--bg)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-[var(--rule)] pt-5">
              <div className="mb-2.5 text-[12px] uppercase tracking-[0.03em] text-[var(--ink-muted)]">
                Color — <span className="text-[var(--ink)]">{product.colors.find((c) => c.id === colorId)?.name}</span>
              </div>
              <div className="flex items-center gap-3">
                {product.colors.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    title={c.name}
                    aria-label={c.name}
                    onClick={() => setColorId(c.id)}
                    className={`flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
                      colorId === c.id ? 'border-[var(--ink)]' : 'border-transparent'
                    }`}
                  >
                    <span
                      className="block h-6 w-6 rounded-full border border-black/10"
                      style={{ backgroundColor: c.hex }}
                    />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-[var(--rule)] pt-5 text-[14px]">
              <div>
                <div className="text-[var(--ink)]">Your Logo Print</div>
                <div className="text-[12px] text-[var(--ink-muted)]">
                  {customLogo ? 'Included in price' : 'Plain unbranded stock'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={customLogo}
                aria-label="Toggle custom logo print"
                onClick={() => setCustomLogo((v) => !v)}
                className={`kora-switch ${customLogo ? 'is-on' : ''}`}
              >
                <span className="kora-switch-thumb" />
              </button>
            </div>

            <div className="border-t border-[var(--ink)] pt-5">
              <AsyncButton
                onClickAsync={() =>
                  onAddToBag({
                    productId: product.id,
                    tier,
                    qty,
                    colorId,
                    customLogo,
                    logoNote: '',
                    heroRect: heroMediaRef.current?.getBoundingClientRect(),
                  })
                }
                loadingLabel="Adding..."
                className="h-13 w-full rounded-full bg-[var(--ink)] text-[13px] font-bold uppercase tracking-[0.04em] text-[var(--bg)] transition-opacity hover:opacity-85"
              >
                Add {qty} to Quote — {formatInr(calc.totalInclGst)} →
              </AsyncButton>
              <div className="mt-3 flex flex-col gap-1 text-[12px] tabular-nums text-[var(--ink-muted)]">
                <span>Incl. 18% GST · 50% advance {formatInr(calc.advanceAmount)}</span>
                {showMarginMode ? (
                  <span className="text-[var(--ink)]">
                    Est. profit +{formatInr(calc.estProfitExGst)} ({calc.estMarginPct}%)
                  </span>
                ) : null}
              </div>
            </div>
          </aside>
        </div>
      </section>

      {/* EDITORIAL PLATES — Smooth scroll-linked clip-path reveals */}
      {product.figures.length > 0 ? (
        <section className="mx-auto max-w-[1440px] border-t border-[var(--rule)] px-4 py-16 sm:px-6 lg:py-24">
          <div className="grid grid-cols-1 gap-16 md:grid-cols-12 md:gap-8">
            {product.figures.map((fig, idx) => {
              const slideIdx = Math.max(0, slides.findIndex((s) => s.src === fig.image));
              return (
                <figure
                  key={fig.code}
                  ref={(el) => {
                    figureRefs.current[idx] = el;
                  }}
                  className={`m-0 ${idx === 0 ? 'md:col-span-7' : 'md:col-span-5 md:mt-24'}`}
                >
                  <button
                    type="button"
                    data-cursor-label="Zoom photo"
                    onClick={(e) => {
                      const imgBox = e.currentTarget.querySelector<HTMLElement>('[data-fig-media]');
                      setLightbox({
                        index: slideIdx,
                        rect: imgBox?.getBoundingClientRect() ?? null,
                      });
                    }}
                    className="group block w-full cursor-zoom-in text-left"
                  >
                    <div
                      data-fig-media=""
                      className="relative aspect-[4/5] w-full overflow-hidden bg-[var(--media-bg)] will-change-[clip-path,opacity]"
                    >
                      <img
                        src={fig.image}
                        alt={fig.label}
                        loading="eager"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                      />
                    </div>
                  </button>
                  <figcaption data-fig-cap="" className="mt-4 flex items-baseline justify-between gap-4">
                    <div>
                      <div className="text-[16px] font-bold text-[var(--ink)]">{fig.label}</div>
                      <div className="loum-copy mt-0.5 text-[13px] text-[var(--ink-muted)]">{fig.caption}</div>
                    </div>
                    <span className="shrink-0 text-[11px] uppercase tabular-nums text-[var(--ink-muted)]">
                      {fig.code}
                    </span>
                  </figcaption>
                </figure>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* INFINITE STICKY NEXT ITEM — crisp 138svh/148svh band that morphs seamlessly into next product */}
      <section ref={nextZoneRef} className="relative h-[138svh] border-t border-[var(--rule)] md:h-[148svh]">
        <div className="sticky top-0 mx-auto flex h-[100svh] max-w-[1440px] flex-col justify-between gap-4 px-4 pb-24 pt-20 sm:px-6">
          <div className="flex justify-between text-[11px] uppercase tracking-[0.03em] text-[var(--ink-muted)]">
            <span>{nextProduct.code} — Next Item</span>
            <span className="tabular-nums">{nextProduct.indexLabel}</span>
          </div>

          <div className="grid grid-cols-12 items-center gap-y-6 md:gap-x-8">
            <div className="col-span-12 md:col-span-5">
              <button
                type="button"
                onClick={triggerNextMorph}
                className="loum-tight text-left text-[clamp(2.2rem,5.4vw,4.6rem)] text-[var(--ink)] transition-opacity hover:opacity-70"
              >
                <span ref={nextTitleRef} className="inline-block will-change-transform">
                  {nextProduct.title}
                </span>
              </button>
              <button
                type="button"
                onClick={triggerNextMorph}
                className="mt-5 inline-flex h-11 items-center rounded-full bg-[var(--ink)] px-6 text-[12px] font-bold uppercase tracking-[0.03em] text-[var(--bg)] transition-opacity hover:opacity-85"
              >
                View Next Item →
              </button>
            </div>

            <div className="col-span-12 flex justify-center md:col-span-4 md:col-start-7">
              <button
                type="button"
                data-cursor-label="Open next"
                onClick={triggerNextMorph}
                className="block w-full max-w-[235px] sm:max-w-[280px] md:max-w-xs"
              >
                <div
                  ref={nextMediaRef}
                  data-next-media=""
                  className="aspect-[4/5] w-full overflow-hidden bg-[var(--media-bg)] will-change-[clip-path]"
                  style={{ clipPath: 'inset(12% 10% 12% 10%)' }}
                >
                  <img
                    src={nextProduct.image}
                    alt={nextProduct.title}
                    loading="eager"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                </div>
              </button>
            </div>
          </div>

          <div className="max-w-xs text-[11px] uppercase tracking-[0.03em]">
            <div className="flex justify-between text-[var(--ink-muted)]">
              <span>Keep scrolling for next</span>
              <span ref={nextPctRef} className="tabular-nums text-[var(--ink)]">
                000%
              </span>
            </div>
            <div className="mt-2 h-px w-full bg-[var(--rule-strong)]">
              <div
                ref={nextBarRef}
                className="h-full w-full origin-left bg-[var(--ink)]"
                style={{ transform: 'scaleX(0)' }}
              />
            </div>
          </div>
        </div>
      </section>

      {lightbox !== null ? (
        <ImageLightbox
          slides={slides}
          initialIndex={lightbox.index}
          sourceRect={lightbox.rect}
          onClose={() => setLightbox(null)}
        />
      ) : null}
    </main>
  );
}
