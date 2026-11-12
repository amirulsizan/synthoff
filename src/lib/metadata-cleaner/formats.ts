/**
 * Lossless, container-level metadata removal for JPEG, PNG and WebP. Image
 * data (scans, IDAT, VP8/VP8L bitstreams) is copied byte-for-byte.
 * C2PA manifest stores and ICC colour profiles are always preserved.
 */
import {
  buildSegment,
  classifySegment,
  EXIF_SIG,
  parseJpeg,
  PS_SIG,
  XMP_EXT_SIG,
  XMP_SIG,
} from "@/lib/processing/containers/jpeg";
import { buildChunk, buildITXt, parsePng, PNG_SIGNATURE, PNG_XMP_KEYWORD, readPngText } from "@/lib/processing/containers/png";
import { buildRiffChunk, parseWebp, VP8X_FLAGS } from "@/lib/processing/containers/webp";
import { concatBytes, decodeText, encodeLatin1, startsWithAscii, writeU32le } from "@/lib/processing/bytes";
import { IIM_PERSONAL, IRB_IPTC, IRB_IPTC_DIGEST, parseIim, parseIrb, serializeIim, serializeIrb } from "@/lib/inspection/iptc/iim";
import { buildOrientationOnlyExif, readOrientation, redactExif } from "./exif-redact";
import type { CleanAction, CleanOptions } from "./options";
import { buildPredicate, rewriteXmp, selectionIsEmpty, wouldChange, type XmpCleanSelection } from "./xmp-rewrite";
import { NS } from "@/lib/inspection/xmp/namespaces";

export interface FormatCleanOutput {
  bytes: Uint8Array;
  actions: CleanAction[];
  preserved: Set<string>;
  warnings: string[];
}

function xmpSelection(o: CleanOptions): XmpCleanSelection {
  return { all: o.xmpAll, extras: o.xmpExtras, author: o.author, iptc: o.iptc, gps: o.gps || o.exif, exifMirror: o.exif };
}

/** Process an EXIF TIFF block. Returns the replacement block or null to drop it. */
function processExif(tiff: Uint8Array, o: CleanOptions, actions: CleanAction[], warnings: string[]): Uint8Array | null {
  if (o.exif) {
    const orientation = readOrientation(tiff);
    actions.push({ category: "EXIF", description: `Removed EXIF block (${tiff.length} bytes)` });
    if (orientation && orientation !== 1) {
      actions.push({ category: "EXIF", description: `Kept orientation only (value ${orientation}) so the image displays the same way` });
      return buildOrientationOnlyExif(orientation);
    }
    return null;
  }
  if (!o.gps && !o.author && !o.comments) return tiff;
  try {
    const r = redactExif(tiff, { gps: o.gps, author: o.author, thumbnail: o.comments });
    for (const a of r.actions) actions.push({ category: "EXIF", description: a });
    return r.bytes;
  } catch (e) {
    warnings.push(`EXIF could not be parsed for selective redaction and was left unchanged (${e instanceof Error ? e.message : e}).`);
    return tiff;
  }
}

function processXmp(xml: string, o: CleanOptions, actions: CleanAction[], warnings: string[]): string | null {
  const sel = xmpSelection(o);
  if (selectionIsEmpty(sel)) return xml;
  try {
    const r = rewriteXmp(xml, buildPredicate(sel));
    if (!r.changed) return xml;
    actions.push({
      category: "XMP",
      description: r.xml === null ? `Removed XMP packet (${r.removed.length} properties)` : `Removed XMP properties: ${summarizeList(r.removed)}`,
    });
    return r.xml;
  } catch (e) {
    warnings.push(`XMP is malformed and was ${o.xmpAll ? "removed entirely" : "left unchanged"} (${e instanceof Error ? e.message : e}).`);
    return o.xmpAll ? null : xml;
  }
}

function summarizeList(items: string[]): string {
  const uniq = [...new Set(items)];
  return uniq.length > 8 ? `${uniq.slice(0, 8).join(", ")} and ${uniq.length - 8} more` : uniq.join(", ");
}

/** Process a Photoshop IRB block (IPTC lives inside). Returns null to drop. */
function processIrb(irb: Uint8Array, o: CleanOptions, actions: CleanAction[]): Uint8Array | null {
  if (!o.iptc && !o.author) return irb;
  const resources = parseIrb(irb);
  let iptcChanged = false;
  const kept = [];
  for (const r of resources) {
    if (r.id === IRB_IPTC) {
      if (o.iptc) {
        actions.push({ category: "IPTC", description: `Removed IPTC-IIM record (${r.data.length} bytes)` });
        iptcChanged = true;
        continue;
      }
      const ds = parseIim(r.data);
      const filtered = ds.filter((d) => !IIM_PERSONAL.includes(`${d.record}:${d.dataset}`));
      if (filtered.length !== ds.length) {
        actions.push({ category: "IPTC", description: `Removed ${ds.length - filtered.length} personal IPTC-IIM fields (by-line, contact, writer)` });
        kept.push({ ...r, data: serializeIim(filtered) });
        iptcChanged = true;
        continue;
      }
    }
    kept.push(r);
  }
  if (!iptcChanged) return irb;
  // The IPTC digest (an MD5 of the old record) is stale once IPTC changes.
  const final = kept.filter((r) => r.id !== IRB_IPTC_DIGEST);
  return final.length ? serializeIrb(final) : null;
}

/* ------------------------------------------------------------------ JPEG */

export function cleanJpegBytes(b: Uint8Array, o: CleanOptions): FormatCleanOutput {
  const parsed = parseJpeg(b);
  const actions: CleanAction[] = [];
  const warnings: string[] = [];
  const preserved = new Set<string>();
  const parts: Uint8Array[] = [new Uint8Array([0xff, 0xd8])];

  // Decide XMP handling up front: the main packet's outcome affects Extended XMP.
  const sel = xmpSelection(o);
  const mainXmpSeg = parsed.segments.find((s) => classifySegment(b, s) === "xmp");
  const mainXml = mainXmpSeg ? decodeText(b.subarray(mainXmpSeg.dataStart + XMP_SIG.length, mainXmpSeg.end)) : null;
  const mainOut = mainXml === null ? null : processXmp(mainXml, o, actions, warnings);
  const extSegments = parsed.segments.filter((s) => classifySegment(b, s) === "xmp-extended");
  let dropExtended = false;
  if (extSegments.length && !selectionIsEmpty(sel)) {
    if (o.xmpAll || (mainXml !== null && mainOut === null)) dropExtended = true; // nothing would reference it
    else {
      const ext = reassembleExtended(b, extSegments);
      dropExtended = ext !== null && wouldChange(ext, buildPredicate(sel));
    }
    if (dropExtended) actions.push({ category: "XMP", description: `Removed Extended XMP (${extSegments.length} segments)` });
  }

  const irbSegments = parsed.segments.filter((s) => classifySegment(b, s) === "photoshop-irb");
  let irbWritten = false;

  for (const s of parsed.segments) {
    const kind = classifySegment(b, s);
    const raw = b.subarray(s.offset, s.end);
    switch (kind) {
      case "exif": {
        const tiff = b.subarray(s.dataStart + EXIF_SIG.length, s.end);
        const out = processExif(tiff, o, actions, warnings);
        if (out === tiff) parts.push(raw);
        else if (out) parts.push(buildSegment(0xe1, concatBytes([encodeLatin1(EXIF_SIG), out])));
        break;
      }
      case "xmp": {
        // Non-standard extra XMP packets are cleaned independently.
        const xml = s === mainXmpSeg ? mainXml! : decodeText(b.subarray(s.dataStart + XMP_SIG.length, s.end));
        let out = s === mainXmpSeg ? mainOut : processXmp(xml, o, actions, warnings);
        if (out !== null && dropExtended) out = removeHasExtended(out);
        if (out === xml) parts.push(raw);
        else if (out !== null) parts.push(buildSegment(0xe1, concatBytes([encodeLatin1(XMP_SIG), new TextEncoder().encode(out)])));
        break;
      }
      case "xmp-extended":
        if (!dropExtended) parts.push(raw);
        break;
      case "photoshop-irb": {
        if (irbWritten) break;
        irbWritten = true;
        const irb = concatBytes(irbSegments.map((x) => b.subarray(x.dataStart + PS_SIG.length, x.end)));
        const out = processIrb(irb, o, actions);
        if (out === irb) irbSegments.forEach((x) => parts.push(b.subarray(x.offset, x.end)));
        else if (out) {
          const max = 0xffff - 2 - PS_SIG.length;
          for (let p = 0; p < out.length; p += max) {
            parts.push(buildSegment(0xed, concatBytes([encodeLatin1(PS_SIG), out.subarray(p, p + max)])));
          }
        }
        break;
      }
      case "comment":
        if (o.comments) actions.push({ category: "Comments", description: `Removed JPEG comment (${s.end - s.dataStart} bytes)` });
        else parts.push(raw);
        break;
      case "jumbf":
        preserved.add("Content Credentials (C2PA manifest store)");
        parts.push(raw);
        break;
      case "icc":
        preserved.add("ICC colour profile");
        parts.push(raw);
        break;
      default:
        parts.push(raw);
    }
  }
  parts.push(b.subarray(parsed.scanStart));
  preserved.add("Compressed image data (byte-for-byte)");
  if (parsed.segments.some((s) => classifySegment(b, s) === "mpf") && actions.length) {
    warnings.push("This JPEG contains multi-picture (MPF) data, such as a depth map or gain map. Removing segments that precede it may affect how some apps read the secondary images.");
  }
  return { bytes: concatBytes(parts), actions, preserved, warnings };
}

function reassembleExtended(b: Uint8Array, segs: { dataStart: number; end: number }[]): string | null {
  try {
    const pieces = segs.map((s) => {
      const p = s.dataStart + XMP_EXT_SIG.length;
      const view = new DataView(b.buffer, b.byteOffset);
      return { total: view.getUint32(p + 32), offset: view.getUint32(p + 36), data: b.subarray(p + 40, s.end) };
    });
    const total = pieces[0].total;
    if (total > b.length) return null;
    const buf = new Uint8Array(total);
    for (const piece of pieces) {
      if (piece.offset < total) buf.set(piece.data.subarray(0, total - piece.offset), piece.offset);
    }
    return decodeText(buf);
  } catch {
    return null;
  }
}

function removeHasExtended(xml: string): string {
  try {
    const r = rewriteXmp(xml, (p) => p.ns === NS.xmpNote && p.local === "HasExtendedXMP");
    return r.xml ?? xml;
  } catch {
    return xml;
  }
}

/* ------------------------------------------------------------------- PNG */

const RAW_PROFILE_EXIF = new Set(["Raw profile type exif", "Raw profile type APP1"]);
const RAW_PROFILE_IPTC = new Set(["Raw profile type iptc", "Raw profile type 8bim"]);

export async function cleanPngBytes(b: Uint8Array, o: CleanOptions): Promise<FormatCleanOutput> {
  const chunks = parsePng(b);
  const texts = await readPngText(b, chunks);
  const textByOffset = new Map(texts.map((t) => [t.chunk.offset, t]));
  const actions: CleanAction[] = [];
  const warnings: string[] = [];
  const preserved = new Set<string>();
  const parts: Uint8Array[] = [PNG_SIGNATURE];

  for (const c of chunks) {
    const raw = b.subarray(c.offset, c.end);
    const data = b.subarray(c.dataStart, c.dataStart + c.length);
    if (c.type === "eXIf") {
      const hasPrefix = startsWithAscii(data, 0, EXIF_SIG);
      const tiff = hasPrefix ? data.subarray(6) : data;
      const out = processExif(tiff, o, actions, warnings);
      if (out === tiff) parts.push(raw);
      else if (out) parts.push(buildChunk("eXIf", out));
      continue;
    }
    if (c.type === "caBX") {
      preserved.add("Content Credentials (C2PA manifest store)");
      parts.push(raw);
      continue;
    }
    if (c.type === "iCCP") preserved.add("ICC colour profile");
    const t = textByOffset.get(c.offset);
    if (t) {
      if (t.keyword === PNG_XMP_KEYWORD) {
        if (t.undecoded) {
          if (o.xmpAll) actions.push({ category: "XMP", description: "Removed compressed XMP chunk" });
          else parts.push(raw);
          continue;
        }
        const out = processXmp(t.text, o, actions, warnings);
        if (out === t.text) parts.push(raw);
        else if (out !== null) parts.push(buildITXt(PNG_XMP_KEYWORD, out));
        continue;
      }
      if (RAW_PROFILE_EXIF.has(t.keyword) && (o.exif || o.gps || o.author)) {
        actions.push({ category: "EXIF", description: `Removed "${t.keyword}" text chunk` });
        continue;
      }
      if (RAW_PROFILE_IPTC.has(t.keyword) && (o.iptc || o.author)) {
        actions.push({ category: "IPTC", description: `Removed "${t.keyword}" text chunk` });
        continue;
      }
      if (t.keyword === "Raw profile type xmp" && o.xmpAll) {
        actions.push({ category: "XMP", description: `Removed "${t.keyword}" text chunk` });
        continue;
      }
      if (o.author && /^(author|artist|creator)$/i.test(t.keyword)) {
        actions.push({ category: "Author", description: `Removed PNG "${t.keyword}" text` });
        continue;
      }
      if (o.comments && !t.keyword.startsWith("Raw profile type")) {
        actions.push({ category: "Comments", description: `Removed PNG ${t.chunkType} "${t.keyword}"` });
        continue;
      }
      parts.push(raw);
      continue;
    }
    parts.push(raw);
  }
  preserved.add("Compressed image data (byte-for-byte)");
  return { bytes: concatBytes(parts), actions, preserved, warnings };
}

/* ------------------------------------------------------------------ WebP */

export function cleanWebpBytes(b: Uint8Array, o: CleanOptions): FormatCleanOutput {
  const chunks = parseWebp(b);
  const actions: CleanAction[] = [];
  const warnings: string[] = [];
  const preserved = new Set<string>();
  const body: Uint8Array[] = [];
  let hasExif = false;
  let hasXmp = false;
  let vp8xIndex = -1;

  for (const c of chunks) {
    const raw = b.subarray(c.offset, c.end);
    const data = b.subarray(c.dataStart, c.dataStart + c.size);
    if (c.fourcc === "EXIF") {
      const hasPrefix = startsWithAscii(data, 0, EXIF_SIG);
      const tiff = hasPrefix ? data.subarray(6) : data;
      const out = processExif(tiff, o, actions, warnings);
      if (out === tiff) {
        body.push(raw);
        hasExif = true;
      } else if (out) {
        body.push(buildRiffChunk("EXIF", out));
        hasExif = true;
      }
      continue;
    }
    if (c.fourcc === "XMP ") {
      const xml = decodeText(data);
      const out = processXmp(xml, o, actions, warnings);
      if (out === xml) {
        body.push(raw);
        hasXmp = true;
      } else if (out !== null) {
        body.push(buildRiffChunk("XMP ", new TextEncoder().encode(out)));
        hasXmp = true;
      }
      continue;
    }
    if (c.fourcc === "C2PA") preserved.add("Content Credentials (C2PA manifest store)");
    if (c.fourcc === "ICCP") preserved.add("ICC colour profile");
    if (c.fourcc === "VP8X") vp8xIndex = body.length;
    body.push(raw);
  }

  if (vp8xIndex >= 0) {
    const vp8x = body[vp8xIndex].slice();
    let flags = vp8x[8];
    flags = hasExif ? flags | VP8X_FLAGS.exif : flags & ~VP8X_FLAGS.exif;
    flags = hasXmp ? flags | VP8X_FLAGS.xmp : flags & ~VP8X_FLAGS.xmp;
    vp8x[8] = flags;
    body[vp8xIndex] = vp8x;
  }
  const payload = concatBytes(body);
  const header = new Uint8Array(12);
  header.set(encodeLatin1("RIFF"), 0);
  writeU32le(header, 4, payload.length + 4);
  header.set(encodeLatin1("WEBP"), 8);
  preserved.add("Compressed image data (byte-for-byte)");
  return { bytes: concatBytes([header, payload]), actions, preserved, warnings };
}
