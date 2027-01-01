import { useState, useMemo, useRef, useLayoutEffect, useEffect, useCallback } from 'react';
import { LayoutGrid, List as ListIcon, Search, X } from 'lucide-react';
import type { ProductCategory, ProductItem } from '../types';
import { formatInr } from '../lib/pricing';
import { scrambleOnHover } from '../lib/motion';

interface CatalogListViewProps {
  products: ProductItem[];
  onOpenProduct: (productId: string, sourceRect?: DOMRect) => void;
  showMarginMode: boolean;
}

const CATS: Array<{ key: 'all' | ProductCategory; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'fitness', label: 'Fitness' },
  { key: 'recovery', label: 'Recovery' },
  { key: 'optical', label: 'Optical' },
  { key: 'packaging', label: 'Packaging' },
];

/**
 * Cohesive Studio Loum-grade Catalog with:
 * - Concentric sliding matte capsule category filter & Grid/List switcher
 * - Instant expanding search (name, category, HS code)
 * - Smooth staggered card & row transitions on every filter change
 * - Matching viewfinder crop marks (`marks-hover`) so it feels 100% part of the Gallery world
 */
export function CatalogListView({ products, onOpenProduct, showMarginMode }: CatalogListViewProps) {
  const [cat, setCat] = useState<'all' | ProductCategory>('all');
  const [layout, setLayout] = useState<'grid' | 'rows'>('grid');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');

  const catTrackRef = useRef<HTMLDivElement | null>(null);
  const catBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [catPill, setCatPill] = useState({ left: 0, width: 0, ready: false });

  const layoutTrackRef = useRef<HTMLDivElement | null>(null);
  const layoutBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [layoutPill, setLayoutPill] = useState({ left: 0, width: 0, ready: false });

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const measureCat = useCallback(() => {
    const btn = catBtnRefs.current[cat];
    if (!btn) return;
    setCatPill({ left: btn.offsetLeft, width: btn.offsetWidth, ready: true });
  }, [cat]);

  const measureLayout = useCallback(() => {
    const btn = layoutBtnRefs.current[layout];
    if (!btn) return;
    setLayoutPill({ left: btn.offsetLeft, width: btn.offsetWidth, ready: true });
  }, [layout]);

  useLayoutEffect(() => {
    measureCat();
  }, [measureCat]);

  useLayoutEffect(() => {
    measureLayout();
  }, [measureLayout, searchOpen]);

  useEffect(() => {
    const ro = new ResizeObserver(() => {
      measureCat();
      measureLayout();
    });
    if (catTrackRef.current) ro.observe(catTrackRef.current);
    if (layoutTrackRef.current) ro.observe(layoutTrackRef.current);
    return () => ro.disconnect();
  }, [measureCat, measureLayout]);

  useEffect(() => {
    if (searchOpen) {
      const t = window.setTimeout(() => searchInputRef.current?.focus(), 60);
      return () => window.clearTimeout(t);
    }
  }, [searchOpen]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (cat !== 'all' && p.category !== cat) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.shortTitle.toLowerCase().includes(q) ||
        p.categoryLabel.toLowerCase().includes(q) ||
        p.hsCode.toLowerCase().includes(q)
      );
    });
  }, [products, cat, query]);

  const animKey = `${cat}_${layout}_${query}`;

  return (
    <main className="view-enter mx-auto min-h-dvh max-w-[1440px] bg-[var(--bg)] px-4 pb-36 pt-18 sm:px-6 sm:pt-24">
      {/* Header Row — single-line self-fitting toolbar on every viewport (320px..1440px) */}
      <div className="mb-4 flex flex-col gap-3.5 sm:mb-7 sm:flex-row sm:items-end sm:justify-between sm:gap-5">
        <div className="flex items-baseline gap-3">
          <h1 className="loum-tight text-[clamp(2.25rem,5vw,4.4rem)] text-[var(--ink)]">
            Catalog
          </h1>
          <span className="text-[12px] tabular-nums text-[var(--ink-muted)]">
            {list.length} {list.length === 1 ? 'item' : 'items'}
          </span>
        </div>

        {/* Search + Grid/List Sliding Pill — NEVER wraps onto an orphan line */}
        <div className="flex w-full min-w-0 flex-nowrap items-center justify-between gap-2 sm:w-auto sm:justify-end sm:gap-2.5">
          <form
            role="search"
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              searchInputRef.current?.blur();
            }}
            className={`flex h-10 items-center overflow-hidden rounded-full bg-[var(--neutral-100)] transition-[width,flex-grow,padding] duration-300 ease-out ${
              searchOpen
                ? 'min-w-0 flex-1 px-3 sm:w-[240px] sm:flex-none sm:px-3.5'
                : 'w-10 shrink-0 justify-center'
            }`}
          >
            <button
              type="button"
              aria-label={searchOpen ? 'Close search' : 'Search products'}
              onClick={() => {
                if (searchOpen) {
                  setQuery('');
                  setSearchOpen(false);
                } else {
                  setSearchOpen(true);
                }
              }}
              className="flex h-6 w-6 shrink-0 items-center justify-center text-[var(--ink)]"
            >
              {searchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
            </button>
            {searchOpen ? (
              <input
                ref={searchInputRef}
                type="search"
                name="catalog-filter"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                data-form-type="other"
                data-1p-ignore="true"
                data-lpignore="true"
                aria-label="Search products or HS code"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setQuery('');
                    setSearchOpen(false);
                  }
                }}
                placeholder="Search item or HS code"
                className="ml-1.5 min-w-0 flex-1 bg-transparent text-[13.5px] font-medium text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-none [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
              />
            ) : null}
          </form>

          <div ref={layoutTrackRef} className="kora-seg-track shrink-0">
            <span
              aria-hidden="true"
              className="kora-seg-indicator"
              style={{
                transform: `translate3d(${layoutPill.left}px, 0, 0)`,
                width: `${layoutPill.width}px`,
                opacity: layoutPill.ready ? 1 : 0,
              }}
            />
            <button
              ref={(el) => {
                layoutBtnRefs.current.grid = el;
              }}
              type="button"
              aria-label="Grid view"
              onClick={() => setLayout('grid')}
              className={`relative z-10 inline-flex h-[34px] items-center justify-center gap-1.5 rounded-full text-[12px] font-bold transition-colors ${
                searchOpen ? 'w-[34px] sm:w-auto sm:px-3' : 'px-3'
              } ${layout === 'grid' ? 'text-[var(--bg)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'}`}
            >
              <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
              <span className={searchOpen ? 'hidden sm:inline' : ''}>Grid</span>
            </button>
            <button
              ref={(el) => {
                layoutBtnRefs.current.rows = el;
              }}
              type="button"
              aria-label="List view"
              onClick={() => setLayout('rows')}
              className={`relative z-10 inline-flex h-[34px] items-center justify-center gap-1.5 rounded-full text-[12px] font-bold transition-colors ${
                searchOpen ? 'w-[34px] sm:w-auto sm:px-3' : 'px-3'
              } ${layout === 'rows' ? 'text-[var(--bg)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'}`}
            >
              <ListIcon className="h-3.5 w-3.5 shrink-0" />
              <span className={searchOpen ? 'hidden sm:inline' : ''}>List</span>
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Sliding Category Pill Bar — flush width on mobile */}
      <div className="mb-6 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] sm:mb-10 [&::-webkit-scrollbar]:hidden">
        <div
          ref={catTrackRef}
          className="kora-seg-track w-max min-w-full justify-between sm:w-auto sm:min-w-0 sm:justify-start"
          role="tablist"
          aria-label="Filter by category"
        >
          <span
            aria-hidden="true"
            className="kora-seg-indicator"
            style={{
              transform: `translate3d(${catPill.left}px, 0, 0)`,
              width: `${catPill.width}px`,
              opacity: catPill.ready ? 1 : 0,
            }}
          />
          {CATS.map((c) => {
            const active = cat === c.key;
            return (
              <button
                key={c.key}
                ref={(el) => {
                  catBtnRefs.current[c.key] = el;
                }}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCat(c.key)}
                className={`relative z-10 min-h-[36px] whitespace-nowrap rounded-full px-4 text-[12px] font-bold transition-colors ${
                  active ? 'text-[var(--bg)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Empty Search State */}
      {list.length === 0 ? (
        <div className="py-20 text-center">
          <p className="text-[16px] font-bold text-[var(--ink)]">No matching items</p>
          <p className="loum-copy mt-1 text-[13px] text-[var(--ink-muted)]">
            Try clearing your search or switching back to All categories.
          </p>
          <button
            type="button"
            onClick={() => {
              setCat('all');
              setQuery('');
            }}
            className="mt-5 h-10 rounded-full bg-[var(--ink)] px-5 text-[12px] font-bold text-[var(--bg)]"
          >
            Reset Filters
          </button>
        </div>
      ) : layout === 'grid' ? (
        <div
          key={animKey}
          className="grid grid-cols-2 gap-x-4 gap-y-11 sm:gap-x-7 sm:gap-y-14 lg:grid-cols-4"
        >
          {list.map((p, idx) => {
            const rate50 = p.tiers.find((t) => t.tier === '50')?.unitPriceInr ?? 0;
            const cost = p.sourcing.phase1UnitCostInr + p.sourcing.phase1BrandingCostInr;
            return (
              <button
                key={p.id}
                type="button"
                data-cursor-label="View piece"
                style={{ animationDelay: `${Math.min(idx, 8) * 35}ms` }}
                onClick={(e) => {
                  const media = e.currentTarget.querySelector<HTMLElement>('[data-card-media]');
                  onOpenProduct(p.id, media?.getBoundingClientRect());
                }}
                className="card-reveal marks-hover group block w-full text-left"
              >
                <div className="relative">
                  <div
                    data-card-media=""
                    data-product-id={p.id}
                    className="relative aspect-[4/5] w-full overflow-hidden bg-[var(--media-bg)]"
                  >
                    <img
                      src={p.image}
                      alt={p.title}
                      loading="eager"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.035]"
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
                </div>

                <div className="mt-3 flex items-baseline justify-between gap-2">
                  <span className="truncate text-[14px] font-bold tracking-[-0.015em] text-[var(--ink)] sm:text-[15px]">
                    {p.shortTitle}
                  </span>
                  <span className="shrink-0 text-[14px] font-bold tabular-nums text-[var(--ink)]">
                    {formatInr(rate50)}
                  </span>
                </div>
                <div className="mt-0.5 flex items-baseline justify-between gap-2 text-[12px] text-[var(--ink-muted)]">
                  <span>{p.categoryLabel} · {p.isLowFriction ? 'No BIS' : 'Phase 2'}</span>
                  {showMarginMode ? (
                    <span className="shrink-0 tabular-nums">+{formatInr(rate50 - cost)}</span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div key={animKey} className="divide-y divide-[var(--rule)] border-y border-[var(--rule)]">
          {list.map((p, idx) => {
            const rate50 = p.tiers.find((t) => t.tier === '50')?.unitPriceInr ?? 0;
            const cost = p.sourcing.phase1UnitCostInr + p.sourcing.phase1BrandingCostInr;
            return (
              <button
                key={p.id}
                type="button"
                data-cursor-label="View piece"
                style={{ animationDelay: `${Math.min(idx, 8) * 30}ms` }}
                onClick={(e) => {
                  const media = e.currentTarget.querySelector<HTMLElement>('[data-card-media]');
                  onOpenProduct(p.id, media?.getBoundingClientRect());
                }}
                onPointerEnter={scrambleOnHover(p.title)}
                className="card-reveal flex w-full items-center justify-between gap-4 py-4 text-left transition-colors hover:bg-[var(--neutral-100)] sm:px-2"
              >
                <div className="flex min-w-0 items-center gap-3.5 sm:gap-5">
                  <div
                    data-card-media=""
                    data-product-id={p.id}
                    className="aspect-[4/5] w-14 shrink-0 overflow-hidden bg-[var(--media-bg)] sm:w-16"
                  >
                    <img
                      src={p.image}
                      alt={p.title}
                      loading="eager"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <div
                      data-scramble-text=""
                      className="loum-tight truncate text-[clamp(1.05rem,2.2vw,1.65rem)] text-[var(--ink)]"
                    >
                      {p.title}
                    </div>
                    <div className="mt-1 text-[12px] text-[var(--ink-muted)]">
                      {p.categoryLabel} · {p.dispatchLabel}
                    </div>
                  </div>
                </div>

                <div className="shrink-0 text-right tabular-nums">
                  <div className="text-[15px] font-bold text-[var(--ink)] sm:text-[17px]">
                    {formatInr(rate50)}
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)]">
                    {showMarginMode ? `+${formatInr(rate50 - cost)} profit` : '50+ rate'}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </main>
  );
}
