# C2PA test fixtures

These JPEGs are public test fixtures from the official C2PA Rust SDK repository
(`contentauth/c2pa-rs`, `sdk/tests/fixtures/`, MIT / Apache-2.0). They are used
only by the end-to-end tests to exercise real manifest validation in the browser.

| File | Purpose |
| --- | --- |
| `C.jpg` | Valid, embedded C2PA manifest (created) |
| `CA.jpg` | Valid manifest with an ingredient |
| `E-sig-CA.jpg` | Manifest whose claim signature fails validation |
| `cloud.jpg` | References a **remote** manifest; used to prove PixelProof never fetches it |

To refresh them:

```sh
for f in C.jpg CA.jpg E-sig-CA.jpg cloud.jpg; do
  curl -sSfL -o "tests/fixtures/c2pa/$f" \
    "https://raw.githubusercontent.com/contentauth/c2pa-rs/main/sdk/tests/fixtures/$f"
done
```

All other fixtures are generated programmatically by `tests/fixtures/builders.ts`.
