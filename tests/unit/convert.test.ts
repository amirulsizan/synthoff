import { describe, expect, it } from "vitest";
import { writePsdUint8Array } from "ag-psd";
import { unzipSync } from "fflate";
import { detectInput, stem, uniqueNames } from "@/lib/convert/detect";
import { fitToSize } from "@/lib/convert/fit";
import { decodePsd, toRgba8 } from "@/lib/convert/psd";
import { zipFiles } from "@/lib/convert/zip";
import { b64, TINY_JPEG_B64, buildPng } from "../fixtures/builders";

const enc = (s: string) => new TextEncoder().encode(s);

/** A width × height RGBA PSD whose composite is a horizontal red gradient. */
function buildPsd(width: number, height: number, layers = 0) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data.set([Math.round(((i % width) * 255) / Math.max(1, width - 1)), 0, 0, 255], i * 4);
  }
  return writePsdUint8Array(
    {
      width,
      height,
      imageData: { data, width, height },
      children: Array.from({ length: layers }, (_, i) => ({ name: `Layer ${i + 1}` })),
    },
    { generateThumbnail: false },
  );
}

describe("convert: input detection", () => {
  it("recognises JPG, PNG, PSD and PDF-compatible AI by signature", () => {
    expect(detectInput(b64(TINY_JPEG_B64))).toEqual({ kind: "jpeg" });
    expect(detectInput(buildPng())).toEqual({ kind: "png" });
    expect(detectInput(buildPsd(2, 2))).toEqual({ kind: "psd" });
    expect(detectInput(enc("%PDF-1.6\n%âãÏÓ\n1 0 obj"))).toEqual({ kind: "ai" });
  });

  it("explains legacy Illustrator files, WebP inputs and anything else", () => {
    expect(detectInput(enc("%!PS-Adobe-3.0 EPSF-3.0\n%%Creator: Adobe Illustrator"))).toMatchObject({ error: /PDF Compatible/ });
    expect(detectInput(enc("RIFF\0\0\0\0WEBPVP8 "))).toMatchObject({ error: /already a WebP/ });
    expect(detectInput(enc("GIF89a............"))).toMatchObject({ error: /JPG, PNG, PSD and AI/ });
  });

  it("builds safe, unique output names", () => {
    expect(stem("My photo (final).JPG")).toBe("My_photo_final_");
    expect(uniqueNames(["a.webp", "b.webp", "a.webp", "a.webp"])).toEqual(["a.webp", "b.webp", "a-2.webp", "a-3.webp"]);
  });
});

describe("convert: fit to file size", () => {
  // Fake encoder: size grows with quality and with pixel count.
  const fake = (base: number) => async (q: number, scale: number) => new Uint8Array(Math.round(base * (0.2 + q / 100) * scale * scale));

  it("uses the top quality when it already fits", async () => {
    const r = await fitToSize(fake(1000), 10_000);
    expect(r).toMatchObject({ quality: 92, scale: 1 });
  });

  it("finds the highest quality under the limit", async () => {
    const r = await fitToSize(fake(10_000), 8_000);
    expect(r.bytes.length).toBeLessThanOrEqual(8_000);
    expect(r.scale).toBe(1);
    // One step higher would not fit.
    expect(Math.round(10_000 * (0.2 + (r.quality + 1) / 100))).toBeGreaterThan(8_000);
  });

  it("shrinks the image when even the lowest quality is too big", async () => {
    const r = await fitToSize(fake(1_000_000), 50_000);
    expect(r.bytes.length).toBeLessThanOrEqual(50_000);
    expect(r.scale).toBeLessThan(1);
  });

  it("gives up with a clear message on an impossible target", async () => {
    await expect(fitToSize(async () => new Uint8Array(100), 10, { maxRounds: 2 })).rejects.toThrow(/larger target/);
  });
});

describe("convert: PSD", () => {
  it("reads the flattened composite as 8-bit RGBA", () => {
    const { image, warnings } = decodePsd(buildPsd(4, 2));
    expect([image.width, image.height]).toEqual([4, 2]);
    expect([...image.data.subarray(0, 4)]).toEqual([0, 0, 0, 255]);
    expect([...image.data.subarray(12, 16)]).toEqual([255, 0, 0, 255]);
    expect(warnings).toEqual([]);
  });

  it("converts 16-bit and 32-bit composites to 8-bit", () => {
    expect([...toRgba8(new Uint16Array([65535, 32768, 0, 65535]), 1, 1)]).toEqual([255, 128, 0, 255]);
    // Linear 0.5 is about 188 in sRGB; alpha stays linear.
    expect([...toRgba8(new Float32Array([1, 0.5, 0, 0.5]), 1, 1)]).toEqual([255, 188, 0, 128]);
  });

  it("rejects files that aren't Photoshop documents", () => {
    expect(() => decodePsd(enc("8BPS\0\x01not really"))).toThrow(/couldn't be read/);
  });
});

describe("convert: ZIP", () => {
  it("stores every file under its name", () => {
    const zip = zipFiles([{ name: "a.webp", bytes: new Uint8Array([1, 2, 3]) }, { name: "b.png", bytes: new Uint8Array([4]) }]);
    const back = unzipSync(zip);
    expect(Object.keys(back)).toEqual(["a.webp", "b.png"]);
    expect([...back["a.webp"]]).toEqual([1, 2, 3]);
  });
});
