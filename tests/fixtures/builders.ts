/**
 * Programmatic test-fixture builders. They construct real container
 * structures (JPEG segments, PNG chunks, RIFF chunks, TIFF IFDs) so tests do
 * not depend on binary files of unknown provenance.
 */
import { deflateSync } from "node:zlib";
import { buildChunk, PNG_SIGNATURE } from "@/lib/processing/containers/png";
import { buildRiffChunk } from "@/lib/processing/containers/webp";
import { buildSegment, EXIF_SIG, PS_SIG, XMP_SIG } from "@/lib/processing/containers/jpeg";
import { concatBytes, encodeLatin1, writeU32le } from "@/lib/processing/bytes";

/** A minimal 1×1 baseline JPEG (JFIF, DQT, SOF0, DHT, SOS). */
export const TINY_JPEG_B64 =
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";

/** A 1×1 lossless WebP (VP8L). */
export const TINY_WEBP_B64 = "UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==";

export function b64(s: string): Uint8Array {
  return new Uint8Array(Buffer.from(s, "base64"));
}

/* ----------------------------------------------------------- TIFF / EXIF */

type Ent = { tag: number; type: number; count: number; data: Uint8Array };

const ascii = (tag: number, s: string): Ent => {
  const data = encodeLatin1(`${s}\0`);
  return { tag, type: 2, count: data.length, data };
};
const short = (tag: number, v: number): Ent => ({ tag, type: 3, count: 1, data: new Uint8Array([v >> 8, v & 0xff]) });
const long = (tag: number, v: number): Ent => ({ tag, type: 4, count: 1, data: be32(v) });
const rationals = (tag: number, vals: [number, number][]): Ent => ({
  tag, type: 5, count: vals.length, data: concatBytes(vals.flatMap(([n, d]) => [be32(n), be32(d)])),
});

function be32(v: number): Uint8Array {
  return new Uint8Array([(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff]);
}
function be16(v: number): Uint8Array {
  return new Uint8Array([(v >>> 8) & 0xff, v & 0xff]);
}

export interface ExifSpec {
  make?: string;
  model?: string;
  software?: string;
  artist?: string;
  copyright?: string;
  orientation?: number;
  dateTimeOriginal?: string;
  userComment?: string;
  serial?: string;
  gps?: { lat: number; lon: number };
  thumbnail?: Uint8Array;
}

/** Build a big-endian TIFF block with IFD0, Exif IFD, GPS IFD and optional IFD1. */
export function buildExif(spec: ExifSpec): Uint8Array {
  const ifd0: Ent[] = [];
  if (spec.make) ifd0.push(ascii(0x010f, spec.make));
  if (spec.model) ifd0.push(ascii(0x0110, spec.model));
  if (spec.orientation) ifd0.push(short(0x0112, spec.orientation));
  if (spec.software) ifd0.push(ascii(0x0131, spec.software));
  if (spec.artist) ifd0.push(ascii(0x013b, spec.artist));
  if (spec.copyright) ifd0.push(ascii(0x8298, spec.copyright));
  const exif: Ent[] = [];
  if (spec.dateTimeOriginal) exif.push(ascii(0x9003, spec.dateTimeOriginal));
  if (spec.userComment) {
    const data = concatBytes([encodeLatin1("ASCII\0\0\0"), encodeLatin1(spec.userComment)]);
    exif.push({ tag: 0x9286, type: 7, count: data.length, data });
  }
  if (spec.serial) exif.push(ascii(0xa431, spec.serial));
  const gps: Ent[] = [];
  if (spec.gps) {
    const dms = (v: number): [number, number][] => {
      const a = Math.abs(v);
      const d = Math.floor(a);
      const m = Math.floor((a - d) * 60);
      const s = Math.round(((a - d) * 60 - m) * 60 * 100);
      return [[d, 1], [m, 1], [s, 100]];
    };
    gps.push(ascii(0x0001, spec.gps.lat >= 0 ? "N" : "S"), rationals(0x0002, dms(spec.gps.lat)));
    gps.push(ascii(0x0003, spec.gps.lon >= 0 ? "E" : "W"), rationals(0x0004, dms(spec.gps.lon)));
  }

  // Layout: header(8) | IFD0 | data0 | ExifIFD | dataE | GPS | dataG | IFD1 | thumb
  const parts: Uint8Array[] = [];
  let offset = 8;
  const hasExif = exif.length > 0;
  const hasGps = gps.length > 0;
  const ifd0Full = [...ifd0];
  if (hasExif) ifd0Full.push(long(0x8769, 0));
  if (hasGps) ifd0Full.push(long(0x8825, 0));
  ifd0Full.sort((a, b) => a.tag - b.tag);

  const layout = (entries: Ent[], start: number) => {
    const tableLen = 2 + entries.length * 12 + 4;
    let dataOff = start + tableLen;
    const offsets = entries.map((e) => {
      if (e.data.length <= 4) return -1;
      const o = dataOff;
      dataOff += e.data.length + (e.data.length % 2);
      return o;
    });
    return { tableLen, end: dataOff, offsets };
  };
  const emit = (entries: Ent[], start: number, next: number, patch: Record<number, number> = {}) => {
    const l = layout(entries, start);
    const table: Uint8Array[] = [be16(entries.length)];
    const data: Uint8Array[] = [];
    entries.forEach((e, i) => {
      let value: Uint8Array;
      if (patch[e.tag] !== undefined) value = be32(patch[e.tag]);
      else if (l.offsets[i] >= 0) {
        value = be32(l.offsets[i]);
        data.push(e.data);
        if (e.data.length % 2) data.push(new Uint8Array(1));
      } else {
        value = new Uint8Array(4);
        value.set(e.data);
      }
      table.push(be16(e.tag), be16(e.type), be32(e.count), value);
    });
    table.push(be32(next));
    return { bytes: concatBytes([...table, ...data]), end: l.end };
  };

  const l0 = layout(ifd0Full, offset);
  const exifStart = l0.end;
  const lE = layout(exif, exifStart);
  const gpsStart = hasExif ? lE.end : exifStart;
  const lG = layout(gps, gpsStart);
  const ifd1Start = hasGps ? lG.end : gpsStart;
  const thumb = spec.thumbnail;
  const ifd1Entries: Ent[] = thumb ? [long(0x0201, 0), long(0x0202, thumb.length)] : [];
  const l1 = layout(ifd1Entries, ifd1Start);

  const header = new Uint8Array([0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8]);
  parts.push(header);
  parts.push(emit(ifd0Full, offset, thumb ? ifd1Start : 0, { 0x8769: exifStart, 0x8825: gpsStart }).bytes);
  offset = l0.end;
  if (hasExif) parts.push(emit(exif, exifStart, 0).bytes);
  if (hasGps) parts.push(emit(gps, gpsStart, 0).bytes);
  if (thumb) {
    parts.push(emit(ifd1Entries, ifd1Start, 0, { 0x0201: l1.end }).bytes);
    parts.push(thumb);
  }
  return concatBytes(parts);
}

/* ------------------------------------------------------------------ XMP */

export function buildXmp(inner: { attrs?: string; elements?: string; ns?: Record<string, string> }): string {
  const ns = {
    xmp: "http://ns.adobe.com/xap/1.0/",
    xmpMM: "http://ns.adobe.com/xap/1.0/mm/",
    stEvt: "http://ns.adobe.com/xap/1.0/sType/ResourceEvent#",
    dc: "http://purl.org/dc/elements/1.1/",
    photoshop: "http://ns.adobe.com/photoshop/1.0/",
    Iptc4xmpExt: "http://iptc.org/std/Iptc4xmpExt/2008-02-29/",
    exif: "http://ns.adobe.com/exif/1.0/",
    dcterms: "http://purl.org/dc/terms/",
    ...inner.ns,
  };
  const decls = Object.entries(ns).map(([p, u]) => `xmlns:${p}="${u}"`).join("\n    ");
  return `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Test XMP Core">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    ${decls}
    ${inner.attrs ?? ""}>
${inner.elements ?? ""}
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
}

/* --------------------------------------------------------------- IPTC IIM */

export function buildIptcIrb(datasets: [number, string][]): Uint8Array {
  const iim = concatBytes(
    datasets.flatMap(([ds, text]) => {
      const data = new TextEncoder().encode(text);
      // Values over 32 KB use the IIM extended-length form (0x8004 + 4-byte length).
      const len = data.length > 0x7fff ? concatBytes([be16(0x8004), be32(data.length)]) : be16(data.length);
      return [new Uint8Array([0x1c, 2, ds]), len, data];
    }),
  );
  const pad = iim.length % 2 ? new Uint8Array(1) : new Uint8Array(0);
  return concatBytes([encodeLatin1("8BIM"), be16(0x0404), new Uint8Array([0, 0]), be32(iim.length), iim, pad]);
}

/* ------------------------------------------------------------------ JPEG */

export interface JpegSpec {
  exif?: Uint8Array;
  xmp?: string;
  irb?: Uint8Array;
  comment?: string;
  jumbf?: Uint8Array;
}

export function buildJpeg(spec: JpegSpec = {}): Uint8Array {
  const base = b64(TINY_JPEG_B64);
  const segs: Uint8Array[] = [];
  if (spec.exif) segs.push(buildSegment(0xe1, concatBytes([encodeLatin1(EXIF_SIG), spec.exif])));
  if (spec.xmp) segs.push(buildSegment(0xe1, concatBytes([encodeLatin1(XMP_SIG), new TextEncoder().encode(spec.xmp)])));
  if (spec.irb) segs.push(buildSegment(0xed, concatBytes([encodeLatin1(PS_SIG), spec.irb])));
  if (spec.jumbf) segs.push(buildSegment(0xeb, spec.jumbf));
  if (spec.comment) segs.push(buildSegment(0xfe, new TextEncoder().encode(spec.comment)));
  // Insert after SOI + APP0 (JFIF is 18 bytes incl. marker: FFE0 0010 ...)
  const app0End = 2 + 2 + ((base[4] << 8) | base[5]);
  return concatBytes([base.subarray(0, app0End), ...segs, base.subarray(app0End)]);
}

/**
 * A real, decodable JPEG: the image data of a public C2PA fixture with every
 * APPn/COM segment except JFIF removed, plus the requested metadata.
 */
export function buildRealJpeg(baseJpeg: Uint8Array, spec: JpegSpec & { keepJumbf?: boolean } = {}): Uint8Array {
  const parts: Uint8Array[] = [new Uint8Array([0xff, 0xd8])];
  let pos = 2;
  const segs: Uint8Array[] = [];
  if (spec.exif) segs.push(buildSegment(0xe1, concatBytes([encodeLatin1(EXIF_SIG), spec.exif])));
  if (spec.xmp) segs.push(buildSegment(0xe1, concatBytes([encodeLatin1(XMP_SIG), new TextEncoder().encode(spec.xmp)])));
  if (spec.irb) segs.push(buildSegment(0xed, concatBytes([encodeLatin1(PS_SIG), spec.irb])));
  if (spec.comment) segs.push(buildSegment(0xfe, new TextEncoder().encode(spec.comment)));
  let inserted = false;
  while (pos < baseJpeg.length) {
    const marker = baseJpeg[pos + 1];
    const len = (baseJpeg[pos + 2] << 8) | baseJpeg[pos + 3];
    if (marker === 0xda) break;
    const seg = baseJpeg.subarray(pos, pos + 2 + len);
    const isMeta = ((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe) && !(spec.keepJumbf && marker === 0xeb);
    if (!isMeta) parts.push(seg);
    if (marker === 0xe0 && !inserted) {
      parts.push(...segs);
      inserted = true;
    }
    pos += 2 + len;
  }
  if (!inserted) parts.splice(1, 0, ...segs);
  parts.push(baseJpeg.subarray(pos));
  return concatBytes(parts);
}

/** A fake APP11 JPEG-XT/JUMBF payload with a c2pa label (structure only). */
export function fakeJumbfApp11(extra = ""): Uint8Array {
  const label = encodeLatin1(`jumb\0\0\0\0jumdc2pa\0${extra}`);
  return concatBytes([encodeLatin1("JP"), new Uint8Array([0, 1, 0, 0, 0, 1]), be32(label.length + 4), label]);
}

/* ------------------------------------------------------------------- PNG */

export interface PngSpec {
  text?: [string, string][];
  xmp?: string;
  exif?: Uint8Array;
  caBX?: Uint8Array;
}

export function buildPng(spec: PngSpec = {}): Uint8Array {
  const ihdr = concatBytes([be32(1), be32(1), new Uint8Array([8, 2, 0, 0, 0])]);
  const raw = new Uint8Array([0, 255, 0, 0]); // filter byte + one red RGB pixel
  const idat = new Uint8Array(deflateSync(raw));
  const chunks: Uint8Array[] = [PNG_SIGNATURE, buildChunk("IHDR", ihdr)];
  if (spec.exif) chunks.push(buildChunk("eXIf", spec.exif));
  for (const [k, v] of spec.text ?? []) chunks.push(buildChunk("tEXt", concatBytes([encodeLatin1(k), new Uint8Array([0]), encodeLatin1(v)])));
  if (spec.xmp) {
    chunks.push(buildChunk("iTXt", concatBytes([encodeLatin1("XML:com.adobe.xmp"), new Uint8Array([0, 0, 0, 0, 0]), new TextEncoder().encode(spec.xmp)])));
  }
  if (spec.caBX) chunks.push(buildChunk("caBX", spec.caBX));
  chunks.push(buildChunk("IDAT", idat), buildChunk("IEND", new Uint8Array(0)));
  return concatBytes(chunks);
}

/* ------------------------------------------------------------------ WebP */

export function buildWebp(spec: { exif?: Uint8Array; xmp?: string } = {}): Uint8Array {
  const simple = b64(TINY_WEBP_B64);
  const vp8l = simple.subarray(12); // the VP8L chunk
  const flags = (spec.exif ? 0x08 : 0) | (spec.xmp ? 0x04 : 0);
  const vp8x = new Uint8Array(10);
  vp8x[0] = flags; // width-1 = 0, height-1 = 0
  const parts = [buildRiffChunk("VP8X", vp8x), vp8l];
  if (spec.exif) parts.push(buildRiffChunk("EXIF", spec.exif));
  if (spec.xmp) parts.push(buildRiffChunk("XMP ", new TextEncoder().encode(spec.xmp)));
  const payload = concatBytes(parts);
  const header = new Uint8Array(12);
  header.set(encodeLatin1("RIFF"));
  writeU32le(header, 4, payload.length + 4);
  header.set(encodeLatin1("WEBP"), 8);
  return concatBytes([header, payload]);
}
