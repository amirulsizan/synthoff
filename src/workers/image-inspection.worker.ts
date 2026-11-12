/// <reference lib="webworker" />
/**
 * Image inspection worker. Receives image bytes via postMessage (transferred,
 * never copied to any server), runs every metadata adapter and the pixel
 * analysis, and posts the result back. This worker performs no network I/O.
 */
import { inspectCore } from "@/lib/inspection/engine-core";
import { diffPixels } from "@/lib/processing/pixel-analysis";
import type { InspectionWorkerRequest, WorkerResponse } from "@/types/worker";

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (event: MessageEvent<InspectionWorkerRequest>) => {
  const msg = event.data;
  const post = (r: WorkerResponse<unknown>, transfer: Transferable[] = []) => ctx.postMessage(r, transfer);
  try {
    if (msg.type === "inspect") {
      const bytes = new Uint8Array(msg.buffer);
      const result = await inspectCore(bytes, msg.mimeType, msg.options, (step, fraction) =>
        post({ type: "progress", id: msg.id, step, fraction }),
      );
      post({ type: "result", id: msg.id, result });
    } else if (msg.type === "pixel-diff") {
      post({ type: "result", id: msg.id, result: await diffPixels(msg.a, msg.b) });
    }
  } catch (e) {
    post({ type: "error", id: msg.id, message: e instanceof Error ? e.message : String(e) });
  }
};
