/** Low-level byte helpers shared by parsers and cleaners. Pure, no DOM. */

export function u16be(b: Uint8Array, o: number): number {
  return (b[o] << 8) | b[o + 1];
}

export function u32be(b: Uint8Array, o: number): number {
  return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
}

export function u16le(b: Uint8Array, o: number): number {
  return b[o] | (b[o + 1] << 8);
}

export function u32le(b: Uint8Array, o: number): number {
  return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
}

export function u24le(b: Uint8Array, o: number): number {
  return b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);
}

export function writeU16be(b: Uint8Array, o: number, v: number): void {
  b[o] = (v >>> 8) & 0xff;
  b[o + 1] = v & 0xff;
}

export function writeU32be(b: Uint8Array, o: number, v: number): void {
  b[o] = (v >>> 24) & 0xff;
  b[o + 1] = (v >>> 16) & 0xff;
  b[o + 2] = (v >>> 8) & 0xff;
  b[o + 3] = v & 0xff;
}

export function writeU32le(b: Uint8Array, o: number, v: number): void {
  b[o] = v & 0xff;
  b[o + 1] = (v >>> 8) & 0xff;
  b[o + 2] = (v >>> 16) & 0xff;
  b[o + 3] = (v >>> 24) & 0xff;
}

/** Decode bytes as Latin-1 (1:1 byte → code point). Safe for any input. */
export function latin1(b: Uint8Array, start = 0, end = b.length): string {
  let s = "";
  const stop = Math.min(end, b.length);
  for (let i = start; i < stop; i += 1) s += String.fromCharCode(b[i]);
  return s;
}

export function ascii(b: Uint8Array, start: number, len: number): string {
  return latin1(b, start, start + len);
}

const utf8Strict = new TextDecoder("utf-8", { fatal: true });
const utf8Loose = new TextDecoder("utf-8");

/** Decode UTF-8, falling back to Latin-1 when bytes are not valid UTF-8. */
export function decodeText(b: Uint8Array): string {
  try {
    return utf8Strict.decode(b);
  } catch {
    return latin1(b);
  }
}

export function utf8(b: Uint8Array): string {
  return utf8Loose.decode(b);
}

export function encodeUtf8(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

export function encodeLatin1(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

export function startsWithAscii(b: Uint8Array, o: number, text: string): boolean {
  if (o + text.length > b.length) return false;
  for (let i = 0; i < text.length; i += 1) {
    if (b[o + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

/** Find a byte pattern. Returns -1 if not found. */
export function indexOfBytes(
  haystack: Uint8Array,
  needle: Uint8Array,
  from = 0,
  to = haystack.length,
): number {
  const n = needle.length;
  if (n === 0) return from;
  const first = needle[0];
  const last = Math.min(to, haystack.length) - n;
  outer: for (let i = from; i <= last; i += 1) {
    if (haystack[i] !== first) continue;
    for (let j = 1; j < n; j += 1) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

export function indexOfAscii(b: Uint8Array, text: string, from = 0, to = b.length): number {
  return indexOfBytes(b, encodeLatin1(text), from, to);
}

export function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export function toHex(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 1) s += b[i].toString(16).padStart(2, "0");
  return s;
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n)) return "Unknown";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

/** Copy a view into a standalone ArrayBuffer-backed Uint8Array. */
export function cloneBytes(b: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(b.length));
  out.set(b);
  return out;
}
