/// <reference lib="webworker" />
/**
 * Metadata cleaner worker. Produces a new, separate file from a copy of the
 * input bytes. Performs no network I/O.
 */
import { cleanImage } from "@/lib/metadata-cleaner";
import type { CleanerWorkerRequest, WorkerResponse } from "@/types/worker";

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (event: MessageEvent<CleanerWorkerRequest>) => {
  const msg = event.data;
  try {
    ctx.postMessage({ type: "progress", id: msg.id, step: "Rewriting metadata", fraction: 0.3 } satisfies WorkerResponse<never>);
    const result = await cleanImage(new Uint8Array(msg.buffer), msg.options, { hasC2pa: msg.hasC2pa });
    const buffer = result.bytes.buffer as ArrayBuffer;
    ctx.postMessage({ type: "result", id: msg.id, result } satisfies WorkerResponse<typeof result>, [buffer]);
  } catch (e) {
    ctx.postMessage({ type: "error", id: msg.id, message: e instanceof Error ? e.message : String(e) } satisfies WorkerResponse<never>);
  }
};
