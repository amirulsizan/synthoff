/**
 * Worker singletons. The `new Worker(new URL(...), import.meta.url)` pattern
 * lets the bundler emit each worker as a same-origin static asset.
 */
import type { CleanOptions, CleanResult } from "@/lib/metadata-cleaner/options";
import type { CoreInspectionResult } from "@/lib/inspection/engine-core";
import type { PixelDiff } from "./pixel-analysis";
import { WorkerRpc, workersSupported } from "./worker-client";

let inspection: WorkerRpc | null = null;
let cleaner: WorkerRpc | null = null;

function inspectionRpc(): WorkerRpc {
  inspection ??= new WorkerRpc(
    () => new Worker(new URL("../../workers/image-inspection.worker.ts", import.meta.url), { type: "module", name: "pixelproof-inspection" }),
  );
  return inspection;
}

function cleanerRpc(): WorkerRpc {
  cleaner ??= new WorkerRpc(
    () => new Worker(new URL("../../workers/metadata-cleaner.worker.ts", import.meta.url), { type: "module", name: "pixelproof-cleaner" }),
  );
  return cleaner;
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

export async function runPixelDiff(a: Blob, b: Blob): Promise<PixelDiff> {
  if (!workersSupported()) {
    const { diffPixels } = await import("./pixel-analysis");
    return diffPixels(a, b);
  }
  return inspectionRpc().call<PixelDiff>({ type: "pixel-diff", a, b });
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
  inspection = null;
  cleaner = null;
}
