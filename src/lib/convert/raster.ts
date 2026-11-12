/**
 * Browser-native decode, resample and PNG/JPEG encode. Works in a worker
 * (OffscreenCanvas) or on the main thread.
 */
import type { Rgba } from "./psd";

/** Hard ceiling so a huge input can't exhaust memory: 100 megapixels. */
export const MAX_PIXELS = 100_000_000;

export function assertSize(width: number, height: number): void {
  if (width * height > MAX_PIXELS) throw new Error(`This image is ${width}×${height}, larger than the 100-megapixel limit for in-browser conversion.`);
}

export async function decodeBitmap(blob: Blob): Promise<ImageBitmap> {
  try {
    // Applies EXIF orientation; keeps straight (non-premultiplied) alpha where supported.
    return await createImageBitmap(blob, { imageOrientation: "from-image", premultiplyAlpha: "none" });
  } catch {
    throw new Error("Your browser couldn't decode this image.");
  }
}

/** Read the pixels of a bitmap, optionally resampled to width × height. */
export async function pixelsOf(bmp: ImageBitmap, width = bmp.width, height = bmp.height): Promise<ImageData> {
  width = Math.max(1, Math.round(width));
  height = Math.max(1, Math.round(height));
  assertSize(width, height);
  let source: ImageBitmap = bmp;
  if (width !== bmp.width || height !== bmp.height) {
    source = await createImageBitmap(bmp, { resizeWidth: width, resizeHeight: height, resizeQuality: "high", premultiplyAlpha: "none" });
  }
  try {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("2D canvas unavailable.");
    ctx.drawImage(source, 0, 0);
    return ctx.getImageData(0, 0, width, height);
  } finally {
    if (source !== bmp) source.close();
  }
}

/** Encode RGBA pixels as PNG or JPEG. JPEG has no alpha, so it is flattened onto white. */
export async function encodeRaster(img: Rgba, format: "png" | "jpeg", quality: number): Promise<Uint8Array> {
  assertSize(img.width, img.height);
  const layer = new OffscreenCanvas(img.width, img.height);
  const lctx = layer.getContext("2d");
  if (!lctx) throw new Error("2D canvas unavailable.");
  lctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  let out = layer;
  if (format === "jpeg") {
    out = new OffscreenCanvas(img.width, img.height);
    const ctx = out.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, img.width, img.height);
    ctx.drawImage(layer, 0, 0);
  }
  const mime = format === "png" ? "image/png" : "image/jpeg";
  const blob = await out.convertToBlob({ type: mime, quality: format === "jpeg" ? quality : undefined });
  if (blob.type !== mime) throw new Error(`This browser can't encode ${format.toUpperCase()}.`);
  return new Uint8Array(await blob.arrayBuffer());
}
