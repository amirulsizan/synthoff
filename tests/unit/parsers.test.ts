import { describe, expect, it } from "vitest";
import { detectFormat, readDimensions } from "@/lib/processing/format";
import { parseJpeg } from "@/lib/processing/containers/jpeg";
import { parsePng } from "@/lib/processing/containers/png";
import { parseWebp } from "@/lib/processing/containers/webp";
import { parseXml, XmlError } from "@/lib/inspection/xmp/xml";
import { parseXmp, readHistory, valueToString } from "@/lib/inspection/xmp/rdf";
import { parseTiff } from "@/lib/inspection/exif/tiff";
import { summarizeExif } from "@/lib/inspection/exif";
import { readIptcFromIrb } from "@/lib/inspection/iptc/iim";
import { lookupDigitalSourceType } from "@/lib/inspection/iptc/digital-source-type";
import { estimateJpegQuality } from "@/lib/processing/jpeg-quality";
import { sha256Hex } from "@/lib/hashing/sha256";
import { crc32 } from "@/lib/processing/crc32";
import { b64, buildExif, buildIptcIrb, buildJpeg, buildPng, buildWebp, buildXmp, TINY_JPEG_B64 } from "../fixtures/builders";

describe("format detection", () => {
  it("detects formats by magic bytes, not extension", () => {
    expect(detectFormat(buildJpeg())).toBe("jpeg");
    expect(detectFormat(buildPng())).toBe("png");
    expect(detectFormat(buildWebp())).toBe("webp");
    expect(detectFormat(new TextEncoder().encode("GIF89a\x01\x00\x01\x00\x00\x00\x00"))).toBe("gif");
    expect(detectFormat(new TextEncoder().encode("not an image at all"))).toBe("unknown");
  });

  it("reads dimensions from headers", () => {
    expect(readDimensions(buildJpeg(), "jpeg")).toEqual({ width: 1, height: 1 });
    expect(readDimensions(buildPng(), "png")).toEqual({ width: 1, height: 1 });
    expect(readDimensions(buildWebp({ xmp: buildXmp({}) }), "webp")).toEqual({ width: 1, height: 1 });
  });
});

describe("container parsers", () => {
  it("parses JPEG segments up to the scan", () => {
    const j = parseJpeg(b64(TINY_JPEG_B64));
    expect(j.segments.map((s) => s.marker)).toContain(0xdb);
    expect(j.scanStart).toBeGreaterThan(0);
  });

  it("rejects truncated JPEGs", () => {
    const bytes = buildJpeg({ comment: "hello" });
    expect(() => parseJpeg(bytes.subarray(0, 30))).toThrow();
  });

  it("parses PNG chunks and computes CRCs", () => {
    const chunks = parsePng(buildPng({ text: [["Software", "Test"]] }));
    expect(chunks.map((c) => c.type)).toEqual(["IHDR", "tEXt", "IDAT", "IEND"]);
    expect(crc32(new TextEncoder().encode("IEND"))).toBe(0xae426082);
  });

  it("parses WebP RIFF chunks", () => {
    const chunks = parseWebp(buildWebp({ exif: buildExif({ make: "X" }) }));
    expect(chunks.map((c) => c.fourcc)).toEqual(["VP8X", "VP8L", "EXIF"]);
  });
});

describe("XML parser", () => {
  it("resolves namespaces and decodes predefined entities only", () => {
    const doc = parseXml('<a:root xmlns:a="urn:a" a:x="1 &amp; 2"><b xmlns="urn:b">&lt;t&gt;&#65;</b></a:root>');
    const root = doc.children[0] as ReturnType<typeof parseXml>;
    expect(root.ns).toBe("urn:a");
    expect(root.attrs[0]).toMatchObject({ ns: "urn:a", local: "x", value: "1 & 2" });
    const b = root.children[0] as ReturnType<typeof parseXml>;
    expect(b.ns).toBe("urn:b");
    expect((b.children[0] as { value: string }).value).toBe("<t>A");
  });

  it("does not expand DTD entities", () => {
    const doc = parseXml('<!DOCTYPE x [<!ENTITY lol "lolololol">]><x>&lol;</x>');
    const x = doc.children.find((c) => c.type === "element") as ReturnType<typeof parseXml>;
    expect((x.children[0] as { value: string }).value).toBe("&lol;");
  });

  it("throws on malformed XML", () => {
    expect(() => parseXml("<a><b></a>")).toThrow(XmlError);
    expect(() => parseXml("<a>")).toThrow(XmlError);
  });
});

describe("XMP RDF model", () => {
  const xml = buildXmp({
    attrs: 'xmp:CreatorTool="Adobe Photoshop 26.0 (Macintosh)" xmp:CreateDate="2026-01-02T10:00:00Z"',
    elements: `
   <dc:creator><rdf:Seq><rdf:li>Jane Designer</rdf:li></rdf:Seq></dc:creator>
   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">Poster</rdf:li></rdf:Alt></dc:title>
   <dc:subject><rdf:Bag><rdf:li>one</rdf:li><rdf:li>two</rdf:li></rdf:Bag></dc:subject>
   <xmpMM:History><rdf:Seq>
     <rdf:li stEvt:action="created" stEvt:softwareAgent="Adobe Photoshop 26.0" stEvt:when="2026-01-02T10:00:00Z"/>
     <rdf:li rdf:parseType="Resource"><stEvt:action>saved</stEvt:action><stEvt:softwareAgent>Adobe Photoshop 26.0</stEvt:softwareAgent></rdf:li>
   </rdf:Seq></xmpMM:History>`,
  });

  it("reads attribute, array and struct properties", () => {
    const x = parseXmp(xml);
    const byName = (n: string) => x.properties.find((p) => `${p.prefix}:${p.local}` === n)!;
    expect(valueToString(byName("xmp:CreatorTool").value)).toContain("Photoshop");
    expect(valueToString(byName("dc:creator").value)).toBe("Jane Designer");
    expect(valueToString(byName("dc:title").value)).toBe("Poster");
    expect(valueToString(byName("dc:subject").value)).toBe("one; two");
    expect(x.toolkit).toBe("Test XMP Core");
  });

  it("reads xmpMM:History in both shorthand and parseType forms", () => {
    const h = readHistory(parseXmp(xml));
    expect(h).toHaveLength(2);
    expect(h[0]).toMatchObject({ action: "created", softwareAgent: "Adobe Photoshop 26.0" });
    expect(h[1]).toMatchObject({ action: "saved" });
  });
});

describe("EXIF parser", () => {
  it("parses IFD0, Exif IFD, GPS and thumbnail", () => {
    const tiff = buildExif({
      make: "Canon", model: "EOS R5", software: "Firmware 1.0", artist: "Jane",
      dateTimeOriginal: "2026:01:01 12:00:00", gps: { lat: 23.8103, lon: 90.4125 },
      thumbnail: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), orientation: 6,
    });
    const t = parseTiff(tiff);
    const s = summarizeExif(t);
    expect(s).toMatchObject({ make: "Canon", model: "EOS R5", artist: "Jane", orientation: 6, hasThumbnail: true });
    expect(s.dateTimeOriginal).toBe("2026:01:01 12:00:00");
    expect(s.gps!.latitude).toBeCloseTo(23.8103, 3);
    expect(s.gps!.longitude).toBeCloseTo(90.4125, 3);
  });

  it("rejects invalid TIFF headers", () => {
    expect(() => parseTiff(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))).toThrow();
  });
});

describe("IPTC", () => {
  it("parses IIM datasets from a Photoshop IRB", () => {
    const recs = readIptcFromIrb(buildIptcIrb([[80, "Jane Designer"], [110, "Made with Google AI"]]));
    expect(recs).toEqual([
      { name: "By-line", key: "2:80", value: "Jane Designer" },
      { name: "Credit", key: "2:110", value: "Made with Google AI" },
    ]);
  });

  it("classifies digital source types from URIs and bare codes", () => {
    expect(lookupDigitalSourceType("http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia")?.kind).toBe("ai-generated");
    expect(lookupDigitalSourceType("compositeWithTrainedAlgorithmicMedia")?.kind).toBe("ai-assisted");
    expect(lookupDigitalSourceType("compositeSynthetic")?.kind).toBe("possibly-ai");
    expect(lookupDigitalSourceType("algorithmicMedia")?.kind).toBe("possibly-ai");
    expect(lookupDigitalSourceType("http://cv.iptc.org/newscodes/digitalsourcetype/digitalCapture")?.kind).toBe("human-declared");
    expect(lookupDigitalSourceType("somethingElse")).toBeNull();
  });
});

describe("hashing and quality", () => {
  it("computes SHA-256 with Web Crypto", async () => {
    expect(await sha256Hex(new TextEncoder().encode("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("estimates IJG quality from a quantisation table", () => {
    const zz = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
    const std = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
    const tableAt = (q: number) => {
      const scale = q < 50 ? 5000 / q : 200 - 2 * q;
      return zz.map((n) => Math.max(1, Math.floor((std[n] * scale + 50) / 100)));
    };
    expect(estimateJpegQuality(tableAt(50))).toBe(50);
    expect(Math.abs(estimateJpegQuality(tableAt(85))! - 85)).toBeLessThanOrEqual(1);
  });
});
