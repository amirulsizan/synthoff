/**
 * Renders the static brand images: src/app/opengraph-image.png and
 * apple-icon.png (Next serves them at the site root) and one share card per
 * tool in public/og/. Run after changing the brand:
 *   npm run brand:images
 * Static files are used instead of generated routes because a static export
 * writes generated images without a file extension.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createElement as h } from "react";
import { ImageResponse } from "next/og.js";

const root = join(import.meta.dirname, "..");
const font = (name) => readFileSync(join(root, "node_modules/geist/dist/fonts/geist-sans", name));
const fonts = [
  { name: "Geist", data: font("Geist-Regular.ttf"), weight: 400, style: "normal" },
  { name: "Geist", data: font("Geist-SemiBold.ttf"), weight: 600, style: "normal" },
  { name: "Geist", data: font("Geist-Bold.ttf"), weight: 700, style: "normal" },
];

const CORAL = "#ff5a36";
const INK = "#0f0f12";
const PAPER = "#f4f4f6";

const mark = (size, bg, fg, { tile = true } = {}) =>
  h("svg", { width: size, height: size, viewBox: tile ? "0 0 32 32" : "2 2 28 28" }, [
    tile && h("rect", { key: "r", width: 32, height: 32, rx: 8, fill: bg }),
    h("path", { key: "w", d: "M6 16.5c1.6-4.2 3.4-4.2 5 0s3.4 4.2 5 0 3.4-4.2 5 0 3.4 4.2 5 0", fill: "none", stroke: fg, strokeWidth: 2.2, strokeLinecap: "round" }),
    h("path", { key: "k", d: "M9.5 24.5 22.5 7.5", stroke: bg, strokeWidth: 5.5, strokeLinecap: "round" }),
    h("path", { key: "s", d: "M9.5 24.5 22.5 7.5", stroke: CORAL, strokeWidth: 2.4, strokeLinecap: "round" }),
  ]);

async function save(element, width, height, file) {
  const res = new ImageResponse(element, { width, height, fonts });
  const out = join(root, file);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, Buffer.from(await res.arrayBuffer()));
  console.log(`[brand-images] wrote ${file} (${width}×${height})`);
}

const PILLS = ["Synth Off", "Metadata Cleaner", "Inspect Image", "Convert"];

/** 1200×630 share card. `active` highlights one tool pill. */
const og = (headline, sub, active) =>
  h(
    "div",
    { style: { width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: INK, color: PAPER, fontFamily: "Geist" } },
    h("div", { style: { display: "flex", alignItems: "center", gap: 24 } }, [
      h("div", { key: "m", style: { display: "flex" } }, mark(88, PAPER, INK)),
      // Satori pads adjacent text runs; the negative margin joins the wordmark.
      h("div", { key: "t", style: { display: "flex", fontSize: 60, fontWeight: 700, letterSpacing: -1.5 } }, [
        h("div", { key: "a", style: { display: "flex" } }, "Synth"),
        h("div", { key: "b", style: { display: "flex", color: CORAL, marginLeft: -12 } }, "Off"),
      ]),
    ]),
    h("div", { style: { display: "flex", flexDirection: "column", gap: 22 } }, [
      h("div", { key: "h", style: { fontSize: 72, fontWeight: 700, lineHeight: 1.04, letterSpacing: -2.5, maxWidth: 1040 } }, headline),
      h("div", { key: "p", style: { fontSize: 30, color: "#a1a1aa", maxWidth: 980, lineHeight: 1.35 } }, sub),
    ]),
    h(
      "div",
      { style: { display: "flex", gap: 14 } },
      PILLS.map((t) =>
        h("div", { key: t, style: { display: "flex", padding: "12px 24px", borderRadius: 999, fontSize: 26, fontWeight: 600, ...(t === active ? { background: CORAL, color: "#ffffff", border: `2px solid ${CORAL}` } : { border: "2px solid #2e2e35", color: "#e4e4e7" }) } }, t),
      ),
    ),
  );

const PRIVATE = "Runs in your browser. Free, and nothing is uploaded.";

const apple = h(
  "div",
  { style: { width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#111114" } },
  mark(132, "#111114", "#ffffff", { tile: false }),
);

await save(og("Strip, clean, check and convert images.", "Metadata, Content Credentials, WebP, PSD and AI. " + PRIVATE, null), 1200, 630, "src/app/opengraph-image.png");
await save(og("Remove AI image metadata and Content Credentials.", "EXIF, IPTC AI labels, XMP, C2PA and prompts, plus pixel disruption. " + PRIVATE, "Synth Off"), 1200, 630, "public/og/synth-off.png");
await save(og("Remove metadata from photos, losslessly.", "GPS location, author details, EXIF, XMP and IPTC. JPEG, PNG and WebP. " + PRIVATE, "Metadata Cleaner"), 1200, 630, "public/og/cleaner.png");
await save(og("Check an image for AI metadata.", "C2PA Content Credentials, IPTC AI label, EXIF and XMP, explained. " + PRIVATE, "Inspect Image"), 1200, 630, "public/og/inspect.png");
await save(og("JPG & PNG to WebP. PSD & AI to PNG.", "Lossless, resized or fit to a file size. Batch conversion. " + PRIVATE, "Convert"), 1200, 630, "public/og/convert.png");
await save(apple, 180, 180, "src/app/apple-icon.png");
