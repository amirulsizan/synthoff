/** CRC-32 (IEEE 802.3), used for PNG chunk checksums. */

let table: Uint32Array | null = null;

function getTable(): Uint32Array {
  if (table) return table;
  table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
}

export function crc32(...parts: Uint8Array[]): number {
  const t = getTable();
  let c = 0xffffffff;
  for (const p of parts) {
    for (let i = 0; i < p.length; i += 1) c = t[(c ^ p[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
