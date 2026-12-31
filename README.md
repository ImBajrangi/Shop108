# KORA — B2B White-Label Catalog & Bulk Quote Studio

Interactive B2B white-label product studio built with React 19, Vite, TypeScript, and Tailwind CSS v4.

## Key Features
- **Infinite 2D Gallery (`Gallery`)**: Seamless torus drafting-grid canvas with drag momentum, pinch/`Ctrl+Scroll`/button zoom (`60%–200%`), Latin-square layout, and opening 3D card-deal intro.
- **Shared-Element Photo Morphing**: Continuous GPU FLIP morph transitions across `Gallery ↔ Product ↔ Next Product`, `Catalog ↔ Product`, curved-arc `Add to Quote` fly-to-dock animation, and morphing full-screen zoom lightbox.
- **Seamless Infinite Product Scroll**: Native compositor scroll with editorial plate reveals and automatic `Next Item` progression (`N°001 → ... → N°008 → N°001`) with brief momentum-cancel handoff.
- **Catalog (`Catalog`)**: Concentric sliding capsule category filters, `Grid | List` toggle with inline thumbnails, and instant search (`name`, `category`, `HS code`).
- **Bulk Quote & Playbook (`Quote` / `More`)**: Live GST + 50% advance estimator, `Copy / PDF / WhatsApp` quote export, `How It Works` guide, `India vs China` Profit Calculator, copyable B2B outreach scripts, lead tracker (`localStorage`), Profit Hints toggle, and Light/Dark theme.
- **Zoom Lightbox**: Smooth horizontal slide carousel (arrows, dots, keyboard, and 1:1 mobile swipe), two-finger pinch-to-zoom, cursor-anchored double-tap zoom, clamped pan, and corner viewfinder crop marks.

## Customize Brand
Edit [`src/config/brand.ts`](./src/config/brand.ts) to set your final brand name, WhatsApp Business number, email, city, and GST/USD-INR defaults.

## Development & Build
```bash
npm install
npm run dev      # Local dev server
npx tsc -b && npm run build   # Type-check & production build to dist/
npm run preview  # Preview production dist/ locally
```

## Security Notes
- No API keys or private credentials belong in this repository or client bundle.
- Client quote bags, leads, and preferences are stored strictly in browser `localStorage`.
