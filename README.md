# PixelProof

**Check an image's metadata and provenance in your browser.**

PixelProof helps designers, photographers and publishers work out why Facebook
or another platform might label an image as AI-generated. It reads the C2PA
Content Credentials, IPTC Digital Source Type, EXIF, XMP and known AI-generator
metadata in a file, explains what each one means, and can save a copy with
selected metadata removed.

All processing happens in the browser. There is no backend, database, account,
analytics or upload endpoint. The app is a static site.

> PixelProof inspects files. It doesn't detect AI, and it doesn't remove
> watermarks.

## Features

| Area | What it does |
| --- | --- |
| **A · C2PA** | Reads and validates manifests with the official C2PA WebAssembly SDK (`@contentauth/c2pa-web`). Distinguishes valid, invalid, unavailable, unsupported and absent. Reports signer, actions, ingredients and AI declarations. |
| **B · IPTC** | IPTC-IIM (Photoshop APP13) and IPTC Core/Extension in XMP. Explains every Digital Source Type value (`trainedAlgorithmicMedia`, `compositeWithTrainedAlgorithmicMedia`, `compositeSynthetic`, `algorithmicMedia`, `digitalCapture`, …) and the IPTC AI properties. |
| **C · EXIF** | Native TIFF/IFD parser: camera, software, dates, GPS, orientation, exposure, serial numbers, embedded thumbnails. |
| **D · XMP** | Namespace-aware XML parser (no DOM, no entity expansion): CreatorTool, dates, `xmpMM:History`, every namespace, Extended XMP. |
| **E · SynthID** | No official detector runs locally, so on-device the status is **Verification unavailable**, and it is never inferred from metadata. An opt-in handoff links to Google's official [SynthID Detector](https://synthid.com/) or the Gemini app; you upload the image there yourself and record the verdict, which then feeds the assessment, investigation and PDF (labelled "recorded by you"). PixelProof itself sends nothing. |
| **F · Other signals** | Stable Diffusion / ComfyUI / InvokeAI / NovelAI parameter blocks, Midjourney job IDs, TC260 AIGC labels, generator names, comments, embedded JUMBF stores. |
| **Investigation** | "Why did Facebook label my image as AI?": findings, possible triggers (never stated as certain), conflicts and next steps. |
| **Pixel analysis** | Error Level Analysis (JPEG), JPEG quality estimate, colour and transparency statistics. Descriptive only. |
| **Cleaner** | Lossless container rewrite for JPEG/PNG/WebP. Removes GPS, author information, EXIF, unnecessary XMP, all XMP, IPTC or comments from a *separate* copy. Never removes, forges or re-signs C2PA. Optional re-encode to JPEG/PNG/WebP (disabled for files with Content Credentials). |
| **Compare** | Side-by-side dimensions, sizes, SHA-256, decoded-pixel diff and field-level metadata diff. |
| **Reports** | PDF (jsPDF) and JSON, generated in the browser, with the required disclaimer. |
| **Privacy** | Strict CSP (`connect-src 'self'`), runtime network guard, live network log, Clear Session, optional summary-only history in IndexedDB, offline support via a service worker. |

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

## Project layout

```
src/
  app/                     page.tsx (Dashboard), inspect/, cleaner/, compare/, privacy/
  components/              dashboard, uploader, image-preview, metadata-viewer,
                           inspection-results, comparison, report, layout, session, ui (shadcn)
  lib/
    inspection/            c2pa/ exif/ iptc/ xmp/ synthid/ provenance/ + engine, registry, summary
    processing/            container parsers (jpeg/png/webp), format, pixel analysis, worker clients
    metadata-cleaner/      lossless rewriters, EXIF redaction, XMP minimal-edit removal
    hashing/ pdf/ privacy/ history/
  workers/                 image-inspection.worker.ts, metadata-cleaner.worker.ts
  hooks/ types/ utils/
tests/
  unit/                    parsers, adapters, C2PA interpretation, summary, cleaner, architecture
  e2e/                     Playwright: privacy, C2PA, cleaner, compare, offline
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

PixelProof reports locally observed technical properties and provenance signals.
It does not establish definitive authorship, prove that an image is
human-created, or guarantee how Facebook or another platform will classify an
image.
