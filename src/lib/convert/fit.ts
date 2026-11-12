/**
 * Find the best lossy encoding that fits a byte budget.
 *
 * 1. Try the top quality; if it fits, use it.
 * 2. Binary-search quality between min and max for the highest that fits.
 * 3. If even the minimum quality is too big, scale the image down in
 *    proportion to the overshoot and search again.
 *
 * `encodeAt` is injected so the search is testable without an encoder.
 */
export interface FitResult {
  bytes: Uint8Array;
  quality: number;
  scale: number;
  attempts: number;
}

export async function fitToSize(
  encodeAt: (quality: number, scale: number) => Promise<Uint8Array>,
  targetBytes: number,
  { maxQuality = 92, minQuality = 5, iterations = 7, maxRounds = 6, onStep }: { maxQuality?: number; minQuality?: number; iterations?: number; maxRounds?: number; onStep?: (msg: string) => void } = {},
): Promise<FitResult> {
  if (!(targetBytes > 0)) throw new Error("Choose a target size larger than zero.");
  let scale = 1;
  let attempts = 0;
  const enc = async (q: number) => {
    attempts++;
    return encodeAt(q, scale);
  };

  for (let round = 0; round < maxRounds; round++) {
    onStep?.(scale < 1 ? `Trying ${Math.round(scale * 100)}% size` : "Finding the best quality");
    const top = await enc(maxQuality);
    if (top.length <= targetBytes) return { bytes: top, quality: maxQuality, scale, attempts };

    const bottom = await enc(minQuality);
    if (bottom.length > targetBytes) {
      // File size scales roughly with pixel count, so shrink each side by the square root.
      scale *= Math.min(0.9, Math.max(0.25, Math.sqrt(targetBytes / bottom.length) * 0.95));
      continue;
    }

    let best = bottom;
    let bestQ = minQuality;
    let lo = minQuality;
    let hi = maxQuality;
    for (let i = 0; i < iterations && hi - lo > 1; i++) {
      const mid = Math.round((lo + hi) / 2);
      onStep?.(`Trying quality ${mid}`);
      const out = await enc(mid);
      if (out.length <= targetBytes) {
        best = out;
        bestQ = mid;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return { bytes: best, quality: bestQ, scale, attempts };
  }
  throw new Error("Couldn't reach that size, even after shrinking the image. Try a larger target.");
}
