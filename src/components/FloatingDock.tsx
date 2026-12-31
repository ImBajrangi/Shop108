import { useState, useRef, useEffect, useMemo, useLayoutEffect, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  FileDown,
  MessageCircle,
  Trash2,
  Check,
  Grid2x2,
  LayoutGrid,
  ShoppingBag,
  Menu,
  X,
} from 'lucide-react';
import { BRAND } from '../config/brand';
import { OUTREACH_SCRIPTS } from '../data/outreach';
import type { AppView, BuyerLead, DrawerMode, LeadStatus, ProductItem, QuoteBagItem } from '../types';
import {
  buildWhatsappQuoteText,
  calculateLandedComparison,
  calculateLine,
  formatInr,
  getTierForQty,
  summarizeBag,
} from '../lib/pricing';

interface FloatingDockProps {
  view: AppView;
  drawer: DrawerMode;
  moreScreen: 'menu' | 'how' | 'calc' | 'buyers' | 'settings';
  products: ProductItem[];
  bag: QuoteBagItem[];
  leads: BuyerLead[];
  dark: boolean;
  showMarginMode: boolean;
  quoteBumpKey: number;
  onSelectIndex: () => void;
  onSelectList: () => void;
  onSetDrawer: (d: DrawerMode) => void;
  onSetMoreScreen: (s: 'menu' | 'how' | 'calc' | 'buyers' | 'settings') => void;
  onToggleDark: () => void;
  onToggleMarginMode: () => void;
  onUpdateQty: (lineId: string, qty: number, tier: QuoteBagItem['tier']) => void;
  onRemoveItem: (lineId: string) => void;
  onClearBag: () => void;
  onAddLead: (lead: Omit<BuyerLead, 'id' | 'createdAt'>) => void;
  onCycleLeadStatus: (leadId: string) => void;
  onDeleteLead: (leadId: string) => void;
  onToast: (msg: string) => void;
}

type MoreScreen = 'menu' | 'how' | 'calc' | 'buyers' | 'settings';

function getIstClock(): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: BRAND.timezone,
    }).format(new Date());
  } catch {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
}

export function FloatingDock({
  view,
  drawer,
  moreScreen,
  products,
  bag,
  leads,
  dark,
  showMarginMode,
  quoteBumpKey,
  onSelectIndex,
  onSelectList,
  onSetDrawer,
  onSetMoreScreen,
  onToggleDark,
  onToggleMarginMode,
  onUpdateQty,
  onRemoveItem,
  onClearBag,
  onAddLead,
  onCycleLeadStatus,
  onDeleteLead,
  onToast,
}: FloatingDockProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [clock, setClock] = useState(getIstClock);
  const [navDir, setNavDir] = useState<'forward' | 'back'>('forward');
  const prevScreenRef = useRef<MoreScreen>(moreScreen);
  const [showAdvancedCalc, setShowAdvancedCalc] = useState(false);

  // Direction follows menu <-> sub-screen transitions cleanly for BOTH clicks & OS Back!
  useEffect(() => {
    if (moreScreen !== prevScreenRef.current) {
      setNavDir(moreScreen === 'menu' ? 'back' : 'forward');
      prevScreenRef.current = moreScreen;
    }
  }, [moreScreen]);

  // Keep drawer mounted slightly after close so accordion collapses smoothly instead of popping!
  const [renderedDrawer, setRenderedDrawer] = useState<DrawerMode>('none');
  const isOpen = drawer !== 'none';

  useEffect(() => {
    if (drawer !== 'none') {
      setRenderedDrawer(drawer);
      return;
    }
    const t = window.setTimeout(() => setRenderedDrawer('none'), 290);
    return () => window.clearTimeout(t);
  }, [drawer]);

  const [calcId, setCalcId] = useState(products[0].id);
  const [calcQty, setCalcQty] = useState(150);
  const [usdInr, setUsdInr] = useState<number>(BRAND.defaultUsdInr);
  const [sellRate, setSellRate] = useState(349);

  const [clientName, setClientName] = useState('');
  const [clientCompany, setClientCompany] = useState('');
  const [clientCity, setClientCity] = useState('');
  const [clientPhone, setClientPhone] = useState('');

  const [leadName, setLeadName] = useState('');
  const [leadSeg, setLeadSeg] = useState<BuyerLead['segment']>('Gym / Pilates');
  const [leadPhone, setLeadPhone] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const activeKey =
    drawer === 'quote'
      ? 'quote'
      : drawer === 'about'
        ? 'about'
        : view === 'list'
          ? 'list'
          : 'index';

  const measureIndicator = useCallback(() => {
    const btn = btnRefs.current[activeKey];
    if (!btn) return;
    setIndicator({ left: btn.offsetLeft, width: btn.offsetWidth, ready: true });
  }, [activeKey]);

  useLayoutEffect(() => {
    measureIndicator();
  }, [measureIndicator, bag.length, drawer, view, quoteBumpKey]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const ro = new ResizeObserver(measureIndicator);
    ro.observe(track);
    return () => ro.disconnect();
  }, [measureIndicator]);

  useEffect(() => {
    const id = window.setInterval(() => setClock(getIstClock()), 15000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onSetDrawer('none');
    };
    const onDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onSetDrawer('none');
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [isOpen, onSetDrawer]);

  const totals = useMemo(() => summarizeBag(bag, products), [bag, products]);
  const calcProduct = useMemo(
    () => products.find((p) => p.id === calcId) ?? products[0],
    [products, calcId]
  );
  const comp = useMemo(
    () => calculateLandedComparison(calcProduct, calcQty, usdInr),
    [calcProduct, calcQty, usdInr]
  );

  const openMoreSub = (screen: MoreScreen) => {
    setNavDir(screen === 'menu' ? 'back' : 'forward');
    onSetMoreScreen(screen);
  };

  const copyText = async (txt: string, msg: string, id?: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      onToast(msg);
      if (id) {
        setCopiedId(id);
        window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
      }
    } catch {
      onToast('Clipboard unavailable');
    }
  };

  const handleLeadAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadName.trim()) return;
    if (leadPhone && !/^[6-9]\d{9}$/.test(leadPhone)) {
      onToast('Enter 10-digit Indian mobile');
      return;
    }
    onAddLead({
      name: leadName.trim(),
      segment: leadSeg,
      city: 'India',
      phone: leadPhone,
      estQty: 100,
      status: 'New' as LeadStatus,
    });
    setLeadName('');
    setLeadPhone('');
    onToast('Buyer lead saved');
  };

  const moreMenuItems: Array<{ key: MoreScreen; title: string; desc: string }> = [
    { key: 'how', title: 'How It Works', desc: 'Simple 3-step guide: sample, 50% advance, ship' },
    { key: 'calc', title: 'Profit Calculator', desc: 'Compare India vs China cost and your profit' },
    { key: 'buyers', title: 'Find Bulk Buyers', desc: 'Ready WhatsApp scripts and lead tracker' },
    { key: 'settings', title: 'Display Settings', desc: 'Profit hints toggle and Light / Dark mode' },
  ];

  const moreHeaderTitle: Record<MoreScreen, string> = {
    menu: 'More',
    how: 'How It Works',
    calc: 'Profit Calculator',
    buyers: 'Find Bulk Buyers',
    settings: 'Display Settings',
  };

  const activePanel = drawer !== 'none' ? drawer : renderedDrawer;

  return (
    <nav
      ref={menuRef}
      data-menu=""
      data-nav=""
      aria-label="Main navigation"
      className={`loum-menu no-print pointer-events-none fixed inset-x-0 z-[1500] flex justify-center px-3 ${
        isOpen ? 'is-open' : ''
      }`}
    >
      <div
        className={`loum-menu-shell pointer-events-auto ${
          isOpen
            ? 'w-[min(32rem,calc(100vw-1.5rem))]'
            : 'w-[min(23rem,calc(100vw-1.5rem))] sm:w-auto'
        }`}
      >
        {/* Smooth CSS Grid accordion wrapper — zero instant jump on open or close! */}
        <div className={`drawer-accordion ${isOpen ? 'is-open' : ''}`}>
          <div>
            {activePanel === 'about' ? (
              <div
                data-lenis-prevent=""
                className="scroll-touch max-h-[70dvh] overflow-y-auto px-4 pb-3 pt-4 sm:px-5"
              >
                <div className="flex items-center justify-between border-b border-[var(--rule)] pb-3">
                  {moreScreen !== 'menu' ? (
                    <button
                      type="button"
                      onClick={() => openMoreSub('menu')}
                      className="inline-flex min-h-[34px] items-center gap-1 text-[14px] font-bold text-[var(--ink)] transition-opacity hover:opacity-70"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      <span>{moreHeaderTitle[moreScreen]}</span>
                    </button>
                  ) : (
                    <span className="text-[14px] font-bold text-[var(--ink)]">{BRAND.name}</span>
                  )}
                  <button
                    type="button"
                    aria-label="Close menu"
                    onClick={() => onSetDrawer('none')}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--neutral-100)] hover:text-[var(--ink)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div
                  key={moreScreen}
                  className={navDir === 'forward' ? 'screen-forward' : 'screen-back'}
                >
                  {moreScreen === 'menu' ? (
                    <div className="divide-y divide-[var(--rule)] py-1">
                      {moreMenuItems.map((item) => (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => openMoreSub(item.key)}
                          className="flex w-full items-center justify-between gap-3 py-3.5 text-left transition-colors hover:bg-[var(--neutral-100)] sm:px-1.5"
                        >
                          <div className="min-w-0">
                            <div className="text-[15px] font-bold tracking-[-0.015em] text-[var(--ink)]">
                              {item.title}
                            </div>
                            <p className="loum-copy mt-0.5 text-[13px] text-[var(--ink-muted)]">
                              {item.desc}
                            </p>
                          </div>
                          <ChevronRight className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {moreScreen === 'how' ? (
                    <div className="space-y-4 py-4">
                      <p className="loum-copy text-[14px] text-[var(--ink)]">
                        Start safely without locking money in a container. Validate demand locally first, then scale imports later.
                      </p>

                      <ol className="divide-y divide-[var(--rule)] border-y border-[var(--rule)] text-[14px]">
                        {[
                          ['1', 'Order 1–3 samples', 'Test fabric, grip & finish first (approx ₹2,000–₹5,000).'],
                          ['2', 'Pitch bulk buyers', 'Show samples to gyms, physio clinics & HR teams. Take 50% advance.'],
                          ['3', 'Print logo & dispatch', 'Source domestically in 5–7 days with GST invoice and ship pan-India.'],
                          ['4', 'Import at 500+ units', 'Move to China sea freight only once repeat bulk orders are proven.'],
                        ].map(([n, title, desc]) => (
                          <li key={n} className="flex gap-3 py-3">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--neutral-100)] text-[11px] font-bold text-[var(--ink)]">
                              {n}
                            </span>
                            <div>
                              <div className="font-bold text-[var(--ink)]">{title}</div>
                              <p className="loum-copy mt-0.5 text-[13px] text-[var(--ink-muted)]">
                                {desc}
                              </p>
                            </div>
                          </li>
                        ))}
                      </ol>

                      <div className="flex justify-between text-[11px] text-[var(--ink-muted)]">
                        <span>GST 18% invoicing ready</span>
                        <span>{BRAND.dataUpdatedLabel}</span>
                      </div>
                    </div>
                  ) : null}

                  {moreScreen === 'calc' ? (
                    <div className="space-y-4 py-4 text-[13px]">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="block">
                          <span className="text-[12px] text-[var(--ink-muted)]">Product</span>
                          <select
                            value={calcId}
                            onChange={(e) => {
                              setCalcId(e.target.value);
                              const next = products.find((p) => p.id === e.target.value);
                              if (next)
                                setSellRate(next.tiers.find((t) => t.tier === '50')?.unitPriceInr ?? 349);
                            }}
                            className="mt-1 h-10 w-full border-b border-[var(--rule-strong)] bg-[var(--surface)] text-[14px] text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
                          >
                            {products.map((p) => (
                              <option key={p.id} value={p.id} className="bg-[var(--surface)] text-[var(--ink)]">
                                {p.title}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block">
                          <span className="text-[12px] text-[var(--ink-muted)]">Your Selling Price (₹ / unit)</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={String(sellRate)}
                            onChange={(e) => setSellRate(Number(e.target.value.replace(/\D/g, '') || '0'))}
                            className="mt-1 h-10 w-full border-b border-[var(--rule-strong)] bg-transparent text-[15px] font-bold tabular-nums text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
                          />
                        </label>
                      </div>

                      <label className="block">
                        <div className="flex justify-between text-[12px]">
                          <span className="text-[12px] text-[var(--ink-muted)]">Order Quantity</span>
                          <span className="font-bold tabular-nums text-[var(--ink)]">{calcQty} units</span>
                        </div>
                        <input
                          type="range"
                          min={50}
                          max={1500}
                          step={50}
                          value={calcQty}
                          onChange={(e) => setCalcQty(Number(e.target.value))}
                          className="mt-2 h-8 w-full accent-[var(--ink)]"
                        />
                      </label>

                      <div className="grid grid-cols-2 gap-4 border-t border-[var(--rule)] pt-4">
                        <div className={comp.winner === 'phase1' ? 'text-[var(--ink)]' : 'text-[var(--ink-muted)]'}>
                          <div className="text-[11px] uppercase tracking-[0.02em]">
                            India Supplier {comp.winner === 'phase1' ? '· Best' : ''}
                          </div>
                          <div className="mt-1 text-[22px] font-bold tabular-nums text-[var(--ink)]">
                            {formatInr(comp.phase1PerUnit)}/u
                          </div>
                          <div className="loum-copy mt-0.5 text-[12px]">
                            Profit: {formatInr((sellRate - comp.phase1PerUnit) * calcQty)}
                          </div>
                        </div>
                        <div className={comp.winner === 'china' ? 'text-[var(--ink)]' : 'text-[var(--ink-muted)]'}>
                          <div className="text-[11px] uppercase tracking-[0.02em]">
                            China Import {comp.winner === 'china' ? '· Best' : ''}
                          </div>
                          <div className="mt-1 text-[22px] font-bold tabular-nums text-[var(--ink)]">
                            {formatInr(comp.chinaLandedPerUnit)}/u
                          </div>
                          <div className="loum-copy mt-0.5 text-[12px]">
                            Profit: {formatInr((sellRate - comp.chinaLandedPerUnit) * calcQty)}
                          </div>
                        </div>
                      </div>

                      <p className="loum-copy text-[12px] text-[var(--ink-muted)]">
                        Fixed port &amp; customs fees (~₹18,500) make tiny China orders expensive — India suppliers win until volume reaches ~350–500+ units.
                      </p>

                      <button
                        type="button"
                        onClick={() => setShowAdvancedCalc((v) => !v)}
                        className="text-[12px] text-[var(--ink-muted)] underline underline-offset-4 transition-colors hover:text-[var(--ink)]"
                      >
                        {showAdvancedCalc ? 'Hide USD/INR setting' : 'Adjust USD/INR rate'}
                      </button>

                      <div className={`drawer-accordion ${showAdvancedCalc ? 'is-open' : ''}`}>
                        <div>
                          <label className="block border-t border-[var(--rule)] pt-3">
                            <div className="flex justify-between text-[12px]">
                              <span className="text-[var(--ink-muted)]">Dollar Exchange Rate</span>
                              <span className="tabular-nums text-[var(--ink)]">₹{usdInr.toFixed(2)}</span>
                            </div>
                            <input
                              type="range"
                              min={84}
                              max={102}
                              step={0.5}
                              value={usdInr}
                              onChange={(e) => setUsdInr(Number(e.target.value))}
                              className="mt-2 h-8 w-full accent-[var(--ink)]"
                            />
                          </label>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {moreScreen === 'buyers' ? (
                    <div className="space-y-4 py-4">
                      <div className="divide-y divide-[var(--rule)]">
                        {OUTREACH_SCRIPTS.map((s) => (
                          <div key={s.id} className="py-3 first:pt-0">
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <div className="text-[14px] font-bold text-[var(--ink)]">{s.audience}</div>
                                <div className="loum-copy text-[12px] text-[var(--ink-muted)]">
                                  {s.whereToFind}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => copyText(s.message, `${s.audience} script copied`, s.id)}
                                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--rule-strong)] px-3 text-[12px] font-bold text-[var(--ink)] transition-colors hover:border-[var(--ink)]"
                              >
                                {copiedId === s.id ? (
                                  <Check className="h-3.5 w-3.5" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                                <span>{copiedId === s.id ? 'Copied' : 'Copy'}</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      <form onSubmit={handleLeadAdd} className="space-y-2.5 border-t border-[var(--rule)] pt-4">
                        <div className="text-[12px] font-bold uppercase tracking-[0.02em] text-[var(--ink-muted)]">
                          Save a Buyer Lead
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <input
                            type="text"
                            value={leadName}
                            onChange={(e) => setLeadName(e.target.value)}
                            placeholder="Gym or company name"
                            className="h-10 border-b border-[var(--rule-strong)] bg-transparent text-[14px] text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
                          />
                          <input
                            type="tel"
                            inputMode="numeric"
                            maxLength={10}
                            value={leadPhone}
                            onChange={(e) => setLeadPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                            placeholder="10-digit WhatsApp number"
                            className="h-10 border-b border-[var(--rule-strong)] bg-transparent text-[14px] tabular-nums text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
                          />
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                          <select
                            value={leadSeg}
                            onChange={(e) => setLeadSeg(e.target.value as BuyerLead['segment'])}
                            className="h-10 flex-1 border-b border-[var(--rule-strong)] bg-[var(--surface)] text-[13px] text-[var(--ink)] focus:outline-none"
                          >
                            <option className="bg-[var(--surface)]">Gym / Pilates</option>
                            <option className="bg-[var(--surface)]">Physio Clinic</option>
                            <option className="bg-[var(--surface)]">Corporate HR</option>
                            <option className="bg-[var(--surface)]">Fitness Coach</option>
                          </select>
                          <button
                            type="submit"
                            className="h-10 rounded-full bg-[var(--ink)] px-5 text-[12px] font-bold uppercase text-[var(--bg)]"
                          >
                            Save Lead
                          </button>
                        </div>
                      </form>

                      {leads.length > 0 ? (
                        <div className="divide-y divide-[var(--rule)] border-t border-[var(--rule)] pt-2">
                          {leads.map((l) => (
                            <div
                              key={l.id}
                              className="card-reveal flex items-center justify-between gap-2 py-2.5 text-[13px]"
                            >
                              <span className="truncate font-bold text-[var(--ink)]">
                                {l.name}{' '}
                                <span className="font-normal text-[var(--ink-muted)]">· {l.segment}</span>
                              </span>
                              <div className="flex shrink-0 items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => onCycleLeadStatus(l.id)}
                                  className="rounded-full border border-[var(--rule-strong)] px-2.5 py-1 text-[11px] font-bold text-[var(--ink)] transition-colors hover:border-[var(--ink)]"
                                >
                                  {l.status}
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete ${l.name}`}
                                  onClick={() => onDeleteLead(l.id)}
                                  className="flex h-8 w-8 items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink)]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {moreScreen === 'settings' ? (
                    <div className="divide-y divide-[var(--rule)] py-2">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={showMarginMode}
                        onClick={onToggleMarginMode}
                        className="flex w-full items-center justify-between gap-4 py-4 text-left"
                      >
                        <div>
                          <div className="text-[15px] font-bold text-[var(--ink)]">Show Profit Hints</div>
                          <p className="loum-copy mt-0.5 text-[13px] text-[var(--ink-muted)]">
                            Turn off when showing your screen to buyers
                          </p>
                        </div>
                        <span className={`kora-switch ${showMarginMode ? 'is-on' : ''}`}>
                          <span className="kora-switch-thumb" />
                        </span>
                      </button>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={dark}
                        onClick={onToggleDark}
                        className="flex w-full items-center justify-between gap-4 py-4 text-left"
                      >
                        <div>
                          <div className="text-[15px] font-bold text-[var(--ink)]">Dark Mode</div>
                          <p className="loum-copy mt-0.5 text-[13px] text-[var(--ink-muted)]">
                            Switch between bright paper and dark mode
                          </p>
                        </div>
                        <span className={`kora-switch ${dark ? 'is-on' : ''}`}>
                          <span className="kora-switch-thumb" />
                        </span>
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {activePanel === 'quote' ? (
              <div
                data-lenis-prevent=""
                className="flex max-h-[70dvh] flex-col px-4 pb-3 pt-4 sm:px-5"
              >
                <div className="flex shrink-0 items-center justify-between border-b border-[var(--rule)] pb-3">
                  <div>
                    <div className="text-[15px] font-bold text-[var(--ink)]">Your Quote List</div>
                    <div className="text-[12px] text-[var(--ink-muted)]">
                      {bag.length === 0
                        ? 'Add items to build an instant estimate'
                        : `${bag.length} item${bag.length > 1 ? 's' : ''} · ${totals.totalUnits} total units`}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {bag.length > 0 ? (
                      <button
                        type="button"
                        onClick={onClearBag}
                        className="min-h-[32px] text-[12px] text-[var(--ink-muted)] underline underline-offset-4 hover:text-[var(--ink)]"
                      >
                        Clear
                      </button>
                    ) : null}
                    <button
                      type="button"
                      aria-label="Close quote"
                      onClick={() => onSetDrawer('none')}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-[var(--neutral-100)] hover:text-[var(--ink)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {bag.length === 0 ? (
                  <div className="py-10 text-center">
                    <p className="text-[15px] font-bold text-[var(--ink)]">No items added yet</p>
                    <p className="loum-copy mx-auto mt-1.5 max-w-xs text-[13px] text-[var(--ink-muted)]">
                      Open any product from Gallery or Catalog, pick a quantity, and tap Add to Quote.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onSetDrawer('none');
                        onSelectList();
                      }}
                      className="mt-5 h-11 rounded-full bg-[var(--ink)] px-6 text-[13px] font-bold text-[var(--bg)]"
                    >
                      Browse Catalog →
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="scroll-touch flex-1 overflow-y-auto pr-0.5">
                      <div className="divide-y divide-[var(--rule)]">
                        {bag.map((item) => {
                          const p = products.find((x) => x.id === item.productId);
                          if (!p) return null;
                          const calc = calculateLine(p, item.qty, item.tier, item.customLogo);
                          return (
                            <div
                              key={item.lineId}
                              className="card-reveal flex items-start justify-between gap-3 py-3.5"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <img
                                  src={p.image}
                                  alt=""
                                  className="h-14 w-11 shrink-0 rounded-[4px] bg-[var(--media-bg)] object-cover"
                                />
                                <div className="min-w-0">
                                  <div className="truncate text-[14px] font-bold text-[var(--ink)]">
                                    {p.title}
                                  </div>
                                  <div className="mt-1.5 flex items-center gap-2">
                                    <button
                                      type="button"
                                      aria-label="Decrease quantity"
                                      onClick={() => {
                                        const next = Math.max(1, item.qty - (item.qty <= 10 ? 1 : 25));
                                        onUpdateQty(item.lineId, next, getTierForQty(p, next));
                                      }}
                                      className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--rule-strong)] text-[15px] text-[var(--ink)] transition-colors hover:border-[var(--ink)]"
                                    >
                                      −
                                    </button>
                                    <span className="min-w-[2.2rem] text-center text-[14px] font-bold tabular-nums text-[var(--ink)]">
                                      {item.qty}
                                    </span>
                                    <button
                                      type="button"
                                      aria-label="Increase quantity"
                                      onClick={() => {
                                        const next = item.qty + (item.qty < 50 ? 10 : 25);
                                        onUpdateQty(item.lineId, next, getTierForQty(p, next));
                                      }}
                                      className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--rule-strong)] text-[15px] text-[var(--ink)] transition-colors hover:border-[var(--ink)]"
                                    >
                                      +
                                    </button>
                                    <span className="text-[11px] text-[var(--ink-muted)]">
                                      {item.customLogo ? 'With logo' : 'Plain'}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="shrink-0 text-right tabular-nums">
                                <div className="text-[14px] font-bold text-[var(--ink)]">
                                  {formatInr(calc.subtotalExGst)}
                                </div>
                                <button
                                  type="button"
                                  aria-label={`Remove ${p.title}`}
                                  onClick={() => onRemoveItem(item.lineId)}
                                  className="mt-1 inline-flex h-8 items-center gap-1 text-[12px] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Remove</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 border-t border-[var(--rule)] py-3.5 sm:grid-cols-2">
                        <input
                          type="text"
                          value={clientName}
                          onChange={(e) => setClientName(e.target.value)}
                          placeholder="Your Name"
                          className="h-10 border-b border-[var(--rule-strong)] bg-transparent text-[14px] text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--ink)] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={clientCompany}
                          onChange={(e) => setClientCompany(e.target.value)}
                          placeholder="Gym / Company Name"
                          className="h-10 border-b border-[var(--rule-strong)] bg-transparent text-[14px] text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--ink)] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={clientCity}
                          onChange={(e) => setClientCity(e.target.value)}
                          placeholder="City"
                          className="h-10 border-b border-[var(--rule-strong)] bg-transparent text-[14px] text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--ink)] focus:outline-none"
                        />
                        <input
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          value={clientPhone}
                          onChange={(e) => setClientPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                          placeholder="10-digit WhatsApp Number"
                          className="h-10 border-b border-[var(--rule-strong)] bg-transparent text-[14px] tabular-nums text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--ink)] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="shrink-0 border-t border-[var(--rule)] pt-3">
                      <div className="space-y-1 text-[13px] tabular-nums">
                        <div className="flex justify-between text-[var(--ink-muted)]">
                          <span>Subtotal + 18% GST</span>
                          <span>
                            {formatInr(totals.subtotalExGst)} + {formatInr(totals.gstAmount)}
                          </span>
                        </div>
                        <div className="flex justify-between text-[15px] font-bold text-[var(--ink)]">
                          <span>Total</span>
                          <span>{formatInr(totals.totalInclGst)}</span>
                        </div>
                        <div className="flex justify-between text-[12px] text-[var(--ink-muted)]">
                          <span>50% Advance to start</span>
                          <span>{formatInr(totals.advanceAmount)}</span>
                        </div>
                      </div>

                      <div className="mt-3 grid grid-cols-12 gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            copyText(
                              buildWhatsappQuoteText(bag, products, {
                                name: clientName,
                                company: clientCompany,
                                city: clientCity,
                                phone: clientPhone,
                                notes: '',
                              }),
                              'Quote copied'
                            )
                          }
                          className="col-span-3 flex h-11 items-center justify-center gap-1 rounded-full border border-[var(--rule-strong)] text-[12px] font-bold text-[var(--ink)] transition-colors hover:border-[var(--ink)]"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="col-span-3 flex h-11 items-center justify-center gap-1 rounded-full border border-[var(--rule-strong)] text-[12px] font-bold text-[var(--ink)] transition-colors hover:border-[var(--ink)]"
                        >
                          <FileDown className="h-3.5 w-3.5" />
                          <span>PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const txt = buildWhatsappQuoteText(bag, products, {
                              name: clientName,
                              company: clientCompany,
                              city: clientCity,
                              phone: clientPhone,
                              notes: '',
                            });
                            window.open(
                              `https://wa.me/${BRAND.whatsappNumber}?text=${encodeURIComponent(txt)}`,
                              '_blank',
                              'noopener,noreferrer'
                            );
                          }}
                          className="col-span-6 flex h-11 items-center justify-center gap-1.5 rounded-full bg-[var(--ink)] text-[12px] font-bold text-[var(--bg)] transition-opacity hover:opacity-90"
                        >
                          <MessageCircle className="h-4 w-4" />
                          <span>WhatsApp →</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : null}
          </div>
        </div>

        {/* Unmistakable Icon + Label Bottom Dock with sliding concentric pill */}
        <div
          className={`flex items-center justify-between gap-1 ${
            isOpen ? 'border-t border-[var(--rule)]' : ''
          }`}
        >
          <div ref={trackRef} className="loum-dock-track flex-1 justify-between">
            <span
              aria-hidden="true"
              className="loum-dock-indicator"
              style={{
                transform: `translate3d(${indicator.left}px, 0, 0)`,
                width: `${indicator.width}px`,
                opacity: indicator.ready ? 1 : 0,
              }}
            />

            <button
              ref={(el) => {
                btnRefs.current.index = el;
              }}
              type="button"
              onClick={() => {
                onSetDrawer('none');
                onSelectIndex();
              }}
              className={`relative z-10 flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-[17px] px-2 text-[10.5px] font-bold transition-colors sm:min-h-[40px] sm:flex-initial sm:flex-row sm:gap-1.5 sm:px-3.5 sm:text-[12px] ${
                activeKey === 'index'
                  ? 'text-[var(--ink)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Grid2x2 className="h-[15px] w-[15px]" />
              <span>Gallery</span>
            </button>

            <button
              ref={(el) => {
                btnRefs.current.list = el;
              }}
              type="button"
              onClick={() => {
                onSetDrawer('none');
                onSelectList();
              }}
              className={`relative z-10 flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-[17px] px-2 text-[10.5px] font-bold transition-colors sm:min-h-[40px] sm:flex-initial sm:flex-row sm:gap-1.5 sm:px-3.5 sm:text-[12px] ${
                activeKey === 'list'
                  ? 'text-[var(--ink)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              <LayoutGrid className="h-[15px] w-[15px]" />
              <span>Catalog</span>
            </button>

            <button
              ref={(el) => {
                btnRefs.current.quote = el;
              }}
              data-quote-target=""
              type="button"
              aria-expanded={drawer === 'quote'}
              onClick={() => onSetDrawer(drawer === 'quote' ? 'none' : 'quote')}
              className={`relative z-10 flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-[17px] px-2 text-[10.5px] font-bold transition-colors sm:min-h-[40px] sm:flex-initial sm:flex-row sm:gap-1.5 sm:px-3.5 sm:text-[12px] ${
                activeKey === 'quote'
                  ? 'text-[var(--ink)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              {quoteBumpKey > 0 ? (
                <span
                  key={quoteBumpKey}
                  aria-hidden="true"
                  className="plus-one-float pointer-events-none absolute -top-2 left-1/2 rounded-full bg-[var(--ink)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--bg)]"
                >
                  +1
                </span>
              ) : null}

              <span className="relative inline-flex items-center">
                <ShoppingBag className="h-[15px] w-[15px]" />
                {bag.length > 0 ? (
                  <span
                    key={`badge_${quoteBumpKey}_${bag.length}`}
                    className={`absolute -right-2.5 -top-1.5 inline-flex h-[15px] min-w-[15px] items-center justify-center rounded-full bg-[var(--ink)] px-1 text-[9px] font-bold leading-none tabular-nums text-[var(--bg)] sm:hidden ${
                      quoteBumpKey > 0 ? 'quote-bump' : ''
                    }`}
                  >
                    {bag.length}
                  </span>
                ) : null}
              </span>
              <span>{drawer === 'quote' ? 'Close' : 'Quote'}</span>
              {bag.length > 0 && drawer !== 'quote' ? (
                <span
                  key={`dbadge_${quoteBumpKey}_${bag.length}`}
                  className={`hidden h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--ink)] px-1 text-[10px] leading-none tabular-nums text-[var(--bg)] sm:inline-flex ${
                    quoteBumpKey > 0 ? 'quote-bump' : ''
                  }`}
                >
                  {bag.length}
                </span>
              ) : null}
            </button>

            <button
              ref={(el) => {
                btnRefs.current.about = el;
              }}
              type="button"
              aria-expanded={drawer === 'about'}
              onClick={() => onSetDrawer(drawer === 'about' ? 'none' : 'about')}
              className={`relative z-10 flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-[17px] px-2 text-[10.5px] font-bold transition-colors sm:min-h-[40px] sm:flex-initial sm:flex-row sm:gap-1.5 sm:px-3.5 sm:text-[12px] ${
                activeKey === 'about'
                  ? 'text-[var(--ink)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Menu className="h-[15px] w-[15px]" />
              <span>{drawer === 'about' ? 'Close' : 'More'}</span>
            </button>
          </div>

          <span className="hidden whitespace-nowrap pr-4 text-[10px] tabular-nums text-[var(--ink-muted)] sm:inline">
            IN {clock}
          </span>
        </div>
      </div>
    </nav>
  );
}
