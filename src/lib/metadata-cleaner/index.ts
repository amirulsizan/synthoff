/**
 * Metadata cleaning engine. Produces a *separate* output; the input bytes are
 * never modified.
 *
 * - "original" output: lossless container rewrite (JPEG/PNG/WebP).
 * - jpeg/png/webp output: re-encode pixels with OffscreenCanvas. Refused when
 *   the file carries Content Credentials, because re-encoding would discard
 *   the signed provenance record, unless `removeC2pa` is set (Synth Off).
 */
import type { ImageFormat } from "@/types/inspection";
import { detectFormat, FORMAT_MIME } from "@/lib/processing/format";
import { parseJpeg } from "@/lib/processing/containers/jpeg";
import { parsePng } from "@/lib/processing/containers/png";
import { parseWebp } from "@/lib/processing/containers/webp";
import { cleanJpegBytes, cleanPngBytes, cleanWebpBytes, type FormatCleanOutput } from "./formats";
import type { CleanOptions, CleanResult } from "./options";
import { disruptedSize, jitterPixels } from "./pixel-disruption";

export class CleanError extends Error {}

const EXT: Record<string, string> = { jpeg: "jpg", png: "png", webp: "webp" };

export async function cleanImage(
  input: Uint8Array,
  options: CleanOptions,
  context: { hasC2pa: boolean },
): Promise<CleanResult> {
  const format = detectFormat(input);
  if (options.output !== "original") {
    if (context.hasC2pa && !options.removeC2pa) {
      throw new CleanError(
        "This file carries Content Credentials. Converting it would discard the signed provenance record, so the Metadata Cleaner only offers the lossless option for this file. Synth Off can remove the credentials if that is what you want.",
      );
    }
    return reencode(input, format, options, context.hasC2pa);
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

async function reencode(input: Uint8Array, format: ImageFormat, o: CleanOptions, hadC2pa = false): Promise<CleanResult> {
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
    const disrupt = o.pixelDisruption;
    const { width, height } = disrupt ? disruptedSize(bmp.width, bmp.height) : bmp;
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new CleanError("2D canvas unavailable.");
    if (target === "jpeg") {
      ctx.fillStyle = "#ffffff"; // JPEG has no alpha; flatten onto white
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(bmp, 0, 0, width, height);
    if (disrupt) {
      const pixels = ctx.getImageData(0, 0, width, height);
      jitterPixels(pixels.data);
      ctx.putImageData(pixels, 0, 0);
    }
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
        { category: "Re-encode", description: "All metadata was dropped by re-encoding" },
        ...(hadC2pa ? [{ category: "C2PA", description: "Removed Content Credentials (C2PA manifest store)" }] : []),
        ...(disrupt
          ? [
              { category: "Pixels", description: "Applied pattern disruption" },
            ]
          : []),
      ],
      preserved: disrupt ? ["Orientation (applied to the pixels)"] : [`Pixel dimensions (${bmp.width}×${bmp.height}, orientation applied)`],
      warnings: [
        "Re-encoding creates new pixel data. Colours are converted to sRGB and colour profiles are not kept.",
        ...(hadC2pa ? ["The Content Credentials in the original were not carried over. Keep the original if you need its signed provenance record."] : []),
        disrupt
          ? "Pixel disruption is a very small change and its effect on invisible watermarks is unverified. SynthID is designed to survive resizing, noise and re-compression far stronger than this, and SynthOff cannot check the result on your device. Use the SynthID module to check the cleaned copy with Google's detector."
          : "Re-encoding is not a watermark-removal step. Invisible pixel watermarks such as SynthID are designed to survive re-encoding.",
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
