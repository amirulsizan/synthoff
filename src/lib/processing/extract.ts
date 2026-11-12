/**
 * Locate raw metadata blocks inside an image container. Pure and DOM-free so
 * it runs in Web Workers and in unit tests alike.
 */
import type { ImageFormat } from "@/types/inspection";
import {
  concatBytes,
  decodeText,
  indexOfAscii,
  latin1,
  startsWithAscii,
  u32be,
} from "./bytes";
import {
  classifySegment,
  EXIF_SIG,
  JPEG_MARKER_NAMES,
  parseJpeg,
  PS_SIG,
  XMP_EXT_SIG,
  XMP_SIG,
} from "./containers/jpeg";
import { parsePng, PNG_XMP_KEYWORD, readPngText, type PngTextChunk } from "./containers/png";
import { parseWebp } from "./containers/webp";

export interface StructureEntry {
  name: string;
  kind: string;
  offset: number;
  size: number;
}

export interface XmpPacket {
  xml: string;
  source: string;
}

export interface JumbfBlock {
  source: string;
  size: number;
  /** Whether a "c2pa" JUMBF description label was found. */
  hasC2paLabel: boolean;
  bytes: Uint8Array;
}

export interface MetadataBlocks {
  format: ImageFormat;
  exif: { tiff: Uint8Array; source: string } | null;
  xmp: XmpPacket | null;
  /** Reassembled JPEG Extended XMP, if any. */
  xmpExtended: XmpPacket | null;
  photoshopIrb: Uint8Array | null;
  comments: { source: string; text: string }[];
  pngText: PngTextChunk[];
  jumbf: JumbfBlock[];
  hasIccProfile: boolean;
  structure: StructureEntry[];
  warnings: string[];
  parseError?: string;
  /** True when blocks were found by byte scanning rather than structured parsing. */
  bestEffort: boolean;
}

function emptyBlocks(format: ImageFormat): MetadataBlocks {
  return {
    format,
    exif: null,
    xmp: null,
    xmpExtended: null,
    photoshopIrb: null,
    comments: [],
    pngText: [],
    jumbf: [],
    hasIccProfile: false,
    structure: [],
    warnings: [],
    bestEffort: false,
  };
}

export async function extractMetadataBlocks(
  b: Uint8Array,
  format: ImageFormat,
): Promise<MetadataBlocks> {
  const out = emptyBlocks(format);
  try {
    if (format === "jpeg") extractJpeg(b, out);
    else if (format === "png") await extractPng(b, out);
    else if (format === "webp") extractWebp(b, out);
    else if (format === "tiff") {
      out.exif = { tiff: b, source: "TIFF file header (IFD0)" };
      scanFallback(b, out, { exif: false });
    } else {
      scanFallback(b, out, { exif: true });
    }
  } catch (err) {
    out.parseError = err instanceof Error ? err.message : String(err);
    // Still try a byte scan so a damaged container doesn't hide metadata.
    scanFallback(b, out, { exif: !out.exif });
  }
  return out;
}

function extractJpeg(b: Uint8Array, out: MetadataBlocks): void {
  const parsed = parseJpeg(b);
  out.warnings.push(...parsed.warnings);
  const irbParts: Uint8Array[] = [];
  const extParts = new Map<string, { total: number; chunks: { offset: number; data: Uint8Array }[] }>();

  for (const s of parsed.segments) {
    const kind = classifySegment(b, s);
    const name = JPEG_MARKER_NAMES[s.marker] ?? `0x${s.marker.toString(16)}`;
    out.structure.push({ name, kind, offset: s.offset, size: s.end - s.offset });
    const d = s.dataStart;
    switch (kind) {
      case "exif":
        if (!out.exif) out.exif = { tiff: b.subarray(d + EXIF_SIG.length, s.end), source: "JPEG APP1 (Exif)" };
        break;
      case "xmp":
        if (!out.xmp) out.xmp = { xml: decodeText(b.subarray(d + XMP_SIG.length, s.end)), source: "JPEG APP1 (XMP)" };
        break;
      case "xmp-extended": {
        const p = d + XMP_EXT_SIG.length;
        const guid = latin1(b, p, p + 32);
        const total = u32be(b, p + 32);
        const offset = u32be(b, p + 36);
        const entry = extParts.get(guid) ?? { total, chunks: [] };
        entry.chunks.push({ offset, data: b.subarray(p + 40, s.end) });
        extParts.set(guid, entry);
        break;
      }
      case "photoshop-irb":
        irbParts.push(b.subarray(d + PS_SIG.length, s.end));
        break;
      case "icc":
        out.hasIccProfile = true;
        break;
      case "comment":
        out.comments.push({ source: "JPEG COM segment", text: decodeText(b.subarray(d, s.end)) });
        break;
      case "jumbf": {
        // APP11 JPEG XT header: CI(2) En(2) Z(4) then JUMBF box (LBox, TBox...)
        const box = b.subarray(d + 8, s.end);
        out.jumbf.push({
          source: "JPEG APP11 (JUMBF)",
          size: s.end - s.offset,
          hasC2paLabel: indexOfAscii(box, "c2pa") >= 0,
          bytes: box,
        });
        break;
      }
    }
  }
  out.structure.push({ name: "SOS + image data", kind: "image-data", offset: parsed.scanStart, size: b.length - parsed.scanStart });
  if (irbParts.length) out.photoshopIrb = concatBytes(irbParts);
  for (const [, entry] of extParts) {
    // The declared total comes from the file; a corrupt value must not trigger a huge allocation.
    if (entry.total > b.length) {
      out.warnings.push("Extended XMP declares a size larger than the file and was ignored.");
      break;
    }
    const buf = new Uint8Array(entry.total);
    for (const c of entry.chunks) {
      if (c.offset < entry.total) buf.set(c.data.subarray(0, entry.total - c.offset), c.offset);
    }
    out.xmpExtended = { xml: decodeText(buf), source: "JPEG APP1 (Extended XMP)" };
    break;
  }
  // Data appended after EOI can carry metadata too (e.g. trailers); scan it.
  const eoi = lastEoi(b);
  if (eoi > 0 && eoi + 2 < b.length) {
    out.warnings.push(`${b.length - eoi - 2} bytes of trailing data found after the JPEG end marker.`);
    out.structure.push({ name: "Trailing data", kind: "trailer", offset: eoi + 2, size: b.length - eoi - 2 });
  }
}

function lastEoi(b: Uint8Array): number {
  for (let i = b.length - 2; i >= 2; i -= 1) {
    if (b[i] === 0xff && b[i + 1] === 0xd9) return i;
  }
  return -1;
}

async function extractPng(b: Uint8Array, out: MetadataBlocks): Promise<void> {
  const chunks = parsePng(b);
  for (const c of chunks) {
    out.structure.push({ name: c.type, kind: pngKind(c.type), offset: c.offset, size: c.end - c.offset });
    if (c.type === "eXIf" && !out.exif) {
      let data = b.subarray(c.dataStart, c.dataStart + c.length);
      if (startsWithAscii(data, 0, EXIF_SIG)) data = data.subarray(6);
      out.exif = { tiff: data, source: "PNG eXIf chunk" };
    } else if (c.type === "iCCP") {
      out.hasIccProfile = true;
    } else if (c.type === "caBX") {
      const data = b.subarray(c.dataStart, c.dataStart + c.length);
      out.jumbf.push({ source: "PNG caBX chunk (C2PA)", size: c.length, hasC2paLabel: indexOfAscii(data, "c2pa") >= 0, bytes: data });
    }
  }
  out.pngText = await readPngText(b, chunks);
  for (const t of out.pngText) {
    if (t.keyword === PNG_XMP_KEYWORD) {
      if (!out.xmp) out.xmp = { xml: t.text, source: `PNG ${t.chunkType} (XMP)` };
    } else if (t.keyword === "Raw profile type exif" || t.keyword === "Raw profile type APP1") {
      // ImageMagick-style hex-encoded EXIF.
      const bytes = decodeRawProfile(t.text);
      if (bytes && !out.exif) {
        const start = startsWithAscii(bytes, 0, EXIF_SIG) ? 6 : 0;
        out.exif = { tiff: bytes.subarray(start), source: `PNG ${t.chunkType} (Raw profile type exif)` };
      }
    } else if (t.keyword === "Raw profile type iptc" || t.keyword === "Raw profile type 8bim") {
      const bytes = decodeRawProfile(t.text);
      if (bytes && !out.photoshopIrb) out.photoshopIrb = bytes;
    }
  }
}

function pngKind(type: string): string {
  if (["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "acTL", "fcTL", "fdAT"].includes(type)) return "image-structure";
  if (["tEXt", "zTXt", "iTXt"].includes(type)) return "text";
  if (type === "eXIf") return "exif";
  if (type === "caBX") return "jumbf";
  if (type === "iCCP" || type === "sRGB" || type === "gAMA" || type === "cHRM" || type === "cICP") return "color";
  return "ancillary";
}

/** Decode ImageMagick "Raw profile type" text: "\nexif\n   <len>\n<hex...>". */
function decodeRawProfile(text: string): Uint8Array | null {
  const parts = text.trim().split(/\s+/);
  if (parts.length < 3) return null;
  const len = Number.parseInt(parts[1], 10);
  const hex = parts.slice(2).join("");
  if (!Number.isFinite(len) || hex.length < len * 2) return null;
  const outBytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) outBytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return outBytes;
}

function extractWebp(b: Uint8Array, out: MetadataBlocks): void {
  const chunks = parseWebp(b);
  for (const c of chunks) {
    const data = b.subarray(c.dataStart, c.dataStart + c.size);
    let kind = "ancillary";
    if (c.fourcc === "EXIF") {
      kind = "exif";
      if (!out.exif) {
        const tiff = startsWithAscii(data, 0, EXIF_SIG) ? data.subarray(6) : data;
        out.exif = { tiff, source: "WebP EXIF chunk" };
      }
    } else if (c.fourcc === "XMP ") {
      kind = "xmp";
      if (!out.xmp) out.xmp = { xml: decodeText(data), source: "WebP XMP chunk" };
    } else if (c.fourcc === "ICCP") {
      kind = "color";
      out.hasIccProfile = true;
    } else if (c.fourcc === "C2PA") {
      kind = "jumbf";
      out.jumbf.push({ source: "WebP C2PA chunk", size: c.size, hasC2paLabel: indexOfAscii(data, "c2pa") >= 0, bytes: data });
    } else if (["VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF"].includes(c.fourcc)) {
      kind = "image-structure";
    }
    out.structure.push({ name: c.fourcc.trim(), kind, offset: c.offset, size: c.end - c.offset });
  }
}

/**
 * Best-effort byte scan for formats PixelProof does not structurally parse
 * (HEIC, AVIF, GIF…) or for damaged files.
 */
function scanFallback(b: Uint8Array, out: MetadataBlocks, opts: { exif: boolean }): void {
  out.bestEffort = true;
  if (opts.exif && !out.exif) {
    let i = indexOfAscii(b, EXIF_SIG);
    while (i >= 0) {
      const t = i + 6;
      if (startsWithAscii(b, t, "II*\0") || startsWithAscii(b, t, "MM\0*")) {
        out.exif = { tiff: b.subarray(t), source: "Embedded Exif block (byte scan)" };
        break;
      }
      i = indexOfAscii(b, EXIF_SIG, i + 1);
    }
  }
  if (!out.xmp) {
    const start = indexOfAscii(b, "<x:xmpmeta");
    if (start >= 0) {
      const endTag = "</x:xmpmeta>";
      const end = indexOfAscii(b, endTag, start);
      if (end > start) out.xmp = { xml: decodeText(b.subarray(start, end + endTag.length)), source: "Embedded XMP packet (byte scan)" };
    }
  }
  if (!out.jumbf.length) {
    const j = indexOfAscii(b, "jumb");
    if (j >= 4) {
      const region = b.subarray(j, Math.min(b.length, j + 256));
      out.jumbf.push({ source: "Embedded JUMBF box (byte scan)", size: u32be(b, j - 4), hasC2paLabel: indexOfAscii(region, "c2pa") >= 0, bytes: b.subarray(j - 4) });
    }
  }
  if (out.format === "gif") out.structure.push({ name: "GIF stream", kind: "image-data", offset: 0, size: b.length });
}
