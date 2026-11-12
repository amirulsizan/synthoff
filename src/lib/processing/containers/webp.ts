import { ascii, encodeLatin1, u32le, writeU32le } from "../bytes";

export interface RiffChunk {
  fourcc: string;
  offset: number;
  size: number;
  dataStart: number;
  /** Offset just past the chunk including padding byte. */
  end: number;
}

export class WebpParseError extends Error {}

export function parseWebp(b: Uint8Array): RiffChunk[] {
  if (ascii(b, 0, 4) !== "RIFF" || ascii(b, 8, 4) !== "WEBP") {
    throw new WebpParseError("Not a RIFF/WEBP file");
  }
  const riffEnd = Math.min(b.length, 8 + u32le(b, 4));
  const chunks: RiffChunk[] = [];
  let pos = 12;
  while (pos + 8 <= riffEnd) {
    const fourcc = ascii(b, pos, 4);
    const size = u32le(b, pos + 4);
    const dataStart = pos + 8;
    const end = dataStart + size + (size & 1);
    if (dataStart + size > b.length) throw new WebpParseError(`Truncated WebP chunk ${fourcc}`);
    chunks.push({ fourcc, offset: pos, size, dataStart, end: Math.min(end, b.length) });
    pos = end;
  }
  return chunks;
}

export function buildRiffChunk(fourcc: string, data: Uint8Array): Uint8Array {
  const pad = data.length & 1;
  const out = new Uint8Array(8 + data.length + pad);
  out.set(encodeLatin1(fourcc), 0);
  writeU32le(out, 4, data.length);
  out.set(data, 8);
  return out;
}

/** VP8X feature flags. */
export const VP8X_FLAGS = {
  animation: 0x02,
  xmp: 0x04,
  exif: 0x08,
  alpha: 0x10,
  icc: 0x20,
} as const;
