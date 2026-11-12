/**
 * In-place EXIF redaction. Removes IFD entries and zeroes their data without
 * moving anything else, so every other offset in the block stays valid.
 */
import { parseTiff, TAG_GPS_IFD, type TiffIfd } from "@/lib/inspection/exif/tiff";
import { PERSONAL_EXIF_TAGS, PERSONAL_IFD0_TAGS, tagName } from "@/lib/inspection/exif/tags";
import { cloneBytes } from "@/lib/processing/bytes";

export interface RedactOptions {
  gps: boolean;
  author: boolean;
  thumbnail: boolean;
}

export interface RedactResult {
  bytes: Uint8Array;
  actions: string[];
}

class TiffWriter {
  private readonly view: DataView;
  constructor(readonly bytes: Uint8Array, readonly le: boolean) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  u16(o: number): number {
    return this.view.getUint16(o, this.le);
  }
  setU16(o: number, v: number): void {
    this.view.setUint16(o, v, this.le);
  }
  setU32(o: number, v: number): void {
    this.view.setUint32(o, v, this.le);
  }
  zero(o: number, n: number): void {
    if (n > 0 && o >= 0 && o + n <= this.bytes.length) this.bytes.fill(0, o, o + n);
  }
}

/** Zero an IFD table and every out-of-line value it references. */
function zeroIfd(w: TiffWriter, ifd: TiffIfd): void {
  for (const e of ifd.entries) if (!e.inline) w.zero(e.valueOffset, e.valueByteLength);
  w.zero(ifd.offset, 2 + w.u16(ifd.offset) * 12 + 4);
}

/**
 * Rewrite an IFD without the given tags. Entries are compacted in place and
 * the freed slack at the end of the table is zeroed.
 */
function rewriteIfd(w: TiffWriter, ifd: TiffIfd, removeTags: Set<number>, nextIfd: number): string[] {
  const { bytes } = w;
  const rawCount = w.u16(ifd.offset);
  const removedOffsets = new Set<number>();
  const removedNames: string[] = [];
  for (const e of ifd.entries) {
    if (!removeTags.has(e.tag)) continue;
    removedOffsets.add(e.entryOffset);
    removedNames.push(tagName(ifd.kind, e.tag));
    if (!e.inline) w.zero(e.valueOffset, e.valueByteLength);
  }
  // Keep every physical entry (including ones the parser skipped) except removed ones.
  const kept: Uint8Array[] = [];
  for (let i = 0; i < rawCount; i += 1) {
    const off = ifd.offset + 2 + i * 12;
    if (!removedOffsets.has(off)) kept.push(bytes.slice(off, off + 12));
  }
  w.zero(ifd.offset, 2 + rawCount * 12 + 4);
  w.setU16(ifd.offset, kept.length);
  kept.forEach((raw, i) => bytes.set(raw, ifd.offset + 2 + i * 12));
  w.setU32(ifd.offset + 2 + kept.length * 12, nextIfd);
  return removedNames;
}

export function redactExif(tiffIn: Uint8Array, opts: RedactOptions): RedactResult {
  const bytes = cloneBytes(tiffIn);
  const t = parseTiff(bytes);
  const w = new TiffWriter(bytes, t.littleEndian);
  const actions: string[] = [];
  const ifd0 = t.ifds.ifd0!;
  const remove0 = new Set<number>();
  let next0 = ifd0.nextIfdOffset;

  if (opts.gps && ifd0.entries.some((e) => e.tag === TAG_GPS_IFD)) {
    remove0.add(TAG_GPS_IFD);
    if (t.ifds.gps) {
      zeroIfd(w, t.ifds.gps);
      actions.push(`Removed GPS location (${t.ifds.gps.entries.length} GPS fields)`);
    } else {
      actions.push("Removed GPS pointer");
    }
  }
  if (opts.author) {
    for (const tag of PERSONAL_IFD0_TAGS) if (ifd0.entries.some((e) => e.tag === tag)) remove0.add(tag);
  }
  if (opts.thumbnail && t.ifds.ifd1) {
    if (t.thumbnail) w.zero(t.thumbnail.offset, t.thumbnail.length);
    zeroIfd(w, t.ifds.ifd1);
    next0 = 0;
    actions.push(`Removed embedded EXIF thumbnail${t.thumbnail ? ` (${t.thumbnail.length} bytes)` : ""}`);
  }
  // Rewrite IFD0 after zeroing sub-IFDs (IFD0 may sit before or after them).
  if (remove0.size || next0 !== ifd0.nextIfdOffset) {
    const names = rewriteIfd(w, ifd0, remove0, next0).filter((n) => n !== "GPSInfoIFDPointer");
    if (names.length) actions.push(`Removed EXIF ${names.join(", ")}`);
  }
  const exifIfd = t.ifds.exif;
  if (opts.author && exifIfd) {
    const removeExif = new Set(PERSONAL_EXIF_TAGS.filter((tag) => exifIfd.entries.some((e) => e.tag === tag)));
    if (removeExif.size) {
      const names = rewriteIfd(w, exifIfd, removeExif, exifIfd.nextIfdOffset);
      actions.push(`Removed EXIF ${names.join(", ")}`);
    }
  }
  return { bytes, actions };
}

/** A minimal big-endian TIFF block containing only an Orientation tag. */
export function buildOrientationOnlyExif(orientation: number): Uint8Array {
  const b = new Uint8Array(26);
  b.set([0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08]);
  const v = new DataView(b.buffer);
  v.setUint16(8, 1); // one entry
  v.setUint16(10, 0x0112); // Orientation
  v.setUint16(12, 3); // SHORT
  v.setUint32(14, 1); // count
  v.setUint16(18, orientation);
  v.setUint32(22, 0); // no next IFD
  return b;
}

export function readOrientation(tiff: Uint8Array): number | undefined {
  try {
    const v = parseTiff(tiff).ifds.ifd0?.entries.find((e) => e.tag === 0x0112)?.value;
    return typeof v === "number" ? v : undefined;
  } catch {
    return undefined;
  }
}
