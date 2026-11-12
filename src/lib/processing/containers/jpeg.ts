import { u16be, startsWithAscii } from "../bytes";

export interface JpegSegment {
  marker: number;
  /** Offset of the 0xFF marker byte. */
  offset: number;
  /** Offset of the first payload byte (after the 2-byte length). */
  dataStart: number;
  /** Offset just past the segment. */
  end: number;
}

export interface ParsedJpeg {
  segments: JpegSegment[];
  /** Offset of the SOS marker; everything from here on is copied verbatim by the cleaner. */
  scanStart: number;
  warnings: string[];
}

export const JPEG_MARKER_NAMES: Record<number, string> = {
  0xe0: "APP0", 0xe1: "APP1", 0xe2: "APP2", 0xe3: "APP3", 0xe4: "APP4", 0xe5: "APP5",
  0xe6: "APP6", 0xe7: "APP7", 0xe8: "APP8", 0xe9: "APP9", 0xea: "APP10", 0xeb: "APP11",
  0xec: "APP12", 0xed: "APP13", 0xee: "APP14", 0xef: "APP15", 0xfe: "COM", 0xdb: "DQT",
  0xc4: "DHT", 0xdd: "DRI", 0xda: "SOS", 0xc0: "SOF0", 0xc1: "SOF1", 0xc2: "SOF2",
};

export class JpegParseError extends Error {}

export function parseJpeg(b: Uint8Array): ParsedJpeg {
  if (b[0] !== 0xff || b[1] !== 0xd8) throw new JpegParseError("Missing JPEG SOI marker");
  const segments: JpegSegment[] = [];
  const warnings: string[] = [];
  let pos = 2;
  let scanStart = -1;
  while (pos + 1 < b.length) {
    if (b[pos] !== 0xff) {
      warnings.push(`Unexpected byte at offset ${pos}; header parsing stopped.`);
      break;
    }
    const marker = b[pos + 1];
    if (marker === 0xff) {
      pos += 1; // fill byte
      continue;
    }
    if (marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      pos += 2;
      continue;
    }
    if (pos + 4 > b.length) break;
    const len = u16be(b, pos + 2);
    if (len < 2 || pos + 2 + len > b.length) {
      throw new JpegParseError(`Truncated JPEG segment at offset ${pos}`);
    }
    if (marker === 0xda) {
      scanStart = pos;
      break;
    }
    segments.push({ marker, offset: pos, dataStart: pos + 4, end: pos + 2 + len });
    pos += 2 + len;
  }
  if (scanStart < 0) throw new JpegParseError("No image scan (SOS) found");
  return { segments, scanStart, warnings };
}

export function segmentData(b: Uint8Array, s: JpegSegment): Uint8Array {
  return b.subarray(s.dataStart, s.end);
}

export const XMP_SIG = "http://ns.adobe.com/xap/1.0/\0";
export const XMP_EXT_SIG = "http://ns.adobe.com/xmp/extension/\0";
export const EXIF_SIG = "Exif\0\0";
export const PS_SIG = "Photoshop 3.0\0";
export const ICC_SIG = "ICC_PROFILE\0";
export const MPF_SIG = "MPF\0";

export type JpegSegmentKind =
  | "jfif"
  | "exif"
  | "xmp"
  | "xmp-extended"
  | "icc"
  | "mpf"
  | "photoshop-irb"
  | "jumbf"
  | "adobe"
  | "comment"
  | "other-app"
  | "image-structure";

export function classifySegment(b: Uint8Array, s: JpegSegment): JpegSegmentKind {
  const d = s.dataStart;
  switch (s.marker) {
    case 0xe0:
      return "jfif";
    case 0xe1:
      if (startsWithAscii(b, d, EXIF_SIG)) return "exif";
      if (startsWithAscii(b, d, XMP_SIG)) return "xmp";
      if (startsWithAscii(b, d, XMP_EXT_SIG)) return "xmp-extended";
      return "other-app";
    case 0xe2:
      if (startsWithAscii(b, d, ICC_SIG)) return "icc";
      if (startsWithAscii(b, d, MPF_SIG)) return "mpf";
      return "other-app";
    case 0xeb:
      // JPEG XT box: "JP" common identifier, used for JUMBF / C2PA.
      if (b[d] === 0x4a && b[d + 1] === 0x50) return "jumbf";
      return "other-app";
    case 0xed:
      if (startsWithAscii(b, d, PS_SIG)) return "photoshop-irb";
      return "other-app";
    case 0xee:
      return "adobe";
    case 0xfe:
      return "comment";
    default:
      if (s.marker >= 0xe0 && s.marker <= 0xef) return "other-app";
      return "image-structure";
  }
}

/** Build a JPEG segment (marker + length + payload). */
export function buildSegment(marker: number, payload: Uint8Array): Uint8Array {
  const len = payload.length + 2;
  if (len > 0xffff) throw new JpegParseError("Segment payload too large");
  const out = new Uint8Array(payload.length + 4);
  out[0] = 0xff;
  out[1] = marker;
  out[2] = (len >>> 8) & 0xff;
  out[3] = len & 0xff;
  out.set(payload, 4);
  return out;
}

/** Read the DQT tables from a JPEG (used for quality estimation). */
export function readQuantTables(b: Uint8Array, parsed: ParsedJpeg): number[][] {
  const tables: number[][] = [];
  for (const s of parsed.segments) {
    if (s.marker !== 0xdb) continue;
    let p = s.dataStart;
    while (p < s.end) {
      const pq = b[p] >> 4;
      // Stop at a truncated or invalid table instead of reading past the segment.
      if (pq > 1 || p + 1 + 64 * (pq ? 2 : 1) > s.end) break;
      p += 1;
      const t: number[] = [];
      for (let i = 0; i < 64; i += 1) {
        if (pq) {
          t.push(u16be(b, p));
          p += 2;
        } else {
          t.push(b[p]);
          p += 1;
        }
      }
      tables.push(t);
    }
  }
  return tables;
}
