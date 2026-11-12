/**
 * Estimate the IJG (libjpeg) quality setting from a JPEG's luminance
 * quantisation table. Encoders that use custom tables (e.g. Photoshop's
 * 0 to 12 scale) give approximate values.
 */

const STD_LUMA_NATURAL = [
  16, 11, 10, 16, 24, 40, 51, 61,
  12, 12, 14, 19, 26, 58, 60, 55,
  14, 13, 16, 24, 40, 57, 69, 56,
  14, 17, 22, 29, 51, 87, 80, 62,
  18, 22, 37, 56, 68, 109, 103, 77,
  24, 35, 55, 64, 81, 104, 113, 92,
  49, 64, 78, 87, 103, 121, 120, 101,
  72, 92, 95, 98, 112, 100, 103, 99,
];

const ZIGZAG = [
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
];

/** `table` is a DQT table in zig-zag order, as stored in the file. */
export function estimateJpegQuality(table: number[]): number | undefined {
  if (table.length !== 64) return undefined;
  let sum = 0;
  for (let k = 0; k < 64; k += 1) sum += (table[k] * 100) / STD_LUMA_NATURAL[ZIGZAG[k]];
  const scale = sum / 64;
  if (!Number.isFinite(scale) || scale <= 0) return undefined;
  const q = scale <= 100 ? (200 - scale) / 2 : 5000 / scale;
  return Math.max(1, Math.min(100, Math.round(q)));
}
