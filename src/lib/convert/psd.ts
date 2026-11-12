/**
 * Photoshop (PSD/PSB) → 8-bit RGBA using the file's flattened composite
 * image. Layers are not re-rendered: the composite is what Photoshop itself
 * shows, as long as the file was saved with "Maximize Compatibility" (default).
 */
import { initializeCanvas, readPsd } from "ag-psd";

// ag-psd allocates 8-bit pixel buffers through a canvas by default, which
// doesn't exist in a worker. Plain arrays are all `useImageData` needs.
initializeCanvas(
  (width, height) => {
    if (typeof OffscreenCanvas === "undefined") throw new Error("Canvas unavailable");
    return new OffscreenCanvas(width, height) as unknown as HTMLCanvasElement;
  },
  (width, height) => ({ data: new Uint8ClampedArray(width * height * 4), width, height, colorSpace: "srgb" }) as ImageData,
);

export interface Rgba {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

type PixelArray = Uint8ClampedArray | Uint8Array | Uint16Array | Float32Array;

/** Convert ag-psd's 8-, 16- or 32-bit RGBA arrays to 8-bit. */
export function toRgba8(src: PixelArray, width: number, height: number): Uint8ClampedArray {
  const n = width * height * 4;
  if (src.length < n) throw new Error("The PSD's composite image is incomplete.");
  if (src instanceof Uint8ClampedArray || src instanceof Uint8Array) return new Uint8ClampedArray(src.subarray(0, n));
  const out = new Uint8ClampedArray(n);
  if (src instanceof Uint16Array) {
    for (let i = 0; i < n; i++) out[i] = src[i] >>> 8;
    return out;
  }
  // 32-bit documents are linear light; encode colour channels to sRGB, keep alpha linear.
  for (let i = 0; i < n; i++) {
    const v = Math.min(1, Math.max(0, src[i]));
    out[i] = (i & 3) === 3 ? v * 255 : 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  }
  return out;
}

function isUniform(px: Uint8ClampedArray): boolean {
  const [r, g, b, a] = [px[0], px[1], px[2], px[3]];
  for (let i = 4; i < px.length; i += 4) if (px[i] !== r || px[i + 1] !== g || px[i + 2] !== b || px[i + 3] !== a) return false;
  return true;
}

export function decodePsd(bytes: Uint8Array): { image: Rgba; warnings: string[] } {
  let psd;
  try {
    psd = readPsd(bytes, {
      skipLayerImageData: true,
      skipThumbnail: true,
      skipLinkedFilesData: true,
      useImageData: true,
      imageResourcesWhitelist: [],
    });
  } catch (e) {
    throw new Error(`This Photoshop file couldn't be read (${e instanceof Error ? e.message : e}).`);
  }
  const composite = psd.imageData;
  if (!composite || !composite.width || !composite.height) {
    throw new Error("This Photoshop file has no flattened image. In Photoshop, re-save it with “Maximize Compatibility” turned on.");
  }
  const data = toRgba8(composite.data, composite.width, composite.height);
  const warnings: string[] = [];
  if ((psd.children?.length ?? 0) > 1 && isUniform(data)) {
    warnings.push("The flattened image is a single colour. If that's unexpected, the file was probably saved without “Maximize Compatibility”.");
  }
  return { image: { data, width: composite.width, height: composite.height }, warnings };
}
