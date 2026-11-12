import type { CoreInspectionResult } from "@/lib/inspection/engine-core";
import type { CleanOptions, CleanResult } from "@/lib/metadata-cleaner/options";
import type { DesignOptions, WebpOptions } from "@/lib/convert/types";

export type InspectionWorkerRequest = { type: "inspect"; id: number; buffer: ArrayBuffer; mimeType: string; options: { pixel: boolean; ela: boolean } };

export type CleanerWorkerRequest = {
  type: "clean";
  id: number;
  buffer: ArrayBuffer;
  options: CleanOptions;
  hasC2pa: boolean;
};

export type ConvertWorkerRequest =
  | { type: "webp"; id: number; buffer: ArrayBuffer; mime: string; base: string; options: WebpOptions }
  | { type: "psd"; id: number; buffer: ArrayBuffer; base: string; options: DesignOptions };

export interface ConvertWorkerResult {
  bytes: Uint8Array;
  width: number;
  height: number;
  note: string;
  warnings: string[];
}

export type WorkerResponse<T> =
  | { type: "progress"; id: number; step: string; fraction: number }
  | { type: "result"; id: number; result: T }
  | { type: "error"; id: number; message: string };

export type InspectResponse = CoreInspectionResult;
export type CleanResponse = CleanResult;
