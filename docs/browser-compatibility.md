# Browser compatibility

SynthOff targets current evergreen browsers. It must be served over HTTPS or
from `localhost`, because Web Crypto (SHA-256) and service workers require a
secure context.

| Capability | Used for | Chrome / Edge | Firefox | Safari |
| --- | --- | --- | --- | --- |
| Module Web Workers | Inspection and cleaner workers | 80+ | 114+ | 15+ |
| `crypto.subtle.digest` | SHA-256 | ✓ | ✓ | ✓ |
| WebAssembly + `wasm-unsafe-eval` CSP | C2PA SDK | 97+ | 102+ | 16+ |
| `OffscreenCanvas` (2D) in workers | Pixel analysis, ELA, pixel diff, re-encode | 69+ | 105+ | 16.4+ |
| `createImageBitmap` in workers | Decoding | ✓ | ✓ | 15+ |
| `DecompressionStream("deflate")` | Compressed PNG text chunks | 80+ | 113+ | 16.4+ |
| `convertToBlob({type:"image/webp"})` | WebP output in the Metadata Cleaner and Synth Off | ✓ | ✓ | Not supported; SynthOff reports this clearly |
| WebAssembly (libwebp, pdf.js decoders) | Convert: WebP encoding works in every browser, Safari included | ✓ | ✓ | ✓ |
| Service workers | Offline use | ✓ | ✓ | ✓ |

**Recommended minimum:** Chrome/Edge 114, Firefox 115, Safari 16.4.

## Graceful degradation

- **No Web Workers:** inspection and cleaning run on the main thread through the
  same code (slower, still local).
- **No OffscreenCanvas in workers:** metadata inspection, cleaning (lossless),
  hashing and C2PA still work. Pixel analysis, ELA, pixel comparison and
  format conversion report that they are unavailable.
- **C2PA SDK fails to load:** a structural scan still reports whether a
  manifest store is present ("Manifest present, not validated"),
  never "no manifest".
- **Formats:** JPEG, PNG and WebP are parsed structurally. HEIC, AVIF, TIFF and
  GIF are inspected on a best-effort basis (byte scanning for EXIF/XMP/JUMBF; the
  C2PA SDK reads them natively). Only browsers that can decode a format show a
  preview. For example, HEIC previews only appear in Safari. The cleaner supports JPEG, PNG and
  WebP.

## Tested

The automated end-to-end suite runs in Chromium by default. Set
`E2E_ALL_BROWSERS=1` (after `npx playwright install`) to also run Firefox and
WebKit. At the time of writing, only Chromium has been run as part of this
delivery.
