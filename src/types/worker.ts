import type { CoreInspectionResult } from "@/lib/inspection/engine-core";
import type { CleanOptions, CleanResult } from "@/lib/metadata-cleaner/options";
import type { PixelDiff } from "@/lib/processing/pixel-analysis";

export type InspectionWorkerRequest =
  | { type: "inspect"; id: number; buffer: ArrayBuffer; mimeType: string; options: { pixel: boolean; ela: boolean } }
  | { type: "pixel-diff"; id: number; a: Blob; b: Blob };

export type CleanerWorkerRequest = {
  type: "clean";
  id: number;
  buffer: ArrayBuffer;
  options: CleanOptions;
  hasC2pa: boolean;
};

export type WorkerResponse<T> =
  | { type: "progress"; id: number; step: string; fraction: number }
  | { type: "result"; id: number; result: T }
  | { type: "error"; id: number; message: string };

export type InspectResponse = CoreInspectionResult;
export type DiffResponse = PixelDiff;
export type CleanResponse = CleanResult;
