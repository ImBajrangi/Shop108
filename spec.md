# spec.md — Architecture & Verification Spec

## Data & Persistence
- `src/config/brand.ts`: Editable brand name (`KORA GOODS`), tagline, contact email/WhatsApp, city, currency, GST rate, default USD/INR (`93.55`).
- `src/data/products.ts`: 8 real TradeStat FY 2025-26 backed white-label SKUs (`N°001`–`N°008`), tiers, colors, compliance flags, Phase 1 IndiaMART vs Phase 2 China unit cost breakdown, gallery figure captions.
- `src/data/outreach.ts`: Pre-written copy-paste scripts for IndiaMART Suppliers, Gyms/Pilates Studios, Physio Clinics, and Corporate HR.
- `src/lib/cache.ts`: Versioned `localStorage` + in-memory cache (`kora_b2b_v1_*`) for quote bag, canvas coordinates, theme, margin-mode flag, and B2B leads.
- `src/lib/pricing.ts`: Pure math helpers for B2B tier totals, 18% GST, 50% advance, China LCL landed cost (`CIF + BCD + SWS + IGST + fixed port/CHA ÷ qty`).

## Hooks & Primitives
- `src/hooks/useSlidingIndicator.ts`: Zero-dependency sliding active capsule using `useLayoutEffect` (zero mount drift) + `ResizeObserver` + `translate3d`.
- `src/components/CropFrame.tsx`: Reusable Studio Loum corner crop marks, 4 edge ticks, and bottom dimension/spec bar (`.marks-on` or `.marks-hover`).
- `src/components/AsyncButton.tsx`: Inline contrast-aware spinner + `aria-busy="true"` + double-submit disabled lock released inside `try/finally`.

## Verification Gates (Per Build)
1. `npx tsc -b && npm run build` exits `0` with zero TypeScript errors.
2. Every image in `public/media/` is `.webp` (no un-converted raw `.png`/`.jpg` served).
3. Headless Chromium + WebKit smoke screenshots (desktop `1440×900` light & dark + mobile `390×844` light & dark) verify `console.error === 0`, zero horizontal overflow, clean crop marks, open drawers, and smooth switching across `Index`, `List`, `Product File`, `Quote Bag`, and `About/Playbook`.
