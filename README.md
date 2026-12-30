# Vienna Engineering Radar (Blood + WASM)

An end-to-end **Blood (`v0.0.26`)** + **`blood-web` v4** rewrite of [vienna-set-tracker](https://github.com/Konoszaf1/vienna-set-tracker) for tracking Vienna SET/SDET, AI Engineering, Python SWE, and Platform/DevEx roles, deployed statically to GitHub Pages.

## Architecture

- **`pkg/vienna_core`** (`caps: []`) — Pure shared domain logic used identically by both the native scraping pipeline and the browser WASM island:
  - Company normalization, 4-track role classification, and tech stack canonicalization
  - 2026 Austrian IT-KV 14-payment salary model + progressive tax/SV net breakdown
  - 6-pillar Career Move evaluator with custom weight presets, hard caps, and CV transition bridge
  - Vienna district extraction, haversine commute calculator, pin stacking, and XSS-safe popup HTML builder
  - Market analytics aggregations and `std.Tape` property-based tests
- **`pkg/vienna_pipeline`** — 100% Blood concurrent data pipeline (`pkg/http` `Client.execute_all`) scraping structured Vienna ATS boards (`config/ats-boards.json` covering Greenhouse, Lever, Ashby, SmartRecruiters, Personio), `karriere.at`, and LinkedIn public guest API, with 2-strike HTTP liveness verification and `http.Client.Stub` offline tests.
- **`pkg/vienna_ui`** + **`pkg/vienna_wasm`** — Zero-import `wasm32-unknown-unknown` `blood-web` v4 dashboard with:
  - Calm dark-zinc Operate `@layer` CSS (`web/styles/`) and Blood-native `View.show` spring animations
  - Pure-Blood SVG charts & icons (`web.escape_html`-escaped)
  - Thin host bridge (`web/js/vienna-bridge.js`) preserving all 5 `localStorage` keys, URL query sync, JSON backup import/export, `<vienna-dialog>` WCAG 2.1 AA Tab focus trap, and WASM trap recovery
  - Vendored Leaflet 1.9.4 + MarkerCluster 1.5.3 `<vienna-map>` Web Component (`web/js/vienna-map-el.js`, zero CDN)
  - `pkg/verify` exhaustive finite-state UI model-checking tests
- **`pkg/vienna_site`** — Static site generator (`web_build.Site`) bundling hashed assets and **build-time SSR pre-rendering** `public/jobs.json` directly into `dist/index.html`.

## Quick Start

Requires Blood `0.0.26`, `lld` (`wasm-ld`), and `binaryen` (`wasm-opt`).

```bash
# Type-check, lint, and run all native Blood tests (core + pipeline + UI + pkg/verify)
blood check --all-errors
blood lint
blood test pkg/vienna_core --engine native
blood test pkg/vienna_pipeline --engine native
blood test pkg/vienna_ui --engine native

# Build optimized zero-import WASM island & SSR static site
mkdir -p target
blood build vienna_wasm.bw_call --emit cdylib --target wasm32-unknown-unknown --opt z --lto full -o target/vienna_radar.wasm
wasm-opt -Oz --enable-simd --enable-bulk-memory --enable-sign-ext --enable-mutable-globals --enable-nontrapping-float-to-int --enable-multivalue target/vienna_radar.wasm -o target/vienna_radar.opt.wasm
blood build vienna_site.main --opt 2 -o target/vienna-site
./target/vienna-site dist

# Run native Blood data pipeline
blood build vienna_pipeline.main --opt 2 -o target/vienna-pipeline
./target/vienna-pipeline validate
./target/vienna-pipeline run-all
```

## External CI E2E & Accessibility Smoke Suite

`ci-e2e/` runs Playwright + `@axe-core/playwright` (WCAG 2.1 AA) strictly against the compiled `dist/` directory — zero Node.js is used in the application, SSG build, or scraping pipeline.

```bash
cd ci-e2e && npm install && npx playwright install chromium && npm test
```
