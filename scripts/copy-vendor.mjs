#!/usr/bin/env node
/**
 * Copies WebAssembly binaries and runtime assets from node_modules into
 * public/vendor so everything is self-hosted (no CDN). Runs automatically
 * before dev and build.
 *
 *   vendor/c2pa/    C2PA SDK (Inspect)
 *   vendor/webp/    libwebp encoder (Convert)
 *   vendor/pdfjs/   pdf.js worker, fonts, CMaps, wasm decoders, ICC profiles (Convert: .ai files)
 */
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const vendor = join(root, "public", "vendor");

function pkg(name) {
  try {
    return dirname(require.resolve(`${name}/package.json`, { paths: [root] }));
  } catch {
    console.error(`[copy-vendor] ${name} is not installed. Run \`npm install\` first.`);
    process.exit(1);
  }
}

function copy(from, to) {
  if (!existsSync(from)) {
    console.error(`[copy-vendor] Missing ${from}`);
    process.exit(1);
  }
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, to, { recursive: true });
}

// C2PA
copy(join(pkg("@contentauth/c2pa-web"), "dist", "resources", "c2pa_bg.wasm"), join(vendor, "c2pa", "c2pa_bg.wasm"));

// libwebp (SIMD and baseline builds; the encoder picks one at runtime)
const webp = join(pkg("@jsquash/webp"), "codec", "enc");
for (const f of ["webp_enc.wasm", "webp_enc_simd.wasm"]) copy(join(webp, f), join(vendor, "webp", f));

// pdf.js
const pdfjs = pkg("pdfjs-dist");
copy(join(pdfjs, "build", "pdf.worker.min.mjs"), join(vendor, "pdfjs", "pdf.worker.min.mjs"));
for (const dir of ["standard_fonts", "cmaps", "wasm", "iccs"]) copy(join(pdfjs, dir), join(vendor, "pdfjs", dir));

console.log("[copy-vendor] C2PA, libwebp and pdf.js assets copied to public/vendor/");
