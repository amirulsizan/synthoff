/**
 * Static checks that guard the local-processing architecture against
 * regressions: no API routes, no server actions, no network calls in source,
 * and hosting configs that carry the same CSP as the app.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CSP_HEADER, CSP_DIRECTIVES } from "@/lib/privacy/csp";
import { isBinaryBody } from "@/lib/privacy/network-guard";

const root = join(__dirname, "..", "..");
const src = join(root, "src");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(tsx?|mjs|js)$/.test(n) ? [p] : [];
  });
}
const files = walk(src).filter((f) => !f.includes(`${join("components", "ui")}`));

describe("local-processing architecture", () => {
  it("has no API routes, route handlers or server actions", () => {
    expect(existsSync(join(src, "app", "api"))).toBe(false);
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      expect(text, f).not.toMatch(/^\s*["']use server["']/m);
      expect(f.endsWith("route.ts") || f.endsWith("route.tsx"), f).toBe(false);
    }
  });

  it("makes no network calls outside the guard and the self-hosted WASM loader", () => {
    const allowed = [join("privacy", "network-guard.ts")];
    for (const f of files) {
      if (allowed.some((a) => f.endsWith(a))) continue;
      const text = readFileSync(f, "utf8");
      expect(text, f).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|sendBeacon|new WebSocket|EventSource\(/);
    }
  });

  it("references no remote hosts in source", () => {
    // Official SynthID checkers: links the user opens in a new tab. They are
    // only ever used as <a href>, never fetched (enforced by the next test).
    const userOpenedLinks = ["https://synthid.com/", "https://gemini.google.com/"];
    // Footer credits: plain links in lib/site.ts, also never fetched.
    const creditLinks = ["https://amirulsizan.com/", "https://bongowiki.com/"];
    for (const f of files) {
      const text = readFileSync(f, "utf8").replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "");
      const urls = text.match(/https?:\/\/[^\s"'`)]+/g) ?? [];
      // Namespace URIs and vocabulary identifiers are identifiers, not endpoints.
      const endpoints = urls.filter((u) => !/(ns\.adobe\.com|purl\.org|w3\.org|iptc\.org|cipa\.jp|useplus\.org|gimp\.org|tc260\.org\.cn|c2pa\.org|ns\.google\.com|cv\.iptc\.org|schema\.org)/.test(u))
        // The site's own public URL comes from the build environment; localhost is the dev fallback.
        .filter((u) => !u.includes("${") && !/^http:\/\/localhost[:/]/.test(u));
      expect(endpoints.filter((u) => !userOpenedLinks.includes(u) && !creditLinks.includes(u)), f).toEqual([]);
      if (endpoints.some((u) => creditLinks.includes(u))) {
        expect(f.endsWith(join("lib", "site.ts")), `${f} may not reference credit links`).toBe(true);
      }
      if (endpoints.some((u) => userOpenedLinks.includes(u))) {
        expect(f.endsWith(join("synthid", "index.ts")), `${f} may not reference external checkers`).toBe(true);
      }
    }
  });

  it("restricts connections to the app's own origin", () => {
    expect(CSP_DIRECTIVES["connect-src"]).toEqual(["'self'"]);
    expect(CSP_DIRECTIVES["form-action"]).toEqual(["'none'"]);
  });

  it("ships hosting configs with the same CSP header", () => {
    const vercel = JSON.parse(readFileSync(join(root, "vercel.json"), "utf8"));
    const csp = vercel.headers[0].headers.find((h: { key: string }) => h.key === "Content-Security-Policy").value;
    expect(csp).toBe(CSP_HEADER);
  });

  it("treats binary request bodies as unsafe", () => {
    expect(isBinaryBody(new Blob([new Uint8Array([1])]))).toBe(true);
    expect(isBinaryBody(new Uint8Array([1]))).toBe(true);
    expect(isBinaryBody(new ArrayBuffer(4))).toBe(true);
    expect(isBinaryBody(new FormData())).toBe(true);
    expect(isBinaryBody("text")).toBe(false);
    expect(isBinaryBody(undefined)).toBe(false);
  });
});
