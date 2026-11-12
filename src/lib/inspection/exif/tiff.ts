/**
 * Minimal, defensive TIFF/EXIF IFD parser. Records byte offsets for every
 * entry so the metadata cleaner can redact values in place.
 */
import { decodeText } from "@/lib/processing/bytes";

export type IfdKind = "ifd0" | "exif" | "gps" | "interop" | "ifd1";

export type TiffValue = string | number | number[] | Uint8Array | null;

export interface TiffEntry {
  tag: number;
  type: number;
  count: number;
  /** Offset of the 12-byte entry, relative to the TIFF header. */
  entryOffset: number;
  /** Offset of the value bytes, relative to the TIFF header. */
  valueOffset: number;
  valueByteLength: number;
  inline: boolean;
  value: TiffValue;
}

export interface TiffIfd {
  kind: IfdKind;
  offset: number;
  entries: TiffEntry[];
  nextIfdOffset: number;
}

export interface ParsedTiff {
  littleEndian: boolean;
  ifds: Partial<Record<IfdKind, TiffIfd>>;
  thumbnail?: { offset: number; length: number };
  warnings: string[];
}

export const TYPE_SIZE: Record<number, number> = {
  1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 13: 4,
};

export const TAG_EXIF_IFD = 0x8769;
export const TAG_GPS_IFD = 0x8825;
export const TAG_INTEROP_IFD = 0xa005;

export class TiffParseError extends Error {}

export class TiffReader {
  readonly view: DataView;
  constructor(readonly bytes: Uint8Array, readonly littleEndian: boolean) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  u16(o: number) {
    return this.view.getUint16(o, this.littleEndian);
  }
  u32(o: number) {
    return this.view.getUint32(o, this.littleEndian);
  }
  i32(o: number) {
    return this.view.getInt32(o, this.littleEndian);
  }
}

export function parseTiff(bytes: Uint8Array): ParsedTiff {
  if (bytes.length < 8) throw new TiffParseError("EXIF block too short");
  const order = String.fromCharCode(bytes[0], bytes[1]);
  if (order !== "II" && order !== "MM") throw new TiffParseError("Invalid TIFF byte-order mark");
  const r = new TiffReader(bytes, order === "II");
  if (r.u16(2) !== 42) throw new TiffParseError("Invalid TIFF magic number");

  const result: ParsedTiff = { littleEndian: r.littleEndian, ifds: {}, warnings: [] };
  const visited = new Set<number>();

  const readIfd = (kind: IfdKind, offset: number): TiffIfd | undefined => {
    if (!offset || visited.has(offset) || offset + 2 > bytes.length) return undefined;
    visited.add(offset);
    const count = r.u16(offset);
    if (count > 1000 || offset + 2 + count * 12 > bytes.length) {
      result.warnings.push(`${kind.toUpperCase()} is truncated or corrupt.`);
      return undefined;
    }
    const entries: TiffEntry[] = [];
    for (let i = 0; i < count; i += 1) {
      const e = offset + 2 + i * 12;
      const entry = readEntry(r, e);
      if (entry) entries.push(entry);
    }
    const nextPos = offset + 2 + count * 12;
    const nextIfdOffset = nextPos + 4 <= bytes.length ? r.u32(nextPos) : 0;
    const ifd: TiffIfd = { kind, offset, entries, nextIfdOffset };
    result.ifds[kind] = ifd;
    return ifd;
  };

  const ifd0 = readIfd("ifd0", r.u32(4));
  if (!ifd0) throw new TiffParseError("Could not read IFD0");
  const ptr = (ifd: TiffIfd | undefined, tag: number) => {
    const e = ifd?.entries.find((x) => x.tag === tag);
    return typeof e?.value === "number" ? e.value : 0;
  };
  const exif = readIfd("exif", ptr(ifd0, TAG_EXIF_IFD));
  readIfd("gps", ptr(ifd0, TAG_GPS_IFD));
  readIfd("interop", ptr(exif, TAG_INTEROP_IFD));
  const ifd1 = readIfd("ifd1", ifd0.nextIfdOffset);
  if (ifd1) {
    const off = ptr(ifd1, 0x0201);
    const len = ptr(ifd1, 0x0202);
    if (off && len && off + len <= bytes.length) result.thumbnail = { offset: off, length: len };
  }
  return result;
}

function readEntry(r: TiffReader, e: number): TiffEntry | null {
  const tag = r.u16(e);
  const type = r.u16(e + 2);
  const count = r.u32(e + 4);
  const size = TYPE_SIZE[type];
  if (!size) return null;
  const byteLength = size * count;
  const inline = byteLength <= 4;
  const valueOffset = inline ? e + 8 : r.u32(e + 8);
  if (!inline && (valueOffset + byteLength > r.bytes.length || byteLength > 16 * 1024 * 1024)) {
    return { tag, type, count, entryOffset: e, valueOffset, valueByteLength: 0, inline, value: null };
  }
  return {
    tag,
    type,
    count,
    entryOffset: e,
    valueOffset,
    valueByteLength: byteLength,
    inline,
    value: readValue(r, type, count, valueOffset),
  };
}

function readValue(r: TiffReader, type: number, count: number, o: number): TiffValue {
  const b = r.bytes;
  switch (type) {
    case 2: {
      let end = o;
      while (end < o + count && b[end] !== 0) end += 1;
      // Many writers store UTF-8 in ASCII fields; decodeText falls back to Latin-1.
      return decodeText(b.subarray(o, end)).trim();
    }
    case 1:
    case 6:
    case 7:
      if (count <= 4 && type !== 7) return count === 1 ? b[o] : Array.from(b.subarray(o, o + count));
      return b.slice(o, o + count);
    case 3:
    case 8: {
      const vals: number[] = [];
      for (let i = 0; i < Math.min(count, 4096); i += 1) {
        const v = r.u16(o + i * 2);
        vals.push(type === 8 ? (v << 16) >> 16 : v);
      }
      return count === 1 ? vals[0] : vals;
    }
    case 4:
    case 9:
    case 13: {
      const vals: number[] = [];
      for (let i = 0; i < Math.min(count, 4096); i += 1) vals.push(type === 9 ? r.i32(o + i * 4) : r.u32(o + i * 4));
      return count === 1 ? vals[0] : vals;
    }
    case 5:
    case 10: {
      const vals: number[] = [];
      for (let i = 0; i < Math.min(count, 1024); i += 1) {
        const num = type === 10 ? r.i32(o + i * 8) : r.u32(o + i * 8);
        const den = type === 10 ? r.i32(o + i * 8 + 4) : r.u32(o + i * 8 + 4);
        vals.push(den === 0 ? 0 : num / den);
      }
      return count === 1 ? vals[0] : vals;
    }
    case 11:
    case 12: {
      const vals: number[] = [];
      for (let i = 0; i < Math.min(count, 1024); i += 1) {
        vals.push(type === 11 ? r.view.getFloat32(o + i * 4, r.littleEndian) : r.view.getFloat64(o + i * 8, r.littleEndian));
      }
      return count === 1 ? vals[0] : vals;
    }
    default:
      return null;
  }
}

/** Read a raw rational pair (used to format exposure times as 1/x). */
export function readRational(bytes: Uint8Array, littleEndian: boolean, o: number): [number, number] {
  const r = new TiffReader(bytes, littleEndian);
  return [r.u32(o), r.u32(o + 4)];
}
