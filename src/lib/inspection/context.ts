/**
 * The inspection context is built once per file and shared by every
 * worker-side detection adapter, so containers are only parsed once.
 */
import type { ImageFormat } from "@/types/inspection";
import { extractMetadataBlocks, type MetadataBlocks } from "@/lib/processing/extract";
import { parseTiff, type ParsedTiff } from "./exif/tiff";
import { readIptcFromIrb, type IimRecord } from "./iptc/iim";
import { parseXmp, type ParsedXmp } from "./xmp/rdf";

export interface InspectionContext {
  bytes: Uint8Array;
  format: ImageFormat;
  blocks: MetadataBlocks;
  exif: ParsedTiff | null;
  exifError?: string;
  xmp: ParsedXmp | null;
  xmpError?: string;
  xmpExtended: ParsedXmp | null;
  iptcIim: IimRecord[];
  iptcError?: string;
}

export async function buildContext(bytes: Uint8Array, format: ImageFormat): Promise<InspectionContext> {
  const blocks = await extractMetadataBlocks(bytes, format);
  const ctx: InspectionContext = {
    bytes, format, blocks, exif: null, xmp: null, xmpExtended: null, iptcIim: [],
  };
  if (blocks.exif) {
    try {
      ctx.exif = parseTiff(blocks.exif.tiff);
    } catch (e) {
      ctx.exifError = e instanceof Error ? e.message : String(e);
    }
  }
  if (blocks.xmp) {
    try {
      ctx.xmp = parseXmp(blocks.xmp.xml);
    } catch (e) {
      ctx.xmpError = e instanceof Error ? e.message : String(e);
    }
  }
  if (blocks.xmpExtended) {
    try {
      ctx.xmpExtended = parseXmp(blocks.xmpExtended.xml);
    } catch {
      /* extended XMP is optional; ignore parse failures */
    }
  }
  if (blocks.photoshopIrb) {
    try {
      ctx.iptcIim = readIptcFromIrb(blocks.photoshopIrb);
    } catch (e) {
      ctx.iptcError = e instanceof Error ? e.message : String(e);
    }
  }
  return ctx;
}

/** Properties from the main and extended XMP packets combined. */
export function allXmpProps(ctx: InspectionContext) {
  return [...(ctx.xmp?.properties ?? []), ...(ctx.xmpExtended?.properties ?? [])];
}
