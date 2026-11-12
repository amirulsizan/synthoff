/**
 * Robustness: damaged files must never crash the inspector or make the cleaner
 * emit a broken file. Mutations are deterministic (seeded) so failures repeat.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cleanImage, CleanError } from "@/lib/metadata-cleaner";
import type { CleanOptions } from "@/lib/metadata-cleaner/options";
import { inspectCore } from "@/lib/inspection/engine-core";
import { extractMetadataBlocks } from "@/lib/processing/extract";
import { detectFormat, FORMAT_MIME } from "@/lib/processing/format";
import { buildExif, buildIptcIrb, buildJpeg, buildPng, buildWebp, buildXmp, fakeJumbfApp11 } from "../fixtures/builders";

const ALL: CleanOptions = {
  gps: true, author: true, exif: false, xmpExtras: true, xmpAll: false, iptc: true, comments: true,
  output: "original", quality: 0.9, pixelDisruption: false, removeC2pa: false,
};

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mutate(src: Uint8Array, rand: () => number): Uint8Array {
  const b = src.slice();
  const mode = Math.floor(rand() * 4);
  if (mode === 0) return b.subarray(0, Math.max(12, Math.floor(rand() * b.length)));
  const flips = 1 + Math.floor(rand() * 8);
  for (let i = 0; i < flips; i += 1) {
    // Keep the magic bytes so the format is still detected and the parsers run.
    const at = 12 + Math.floor(rand() * (b.length - 12));
    b[at] = mode === 1 ? b[at] ^ (1 << Math.floor(rand() * 8)) : mode === 2 ? 0xff : Math.floor(rand() * 256);
  }
  return b;
}

const xmp = buildXmp({
  attrs: `xmp:CreatorTool="Midjourney" Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"`,
  elements: `<dc:creator><rdf:Seq><rdf:li>Jane</rdf:li></rdf:Seq></dc:creator><exif:GPSLatitude>51,30.0N</exif:GPSLatitude>`,
});
const exif = buildExif({ make: "Canon", model: "R5", artist: "Jane", serial: "1", gps: { lat: 1, lon: 2 }, orientation: 6, thumbnail: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]) });

const CORPUS: [string, Uint8Array][] = [
  ["jpeg", buildJpeg({ exif, xmp, irb: buildIptcIrb([[80, "Jane"], [120, "Caption"]]), comment: "parameters: steps 20", jumbf: fakeJumbfApp11() })],
  ["png", buildPng({ exif, xmp, text: [["parameters", "a cat, Steps: 20, Sampler: Euler"], ["Author", "Jane"]] })],
  ["webp", buildWebp({ exif, xmp })],
  ["c2pa-jpeg", new Uint8Array(readFileSync(join(__dirname, "..", "fixtures", "c2pa", "CA.jpg")))],
];

const ITERATIONS = 250;

describe("damaged files", () => {
  for (const [name, seed] of CORPUS) {
    it(`never crashes on mutated ${name} files`, async () => {
      const rand = rng(name.length * 7919 + seed.length);
      const failures: string[] = [];
      for (let i = 0; i < ITERATIONS; i += 1) {
        const bytes = mutate(seed, rand);
        const format = detectFormat(bytes);
        const where = `${name} #${i} (${bytes.length} bytes)`;
        try {
          await extractMetadataBlocks(bytes, format);
          await inspectCore(bytes.slice(), FORMAT_MIME[format], { pixel: false, ela: false });
        } catch (e) {
          failures.push(`${where} inspect: ${(e as Error).name}: ${(e as Error).message}`);
          continue;
        }
        try {
          const out = await cleanImage(bytes, ALL, { hasC2pa: false });
          // A cleaned file must itself be inspectable.
          await inspectCore(out.bytes.slice(), out.mimeType, { pixel: false, ela: false });
        } catch (e) {
          if (!(e instanceof CleanError) && !/Parse|Truncated|Missing|No image scan|Not a RIFF/i.test(`${(e as Error).name} ${(e as Error).message}`)) {
            failures.push(`${where} clean: ${(e as Error).name}: ${(e as Error).message}`);
          }
        }
      }
      expect(failures).toEqual([]);
    }, 60_000);
  }
});
