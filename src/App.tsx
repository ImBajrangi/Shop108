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

type MoreScreen = 'menu' | 'how' | 'calc' | 'buyers' | 'settings';

interface NavSnapshot {
  __kora: true;
  view: AppView;
  productId: string;
  drawer: DrawerMode;
  moreScreen: MoreScreen;
  lightbox: boolean;
}

function makeSnapKey(s: Omit<NavSnapshot, '__kora'>): string {
  return `${s.view}|${s.productId}|${s.drawer}|${s.moreScreen}|${s.lightbox ? 1 : 0}`;
}

export default function App() {
  const [view, setView] = useState<AppView>('index');
  const [activeProductId, setActiveProductId] = useState(PRODUCTS[0].id);
  const [drawer, setDrawer] = useState<DrawerMode>('none');
  const [moreScreen, setMoreScreen] = useState<MoreScreen>('menu');
  const [dragging, setDragging] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [forceCloseLightboxSeq, setForceCloseLightboxSeq] = useState(0);
  const [morph, setMorph] = useState<MorphRequest | null>(null);
  const morphSeqRef = useRef(0);
  const [flyQuote, setFlyQuote] = useState<FlyToQuoteRequest | null>(null);
  const flySeqRef = useRef(0);
  const [quoteBumpKey, setQuoteBumpKey] = useState(0);
  const originViewRef = useRef<'index' | 'list'>('index');

  // Track latest navigation state cleanly for History API popstate (OS Back / edge swipe)
  const navStateRef = useRef<Omit<NavSnapshot, '__kora'>>({
    view: 'index',
    productId: PRODUCTS[0].id,
    drawer: 'none',
    moreScreen: 'menu',
    lightbox: false,
  });
  const isPoppingRef = useRef(false);

  navStateRef.current = {
    view,
    productId: activeProductId,
    drawer,
    moreScreen,
    lightbox: lightboxOpen,
  };

  const pushSnap = useCallback((next: Omit<NavSnapshot, '__kora'>) => {
    if (typeof window === 'undefined') return;
    const curr = window.history.state as NavSnapshot | null;
    if (curr?.__kora && makeSnapKey(curr) === makeSnapKey(next)) return;
    const payload: NavSnapshot = { __kora: true, ...next };
    window.history.pushState(payload, '');
  }, []);

  // Initialize root history entry once & handle Android/iOS/Browser Back button step-by-step
  useEffect(() => {
    const initial: NavSnapshot = {
      __kora: true,
      view: 'index',
      productId: PRODUCTS[0].id,
      drawer: 'none',
      moreScreen: 'menu',
      lightbox: false,
    };
    const existing = window.history.state as NavSnapshot | null;
    if (!existing?.__kora) {
      window.history.replaceState(initial, '');
    } else {
      // Restore clean snapshot if user reloaded mid-session
      setView(existing.view);
      setActiveProductId(existing.productId || PRODUCTS[0].id);
      setDrawer(existing.drawer || 'none');
      setMoreScreen(existing.moreScreen || 'menu');
    }

    const onPopState = (e: PopStateEvent) => {
      const target = e.state as NavSnapshot | null;
      if (!target?.__kora) return;

      isPoppingRef.current = true;
      const prev = navStateRef.current;

      // 1. Stepping back out of an open Zoom Lightbox keeps user on the product page
      if (prev.lightbox && !target.lightbox) {
        setForceCloseLightboxSeq((n) => n + 1);
        setLightboxOpen(false);
      }

      // 2. Sync drawer & More sub-screen smoothly
      setDrawer(target.drawer);
      setMoreScreen(target.moreScreen);

      // 3. Smooth photo morph when OS Back returns from Product -> Gallery/Catalog
      if (prev.view === 'product' && (target.view === 'index' || target.view === 'list')) {
        const hero = document.querySelector<HTMLElement>('[data-hero-media]');
        const rect = hero?.getBoundingClientRect();
        const prevProd = PRODUCTS.find((p) => p.id === prev.productId) ?? PRODUCTS[0];
        if (rect && rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight) {
          morphSeqRef.current += 1;
          setMorph({
            id: morphSeqRef.current,
            src: prevProd.image,
            productId: prevProd.id,
            from: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
            targetSelector: target.view === 'list' ? 'card' : 'tile',
            durationMs: 520,
          });
        }
      }

      setActiveProductId(target.productId || PRODUCTS[0].id);
      setView(target.view);

      window.setTimeout(() => {
        isPoppingRef.current = false;
      }, 0);
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Always play the card-deal intro on fresh load/refresh unless reduced motion is set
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

  useEffect(() => {
    if (view !== 'list' && view !== 'product') return;
    scrollToImmediate(0);
    return enableSmoothScroll();
  }, [view]);

  useEffect(() => {
    const shouldPause = drawer !== 'none' || lightboxOpen;
    if (!shouldPause) return;
    pauseSmoothScroll(true);
    return () => pauseSmoothScroll(false);
  }, [drawer, lightboxOpen]);

  useEffect(() => {
    const h = headerRef.current;
    if (!h) return;
    const ro = new ResizeObserver(() => {
      document.documentElement.style.setProperty('--header-h', `${h.offsetHeight}px`);
    });
    ro.observe(h);
    return () => ro.disconnect();
  }, []);

  // Automatically hide closed bottom dock whenever mobile soft keyboard is open
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const root = document.documentElement;
    const vv = window.visualViewport;
    let baselineH = window.innerHeight;

    const isTextField = (el: Element | null) => {
      if (!el) return false;
      const tag = el.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (tag === 'INPUT') {
        const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
        return !['range', 'checkbox', 'radio', 'button', 'submit', 'file'].includes(type);
      }
      return (el as HTMLElement).isContentEditable;
    };

    const sync = () => {
      const focused = isTextField(document.activeElement);
      const currH = vv ? vv.height : window.innerHeight;
      if (!focused && currH > baselineH) baselineH = currH;
      const shrunk = currH < Math.max(baselineH, window.innerHeight) * 0.8;
      root.classList.toggle('keyboard-open', focused || shrunk);
    };

    const onResize = () => {
      if (!isTextField(document.activeElement)) {
        baselineH = window.innerHeight;
      }
      sync();
    };

    window.addEventListener('focusin', sync);
    window.addEventListener('focusout', sync);
    vv?.addEventListener('resize', onResize);
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      root.classList.remove('keyboard-open');
      window.removeEventListener('focusin', sync);
      window.removeEventListener('focusout', sync);
      vv?.removeEventListener('resize', onResize);
      window.removeEventListener('resize', onResize);
    };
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
      const curr = navStateRef.current;
      if (curr.view === 'index' || curr.view === 'list') {
        originViewRef.current = curr.view;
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
      setMoreScreen('menu');
      setView('product');
      pushSnap({
        view: 'product',
        productId: id,
        drawer: 'none',
        moreScreen: 'menu',
        lightbox: false,
      });
    },
    [pushSnap]
  );

  const handleCloseProductTo = useCallback(
    (dest: 'index' | 'list') => {
      const curr = navStateRef.current;
      setDrawer('none');
      setMoreScreen('menu');
      if (curr.view === 'product') {
        const hero = document.querySelector<HTMLElement>('[data-hero-media]');
        const rect = hero?.getBoundingClientRect();
        const prod = PRODUCTS.find((p) => p.id === curr.productId) ?? PRODUCTS[0];
        if (rect && rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight) {
          morphSeqRef.current += 1;
          setMorph({
            id: morphSeqRef.current,
            src: prod.image,
            productId: prod.id,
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
      pushSnap({
        view: dest,
        productId: curr.productId,
        drawer: 'none',
        moreScreen: 'menu',
        lightbox: false,
      });
    },
    [pushSnap]
  );

  const handleSetDrawer = useCallback(
    (nextDrawer: DrawerMode) => {
      const curr = navStateRef.current;
      if (nextDrawer === curr.drawer) return;

      if (nextDrawer === 'none') {
        // Pop 1 step (or 2 steps when closing straight from a More sub-screen) so OS Back stays 1:1 synced
        const st = window.history.state as NavSnapshot | null;
        if (st?.__kora && st.drawer !== 'none' && !isPoppingRef.current) {
          setDrawer('none');
          setMoreScreen('menu');
          const steps = st.drawer === 'about' && st.moreScreen !== 'menu' ? -2 : -1;
          window.history.go(steps);
          return;
        }
        setDrawer('none');
        setMoreScreen('menu');
        return;
      }

      const nextMore: MoreScreen = nextDrawer === 'about' ? 'menu' : curr.moreScreen;
      setDrawer(nextDrawer);
      setMoreScreen(nextMore);
      pushSnap({
        view: curr.view,
        productId: curr.productId,
        drawer: nextDrawer,
        moreScreen: nextMore,
        lightbox: curr.lightbox,
      });
    },
    [pushSnap]
  );

  const handleSetMoreScreen = useCallback(
    (screen: MoreScreen) => {
      const curr = navStateRef.current;
      if (screen === curr.moreScreen) return;
      if (screen === 'menu') {
        const st = window.history.state as NavSnapshot | null;
        if (st?.__kora && st.drawer === 'about' && st.moreScreen !== 'menu' && !isPoppingRef.current) {
          setMoreScreen('menu');
          window.history.back();
          return;
        }
        setMoreScreen('menu');
        return;
      }
      setMoreScreen(screen);
      pushSnap({
        view: curr.view,
        productId: curr.productId,
        drawer: 'about',
        moreScreen: screen,
        lightbox: curr.lightbox,
      });
    },
    [pushSnap]
  );

  const handleLightboxChange = useCallback(
    (open: boolean) => {
      const curr = navStateRef.current;
      if (open === curr.lightbox) return;
      setLightboxOpen(open);
      if (isPoppingRef.current) return;

      if (open) {
        pushSnap({
          view: curr.view,
          productId: curr.productId,
          drawer: curr.drawer,
          moreScreen: curr.moreScreen,
          lightbox: true,
        });
      } else {
        const st = window.history.state as NavSnapshot | null;
        if (st?.__kora && st.lightbox) {
          window.history.back();
        }
      }
    },
    [pushSnap]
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

      {/* Faithful Studio Loum card-deal intro */}
      {showLoader ? <DealLoader onComplete={handleLoaderComplete} /> : null}

      {/* Razor-legible feathered header */}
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
          onLightboxChange={handleLightboxChange}
          forceCloseLightboxSeq={forceCloseLightboxSeq}
        />
      ) : null}

      {/* Crystal-clear iconic floating bottom dock */}
      <FloatingDock
        view={view}
        drawer={drawer}
        moreScreen={moreScreen}
        products={PRODUCTS}
        bag={bag}
        leads={leads}
        dark={dark}
        showMarginMode={showMarginMode}
        quoteBumpKey={quoteBumpKey}
        onSelectIndex={() => handleCloseProductTo('index')}
        onSelectList={() => handleCloseProductTo('list')}
        onSetDrawer={handleSetDrawer}
        onSetMoreScreen={handleSetMoreScreen}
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
