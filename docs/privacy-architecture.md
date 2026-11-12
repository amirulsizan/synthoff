# Privacy architecture

SynthOff is built so that image bytes never leave the user's device.
This document describes how that is enforced, what is verified automatically,
and where the limits are.

## Data flow

```
File picker / drag-and-drop / paste
        │  File API (Blob in memory)
        ├──────────────► image-inspection.worker   (transferred ArrayBuffer)
        │                  format · SHA-256 · EXIF · IPTC · XMP · provenance · pixels
        ├──────────────► C2PA SDK worker (WASM)     (Blob, structured clone)
        │                  remote manifests, OCSP and trust-list fetches disabled
        └──────────────► metadata-cleaner.worker    (copy of the bytes)
                           returns a new Uint8Array → Blob → download link
```

- Files are read with the File API. No `<form>`, upload endpoint, API route or
  server action exists. The app is a static export (`output: "export"`), so
  there is no server-side code path that could receive an image.
- Buffers are passed to dedicated Web Workers with `postMessage`. Inspection
  transfers its buffer; the cleaner always works on a copy and returns a new
  buffer, so the original `File` is never modified.
- The C2PA SDK is self-hosted (`public/vendor/c2pa/c2pa_bg.wasm`, copied from
  `node_modules` at install time). Its `Context` sets
  `remoteManifestFetch: false`, `ocspFetch: false`, `verifyTrust: false` and no
  trust-list URLs, so reading a manifest makes no network request. The e2e test
  `never fetches remote manifests` uses a fixture with a remote manifest
  reference to prove it.

## Enforcement layers

1. **Content Security Policy** (`src/lib/privacy/csp.ts`)
   - `connect-src 'self'`: scripts may only connect to the app's own origin.
   - `form-action 'none'`, `object-src 'none'`, `base-uri 'self'`.
   - `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'`. Static exports
     cannot use per-request nonces, and WASM needs `wasm-unsafe-eval`.
   - `worker-src 'self' blob:` (the C2PA SDK creates a blob worker).
   - Delivered as a `<meta>` tag that `scripts/postbuild.mjs` hoists to the top of
     `<head>` in every page, and as an HTTP header (`out/_headers`,
     `out/serve.json`, `vercel.json`), which adds `frame-ancestors 'none'` and also
     covers worker scripts.
2. **Runtime network guard** (`src/lib/privacy/network-guard.ts`)
   - Wraps `fetch`, `XMLHttpRequest`, `navigator.sendBeacon` and `WebSocket`.
   - Blocks any cross-origin request, and any request with a binary body
     (Blob, ArrayBuffer, typed array, FormData, stream) even to the same origin.
   - Logs all network activity (including `PerformanceObserver` resource
     entries and CSP violations), which drives the privacy indicator.
3. **Persistent privacy indicator.** "100% local processing. Your images stay
   on your device." appears only while the guard is active and no
   cross-origin or blocked request has been observed. Otherwise it changes to a
   network alert.
4. **Static checks** (`tests/unit/privacy-architecture.test.ts`) fail the build
   if source code gains an API route, a server action, a `fetch`/XHR/beacon
   call, a remote URL, or a hosting config whose CSP differs from the app's.

## Convert

- JPG/PNG are decoded by the browser and encoded to WebP by libwebp compiled
  to WebAssembly, in a dedicated worker. PSDs are parsed in the same worker.
- Illustrator files are rendered by pdf.js on the main thread (pdf.js parses in
  its own worker).
- Every runtime asset is self-hosted under `/vendor` (`scripts/copy-vendor.mjs`):
  the libwebp `.wasm`, the pdf.js worker, standard fonts, CMaps, wasm image
  decoders and ICC profiles. They are fetched from this origin only, which the
  CSP (`connect-src 'self'`) enforces.
- Outputs are Blobs in memory; ZIPs are built in the tab (`fflate`).

## Storage and memory

- Images exist only as in-memory Blobs and object URLs. URLs are revoked when
  an image is replaced, when the session is cleared, and on `pagehide`.
- **Clear session** revokes every URL, terminates all workers (releasing their
  buffers and decoded bitmaps) and disposes the C2PA SDK.
- `ImageBitmap`s are closed right after use. Pixel analysis caps Error Level
  Analysis at 16 MP.
- Nothing about an image is persisted. `localStorage` holds only the theme.
- Logs contain error messages only, never image data.

## Offline

`public/sw.js` precaches the app shell, every build asset (filled in by the
post-build step) and the C2PA WASM. It only handles same-origin GET requests
for the app's own files; images never pass through it.

## Optional SynthID check (user-initiated)

Google's SynthID detectors are hosted services with no public API or local
build. The SynthID module therefore offers a handoff only: after the user ticks
an acknowledgement, two plain links open Google's SynthID Detector
(`https://synthid.com/`, as linked from Google DeepMind's SynthID page) or the
Gemini app in a new tab with `rel="noopener noreferrer"`. SynthOff does not
fetch, post or prefill anything; the user uploads the file to Google themselves
and types the verdict back in. The architecture test only allows these two
URLs, in `src/lib/inspection/synthid/index.ts`, and forbids any network call.

## Known limits

- The runtime guard covers the main thread. Worker scripts are covered by the
  CSP when it is delivered as an HTTP header, which the provided hosting
  configurations do. On a host that cannot set headers, the meta-tag CSP still
  applies to the page and to blob workers.
- Browser extensions run outside the page's control and are not covered by
  either layer.
- `'unsafe-inline'` scripts are allowed because of the static export. This
  does not weaken `connect-src`, which is the directive that prevents
  exfiltration.
