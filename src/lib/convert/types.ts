/** Inputs Convert accepts, identified by file signature (never by extension). */
export type InputKind = "jpeg" | "png" | "psd" | "ai";

export type WebpMode = "lossless" | "resize" | "fit";

export interface WebpOptions {
  mode: WebpMode;
  /** 0–100, lossy quality for "resize". */
  quality: number;
  /** "resize": scale factor (0–1]. Ignored when `maxWidth` is set. */
  scale: number;
  /** "resize": optional width in pixels; height follows the aspect ratio. Never upscales. */
  maxWidth?: number;
  /** "fit": the largest allowed file size in bytes. */
  targetBytes: number;
}

export interface DesignOptions {
  format: "png" | "jpeg";
  /** 0–1, JPEG only. */
  quality: number;
  /** .ai only: render scale relative to the artboard's size in points (1 = 72 dpi). */
  aiScale: number;
}

export interface ConvertedFile {
  name: string;
  bytes: Uint8Array;
  mime: string;
  width: number;
  height: number;
  /** Short human summary, e.g. "quality 72" or "artboard 2 of 3". */
  note?: string;
  warnings: string[];
}

export const MIME = { webp: "image/webp", png: "image/png", jpeg: "image/jpeg" } as const;
export const EXT = { webp: "webp", png: "png", jpeg: "jpg" } as const;
