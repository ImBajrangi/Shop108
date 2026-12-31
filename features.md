# features.md — Product Brief & Scope

## Goal
A Studio Loum–inspired B2B white-label sourcing, bulk quote, and client-catalog platform built for Indian wholesale buyers (Gyms, Pilates/Yoga Studios, Physiotherapy Clinics, Online Coaches, Corporate HR, Gifting Agencies).

## Core Views
1. **`01 INDEX` — Infinite 2D Drafting Canvas:** Repeating `280×280` SVG `+` crosshair grid, pointer drag + inertia physics (`translate3d` RAF), live `X/Y` telemetry, `100 px — drag to explore` scale bracket, `Speed` gauge, center `+` reticle, corner crop-mark hover, and coordinate persistence across navigation.
2. **`02 LIST` — Filterable Spec Catalog:** Instant sliding-capsule category tabs (`All`, `Fitness`, `Recovery`, `Optical`, `Packaging`), live search, sort (`Featured`, `Lowest Price`, `Top Import Growth`), subtle compliance badge (`No BIS` / `Phase 2`), and 1-tap `Quick Quote`.
3. **Product File View (`N°001 — PRODUCT FILE`):** 12-column architectural layout with split hero title, hairline `<dl>` spec table (`HS Code`, `FY 2025-26 Imports`, `MOQ`, `Compliance`, `Dispatch`), `4:5` cover with permanent crop marks + dimension bar, live **B2B Bulk Configurator** (`Sample / 50 / 100 / 250 / 500+` sliding tier switcher, colorway swatches, custom logo toggle, live GST & 50% advance calculation, toggleable Seller Margin X-Ray view), asymmetric `(02) Figures` gallery, **Phase 1 IndiaMART vs Phase 2 China Landed-Cost Proof**, and sticky continuous **Next Product** preview.
4. **`03 QUOTE` — Slide-Up Quote Bag Drawer:** Portalled solid drawer (`h-[82dvh]` mobile / clean anchored desktop), editable quantities/tiers/logos, subtotal + 18% GST + 50% advance summary, 1-click **Copy WhatsApp Quote**, **Send via WhatsApp**, **Print Catalogue Sheet**, and validated inquiry form (Indian phone masking `[6-9]\d{9}`, email check, Frame-0 inline spinner + `try/finally`).
5. **`04 ABOUT` — Studio & Seller Playbook Drawer:** Upward expanding drawer with sliding sub-tabs:
   - `Studio`: Who we are, 3-step zero-risk B2B flow, 50/50 payment terms, GST invoicing info.
   - `Margin`: Live IndiaMART vs China landed-cost & profit calculator (`USD/INR`, fixed port/CHA fees, BCD/SWS/IGST, target B2B quote rate).
   - `Outreach`: Ready-to-copy WhatsApp / Instagram DM / Corporate HR LinkedIn scripts + lightweight local **Lead Tracker** (add gym/clinic/corporate leads, track status `New → Sent → Sample → Advance → Closed`, cached in `localStorage`).
6. **Global Controls:** Floating bottom capsule dock (solid opaque, concentric `R_outer 18px / R_inner 14px`, live `IN HH:MM` IST clock, crisp `Light / Dark` toggle, and **Seller Margin Mode** eye toggle so private costs stay hidden when screen-sharing with clients).
