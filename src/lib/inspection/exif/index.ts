/** Module C: EXIF metadata inspection. */
import type { Finding, MetadataField, ModuleResult } from "@/types/inspection";
import type { InspectionContext } from "../context";
import { dedupeFindings, softwareFindings, statusFromFindings } from "../findings";
import { clip, detectGenerationParameters } from "../provenance/patterns";
import { COLOR_SPACE_LABEL, COMPOSITE_IMAGE_LABEL, ORIENTATION_LABEL, tagName } from "./tags";
import { readRational, type IfdKind, type ParsedTiff, type TiffEntry, type TiffValue } from "./tiff";
import { latin1, decodeText } from "@/lib/processing/bytes";

const GROUP: Record<IfdKind, string> = {
  ifd0: "Image (IFD0)",
  exif: "Capture (Exif IFD)",
  gps: "GPS location",
  interop: "Interoperability",
  ifd1: "Embedded thumbnail (IFD1)",
};

const SKIP_TAGS = new Set([0x8769, 0x8825, 0xa005, 0x0201, 0x0202, 0x927c, 0x02bc, 0x83bb, 0xc4a5]);

export interface ExifSummary {
  make?: string;
  model?: string;
  software?: string;
  artist?: string;
  copyright?: string;
  dateTime?: string;
  dateTimeOriginal?: string;
  dateTimeDigitized?: string;
  orientation?: number;
  gps?: { latitude: number; longitude: number; altitude?: number };
  hasThumbnail: boolean;
  userComment?: string;
  imageDescription?: string;
}

function entry(t: ParsedTiff, kind: IfdKind, tag: number): TiffEntry | undefined {
  return t.ifds[kind]?.entries.find((e) => e.tag === tag);
}

function str(v: TiffValue | undefined): string | undefined {
  if (v === null || v === undefined) return undefined;
  if (typeof v === "string") return v || undefined;
  if (typeof v === "number") return String(v);
  return undefined;
}

/** Decode EXIF UserComment (8-byte charset prefix). */
export function decodeUserComment(v: TiffValue): string | undefined {
  if (!(v instanceof Uint8Array) || v.length < 8) return undefined;
  const prefix = latin1(v, 0, 8);
  const body = v.subarray(8);
  let text: string;
  if (prefix.startsWith("UNICODE")) {
    // UCS-2. Writers disagree on byte order, so guess it from where the NULs are.
    const be = body.length > 1 && body[0] === 0 && body[1] !== 0;
    text = new TextDecoder(be ? "utf-16be" : "utf-16le").decode(body);
  } else {
    text = decodeText(body);
  }
  const cleaned = text.replace(/\0+$/g, "").trim();
  return cleaned || undefined;
}

function decodeXp(v: TiffValue): string | undefined {
  const bytes = v instanceof Uint8Array ? v : Array.isArray(v) ? Uint8Array.from(v) : null;
  if (!bytes) return undefined;
  return new TextDecoder("utf-16le").decode(bytes).replace(/\0+$/g, "").trim() || undefined;
}

function gpsCoord(values: TiffValue | undefined, ref: string | undefined): number | undefined {
  if (!Array.isArray(values) || values.length < 3) return undefined;
  const [d, m, s] = values;
  let deg = d + m / 60 + s / 3600;
  if (ref === "S" || ref === "W") deg = -deg;
  return Number.isFinite(deg) ? Math.round(deg * 1e6) / 1e6 : undefined;
}

export function summarizeExif(t: ParsedTiff): ExifSummary {
  const lat = gpsCoord(entry(t, "gps", 2)?.value, str(entry(t, "gps", 1)?.value));
  const lon = gpsCoord(entry(t, "gps", 4)?.value, str(entry(t, "gps", 3)?.value));
  const alt = entry(t, "gps", 6)?.value;
  return {
    make: str(entry(t, "ifd0", 0x010f)?.value),
    model: str(entry(t, "ifd0", 0x0110)?.value),
    software: str(entry(t, "ifd0", 0x0131)?.value),
    artist: str(entry(t, "ifd0", 0x013b)?.value) ?? decodeXp(entry(t, "ifd0", 0x9c9d)?.value ?? null),
    copyright: str(entry(t, "ifd0", 0x8298)?.value),
    dateTime: str(entry(t, "ifd0", 0x0132)?.value),
    dateTimeOriginal: str(entry(t, "exif", 0x9003)?.value),
    dateTimeDigitized: str(entry(t, "exif", 0x9004)?.value),
    orientation: typeof entry(t, "ifd0", 0x0112)?.value === "number" ? (entry(t, "ifd0", 0x0112)!.value as number) : undefined,
    gps: lat !== undefined && lon !== undefined && !(lat === 0 && lon === 0)
      ? { latitude: lat, longitude: lon, altitude: typeof alt === "number" ? Math.round(alt * 10) / 10 : undefined }
      : undefined,
    hasThumbnail: !!t.thumbnail,
    userComment: decodeUserComment(entry(t, "exif", 0x9286)?.value ?? null),
    imageDescription: str(entry(t, "ifd0", 0x010e)?.value),
  };
}

function formatEntry(t: ParsedTiff, kind: IfdKind, e: TiffEntry, tiffBytes: Uint8Array): string {
  const name = tagName(kind, e.tag);
  const v = e.value;
  if (v === null) return "(unreadable)";
  switch (name) {
    case "Orientation":
      return typeof v === "number" ? `${ORIENTATION_LABEL[v] ?? "Unknown"} (${v})` : String(v);
    case "ColorSpace":
      return typeof v === "number" ? (COLOR_SPACE_LABEL[v] ?? String(v)) : String(v);
    case "CompositeImage":
      return typeof v === "number" ? (COMPOSITE_IMAGE_LABEL[v] ?? String(v)) : String(v);
    case "ExposureTime": {
      if (!e.inline || e.valueByteLength === 8) {
        const [n, d] = readRational(tiffBytes, t.littleEndian, e.valueOffset);
        if (n && d && d > n) return `1/${Math.round(d / n)} s`;
      }
      return typeof v === "number" ? `${v} s` : String(v);
    }
    case "FNumber":
      return typeof v === "number" ? `f/${v.toFixed(1)}` : String(v);
    case "FocalLength":
      return typeof v === "number" ? `${Math.round(v * 10) / 10} mm` : String(v);
    case "UserComment":
      return decodeUserComment(v) ?? "(empty)";
    case "XPTitle":
    case "XPComment":
    case "XPAuthor":
    case "XPKeywords":
    case "XPSubject":
      return decodeXp(v) ?? "(empty)";
    case "ExifVersion":
    case "FlashpixVersion":
    case "InteroperabilityVersion":
      return v instanceof Uint8Array ? latin1(v) : Array.isArray(v) ? String.fromCharCode(...v) : String(v);
    case "GPSLatitude":
    case "GPSLongitude":
      return Array.isArray(v) ? `${v[0]}° ${v[1]}' ${Math.round(v[2] * 100) / 100}"` : String(v);
  }
  if (v instanceof Uint8Array) return v.length > 32 ? `(${v.length} bytes of binary data)` : Array.from(v).join(" ");
  if (Array.isArray(v)) return v.length > 16 ? `(${v.length} values)` : v.map((x) => Math.round(x * 1000) / 1000).join(", ");
  if (typeof v === "number") return String(Math.round(v * 10000) / 10000);
  return v;
}

export function inspectExif(ctx: InspectionContext): ModuleResult {
  const base = { id: "exif" as const, title: "EXIF metadata" };
  const limitations = [
    "EXIF values are plain, unsigned text and numbers. Anyone can add, edit or remove them, so they cannot prove where an image came from.",
  ];

  if (!ctx.blocks.exif) {
    const unsupported = ctx.format === "gif" || ctx.format === "bmp" || ctx.format === "unknown";
    return {
      ...base,
      status: unsupported ? "unsupported" : "not-detected",
      state: unsupported ? "Format not structurally supported" : "No EXIF block",
      summary: unsupported
        ? "PixelProof does not parse EXIF for this format."
        : "The file contains no EXIF data. Many export tools and social platforms strip EXIF, so its absence says nothing about origin.",
      findings: [],
      fields: [],
      limitations,
    };
  }
  if (!ctx.exif) {
    return {
      ...base,
      status: "inconclusive",
      state: "EXIF block unreadable",
      summary: "An EXIF block exists but could not be parsed. It may be truncated or malformed.",
      findings: [],
      fields: [],
      limitations,
      error: ctx.exifError,
    };
  }

  const t = ctx.exif;
  const tiffBytes = ctx.blocks.exif.tiff;
  const fields: MetadataField[] = [];
  for (const kind of ["ifd0", "exif", "gps", "interop", "ifd1"] as IfdKind[]) {
    const ifd = t.ifds[kind];
    if (!ifd) continue;
    for (const e of ifd.entries) {
      if (SKIP_TAGS.has(e.tag)) continue;
      fields.push({ group: GROUP[kind], key: tagName(kind, e.tag), value: formatEntry(t, kind, e, tiffBytes) });
    }
    if (kind === "exif" && ifd.entries.some((e) => e.tag === 0x927c)) {
      const mn = ifd.entries.find((e) => e.tag === 0x927c)!;
      fields.push({ group: GROUP.exif, key: "MakerNote", value: `(${mn.count} bytes, manufacturer-specific)` });
    }
  }

  const s = summarizeExif(t);
  const findings: Finding[] = [];
  findings.push(...softwareFindings("exif-software", s.software, "EXIF · Software"));

  for (const [label, text] of [["UserComment", s.userComment], ["ImageDescription", s.imageDescription]] as const) {
    if (!text) continue;
    const params = detectGenerationParameters("", text);
    if (params) {
      findings.push({
        id: `exif-genparams-${label}`,
        kind: "ai-generated",
        label: `AI generation parameters in EXIF ${label}`,
        value: clip(text),
        explanation: `${params.evidence}. This layout is written by ${params.tool} when saving generated images.`,
        source: `EXIF · ${label}`,
      });
    }
  }

  if (s.make || s.model) {
    findings.push({
      id: "exif-camera",
      kind: "info",
      label: "Camera make/model recorded",
      value: [s.make, s.model].filter(Boolean).join(" "),
      explanation:
        "Camera fields are usually written by the capturing device. They are unsigned and can be copied or edited, so they suggest a capture origin without proving it.",
      source: "EXIF · Make / Model",
    });
  }
  if (s.gps) {
    findings.push({
      id: "exif-gps",
      kind: "privacy",
      label: "GPS location embedded",
      value: `${s.gps.latitude}, ${s.gps.longitude}`,
      explanation: "This file reveals where it was captured. Consider removing GPS data before publishing.",
      source: "EXIF · GPS IFD",
    });
  }
  if (s.artist) {
    findings.push({
      id: "exif-artist",
      kind: "privacy",
      label: "Author name embedded",
      value: s.artist,
      explanation: "A personal name is stored in the file.",
      source: "EXIF · Artist / XPAuthor",
    });
  }
  const serial = t.ifds.exif?.entries.find((e) => e.tag === 0xa431 || e.tag === 0xa430);
  if (serial) {
    findings.push({
      id: "exif-serial",
      kind: "privacy",
      label: "Device serial number or owner name",
      value: str(serial.value),
      explanation: "Device identifiers can link images back to a specific camera or owner.",
      source: `EXIF · ${tagName("exif", serial.tag)}`,
    });
  }
  if (s.hasThumbnail) {
    findings.push({
      id: "exif-thumbnail",
      kind: "privacy",
      label: "Embedded EXIF thumbnail",
      explanation:
        "An embedded preview image exists. Some editors do not refresh it, so it can show an earlier, uncropped or unedited version of the picture.",
      source: "EXIF · IFD1",
    });
  }

  const deduped = dedupeFindings(findings);
  const status = statusFromFindings(deduped);
  return {
    ...base,
    status,
    state: `${fields.length} EXIF fields`,
    summary:
      status === "detected"
        ? "EXIF contains values associated with AI image generation."
        : "EXIF contains no AI-origin values. Editing software and camera fields are reported for context only.",
    findings: deduped,
    fields,
    limitations: ctx.blocks.bestEffort
      ? [...limitations, "EXIF was located by byte scanning, not structured parsing, because this container format is not fully supported."]
      : limitations,
    details: { summary: s, source: ctx.blocks.exif.source, warnings: t.warnings },
  };
}
