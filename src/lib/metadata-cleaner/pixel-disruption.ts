/**
 * Pixel disruption: a slight downscale followed by sparse ±1 jitter.
 *
 * This is a small, visually invisible perturbation. It has not been shown to
 * remove SynthID or any other pixel watermark, and nothing here verifies the
 * result; the UI says so.
 */

/** Linear scale applied to each side before jittering. */
export const DISRUPTION_SCALE = 0.999;
/** Share of pixels that are jittered. */
export const DISRUPTION_RATE = 0.05;

/** Output size after the downscale. Truncates like a canvas does, never below 1px. */
export function disruptedSize(width: number, height: number): { width: number; height: number } {
  return {
    width: Math.max(1, Math.floor(width * DISRUPTION_SCALE)),
    height: Math.max(1, Math.floor(height * DISRUPTION_SCALE)),
  };
}

/**
 * Shift R, G and B of roughly `DISRUPTION_RATE` of the pixels by +1 or -1,
 * each channel independently. Alpha is untouched. Mutates `rgba` in place and
 * returns the number of pixels changed.
 */
export function jitterPixels(rgba: Uint8ClampedArray, random: () => number = Math.random): number {
  let touched = 0;
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if (random() >= DISRUPTION_RATE) continue;
    // Uint8ClampedArray clamps to 0..255 on assignment.
    rgba[i] += random() > 0.5 ? 1 : -1;
    rgba[i + 1] += random() > 0.5 ? 1 : -1;
    rgba[i + 2] += random() > 0.5 ? 1 : -1;
    touched++;
  }
  return touched;
}
