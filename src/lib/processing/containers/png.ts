import { ascii, concatBytes, latin1, u32be, writeU32be, encodeLatin1, decodeText } from "../bytes";
import { crc32 } from "../crc32";

export interface PngChunk {
  type: string;
  offset: number;
  length: number;
  dataStart: number;
  /** Offset just past the CRC. */
  end: number;
}

export class PngParseError extends Error {}

export const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function parsePng(b: Uint8Array): PngChunk[] {
  const chunks: PngChunk[] = [];
  let pos = 8;
  while (pos + 12 <= b.length) {
    const length = u32be(b, pos);
    const type = ascii(b, pos + 4, 4);
    const end = pos + 12 + length;
    if (end > b.length) throw new PngParseError(`Truncated PNG chunk ${type}`);
    chunks.push({ type, offset: pos, length, dataStart: pos + 8, end });
    pos = end;
    if (type === "IEND") break;
  }
  if (!chunks.length || chunks[0].type !== "IHDR") throw new PngParseError("PNG is missing IHDR");
  return chunks;
}

export function buildChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = encodeLatin1(type);
  const out = new Uint8Array(12 + data.length);
  writeU32be(out, 0, data.length);
  out.set(typeBytes, 4);
  out.set(data, 8);
  writeU32be(out, 8 + data.length, crc32(typeBytes, data));
  return out;
}

export interface PngTextChunk {
  chunkType: "tEXt" | "zTXt" | "iTXt";
  keyword: string;
  text: string;
  compressed: boolean;
  /** Set when decompression is required but unavailable/failed. */
  undecoded?: boolean;
  languageTag?: string;
  chunk: PngChunk;
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw new Error("DecompressionStream unavailable");
  const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Decode tEXt / zTXt / iTXt chunks (compression handled with the native DecompressionStream). */
export async function readPngText(b: Uint8Array, chunks: PngChunk[]): Promise<PngTextChunk[]> {
  const out: PngTextChunk[] = [];
  for (const c of chunks) {
    if (c.type !== "tEXt" && c.type !== "zTXt" && c.type !== "iTXt") continue;
    const data = b.subarray(c.dataStart, c.dataStart + c.length);
    const nul = data.indexOf(0);
    if (nul <= 0) continue;
    const keyword = latin1(data, 0, nul);
    try {
      if (c.type === "tEXt") {
        out.push({ chunkType: "tEXt", keyword, text: latin1(data, nul + 1), compressed: false, chunk: c });
      } else if (c.type === "zTXt") {
        const text = latin1(await inflate(data.subarray(nul + 2)));
        out.push({ chunkType: "zTXt", keyword, text, compressed: true, chunk: c });
      } else {
        const compressed = data[nul + 1] === 1;
        let p = nul + 3;
        const langEnd = data.indexOf(0, p);
        if (langEnd < 0) throw new Error("Malformed iTXt chunk");
        const languageTag = latin1(data, p, langEnd);
        p = langEnd + 1;
        const transEnd = data.indexOf(0, p);
        if (transEnd < 0) throw new Error("Malformed iTXt chunk");
        p = transEnd + 1;
        const payload = data.subarray(p);
        const text = decodeText(compressed ? await inflate(payload) : payload);
        out.push({ chunkType: "iTXt", keyword, text, compressed, languageTag, chunk: c });
      }
    } catch {
      out.push({ chunkType: c.type as PngTextChunk["chunkType"], keyword, text: "", compressed: true, undecoded: true, chunk: c });
    }
  }
  return out;
}

/** Build an uncompressed iTXt chunk (used when rewriting XMP). */
export function buildITXt(keyword: string, text: string): Uint8Array {
  const body = concatBytes([
    encodeLatin1(keyword),
    new Uint8Array([0, 0, 0, 0, 0]), // NUL, compression flag, method, empty lang NUL, empty translated NUL
    new TextEncoder().encode(text),
  ]);
  return buildChunk("iTXt", body);
}

export const PNG_XMP_KEYWORD = "XML:com.adobe.xmp";
