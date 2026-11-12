/**
 * Main-thread orchestrator. Runs the worker-side adapters and the C2PA SDK
 * in parallel, then assembles the final report. No network requests are made
 * with image data; everything stays in this browser tab.
 */
import {
  ENGINE_VERSION,
  type InspectionReport,
  type ModuleResult,
} from "@/types/inspection";
import { detectFormat, FORMAT_MIME } from "@/lib/processing/format";
import { runInspectionWorker } from "@/lib/processing/workers";
import { interpretC2pa } from "./c2pa/interpret";
import { c2paSupportsFormat, readC2paManifest } from "./c2pa/reader";
import { errorResult } from "./findings";
import { MODULE_ORDER } from "./registry";
import { buildSummary } from "./summary";
import { inspectSynthId } from "./synthid";

export interface InspectOptions {
  ela: boolean;
}

export type Progress = { step: string; fraction: number };

export const MAX_FILE_BYTES = 200 * 1024 * 1024;

export class UnsupportedFileError extends Error {}

export async function inspectFile(
  file: File | Blob,
  name: string,
  options: InspectOptions,
  onProgress: (p: Progress) => void = () => undefined,
): Promise<InspectionReport> {
  if (file.size === 0) throw new UnsupportedFileError("The file is empty.");
  if (file.size > MAX_FILE_BYTES) {
    throw new UnsupportedFileError(`The file is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB, which is the limit for in-browser inspection.`);
  }
  onProgress({ step: "Reading file locally", fraction: 0.02 });
  const head = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  const format = detectFormat(head);
  if (format === "unknown") {
    throw new UnsupportedFileError(
      "This file is not a recognised image format. PixelProof supports JPEG, PNG and WebP fully, and HEIC, AVIF, TIFF and GIF on a best-effort basis.",
    );
  }
  const mimeType = FORMAT_MIME[format];

  // C2PA SDK reads the Blob directly in its own worker; run it in parallel.
  const c2paPromise = c2paSupportsFormat(format)
    ? readC2paManifest(file, format)
    : Promise.resolve({ ok: false as const, error: "unsupported-format" });

  const buffer = await file.arrayBuffer();
  const core = await runInspectionWorker(buffer, mimeType, { pixel: true, ela: options.ela }, (step, fraction) =>
    onProgress({ step, fraction: 0.05 + fraction * 0.75 }),
  );

  onProgress({ step: "Validating Content Credentials", fraction: 0.85 });
  const c2paRead = await c2paPromise;
  let c2paModule: ModuleResult;
  try {
    c2paModule = interpretC2pa({
      store: c2paRead.ok ? c2paRead.store : null,
      native: core.nativeC2pa,
      sdkError: !c2paRead.ok && c2paRead.error !== "unsupported-format" ? c2paRead.error : undefined,
      unsupportedFormat: !c2paRead.ok && c2paRead.error === "unsupported-format",
      bestEffortContainer: core.bestEffort,
    });
  } catch (e) {
    c2paModule = errorResult({ id: "c2pa", title: "Content Credentials (C2PA)" }, e);
  }

  const partial = [c2paModule, ...core.modules];
  const synthid = inspectSynthId(partial.flatMap((m) => m.findings));
  const modules = [...partial, synthid].sort((a, b) => MODULE_ORDER.indexOf(a.id) - MODULE_ORDER.indexOf(b.id));

  onProgress({ step: "Building investigation summary", fraction: 0.95 });
  const summary = buildSummary(modules, core.hasAnyMetadata);

  const report: InspectionReport = {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    file: {
      name,
      size: file.size,
      mimeType: (file as File).type || mimeType,
      lastModified: (file as File).lastModified ?? Date.now(),
      format,
      width: core.width,
      height: core.height,
      sha256: core.sha256,
    },
    modules,
    pixel: core.pixel,
    summary,
    container: {
      structure: core.structure,
      warnings: core.warnings,
      parseError: core.parseError,
      bestEffort: core.bestEffort,
      hasAnyMetadata: core.hasAnyMetadata,
    },
    engineVersion: ENGINE_VERSION,
  };
  onProgress({ step: "Done", fraction: 1 });
  return report;
}
