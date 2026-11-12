/**
 * Worker-side inspection: format detection, hashing, metadata adapters and
 * pixel analysis. DOM-free; runs in the inspection worker (or on the main
 * thread as a fallback when workers are unavailable).
 */
import type { ImageFormat, ModuleResult, PixelAnalysis } from "@/types/inspection";
import { sha256Hex } from "@/lib/hashing/sha256";
import { detectFormat, readDimensions } from "@/lib/processing/format";
import type { StructureEntry } from "@/lib/processing/extract";
import { analyzePixels } from "@/lib/processing/pixel-analysis";
import { buildContext } from "./context";
import { scanC2paNative, type NativeC2paScan } from "./c2pa/native";
import { errorResult } from "./findings";
import { WORKER_ADAPTERS } from "./registry";

export interface CoreInspectionResult {
  format: ImageFormat;
  width?: number;
  height?: number;
  sha256: string;
  modules: ModuleResult[];
  nativeC2pa: NativeC2paScan;
  bestEffort: boolean;
  hasAnyMetadata: boolean;
  structure: StructureEntry[];
  warnings: string[];
  parseError?: string;
  pixel: PixelAnalysis;
}

export type ProgressFn = (step: string, fraction: number) => void;

export async function inspectCore(
  bytes: Uint8Array,
  mimeType: string,
  options: { pixel: boolean; ela: boolean },
  onProgress: ProgressFn = () => undefined,
): Promise<CoreInspectionResult> {
  onProgress("Computing SHA-256", 0.05);
  const sha256 = await sha256Hex(bytes);

  onProgress("Identifying format", 0.15);
  const format = detectFormat(bytes);
  const dims = readDimensions(bytes, format);

  onProgress("Parsing metadata containers", 0.25);
  const ctx = await buildContext(bytes, format);

  const modules: ModuleResult[] = [];
  let i = 0;
  for (const adapter of WORKER_ADAPTERS) {
    onProgress(`Running ${adapter.title}`, 0.3 + (0.3 * i) / WORKER_ADAPTERS.length);
    const t0 = performance.now();
    try {
      const r = adapter.run(ctx);
      r.durationMs = Math.round(performance.now() - t0);
      modules.push(r);
    } catch (e) {
      modules.push(errorResult({ id: adapter.id, title: adapter.title }, e));
    }
    i += 1;
  }

  const nativeC2pa = scanC2paNative(ctx.blocks);
  const b = ctx.blocks;
  const hasAnyMetadata = !!(b.exif || b.xmp || b.photoshopIrb || b.jumbf.length || b.comments.length ||
    b.pngText.length);

  let pixel: PixelAnalysis = { decoded: false, notes: [] };
  if (options.pixel) {
    onProgress("Analysing pixels", 0.7);
    try {
      const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mimeType || "application/octet-stream" });
      pixel = await analyzePixels(blob, format, bytes, { ela: options.ela });
    } catch (e) {
      pixel = { decoded: false, notes: [], error: e instanceof Error ? e.message : String(e) };
    }
  }
  onProgress("Finalising", 0.95);

  return {
    format,
    width: dims?.width ?? pixel.width,
    height: dims?.height ?? pixel.height,
    sha256,
    modules,
    nativeC2pa,
    bestEffort: b.bestEffort,
    hasAnyMetadata,
    structure: b.structure,
    warnings: b.warnings,
    parseError: b.parseError,
    pixel,
  };
}
