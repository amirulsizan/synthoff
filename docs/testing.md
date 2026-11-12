# Testing

```sh
npm test                         # Vitest: unit + integration (Node, no browser)
npm run build && npm run test:e2e   # Playwright against the static export
npx playwright install chromium  # once, before the first e2e run
```

## Fixtures

Most fixtures are **generated in code** by `tests/fixtures/builders.ts`, which
builds real container structures: JPEG segments, PNG chunks with valid CRCs,
WebP RIFF chunks, big-endian TIFF/EXIF IFDs (with GPS and thumbnails), XMP
packets and IPTC-IIM records. This covers the required scenarios without
shipping binary files of unknown origin:

| Scenario | How it is covered |
| --- | --- |
| Photoshop / Illustrator / Figma exports | Software and CreatorTool fields; asserted to be *context*, not AI signals |
| Camera photographs | Make/Model/GPS/serial EXIF; privacy findings |
| AI images with provenance metadata | IPTC `trainedAlgorithmicMedia`, A1111 / ComfyUI PNG parameters, generator names in EXIF, TC260 labels |
| C2PA-signed images | Real fixtures from `contentauth/c2pa-rs` (`C.jpg`, `CA.jpg`), plus mocked manifest stores with AI actions and ingredients |
| Invalid / remote C2PA | `E-sig-CA.jpg` (bad signature), `cloud.jpg` (remote manifest, never fetched) |
| No metadata | Bare JPEG; asserts "unknown provenance", never "human" |
| Incomplete / conflicting metadata | Malformed XMP, truncated JPEG, digitalCapture + trainedAlgorithmicMedia, camera EXIF + AI declaration |
| Unsupported formats | Text file disguised as PNG; GIF passed to the cleaner |

## What is verified

**Unit / integration (Vitest, 73 tests)**
- Format detection by magic bytes; dimension parsing; container parsers.
- XML parser: namespaces, entities, no DTD expansion, malformed input.
- XMP RDF model (attributes, Seq/Bag/Alt, structs, History).
- EXIF parser and summary (GPS decimal conversion, thumbnails, orientation).
- IPTC-IIM parsing and Digital Source Type classification.
- Every adapter's status logic; C2PA interpretation, including the difference
  between *unavailable*, *unsupported* and *not detected*.
- SynthID is always "Verification unavailable", with no confidence score.
- Summary assessments, conflicts and next steps.
- Cleaner: input buffer untouched; GPS/author/EXIF/XMP/IPTC/comment removal;
  orientation preserved; Content Credentials link and manifest preserved;
  re-encoding refused for C2PA files; image data byte-identical; WebP flags
  and RIFF size; PNG CRCs; long (extended-length) IPTC fields kept; Extended
  XMP removed together with the main packet that references it.
- Robustness: 1,000 seeded, truncated or bit-flipped JPEG, PNG, WebP and C2PA
  files never crash inspection, and every file the cleaner produces from them
  can be inspected again (`tests/unit/robustness.test.ts`).
- SHA-256 test vector, JPEG quality estimation.
- Architecture guard: no API routes or server actions, no network calls, no
  remote hosts in source, CSP consistency across hosting configs.

**End-to-end (Playwright, 14 tests, Chromium)**
- Inspecting an image produces **no request with a body, no non-GET request
  and no cross-origin request** (recorded at the browser level, including
  workers). The indicator shows the local-processing message, and the in-browser
  SHA-256 matches Node's.
- CSP is delivered as a header and appears before the first script; a
  cross-origin POST with a Blob body is refused.
- Real C2PA manifests validate as *Valid*; a bad signature shows *Invalid*.
- Remote manifests are never fetched.
- The Facebook investigation tab and PDF export (`%PDF-` header) work.
- The cleaner produces a separate file with a different hash; the downloaded
  file has no GPS or author data; the original is unchanged; decoded pixels
  are identical.
- C2PA files require acknowledgement, keep the manifest, and disable
  re-encoding. Removing AI declarations shows a disclosure notice.
- A recorded SynthID result survives "Re-run" and carries over to a lossless
  cleaned copy, without being reported as a removed declaration.
- Recording a SynthID result from Google's checker updates the module, assessment and investigation, with no network request made by PixelProof.
- Clear session resets the workspace.
- The app works offline after the first visit.
