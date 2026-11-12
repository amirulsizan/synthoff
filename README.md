# SynthOff

**Check, clean and strip AI image metadata, in your browser.**

Live at [synthoff.com](https://synthoff.com). Four tools:

- **Synth Off** (`/`) re-encodes a copy with all metadata stripped, C2PA
  Content Credentials included, with optional pixel disruption.
- **Metadata Cleaner** (`/cleaner/`) removes selected metadata losslessly
  (presets: personal info, all metadata, or custom) and keeps Content
  Credentials.
- **Inspect Image** (`/inspect/`) reads C2PA, IPTC Digital Source Type, EXIF,
  XMP and AI-generator metadata, explains each one and why a platform such as
  Facebook might label the image as AI.
- **Convert** (`/convert/`) turns JPG/PNG into WebP (lossless, resized or fit
  to a file size) and PSD/AI files into PNG or JPG, in batches.

Synth Off and the Metadata Cleaner download the copy as soon as you press
**Clean & download**.

All processing happens in the browser. There is no backend, database, account,
analytics or upload endpoint. The app is a static site.

> SynthOff doesn't detect AI, and it can't verify whether an invisible
> watermark such as SynthID survives Synth Off.

## Features

| Area | What it does |
| --- | --- |
| **A · C2PA** | Reads and validates manifests with the official C2PA WebAssembly SDK (`@contentauth/c2pa-web`). Distinguishes valid, invalid, unavailable, unsupported and absent. Reports signer, actions, ingredients and AI declarations. |
| **B · IPTC** | IPTC-IIM (Photoshop APP13) and IPTC Core/Extension in XMP. Explains every Digital Source Type value (`trainedAlgorithmicMedia`, `compositeWithTrainedAlgorithmicMedia`, `compositeSynthetic`, `algorithmicMedia`, `digitalCapture`, …) and the IPTC AI properties. |
| **C · EXIF** | Native TIFF/IFD parser: camera, software, dates, GPS, orientation, exposure, serial numbers, embedded thumbnails. |
| **D · XMP** | Namespace-aware XML parser (no DOM, no entity expansion): CreatorTool, dates, `xmpMM:History`, every namespace, Extended XMP. |
| **E · SynthID** | No official detector runs locally, so on-device the status is **Verification unavailable**, and it is never inferred from metadata. An opt-in handoff links to Google's official [SynthID Detector](https://synthid.com/) or the Gemini app; you upload the image there yourself and record the verdict, which then feeds the assessment, investigation and PDF (labelled "recorded by you"). SynthOff itself sends nothing. |
| **F · Other signals** | Stable Diffusion / ComfyUI / InvokeAI / NovelAI parameter blocks, Midjourney job IDs, TC260 AIGC labels, generator names, comments, embedded JUMBF stores. |
| **Investigation** | "Why did Facebook label my image as AI?": findings, possible triggers (never stated as certain), conflicts and next steps. |
| **Pixel analysis** | Error Level Analysis (JPEG), JPEG quality estimate, colour and transparency statistics. Descriptive only. |
| **Metadata Cleaner** | Lossless container rewrite for JPEG/PNG/WebP. Presets (personal info, all metadata) or custom categories: GPS, author, EXIF, extra XMP, all XMP, IPTC, comments/prompts. Never removes, forges or re-signs C2PA. Optional format conversion (disabled for files with Content Credentials). |
| **Synth Off** | Re-encodes a copy to PNG/JPEG/WebP, stripping all metadata including Content Credentials, with optional pattern disruption (0.1% downscale plus ±1 jitter on about 5% of pixels; effect on SynthID unverified). |
| **Convert** | JPG/PNG → WebP with libwebp compiled to WebAssembly (`@jsquash/webp`): **lossless** (pixel-exact), **resize** (25/50/75% or max width, quality slider) or **fit size** (highest quality under a byte budget; shrinks only if it must). PSD/PSB → PNG/JPG from the flattened composite (`ag-psd`). PDF-compatible AI → PNG/JPG, one image per artboard at 1×/2×/4× (`pdf.js`). Batch input; several outputs download as one ZIP (`fflate`). |
| **Reports** | PDF (jsPDF) and JSON, generated in the browser, with the required disclaimer. |
| **Privacy** | Strict CSP (`connect-src 'self'`), runtime network guard, privacy indicator, Clear Session, nothing persisted, offline support via a service worker. |

## Quick start

Requirements: Node.js ≥ 20.9 and npm.

```sh
npm install          # also copies the C2PA WASM into public/vendor (postinstall)
npm run dev          # http://localhost:3000
```

Production build (static export to `out/`):

```sh
npm run build        # next build + post-build hardening (CSP hoisting, headers, SW precache)
npm start            # serves out/ with the production security headers on :3000
```

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Development server (CSP meta is only emitted in production builds). |
| `npm run build` | Static export plus `scripts/postbuild.mjs`. |
| `npm start` | Serve `out/` locally with `out/serve.json` headers. |
| `npm test` | Unit and integration tests (Vitest). |
| `npm run test:e2e` | Browser tests (Playwright) against the production build. Run `npm run build` first and `npx playwright install chromium` once. |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript. |
| `npm run brand:images` | Re-render `src/app/opengraph-image.png` and `src/app/apple-icon.png` from `scripts/brand-images.mjs`. |

## SEO

- Each tool's title, description, share image, feature list and FAQ live in
  `src/lib/seo/tools.ts`. The visible FAQ and its FAQPage JSON-LD are rendered
  from the same entries, so they can't drift apart.
- Structured data: WebSite + Organization (publisher: Bongo Wiki) + Person
  (author: Amirul Sizan) site-wide; WebApplication, BreadcrumbList and
  FAQPage per tool (`src/lib/seo/json-ld.ts`).
- Per-tool share images in `public/og/` (`npm run brand:images`).
- Footer with tool links, the privacy policy and credits; a `/privacy/` page
  and a 404 page that links back to every tool.
- `robots.txt`, `sitemap.xml` and `manifest.webmanifest` are generated at build
  time (`src/app/robots.ts`, `sitemap.ts`, `manifest.ts`).
- WebSite and WebApplication JSON-LD in the root layout.
- The production URL is `https://synthoff.com`, set in `next.config.ts` and
  `netlify.toml`. Override it with `NEXT_PUBLIC_SITE_URL` for another host.
- Netlify deploy previews and branch deploys (`CONTEXT` ≠ `production`) are
  built with `noindex` and a disallow-all `robots.txt`.

## Project layout

```
src/
  app/                     page.tsx (Synth Off), cleaner/, inspect/, convert/, robots/sitemap/manifest
  components/              tools (Synth Off, shared result card), uploader, image-preview, metadata-viewer,
                           inspection-results, report, layout, session, ui (shadcn)
  lib/
    inspection/            c2pa/ exif/ iptc/ xmp/ synthid/ provenance/ + engine, registry, summary
    processing/            container parsers (jpeg/png/webp), format, pixel analysis, worker clients
    metadata-cleaner/      lossless rewriters, EXIF redaction, XMP minimal-edit removal
    convert/               input detection, libwebp (WASM), PSD composite, AI via pdf.js, fit-to-size search, ZIP
    hashing/ pdf/ privacy/
  workers/                 image-inspection, metadata-cleaner and convert workers
  hooks/ types/ utils/
tests/
  unit/                    parsers, adapters, C2PA interpretation, summary, cleaner, architecture
  e2e/                     Playwright: privacy, C2PA, cleaner, Synth Off, Convert, SEO, offline
  fixtures/                programmatic builders + public C2PA test files
docs/                      privacy architecture, browser compatibility, deployment, testing
```

### Adding a detection adapter

Worker-side adapters implement `WorkerAdapter` (`src/lib/inspection/registry.ts`):
a pure function from the shared `InspectionContext` (parsed containers, EXIF,
XMP, IPTC) to a `ModuleResult`. Register it in `WORKER_ADAPTERS` and describe it
in `MODULE_CATALOG`. Adapters are isolated: if one throws, the others still report.

A future official SynthID detector would implement `SynthIdDetector` in
`src/lib/inspection/synthid/`. It must never be a heuristic.

## Documentation

- [Privacy architecture](docs/privacy-architecture.md)
- [Browser compatibility](docs/browser-compatibility.md)
- [Deployment](docs/deployment.md)
- [Testing](docs/testing.md)

## Disclaimer

SynthOff reports locally observed technical properties and provenance signals.
It does not establish definitive authorship, prove that an image is
human-created, or guarantee how Facebook or another platform will classify an
image.
