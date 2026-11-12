/**
 * Worker singletons. The `new Worker(new URL(...), import.meta.url)` pattern
 * lets the bundler emit each worker as a same-origin static asset.
 */
import type { CleanOptions, CleanResult } from "@/lib/metadata-cleaner/options";
import type { CoreInspectionResult } from "@/lib/inspection/engine-core";
import type { ConvertWorkerRequest, ConvertWorkerResult } from "@/types/worker";
import { WorkerRpc, workersSupported } from "./worker-client";

let inspection: WorkerRpc | null = null;
let cleaner: WorkerRpc | null = null;
let converter: WorkerRpc | null = null;

function inspectionRpc(): WorkerRpc {
  inspection ??= new WorkerRpc(
    () => new Worker(new URL("../../workers/image-inspection.worker.ts", import.meta.url), { type: "module", name: "synthoff-inspection" }),
  );
  return inspection;
}

function cleanerRpc(): WorkerRpc {
  cleaner ??= new WorkerRpc(
    () => new Worker(new URL("../../workers/metadata-cleaner.worker.ts", import.meta.url), { type: "module", name: "synthoff-cleaner" }),
  );
  return cleaner;
}

function convertRpc(): WorkerRpc {
  converter ??= new WorkerRpc(
    () => new Worker(new URL("../../workers/convert.worker.ts", import.meta.url), { type: "module", name: "synthoff-convert" }),
  );
  return converter;
}

type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;

/** Run one Convert job (JPG/PNG → WebP or PSD → PNG/JPG) in the convert worker. */
export async function runConvertWorker(
  req: WithoutId<ConvertWorkerRequest>,
  onProgress?: (step: string) => void,
): Promise<ConvertWorkerResult> {
  if (!workersSupported()) {
    const { toWebp } = await import("@/lib/convert/webp");
    const { decodePsd } = await import("@/lib/convert/psd");
    const { encodeRaster } = await import("@/lib/convert/raster");
    if (req.type === "webp") return { ...(await toWebp(new Blob([req.buffer], { type: req.mime }), req.options, req.base, onProgress)), warnings: [] };
    const { image, warnings } = decodePsd(new Uint8Array(req.buffer));
    return { bytes: await encodeRaster(image, req.options.format, req.options.quality), width: image.width, height: image.height, note: "flattened image", warnings };
  }
  return convertRpc().call<ConvertWorkerResult>(req, [req.buffer], (step) => onProgress?.(step));
}

export async function runInspectionWorker(
  buffer: ArrayBuffer,
  mimeType: string,
  options: { pixel: boolean; ela: boolean },
  onProgress?: (step: string, fraction: number) => void,
): Promise<CoreInspectionResult> {
  if (!workersSupported()) {
    const { inspectCore } = await import("@/lib/inspection/engine-core");
    return inspectCore(new Uint8Array(buffer), mimeType, options, onProgress);
  }
  return inspectionRpc().call<CoreInspectionResult>({ type: "inspect", buffer, mimeType, options }, [buffer], onProgress);
}

export async function runCleanerWorker(
  buffer: ArrayBuffer,
  options: CleanOptions,
  hasC2pa: boolean,
): Promise<CleanResult> {
  if (!workersSupported()) {
    const { cleanImage } = await import("@/lib/metadata-cleaner");
    return cleanImage(new Uint8Array(buffer), options, { hasC2pa });
  }
  return cleanerRpc().call<CleanResult>({ type: "clean", buffer, options, hasC2pa }, [buffer]);
}

/** Terminate all workers, releasing any memory they hold. */
export function terminateWorkers(): void {
  inspection?.terminate();
  cleaner?.terminate();
  converter?.terminate();
  inspection = null;
  cleaner = null;
  converter = null;
}
