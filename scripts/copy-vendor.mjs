#!/usr/bin/env node
/**
 * Copies the C2PA WebAssembly binary from node_modules into public/vendor so
 * it is self-hosted (no CDN). Runs automatically before dev and build.
 */
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

let pkgDir;
try {
  pkgDir = dirname(require.resolve("@contentauth/c2pa-web/package.json", { paths: [root] }));
} catch {
  console.error("[copy-vendor] @contentauth/c2pa-web is not installed. Run `npm install` first.");
  process.exit(1);
}

const src = join(pkgDir, "dist", "resources", "c2pa_bg.wasm");
const outDir = join(root, "public", "vendor", "c2pa");
if (!existsSync(src)) {
  console.error(`[copy-vendor] Missing ${src}`);
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });
copyFileSync(src, join(outDir, "c2pa_bg.wasm"));
console.log("[copy-vendor] C2PA WASM copied to public/vendor/c2pa/");
