/**
 * Detection adapter registry. Each adapter is independent: a failure in one
 * never affects the others. Add new signals by registering another adapter.
 */
import type { ModuleId, ModuleResult } from "@/types/inspection";
import type { InspectionContext } from "./context";
import { inspectExif } from "./exif";
import { inspectIptc } from "./iptc";
import { inspectProvenance } from "./provenance";
import { inspectXmp } from "./xmp";

export interface WorkerAdapter {
  id: ModuleId;
  title: string;
  run(ctx: InspectionContext): ModuleResult;
}

/** Adapters that run inside the inspection Web Worker. */
export const WORKER_ADAPTERS: WorkerAdapter[] = [
  { id: "iptc", title: "IPTC metadata", run: inspectIptc },
  { id: "exif", title: "EXIF metadata", run: inspectExif },
  { id: "xmp", title: "XMP metadata", run: inspectXmp },
  { id: "provenance", title: "Additional provenance signals", run: inspectProvenance },
];

export interface ModuleCatalogEntry {
  id: ModuleId;
  letter: string;
  title: string;
  short: string;
  description: string;
  runtime: string;
}

/** Display order and descriptions for the UI. */
export const MODULE_CATALOG: ModuleCatalogEntry[] = [
  { id: "c2pa", short: "C2PA", letter: "A", title: "Content Credentials (C2PA)", runtime: "Official C2PA WebAssembly SDK · own worker",
    description: "Reads and validates embedded C2PA manifests: signer, actions, ingredients and AI declarations." },
  { id: "iptc", short: "IPTC", letter: "B", title: "IPTC metadata", runtime: "Native parser · inspection worker",
    description: "IPTC-IIM and IPTC Core/Extension fields, including Digital Source Type and the IPTC AI properties." },
  { id: "exif", short: "EXIF", letter: "C", title: "EXIF metadata", runtime: "Native TIFF/IFD parser · inspection worker",
    description: "Camera, software, dates, orientation, exposure and GPS fields." },
  { id: "xmp", short: "XMP", letter: "D", title: "XMP metadata", runtime: "Namespace-aware XML parser · inspection worker",
    description: "CreatorTool, dates, editing history and every declared namespace." },
  { id: "synthid", short: "SynthID", letter: "E", title: "SynthID watermark", runtime: "No local detector · opt-in check with Google's official SynthID Detector",
    description: "A watermark hidden in the pixels. It can't be checked on your device, but you can check it with Google's detector and record the result here." },
  { id: "provenance", short: "Other signals", letter: "F", title: "Additional provenance signals", runtime: "Pattern library · inspection worker",
    description: "Generation-parameter blocks, PNG text chunks, comments, TC260 AIGC labels and embedded manifests." },
];

export const MODULE_ORDER: ModuleId[] = MODULE_CATALOG.map((m) => m.id);
