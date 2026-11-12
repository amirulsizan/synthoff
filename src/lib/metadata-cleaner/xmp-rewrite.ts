/**
 * Minimal-edit XMP property removal. Properties are removed by splicing their
 * exact source ranges, so everything else in the packet stays byte-identical.
 */
import { NS } from "@/lib/inspection/xmp/namespaces";
import { parseXmp, type XmpProperty } from "@/lib/inspection/xmp/rdf";

export type XmpPredicate = (p: XmpProperty) => boolean;

/** Properties that must never be removed (they link to signed provenance). */
export function isProtected(p: XmpProperty): boolean {
  return p.ns === NS.dcterms && p.local === "provenance";
}

const XMP_EXTRAS: Record<string, Set<string> | "*"> = {
  [NS.xmpMM]: new Set([
    "History", "DerivedFrom", "Ingredients", "Pantry", "Manifest", "DocumentID", "InstanceID",
    "OriginalDocumentID", "Manager", "ManagerVariant", "ManageTo", "ManageUI", "VersionID", "Versions",
  ]),
  [NS.photoshop]: new Set(["DocumentAncestors", "TextLayers", "History"]),
  [NS.xmp]: new Set(["Thumbnails"]),
  [NS.crs]: "*",
  [NS.xmpTPg]: "*",
};

const AUTHOR: Record<string, Set<string>> = {
  [NS.dc]: new Set(["creator"]),
  [NS.photoshop]: new Set(["AuthorsPosition", "CaptionWriter"]),
  [NS.Iptc4xmpCore]: new Set(["CreatorContactInfo"]),
  [NS.aux]: new Set(["SerialNumber", "OwnerName", "LensSerialNumber"]),
  [NS.exifEX]: new Set(["BodySerialNumber", "CameraOwnerName", "LensSerialNumber"]),
  [NS.plus]: new Set(["ImageCreator"]),
  [NS.xmp]: new Set(["Author"]),
};

const IPTC_PHOTOSHOP = new Set([
  "Credit", "Source", "City", "State", "Country", "Headline", "Instructions",
  "TransmissionReference", "Urgency", "Category", "SupplementalCategories",
]);

const EXIF_MIRROR_NS = new Set<string>([NS.exif, NS.tiff, NS.exifEX, NS.aux]);

function matches(table: Record<string, Set<string> | "*">, p: XmpProperty): boolean {
  const entry = table[p.ns];
  return entry === "*" || (!!entry && entry.has(p.local));
}

export interface XmpCleanSelection {
  all: boolean;
  extras: boolean;
  author: boolean;
  iptc: boolean;
  gps: boolean;
  exifMirror: boolean;
}

export function buildPredicate(sel: XmpCleanSelection): XmpPredicate {
  return (p) => {
    if (isProtected(p)) return false;
    if (sel.all) return true;
    if (sel.extras && matches(XMP_EXTRAS, p)) return true;
    if (sel.author && matches(AUTHOR, p)) return true;
    if (sel.iptc && (p.ns === NS.Iptc4xmpCore || p.ns === NS.Iptc4xmpExt || (p.ns === NS.photoshop && IPTC_PHOTOSHOP.has(p.local)))) return true;
    if (sel.gps && p.ns === NS.exif && p.local.startsWith("GPS")) return true;
    if (sel.exifMirror && EXIF_MIRROR_NS.has(p.ns)) return true;
    return false;
  };
}

export function selectionIsEmpty(sel: XmpCleanSelection): boolean {
  return !sel.all && !sel.extras && !sel.author && !sel.iptc && !sel.gps && !sel.exifMirror;
}

export interface XmpRewriteResult {
  /** New XML, or null when no properties remain and the packet should be dropped. */
  xml: string | null;
  removed: string[];
  changed: boolean;
}

export function rewriteXmp(xml: string, predicate: XmpPredicate): XmpRewriteResult {
  const parsed = parseXmp(xml);
  const targets = parsed.properties.filter(predicate);
  if (!targets.length) return { xml, removed: [], changed: false };

  const ranges = targets
    .map((p) => {
      let start = p.range.start;
      // Swallow the whitespace (indentation / separating space) before the property.
      while (start > 0 && (xml[start - 1] === " " || xml[start - 1] === "\t")) start -= 1;
      if (p.form === "element" && start > 0 && xml[start - 1] === "\n") start -= 1;
      if (p.form === "element" && start > 0 && xml[start - 1] === "\r") start -= 1;
      return { start, end: p.range.end };
    })
    .sort((a, b) => b.start - a.start);

  let out = xml;
  let lastStart = Number.POSITIVE_INFINITY;
  for (const r of ranges) {
    if (r.end > lastStart) continue; // nested/overlapping (should not happen for top-level props)
    out = out.slice(0, r.start) + out.slice(r.end);
    lastStart = r.start;
  }
  // Validate: the result must still be well-formed XMP. Throws if not.
  const reparsed = parseXmp(out);
  const removed = targets.map((p) => `${p.prefix}:${p.local}`);
  if (reparsed.properties.length === 0) return { xml: null, removed, changed: true };
  return { xml: out, removed, changed: true };
}

/** Whether any property in the packet would be affected. */
export function wouldChange(xml: string, predicate: XmpPredicate): boolean {
  try {
    return parseXmp(xml).properties.some(predicate);
  } catch {
    return false;
  }
}
