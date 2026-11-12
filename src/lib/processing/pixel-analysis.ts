/**
 * Pixel-level analysis (runs in a Web Worker with OffscreenCanvas).
 *
 * These measurements are descriptive. None of them detect AI generation or
 * invisible watermarks, and the UI says so.
 */
import type { ImageFormat, PixelAnalysis } from "@/types/inspection";
import { parseJpeg, readQuantTables } from "./containers/jpeg";
import { estimateJpegQuality } from "./jpeg-quality";

const MAX_ELA_PIXELS = 16_000_000;
const MAX_STATS_SAMPLES = 250_000;

export function jpegQualityInfo(bytes: Uint8Array): { quality?: number; tables: number } {
  try {
    const tables = readQuantTables(bytes, parseJpeg(bytes));
    return { quality: tables[0] ? estimateJpegQuality(tables[0]) : undefined, tables: tables.length };
  } catch {
    return { tables: 0 };
  }
}

function canDecode(): boolean {
  return typeof createImageBitmap === "function" && typeof OffscreenCanvas === "function";
}

export async function analyzePixels(
  blob: Blob,
  format: ImageFormat,
  bytes: Uint8Array,
  options: { ela: boolean },
): Promise<PixelAnalysis> {
  const result: PixelAnalysis = { decoded: false, notes: [] };
  if (format === "jpeg") {
    const q = jpegQualityInfo(bytes);
    result.jpegQualityEstimate = q.quality;
    result.jpegQuantTables = q.tables;
  }
  if (!canDecode()) {
    result.error = "This browser cannot decode images inside a worker (OffscreenCanvas unavailable).";
    return result;
  }
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    result.error = "Your browser could not decode this image format, so pixel-level analysis was skipped.";
    return result;
  }
  try {
    const { width, height } = bitmap;
    result.decoded = true;
    result.width = width;
    result.height = height;
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("2D canvas unavailable");
    ctx.drawImage(bitmap, 0, 0);
    const data = ctx.getImageData(0, 0, width, height).data;

    // Sampled statistics
    const total = width * height;
    const step = Math.max(1, Math.floor(total / MAX_STATS_SAMPLES));
    const colors = new Set<number>();
    let n = 0;
    let sum = 0;
    let sumSq = 0;
    let alpha = false;
    for (let i = 0; i < total; i += step) {
      const o = i * 4;
      const r = data[o];
      const g = data[o + 1];
      const b = data[o + 2];
      if (data[o + 3] < 255) alpha = true;
      colors.add((r << 16) | (g << 8) | b);
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sum += y;
      sumSq += y * y;
      n += 1;
    }
    const mean = sum / n;
    result.sampleSize = n;
    result.sampledUniqueColors = colors.size;
    result.hasAlphaChannelData = alpha;
    result.meanLuminance = Math.round(mean * 10) / 10;
    result.luminanceStdDev = Math.round(Math.sqrt(Math.max(0, sumSq / n - mean * mean)) * 10) / 10;

    if (options.ela && format === "jpeg") {
      if (total > MAX_ELA_PIXELS) {
        result.notes.push("Error Level Analysis was skipped because the image exceeds 16 megapixels.");
      } else {
        await errorLevelAnalysis(canvas, data, width, height, result);
      }
    } else if (options.ela) {
      result.notes.push("Error Level Analysis applies to JPEG files only.");
    }
  } finally {
    bitmap.close();
  }
  return result;
}

async function errorLevelAnalysis(
  canvas: OffscreenCanvas,
  original: Uint8ClampedArray,
  width: number,
  height: number,
  result: PixelAnalysis,
): Promise<void> {
  const recompressed = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
  const bmp = await createImageBitmap(recompressed);
  try {
    const c2 = new OffscreenCanvas(width, height);
    const ctx2 = c2.getContext("2d", { willReadFrequently: true });
    if (!ctx2) return;
    ctx2.drawImage(bmp, 0, 0);
    const re = ctx2.getImageData(0, 0, width, height);
    const d = re.data;
    let max = 0;
    let sum = 0;
    const diff = new Uint8Array(width * height);
    for (let i = 0, p = 0; i < d.length; i += 4, p += 1) {
      const v = Math.max(Math.abs(original[i] - d[i]), Math.abs(original[i + 1] - d[i + 1]), Math.abs(original[i + 2] - d[i + 2]));
      diff[p] = v;
      if (v > max) max = v;
      sum += v;
    }
    const scale = max > 0 ? Math.min(25, 255 / max) : 1;
    for (let i = 0, p = 0; i < d.length; i += 4, p += 1) {
      const v = Math.min(255, diff[p] * scale);
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
    ctx2.putImageData(re, 0, 0);
    result.elaImage = await c2.convertToBlob({ type: "image/png" });
    result.elaMaxDifference = max;
    result.elaMeanDifference = Math.round((sum / (width * height)) * 100) / 100;
    result.notes.push(
      "Error Level Analysis re-saves the image at 90% JPEG quality and visualises how much each area changes. Uneven brightness can come from edits, text, sharp edges or different compression histories. It is not an AI detector and cannot reveal watermarks.",
    );
  } finally {
    bmp.close();
  }
}

export interface PixelDiff {
  comparable: boolean;
  reason?: string;
  identical?: boolean;
  differingPixels?: number;
  totalPixels?: number;
  meanAbsoluteDifference?: number;
  maxDifference?: number;
}

/** Compare decoded pixels of two images (after the browser applies orientation). */
export async function diffPixels(a: Blob, b: Blob): Promise<PixelDiff> {
  if (!canDecode()) return { comparable: false, reason: "OffscreenCanvas unavailable in this browser." };
  let ba: ImageBitmap | null = null;
  let bb: ImageBitmap | null = null;
  try {
    ba = await createImageBitmap(a);
    bb = await createImageBitmap(b);
    if (ba.width !== bb.width || ba.height !== bb.height) {
      return { comparable: false, reason: `Dimensions differ (${ba.width}×${ba.height} vs ${bb.width}×${bb.height}).` };
    }
    const w = ba.width;
    const h = ba.height;
    if (w * h > 40_000_000) return { comparable: false, reason: "Images are too large to compare in the browser." };
    const read = (bmp: ImageBitmap) => {
      const c = new OffscreenCanvas(w, h);
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(bmp, 0, 0);
      return ctx.getImageData(0, 0, w, h).data;
    };
    const da = read(ba);
    const db = read(bb);
    let differing = 0;
    let sum = 0;
    let max = 0;
    for (let i = 0; i < da.length; i += 4) {
      const v = Math.max(
        Math.abs(da[i] - db[i]),
        Math.abs(da[i + 1] - db[i + 1]),
        Math.abs(da[i + 2] - db[i + 2]),
        Math.abs(da[i + 3] - db[i + 3]),
      );
      if (v) differing += 1;
      sum += v;
      if (v > max) max = v;
    }
    return {
      comparable: true,
      identical: differing === 0,
      differingPixels: differing,
      totalPixels: w * h,
      meanAbsoluteDifference: Math.round((sum / (w * h)) * 1000) / 1000,
      maxDifference: max,
    };
  } catch (e) {
    return { comparable: false, reason: e instanceof Error ? e.message : "Could not decode one of the images." };
  } finally {
    ba?.close();
    bb?.close();
  }
}
