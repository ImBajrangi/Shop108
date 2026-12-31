import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { BRAND } from './config/brand';
import { PRODUCTS } from './data/products';
import type { AppView, BuyerLead, DrawerMode, LeadStatus, OrderTierKey, QuoteBagItem } from './types';
import { readCache, writeCache } from './lib/cache';
import { scrambleOnHover } from './lib/motion';
import { enableSmoothScroll, pauseSmoothScroll, scrollToImmediate } from './lib/smoothScroll';
import { DealLoader } from './components/DealLoader';
import { CustomReticle } from './components/CustomReticle';
import { InfiniteCanvas } from './components/InfiniteCanvas';
import { CatalogListView } from './components/CatalogListView';
import { ProductFileView } from './components/ProductFileView';
import { FloatingDock } from './components/FloatingDock';
import { MorphLayer, FlyToQuoteLayer, type MorphRequest, type FlyToQuoteRequest } from './components/MorphLayer';

const STATUS_ORDER: LeadStatus[] = ['New', 'Sent', 'Sample', 'Advance', 'Closed'];

export default function App() {
  const [view, setView] = useState<AppView>('index');
  const [activeProductId, setActiveProductId] = useState(PRODUCTS[0].id);
  const [drawer, setDrawer] = useState<DrawerMode>('none');
  const [dragging, setDragging] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [morph, setMorph] = useState<MorphRequest | null>(null);
  const morphSeqRef = useRef(0);
  const [flyQuote, setFlyQuote] = useState<FlyToQuoteRequest | null>(null);
  const flySeqRef = useRef(0);
  const [quoteBumpKey, setQuoteBumpKey] = useState(0);
  const originViewRef = useRef<'index' | 'list'>('index');

  // Faithful to Studio Loum: ALWAYS play the card-deal intro on fresh browser load/refresh,
  // skipping only when reduced motion is requested (never stuck hidden by sessionStorage).
  const [showLoader, setShowLoader] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const [dark, setDark] = useState<boolean>(() => readCache<boolean>('theme_dark', false));
  const [showMarginMode, setShowMarginMode] = useState<boolean>(() =>
    readCache<boolean>('margin_mode', true)
  );
  const [bag, setBag] = useState<QuoteBagItem[]>(() => readCache<QuoteBagItem[]>('quote_bag', []));
  const [leads, setLeads] = useState<BuyerLead[]>(() => readCache<BuyerLead[]>('buyer_leads', []));
  const [toast, setToast] = useState<string | null>(null);

  const headerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    writeCache('theme_dark', dark);
  }, [dark]);

  useEffect(() => {
    writeCache('margin_mode', showMarginMode);
  }, [showMarginMode]);

  useEffect(() => {
    writeCache('quote_bag', bag);
  }, [bag]);

  useEffect(() => {
    writeCache('buyer_leads', leads);
  }, [leads]);

  // Smooth Lenis-equivalent inertia scroll on scrollable Catalog & Product File views
  useEffect(() => {
    if (view !== 'list' && view !== 'product') return;
    scrollToImmediate(0);
    return enableSmoothScroll();
  }, [view]);

  // Pause background smooth scroll cleanly while drawer or lightbox is open
  useEffect(() => {
    const shouldPause = drawer !== 'none' || lightboxOpen;
    if (!shouldPause) return;
    pauseSmoothScroll(true);
    return () => pauseSmoothScroll(false);
  }, [drawer, lightboxOpen]);

  // Measure header height into --header-h
  useEffect(() => {
    const h = headerRef.current;
    if (!h) return;
    const ro = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--header-h', `${h.offsetHeight}px`);
    });
    ro.observe(h);
    return () => ro.disconnect();
  }, []);

  const showToast = useCallback((msg: string) => setToast(msg), []);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2400);
    return () => window.clearTimeout(t);
  }, [toast]);

  const handleLoaderComplete = useCallback(() => {
    setShowLoader(false);
  }, []);

  const activeIdx = useMemo(
    () => Math.max(0, PRODUCTS.findIndex((p) => p.id === activeProductId)),
    [activeProductId]
  );
  const activeProduct = PRODUCTS[activeIdx] ?? PRODUCTS[0];
  const prevProduct = PRODUCTS[(activeIdx - 1 + PRODUCTS.length) % PRODUCTS.length];
  const nextProduct = PRODUCTS[(activeIdx + 1) % PRODUCTS.length];

  // Warm browser image cache on mount so every view switch is instant
  useEffect(() => {
    PRODUCTS.forEach((p) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = p.image;
    });
  }, []);

  const handleOpenProduct = useCallback(
    (id: string, sourceRect?: DOMRect, isNextMorph = false) => {
      const targetProd = PRODUCTS.find((p) => p.id === id);
      if (view === 'index' || view === 'list') {
        originViewRef.current = view;
      }
      if (sourceRect && sourceRect.width > 0 && sourceRect.height > 0 && targetProd) {
        morphSeqRef.current += 1;
        setMorph({
          id: morphSeqRef.current,
          src: targetProd.image,
          productId: id,
          from: {
            left: sourceRect.left,
            top: sourceRect.top,
            width: sourceRect.width,
            height: sourceRect.height,
          },
          targetSelector: 'hero',
          durationMs: isNextMorph ? 680 : 620,
          lockScrollTop: true,
        });
      }
      setActiveProductId(id);
      setDrawer('none');
      setView('product');
    },
    [view]
  );

  const handleCloseProductTo = useCallback(
    (dest: 'index' | 'list') => {
      setDrawer('none');
      if (view === 'product') {
        const hero = document.querySelector<HTMLElement>('[data-hero-media]');
        const rect = hero?.getBoundingClientRect();
        if (rect && rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight) {
          morphSeqRef.current += 1;
          setMorph({
            id: morphSeqRef.current,
            src: activeProduct.image,
            productId: activeProduct.id,
            from: {
              left: rect.left,
              top: rect.top,
              width: rect.width,
              height: rect.height,
            },
            targetSelector: dest === 'list' ? 'card' : 'tile',
            durationMs: 580,
          });
        }
      }
      setView(dest);
    },
    [view, activeProduct.id, activeProduct.image]
  );

  const handleMorphComplete = useCallback((req: MorphRequest) => {
    setMorph((curr) => (curr && curr.id === req.id ? null : curr));
  }, []);

  const handleAddToBag = useCallback(
    async (payload: {
      productId: string;
      tier: OrderTierKey;
      qty: number;
      colorId: string;
      customLogo: boolean;
      logoNote: string;
      heroRect?: DOMRect;
    }) => {
      const p = PRODUCTS.find((x) => x.id === payload.productId);
      const commitItem = () => {
        const { heroRect: _rect, ...cleanItem } = payload;
        const lineId = `${cleanItem.productId}_${cleanItem.colorId}_${cleanItem.customLogo ? 'logo' : 'blank'}`;
        setBag((prev) => {
          const exists = prev.find((i) => i.lineId === lineId);
          if (exists) {
            return prev.map((i) =>
              i.lineId === lineId
                ? { ...i, qty: cleanItem.qty, tier: cleanItem.tier, logoNote: cleanItem.logoNote || i.logoNote }
                : i
            );
          }
          return [...prev, { ...cleanItem, lineId }];
        });
        setQuoteBumpKey((k) => k + 1);
        showToast(`Added ${cleanItem.qty} × ${p?.shortTitle ?? 'item'}`);
      };

      if (payload.heroRect && payload.heroRect.width > 0 && p) {
        flySeqRef.current += 1;
        setFlyQuote({
          id: flySeqRef.current,
          src: p.image,
          from: {
            left: payload.heroRect.left,
            top: payload.heroRect.top,
            width: payload.heroRect.width,
            height: payload.heroRect.height,
          },
          onLand: commitItem,
        });
        await new Promise((r) => window.setTimeout(r, 180));
        return;
      }

      await new Promise((r) => window.setTimeout(r, 120));
      commitItem();
    },
    [showToast]
  );

  const handleFlyQuoteComplete = useCallback((req: FlyToQuoteRequest) => {
    setFlyQuote((curr) => (curr && curr.id === req.id ? null : curr));
  }, []);

  return (
    <div data-app="" className="min-h-dvh bg-[var(--bg)] text-[var(--ink)]">
      {/* Custom + Reticle Cursor (desktop only) */}
      <CustomReticle dragging={dragging} />

      {/* Faithful Studio Loum card-deal intro (always runs on fresh load/refresh) */}
      {showLoader ? <DealLoader onComplete={handleLoaderComplete} /> : null}

      {/* Razor-legible feathered header — zero jagged blend overlap over photos */}
      <header
        ref={headerRef}
        className="kora-header-scrim no-print pointer-events-none fixed inset-x-0 top-0 z-40 grid grid-cols-12 items-start px-4 pb-6 pt-3.5 text-[var(--ink)] sm:px-6"
      >
        <button
          type="button"
          data-brand=""
          onClick={() => handleCloseProductTo('index')}
          onPointerEnter={scrambleOnHover(BRAND.shortMark)}
          className="pointer-events-auto col-span-4 min-h-[28px] text-left text-[14px] font-bold uppercase leading-none tracking-[-0.03em] md:col-span-3"
        >
          <span data-scramble-text="">{BRAND.shortMark}</span>
        </button>

        {view === 'product' ? (
          <button
            type="button"
            onClick={() => handleCloseProductTo(originViewRef.current)}
            onPointerEnter={scrambleOnHover(originViewRef.current === 'list' ? '← Catalog' : '← Gallery')}
            className="pointer-events-auto col-span-8 min-h-[28px] text-right text-[12px] font-bold uppercase leading-none tracking-[0.01em] hover:opacity-70 md:col-span-6 md:col-start-7"
          >
            <span data-scramble-text="">
              {originViewRef.current === 'list' ? '← Catalog' : '← Gallery'}
            </span>
          </button>
        ) : (
          <div data-tagline="" className="col-span-8 text-right md:col-span-6 md:col-start-7">
            <span className="text-[11px] font-bold uppercase leading-none tracking-[0.02em] text-[var(--ink-subtle)] sm:hidden">
              Bulk Kits · India
            </span>
            <div className="hidden text-[11px] font-bold uppercase leading-[1.28] tracking-[0.015em] text-[var(--ink-subtle)] sm:block">
              {BRAND.taglineLines.map((line) => (
                <div key={line} data-tagline-line={line}>
                  {line}
                </div>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* Active View */}
      {view === 'index' ? (
        <InfiniteCanvas
          products={PRODUCTS}
          onOpenProduct={handleOpenProduct}
          onDraggingChange={setDragging}
          ready={!showLoader}
        />
      ) : null}

      {view === 'list' ? (
        <CatalogListView
          products={PRODUCTS}
          onOpenProduct={handleOpenProduct}
          showMarginMode={showMarginMode}
        />
      ) : null}

      {view === 'product' ? (
        <ProductFileView
          product={activeProduct}
          prevProduct={prevProduct}
          nextProduct={nextProduct}
          onOpenProduct={handleOpenProduct}
          onAddToBag={handleAddToBag}
          showMarginMode={showMarginMode}
          isMorphing={Boolean(morph)}
          onLightboxChange={setLightboxOpen}
        />
      ) : null}

      {/* Crystal-clear floating bottom dock with sliding active pill */}
      <FloatingDock
        view={view}
        drawer={drawer}
        products={PRODUCTS}
        bag={bag}
        leads={leads}
        dark={dark}
        showMarginMode={showMarginMode}
        quoteBumpKey={quoteBumpKey}
        onSelectIndex={() => handleCloseProductTo('index')}
        onSelectList={() => handleCloseProductTo('list')}
        onSetDrawer={setDrawer}
        onToggleDark={() => setDark((d) => !d)}
        onToggleMarginMode={() =>
          setShowMarginMode((m) => {
            showToast(!m ? 'Profit hints ON' : 'Profit hints OFF');
            return !m;
          })
        }
        onUpdateQty={(lineId, qty, tier) =>
          setBag((prev) => prev.map((i) => (i.lineId === lineId ? { ...i, qty, tier } : i)))
        }
        onRemoveItem={(lineId) => setBag((prev) => prev.filter((i) => i.lineId !== lineId))}
        onClearBag={() => {
          setBag([]);
          showToast('Quote cleared');
        }}
        onAddLead={(lead) =>
          setLeads((prev) => [{ ...lead, id: `lead_${Date.now()}`, createdAt: new Date().toISOString() }, ...prev])
        }
        onCycleLeadStatus={(leadId) =>
          setLeads((prev) =>
            prev.map((l) => {
              if (l.id !== leadId) return l;
              const nextIdx = (STATUS_ORDER.indexOf(l.status) + 1) % STATUS_ORDER.length;
              return { ...l, status: STATUS_ORDER[nextIdx] };
            })
          )
        }
        onDeleteLead={(leadId) => setLeads((prev) => prev.filter((l) => l.id !== leadId))}
        onToast={showToast}
      />

      {/* Shared-element GPU photo morpher (Gallery <-> Product <-> Next Product) */}
      <MorphLayer request={morph} onComplete={handleMorphComplete} />

      {/* Curved-arc Fly-to-Quote morph (Add to Quote -> Quote badge +1) */}
      <FlyToQuoteLayer request={flyQuote} onComplete={handleFlyQuoteComplete} />

      {/* Minimal status toast */}
      {toast ? (
        <div
          role="status"
          className="no-print pointer-events-none fixed left-1/2 top-16 z-[2500] -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--ink)] px-4 py-1.5 text-[11px] font-bold tracking-[0.01em] text-[var(--bg)]"
        >
          {toast}
        </div>
      ) : null}
    </div>
  );
}
