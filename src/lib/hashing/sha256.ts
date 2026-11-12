/** SHA-256 via the Web Crypto API (available in windows and workers on secure origins). */
import { toHex } from "@/lib/processing/bytes";

export async function sha256Hex(data: Uint8Array | ArrayBuffer | Blob): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Web Crypto is unavailable. PixelProof must be served over HTTPS or from localhost.");
  }
  let buf: ArrayBuffer | Uint8Array<ArrayBuffer>;
  if (data instanceof Blob) buf = await data.arrayBuffer();
  else if (data instanceof Uint8Array) buf = data as Uint8Array<ArrayBuffer>;
  else buf = data;
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return toHex(new Uint8Array(digest));
}

export function shortHash(hex: string, n = 12): string {
  return hex.length > n * 2 ? `${hex.slice(0, n)}…${hex.slice(-n)}` : hex;
}
