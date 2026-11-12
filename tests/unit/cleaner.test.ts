import { describe, expect, it } from "vitest";
import { cleanImage } from "@/lib/metadata-cleaner";
import { DEFAULT_CLEAN_OPTIONS, type CleanOptions } from "@/lib/metadata-cleaner/options";
import { inspectCore } from "@/lib/inspection/engine-core";
import { buildSegment, parseJpeg, XMP_EXT_SIG } from "@/lib/processing/containers/jpeg";
import { concatBytes, encodeLatin1 } from "@/lib/processing/bytes";
import { readIptcFromIrb } from "@/lib/inspection/iptc/iim";
import { parseTiff } from "@/lib/inspection/exif/tiff";
import { summarizeExif } from "@/lib/inspection/exif";
import { parseWebp } from "@/lib/processing/containers/webp";
import { extractMetadataBlocks } from "@/lib/processing/extract";
import { parseXmp } from "@/lib/inspection/xmp/rdf";
import { buildExif, buildIptcIrb, buildJpeg, buildPng, buildWebp, buildXmp, fakeJumbfApp11 } from "../fixtures/builders";

const NONE: CleanOptions = { ...DEFAULT_CLEAN_OPTIONS, gps: false, author: false };
const opts = (o: Partial<CleanOptions>): CleanOptions => ({ ...NONE, ...o });
const DST = "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia";

const richXmp = buildXmp({
  attrs: `xmp:CreatorTool="Adobe Photoshop 26.0" xmpMM:DocumentID="xmp.did:123" Iptc4xmpExt:DigitalSourceType="${DST}" dcterms:provenance="self#jumbf=/c2pa/urn:x"`,
  elements: `   <dc:creator><rdf:Seq><rdf:li>Jane Designer</rdf:li></rdf:Seq></dc:creator>
   <exif:GPSLatitude>51,30.0N</exif:GPSLatitude>
   <xmpMM:History><rdf:Seq><rdf:li stEvt:action="saved" stEvt:softwareAgent="Adobe Photoshop 26.0"/></rdf:Seq></xmpMM:History>`,
});

const richJpeg = () =>
  buildJpeg({
    exif: buildExif({
      make: "Canon", model: "EOS R5", artist: "Jane Designer", serial: "123456",
      gps: { lat: 51.5, lon: -0.12 }, orientation: 6, thumbnail: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
    }),
    xmp: richXmp,
    irb: buildIptcIrb([[80, "Jane Designer"], [110, "Studio"]]),
    comment: "Saved by a tool",
  });

async function exifOf(bytes: Uint8Array) {
  const blocks = await extractMetadataBlocks(bytes, "jpeg");
  return blocks.exif ? summarizeExif(parseTiff(blocks.exif.tiff)) : null;
}

/** Insert one Extended XMP APP1 segment (GUID + total + offset + data) after SOI. */
function withExtendedXmp(jpeg: Uint8Array, xml: string, total?: number) {
  const data = new TextEncoder().encode(xml);
  const head = new Uint8Array(40);
  head.set(encodeLatin1("0123456789ABCDEF0123456789ABCDEF"));
  new DataView(head.buffer).setUint32(32, total ?? data.length);
  const seg = buildSegment(0xe1, concatBytes([encodeLatin1(XMP_EXT_SIG), head, data]));
  return concatBytes([jpeg.subarray(0, 2), seg, jpeg.subarray(2)]);
}

function scanData(bytes: Uint8Array) {
  return bytes.subarray(parseJpeg(bytes).scanStart);
}

describe("metadata cleaner", () => {
  it("never modifies the input buffer", async () => {
    const input = richJpeg();
    const copy = input.slice();
    await cleanImage(input, opts({ exif: true, xmpAll: true, iptc: true, comments: true }), { hasC2pa: false });
    expect(input).toEqual(copy);
  });

  it("removes GPS only, keeping other EXIF and image data intact", async () => {
    const input = richJpeg();
    const r = await cleanImage(input, opts({ gps: true }), { hasC2pa: false });
    const s = await exifOf(r.bytes);
    expect(s?.gps).toBeUndefined();
    expect(s?.make).toBe("Canon");
    expect(s?.artist).toBe("Jane Designer");
    expect(scanData(r.bytes)).toEqual(scanData(input));
    expect(r.lossless).toBe(true);
    // XMP copy of GPS removed too
    const blocks = await extractMetadataBlocks(r.bytes, "jpeg");
    expect(blocks.xmp!.xml).not.toContain("GPSLatitude");
  });

  it("removes personal author information but keeps camera make", async () => {
    const r = await cleanImage(richJpeg(), opts({ author: true }), { hasC2pa: false });
    const s = await exifOf(r.bytes);
    expect(s?.artist).toBeUndefined();
    expect(s?.make).toBe("Canon");
    const core = await inspectCore(r.bytes, "image/jpeg", { pixel: false, ela: false });
    const iptc = core.modules.find((m) => m.id === "iptc")!;
    expect(iptc.fields.find((f) => f.key === "By-line")).toBeUndefined();
    expect(iptc.fields.find((f) => f.key === "Credit")?.value).toBe("Studio");
    expect(core.modules.find((m) => m.id === "exif")!.fields.find((f) => f.key === "BodySerialNumber")).toBeUndefined();
    const blocks = await extractMetadataBlocks(r.bytes, "jpeg");
    expect(blocks.xmp!.xml).not.toContain("Jane Designer");
  });

  it("removes all EXIF but preserves orientation", async () => {
    const r = await cleanImage(richJpeg(), opts({ exif: true }), { hasC2pa: false });
    const s = await exifOf(r.bytes);
    expect(s).toMatchObject({ orientation: 6 });
    expect(s?.make).toBeUndefined();
    expect(r.actions.some((a) => a.description.includes("orientation"))).toBe(true);
  });

  it("removes unnecessary XMP but keeps the Digital Source Type and C2PA link", async () => {
    const r = await cleanImage(richJpeg(), opts({ xmpExtras: true }), { hasC2pa: false });
    const blocks = await extractMetadataBlocks(r.bytes, "jpeg");
    const x = parseXmp(blocks.xmp!.xml);
    const names = x.properties.map((p) => `${p.prefix}:${p.local}`);
    expect(names).not.toContain("xmpMM:History");
    expect(names).not.toContain("xmpMM:DocumentID");
    expect(names).toEqual(expect.arrayContaining(["Iptc4xmpExt:DigitalSourceType", "dcterms:provenance", "xmp:CreatorTool"]));
  });

  it("'all XMP' never removes the Content Credentials link", async () => {
    const r = await cleanImage(richJpeg(), opts({ xmpAll: true }), { hasC2pa: false });
    const blocks = await extractMetadataBlocks(r.bytes, "jpeg");
    const x = parseXmp(blocks.xmp!.xml);
    expect(x.properties.map((p) => `${p.prefix}:${p.local}`)).toEqual(["dcterms:provenance"]);
  });

  it("drops the XMP packet entirely when nothing remains", async () => {
    const input = buildJpeg({ xmp: buildXmp({ attrs: 'xmp:CreatorTool="Figma"' }) });
    const r = await cleanImage(input, opts({ xmpAll: true }), { hasC2pa: false });
    const blocks = await extractMetadataBlocks(r.bytes, "jpeg");
    expect(blocks.xmp).toBeNull();
  });

  it("removes IPTC metadata (IIM and XMP)", async () => {
    const r = await cleanImage(richJpeg(), opts({ iptc: true }), { hasC2pa: false });
    const blocks = await extractMetadataBlocks(r.bytes, "jpeg");
    expect(blocks.photoshopIrb).toBeNull();
    expect(blocks.xmp!.xml).not.toContain("DigitalSourceType");
  });

  it("always preserves C2PA manifest stores and warns that credentials will no longer match", async () => {
    const input = buildJpeg({ exif: buildExif({ gps: { lat: 1, lon: 1 } }), jumbf: fakeJumbfApp11() });
    const r = await cleanImage(input, opts({ gps: true, exif: true, xmpAll: true, iptc: true, comments: true }), { hasC2pa: true });
    const blocks = await extractMetadataBlocks(r.bytes, "jpeg");
    expect(blocks.jumbf).toHaveLength(1);
    expect(r.preserved).toContain("Content Credentials (C2PA manifest store)");
    expect(r.warnings[0]).toMatch(/no longer match/);
  });

  it("refuses to re-encode files with Content Credentials", async () => {
    await expect(cleanImage(buildJpeg({ jumbf: fakeJumbfApp11() }), opts({ output: "png" }), { hasC2pa: true })).rejects.toThrow(/Content Credentials/);
  });

  it("removes comments, PNG text chunks and thumbnails under 'other'", async () => {
    const png = buildPng({ text: [["parameters", "Steps: 20, Sampler: Euler"], ["Software", "x"]], xmp: buildXmp({ attrs: 'xmp:CreatorTool="Figma"' }) });
    const r = await cleanImage(png, opts({ comments: true }), { hasC2pa: false });
    const blocks = await extractMetadataBlocks(r.bytes, "png");
    expect(blocks.pngText.map((t) => t.keyword)).toEqual(["XML:com.adobe.xmp"]);

    const jr = await cleanImage(richJpeg(), opts({ comments: true }), { hasC2pa: false });
    const jb = await extractMetadataBlocks(jr.bytes, "jpeg");
    expect(jb.comments).toHaveLength(0);
    expect((await exifOf(jr.bytes))?.hasThumbnail).toBe(false);
  });

  it("rewrites PNG eXIf with valid CRCs", async () => {
    const png = buildPng({ exif: buildExif({ make: "Sony", gps: { lat: 10, lon: 10 } }) });
    const r = await cleanImage(png, opts({ gps: true }), { hasC2pa: false });
    const core = await inspectCore(r.bytes, "image/png", { pixel: false, ela: false });
    const exif = core.modules.find((m) => m.id === "exif")!;
    expect(exif.findings.find((f) => f.id === "exif-gps")).toBeUndefined();
    expect(exif.fields.find((f) => f.key === "Make")?.value).toBe("Sony");
  });

  it("updates WebP VP8X flags when removing chunks", async () => {
    const webp = buildWebp({ exif: buildExif({ make: "Sony" }), xmp: buildXmp({ attrs: 'xmp:CreatorTool="Figma"' }) });
    const r = await cleanImage(webp, opts({ exif: true, xmpAll: true }), { hasC2pa: false });
    const chunks = parseWebp(r.bytes);
    expect(chunks.map((c) => c.fourcc)).toEqual(["VP8X", "VP8L"]);
    expect(r.bytes[20] & 0x0c).toBe(0);
    const size = new DataView(r.bytes.buffer, r.bytes.byteOffset).getUint32(4, true);
    expect(size).toBe(r.bytes.length - 8);
  });

  it("reports when nothing matched", async () => {
    const input = buildJpeg();
    const r = await cleanImage(input, opts({ gps: true }), { hasC2pa: false });
    expect(r.bytes).toEqual(input);
    expect(r.actions[0].category).toBe("None");
  });

  it("keeps long IPTC captions when removing author fields", async () => {
    const caption = "x".repeat(40_000);
    const input = buildJpeg({ irb: buildIptcIrb([[80, "Jane Designer"], [120, caption]]) });
    const r = await cleanImage(input, opts({ author: true }), { hasC2pa: false });
    const blocks = await extractMetadataBlocks(r.bytes, "jpeg");
    const records = readIptcFromIrb(blocks.photoshopIrb!);
    expect(records.map((x) => x.name)).toEqual(["Caption-Abstract"]);
    expect(records[0].value).toHaveLength(40_000);
  });

  it("removes Extended XMP when the main packet that points to it is removed", async () => {
    const main = buildXmp({ elements: "<dc:creator><rdf:Seq><rdf:li>Jane</rdf:li></rdf:Seq></dc:creator>" });
    const input = withExtendedXmp(buildJpeg({ xmp: main }), buildXmp({ attrs: 'xmp:Rating="5"' }));
    expect((await extractMetadataBlocks(input, "jpeg")).xmpExtended).not.toBeNull();
    const r = await cleanImage(input, opts({ author: true }), { hasC2pa: false });
    const blocks = await extractMetadataBlocks(r.bytes, "jpeg");
    expect(blocks.xmp).toBeNull();
    expect(blocks.xmpExtended).toBeNull();
    expect(r.actions.map((a) => a.description)).toContain("Removed Extended XMP (1 segments)");
  });

  it("ignores a corrupt Extended XMP size instead of failing the whole parse", async () => {
    const input = withExtendedXmp(buildJpeg({ exif: buildExif({ make: "Sony" }) }), "<x/>", 0xfffffff0);
    const blocks = await extractMetadataBlocks(input, "jpeg");
    expect(blocks.parseError).toBeUndefined();
    expect(blocks.exif).not.toBeNull();
    expect(blocks.warnings.join(" ")).toMatch(/Extended XMP/);
  });

  it("rejects unsupported formats with a clear error", async () => {
    await expect(cleanImage(new TextEncoder().encode("GIF89a\x01\x00\x01\x00\x00\x00\x00\x00"), opts({}), { hasC2pa: false })).rejects.toThrow(/JPEG, PNG and WebP/);
  });
});
