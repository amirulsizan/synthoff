/**
 * Metadata cleaning engine. Produces a *separate* output; the input bytes are
 * never modified.
 *
 * - "original" output: lossless container rewrite (JPEG/PNG/WebP).
 * - jpeg/png/webp output: re-encode pixels with OffscreenCanvas. Refused when
 *   the file carries Content Credentials, because re-encoding would discard
 *   the signed provenance record.
 */
import type { ImageFormat } from "@/types/inspection";
import { detectFormat, FORMAT_MIME } from "@/lib/processing/format";
import { parseJpeg } from "@/lib/processing/containers/jpeg";
import { parsePng } from "@/lib/processing/containers/png";
import { parseWebp } from "@/lib/processing/containers/webp";
import { cleanJpegBytes, cleanPngBytes, cleanWebpBytes, type FormatCleanOutput } from "./formats";
import type { CleanOptions, CleanResult } from "./options";

export class CleanError extends Error {}

const EXT: Record<string, string> = { jpeg: "jpg", png: "png", webp: "webp" };

export async function cleanImage(
  input: Uint8Array,
  options: CleanOptions,
  context: { hasC2pa: boolean },
): Promise<CleanResult> {
  const format = detectFormat(input);
  if (options.output !== "original") {
    if (context.hasC2pa) {
      throw new CleanError(
        "This file carries Content Credentials. Converting it would discard the signed provenance record, so PixelProof only offers the lossless option for this file.",
      );
    }
    return reencode(input, format, options);
  }
  // Work on a copy so the caller's buffer is guaranteed untouched.
  const bytes = input.slice();
  let out: FormatCleanOutput;
  switch (format) {
    case "jpeg":
      out = cleanJpegBytes(bytes, options);
      break;
    case "png":
      out = await cleanPngBytes(bytes, options);
      break;
    case "webp":
      out = cleanWebpBytes(bytes, options);
      break;
    default:
      throw new CleanError(`Lossless metadata cleaning supports JPEG, PNG and WebP. This file is ${format.toUpperCase()}.`);
  }
  verifyContainer(out.bytes, format);
  const warnings = [...out.warnings];
  if (context.hasC2pa && out.actions.length) {
    warnings.unshift(
      "Content Credentials were preserved, not removed or re-signed. Because the file bytes changed, C2PA validators will now report that the credentials no longer match this file. Keep the original if you need valid credentials.",
    );
  }
  return {
    bytes: out.bytes,
    mimeType: FORMAT_MIME[format],
    extension: EXT[format],
    actions: out.actions.length ? out.actions : [{ category: "None", description: "No matching metadata was found; the output is identical to the input." }],
    preserved: [...out.preserved],
    warnings,
    lossless: true,
  };
}

function verifyContainer(bytes: Uint8Array, format: ImageFormat): void {
  try {
    if (format === "jpeg") parseJpeg(bytes);
    else if (format === "png") parsePng(bytes);
    else if (format === "webp") parseWebp(bytes);
  } catch (e) {
    throw new CleanError(`Self-check failed: the cleaned file did not parse (${e instanceof Error ? e.message : e}). No output was produced.`);
  }
}

async function reencode(input: Uint8Array, format: ImageFormat, o: CleanOptions): Promise<CleanResult> {
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas !== "function") {
    throw new CleanError("Format conversion needs OffscreenCanvas, which this browser does not support.");
  }
  const target = o.output as "jpeg" | "png" | "webp";
  const blob = new Blob([input as Uint8Array<ArrayBuffer>], { type: FORMAT_MIME[format] });
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(blob);
  } catch {
    throw new CleanError("Your browser could not decode this image for conversion.");
  }
  try {
    const canvas = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new CleanError("2D canvas unavailable.");
    if (target === "jpeg") {
      ctx.fillStyle = "#ffffff"; // JPEG has no alpha; flatten onto white
      ctx.fillRect(0, 0, bmp.width, bmp.height);
    }
    ctx.drawImage(bmp, 0, 0);
    const mime = FORMAT_MIME[target];
    const outBlob = await canvas.convertToBlob({ type: mime, quality: target === "png" ? undefined : o.quality });
    if (outBlob.type !== mime) {
      throw new CleanError(`This browser cannot encode ${target.toUpperCase()} images.`);
    }
    const bytes = new Uint8Array(await outBlob.arrayBuffer());
    return {
      bytes,
      mimeType: mime,
      extension: EXT[target],
      actions: [
        { category: "Re-encode", description: `Re-encoded pixels as ${target.toUpperCase()}${target === "png" ? " (lossless)" : ` at quality ${Math.round(o.quality * 100)}`}` },
        { category: "Re-encode", description: "All metadata was dropped by re-encoding, regardless of the categories selected" },
      ],
      preserved: [`Pixel dimensions (${bmp.width}×${bmp.height}, orientation applied)`],
      warnings: [
        "Re-encoding creates new pixel data. Colours are converted to sRGB and colour profiles are not kept.",
        "Re-encoding is not a watermark-removal step. Invisible pixel watermarks such as SynthID are designed to survive re-encoding, and PixelProof does not attempt to remove them.",
        ...(target === "jpeg" ? ["Transparent areas were flattened onto white because JPEG has no transparency."] : []),
      ],
      lossless: false,
    };
  } finally {
    bmp.close();
  }
}

export { DEFAULT_CLEAN_OPTIONS, CLEAN_CATEGORIES } from "./options";
export type { CleanOptions, CleanResult } from "./options";
