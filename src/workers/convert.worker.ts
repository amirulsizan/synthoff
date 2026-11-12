/// <reference lib="webworker" />
/**
 * Convert worker: JPG/PNG → WebP (libwebp WASM) and PSD → PNG/JPG.
 * Receives file bytes via postMessage and returns the new file. No network I/O
 * except loading the self-hosted encoder .wasm from this origin.
 */
import { decodePsd } from "@/lib/convert/psd";
import { encodeRaster } from "@/lib/convert/raster";
import { toWebp } from "@/lib/convert/webp";
import type { ConvertWorkerRequest, ConvertWorkerResult, WorkerResponse } from "@/types/worker";

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (event: MessageEvent<ConvertWorkerRequest>) => {
  const msg = event.data;
  const progress = (step: string) => ctx.postMessage({ type: "progress", id: msg.id, step, fraction: 0 } satisfies WorkerResponse<never>);
  try {
    let result: ConvertWorkerResult;
    if (msg.type === "webp") {
      const out = await toWebp(new Blob([msg.buffer], { type: msg.mime }), msg.options, msg.base, progress);
      result = { ...out, warnings: [] };
    } else {
      progress("Reading Photoshop file");
      const { image, warnings } = decodePsd(new Uint8Array(msg.buffer));
      progress(`Encoding ${msg.options.format.toUpperCase()}`);
      const bytes = await encodeRaster(image, msg.options.format, msg.options.quality);
      result = { bytes, width: image.width, height: image.height, note: "flattened image", warnings };
    }
    ctx.postMessage({ type: "result", id: msg.id, result } satisfies WorkerResponse<ConvertWorkerResult>, [result.bytes.buffer as ArrayBuffer]);
  } catch (e) {
    ctx.postMessage({ type: "error", id: msg.id, message: e instanceof Error ? e.message : String(e) } satisfies WorkerResponse<never>);
  }
};
