# agents.md — B2B Studio Operating Handbook

- Keep clean-room discipline: reuse Studio Loum structural DNA, zero copied vendor assets/copy/logos.
- Keep brand identity centralized in `src/config/brand.ts` (placeholder name: `KORA GOODS` — easy 1-line rename).
- Strict TypeScript (`tsc -b`), zero unused imports/vars, zero warnings before closing.
- Follow UI standards: solid opaque surfaces (zero `backdrop-filter: blur`), concentric nested radii (`R_inner = R_outer - padding`), sliding active indicator pills (`useSlidingIndicator`), zero hover lift/scale, zero mobile tap-highlight flash, pure CSS variables for `html` / `html.dark` theme switching, `overflow-x: clip` for sticky ancestors, and inline loading spinners + `aria-busy="true"` + double-submit locks inside `try/finally`.
- Store all product images strictly as compressed `.webp` files in `public/media/`.
- Maintain `localStorage` caching (`src/lib/cache.ts`) with versioned keys for instant reloads on low-end phones.
- Never hardcode or expose secrets/API keys anywhere in client code.
