/**
 * WebP encoding with libwebp compiled to WebAssembly (@jsquash/webp), so
 * lossless mode is real libwebp lossless and it works in every browser,
 * including Safari, which can't encode WebP natively.
 * The .wasm is self-hosted under /vendor/webp (scripts/copy-vendor.mjs).
 */
import encode, { init } from "@jsquash/webp/encode";
import { fitToSize } from "./fit";
import { decodeBitmap, pixelsOf } from "./raster";
import type { WebpOptions } from "./types";

let ready: Promise<unknown> | null = null;

function initEncoder(base: string) {
  ready ??= init({ locateFile: (file: string) => `${base}/vendor/webp/${file}` }).catch((e) => {
    ready = null;
    throw new Error(`The WebP encoder failed to load (${e instanceof Error ? e.message : e}).`);
  });
  return ready;
}

async function encodeWebp(img: ImageData, lossless: boolean, quality: number): Promise<Uint8Array> {
  const buf = await encode(img, lossless ? { lossless: 1, quality: 75, method: 4 } : { quality, method: 4, use_sharp_yuv: 1 });
  return new Uint8Array(buf);
}

export interface WebpResult {
  bytes: Uint8Array;
  width: number;
  height: number;
  note: string;
}

export async function toWebp(blob: Blob, o: WebpOptions, base: string, onStep?: (msg: string) => void): Promise<WebpResult> {
  await initEncoder(base);
  const bmp = await decodeBitmap(blob);
  try {
    if (o.mode === "lossless") {
      onStep?.("Encoding lossless");
      const img = await pixelsOf(bmp);
      return { bytes: await encodeWebp(img, true, 100), width: img.width, height: img.height, note: "lossless" };
    }

    if (o.mode === "resize") {
      const factor = o.maxWidth ? Math.min(1, o.maxWidth / bmp.width) : Math.min(1, Math.max(0.01, o.scale));
      const img = await pixelsOf(bmp, bmp.width * factor, bmp.height * factor);
      onStep?.("Encoding");
      return { bytes: await encodeWebp(img, false, o.quality), width: img.width, height: img.height, note: `quality ${o.quality}` };
    }

    // "fit": search quality (and, if needed, size) for the largest file under the budget.
    let cached: { scale: number; img: ImageData } | null = null;
    const at = async (scale: number) => {
      if (cached?.scale !== scale) cached = { scale, img: await pixelsOf(bmp, bmp.width * scale, bmp.height * scale) };
      return cached.img;
    };
    const fit = await fitToSize(async (q, scale) => encodeWebp(await at(scale), false, q), o.targetBytes, { onStep });
    const img = await at(fit.scale);
    const note = fit.scale < 1 ? `quality ${fit.quality}, resized to fit` : `quality ${fit.quality}`;
    return { bytes: fit.bytes, width: img.width, height: img.height, note };
  } finally {
    bmp.close();
  }
}
