import type { ImageFormat } from "@/types/inspection";
import { ascii, startsWithAscii, u16be, u16le, u24le, u32be, u32le } from "./bytes";

/** Identify an image format from its magic bytes (never from the file name). */
export function detectFormat(b: Uint8Array): ImageFormat {
  if (b.length < 12) return "unknown";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  ) {
    return "png";
  }
  if (startsWithAscii(b, 0, "RIFF") && startsWithAscii(b, 8, "WEBP")) return "webp";
  if (startsWithAscii(b, 0, "GIF87a") || startsWithAscii(b, 0, "GIF89a")) return "gif";
  if (
    (b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a && b[3] === 0x00) ||
    (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0x00 && b[3] === 0x2a)
  ) {
    return "tiff";
  }
  if (startsWithAscii(b, 4, "ftyp")) {
    const brand = ascii(b, 8, 4);
    if (brand === "avif" || brand === "avis") return "avif";
    if (["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"].includes(brand)) {
      return "heic";
    }
  }
  if (b[0] === 0x42 && b[1] === 0x4d) return "bmp";
  return "unknown";
}

export const FORMAT_MIME: Record<ImageFormat, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  tiff: "image/tiff",
  heic: "image/heic",
  avif: "image/avif",
  bmp: "image/bmp",
  unknown: "application/octet-stream",
};

export const FORMAT_LABEL: Record<ImageFormat, string> = {
  jpeg: "JPEG",
  png: "PNG",
  webp: "WebP",
  gif: "GIF",
  tiff: "TIFF",
  heic: "HEIC/HEIF",
  avif: "AVIF",
  bmp: "BMP",
  unknown: "Unknown",
};

/** Formats whose metadata containers PixelProof fully parses. */
export const FULLY_SUPPORTED: ImageFormat[] = ["jpeg", "png", "webp"];
/** Formats the metadata cleaner can rewrite losslessly. */
export const CLEANABLE: ImageFormat[] = ["jpeg", "png", "webp"];

export interface Dimensions {
  width: number;
  height: number;
}

/** Read pixel dimensions from the file header without decoding the image. */
export function readDimensions(b: Uint8Array, format: ImageFormat): Dimensions | null {
  try {
    switch (format) {
      case "jpeg":
        return jpegDimensions(b);
      case "png":
        return { width: u32be(b, 16), height: u32be(b, 20) };
      case "gif":
        return { width: u16le(b, 6), height: u16le(b, 8) };
      case "webp":
        return webpDimensions(b);
      case "bmp":
        return { width: u32le(b, 18), height: Math.abs(u32le(b, 22) | 0) };
      default:
        return null;
    }
  } catch {
    return null;
  }
}

function jpegDimensions(b: Uint8Array): Dimensions | null {
  let pos = 2;
  while (pos + 9 < b.length) {
    if (b[pos] !== 0xff) return null;
    const marker = b[pos + 1];
    if (marker === 0xff) {
      pos += 1;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      pos += 2;
      continue;
    }
    const len = u16be(b, pos + 2);
    // SOF0..SOF15 except DHT(C4), JPG(C8), DAC(CC)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: u16be(b, pos + 5), width: u16be(b, pos + 7) };
    }
    if (marker === 0xda || marker === 0xd9) return null;
    pos += 2 + len;
  }
  return null;
}

function webpDimensions(b: Uint8Array): Dimensions | null {
  const fourcc = ascii(b, 12, 4);
  const d = 20; // chunk data start
  if (fourcc === "VP8X") {
    return { width: u24le(b, d + 4) + 1, height: u24le(b, d + 7) + 1 };
  }
  if (fourcc === "VP8 ") {
    // frame tag (3) + start code 9d 01 2a (3) then 14-bit width/height
    return { width: u16le(b, d + 6) & 0x3fff, height: u16le(b, d + 8) & 0x3fff };
  }
  if (fourcc === "VP8L") {
    const bits = u32le(b, d + 1);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  return null;
}
