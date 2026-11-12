#!/usr/bin/env node
/**
 * Post-build hardening for the static export in out/:
 *  1. Moves the CSP <meta> tag to the very top of <head> in every HTML file,
 *     so the policy is active before any script element is parsed.
 *     Fails the build if any page lacks the policy.
 *  2. Writes host header configs (out/_headers for Netlify / Cloudflare Pages,
 *     out/serve.json for `npm start`) carrying the CSP as an HTTP header, which
 *     also covers Web Worker scripts and adds frame-ancestors.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "out");
const META_RE = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"\s*\/?>/i;
const CHARSET_RE = /<meta charSet="utf-8"\s*\/?>/i;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".html") ? [p] : [];
  });
}

const decode = (s) => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
let csp = null;
let count = 0;
for (const file of walk(out)) {
  let html = readFileSync(file, "utf8");
  const m = html.match(META_RE);
  if (!m) {
    console.error(`[postbuild] ${file} has no Content-Security-Policy meta tag`);
    process.exit(1);
  }
  csp ??= decode(m[1]);
  html = html.replace(m[0], "");
  if (!CHARSET_RE.test(html)) {
    console.error(`[postbuild] ${file} has no charset meta tag`);
    process.exit(1);
  }
  html = html.replace(CHARSET_RE, (c) => `${c}${m[0]}`);
  writeFileSync(file, html);
  count += 1;
}

const headerCsp = `${csp}; frame-ancestors 'none'`;
const headers = {
  "Content-Security-Policy": headerCsp,
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), interest-cohort=()",
};

writeFileSync(
  join(out, "_headers"),
  `/*\n${Object.entries(headers).map(([k, v]) => `  ${k}: ${v}`).join("\n")}\n`,
);
writeFileSync(
  join(out, "serve.json"),
  JSON.stringify({ headers: [{ source: "**/*", headers: Object.entries(headers).map(([key, value]) => ({ key, value })) }] }, null, 2),
);
// 3. Precache every build asset in the service worker so lazily loaded chunks
//    (workers, the C2PA SDK, jsPDF) are available offline.
const staticDir = join(out, "_next", "static");
const listAll = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? listAll(p) : [p];
  });
const assets = listAll(staticDir)
  .filter((p) => !p.endsWith(".map"))
  .map((p) => p.slice(out.length + 1).split("\\").join("/"));
const buildId = createHash("sha256").update(assets.join("|")).digest("hex").slice(0, 12);
const swPath = join(out, "sw.js");
const sw = readFileSync(swPath, "utf8");
if (!sw.includes("/*__BUILD_ASSETS__*/")) {
  console.error("[postbuild] sw.js is missing the __BUILD_ASSETS__ placeholder");
  process.exit(1);
}
writeFileSync(
  swPath,
  sw.replace("/*__BUILD_ASSETS__*/", assets.map((a) => JSON.stringify(a)).join(",")).replace('const BUILD_ID = "dev";', `const BUILD_ID = "${buildId}";`),
);
const sitemapLine = readFileSync(join(out, "robots.txt"), "utf8").match(/^Sitemap: (.*)$/m);
console.log(sitemapLine ? `[postbuild] SEO: sitemap at ${sitemapLine[1]}` : "[postbuild] SEO: robots.txt disallows indexing (non-production build)");
console.log(`[postbuild] CSP hoisted in ${count} HTML files; wrote _headers and serve.json; precache ${assets.length} assets (build ${buildId})`);
