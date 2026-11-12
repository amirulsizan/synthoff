import type { InputKind } from "./types";

export type Detection = { kind: InputKind } | { error: string };

const ascii = (b: Uint8Array, start: number, len: number) => String.fromCharCode(...b.subarray(start, start + len));

/** Identify a Convert input from its first bytes. */
export function detectInput(b: Uint8Array): Detection {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { kind: "jpeg" };
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, 3) === "PNG" && b[4] === 0x0d && b[5] === 0x0a) return { kind: "png" };
  if (b.length >= 6 && ascii(b, 0, 4) === "8BPS") {
    const version = (b[4] << 8) | b[5];
    if (version === 1 || version === 2) return { kind: "psd" }; // 2 = PSB (large document)
  }
  // Illustrator files saved with "Create PDF Compatible File" (the default) are PDFs.
  const head = ascii(b, 0, Math.min(b.length, 1024));
  if (head.includes("%PDF-")) return { kind: "ai" };
  if (head.startsWith("%!PS-Adobe")) {
    return { error: "This Illustrator file has no PDF-compatible content. In Illustrator, re-save it with “Create PDF Compatible File” turned on." };
  }
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return { error: "This is already a WebP image." };
  return { error: "Unsupported file. Convert accepts JPG, PNG, PSD and AI." };
}

/** File name without extension, safe for downloads. */
export function stem(name: string): string {
  return name.replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "_").slice(0, 80) || "image";
}

/** Make output names unique within one batch: a.webp, a-2.webp, … */
export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const count = (seen.get(n) ?? 0) + 1;
    seen.set(n, count);
    if (count === 1) return n;
    const dot = n.lastIndexOf(".");
    return dot > 0 ? `${n.slice(0, dot)}-${count}${n.slice(dot)}` : `${n}-${count}`;
  });
}
