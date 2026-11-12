/**
 * Illustrator (.ai) → PNG/JPG. Modern .ai files embed a full PDF, which pdf.js
 * renders locally (one image per artboard/page). pdf.js and all of its assets
 * (worker, fonts, CMaps, wasm decoders, ICC profiles) are self-hosted under
 * /vendor/pdfjs. Runs on the main thread because rendering needs a canvas;
 * parsing happens in pdf.js's own worker.
 */
import { MAX_PIXELS } from "./raster";
import type { DesignOptions } from "./types";

const MAX_PAGES = 50;
const MAX_SIDE = 16_384;

export interface RenderedPage {
  bytes: Uint8Array;
  width: number;
  height: number;
  page: number;
  pages: number;
  warnings: string[];
}

export async function renderAi(bytes: Uint8Array, o: DesignOptions, base: string, onStep?: (msg: string) => void): Promise<RenderedPage[]> {
  const pdfjs = await import("pdfjs-dist");
  const vendor = `${base}/vendor/pdfjs`;
  pdfjs.GlobalWorkerOptions.workerSrc = `${vendor}/pdf.worker.min.mjs`;

  const task = pdfjs.getDocument({
    data: bytes.slice(), // pdf.js takes ownership of the buffer
    enableXfa: false,
    standardFontDataUrl: `${vendor}/standard_fonts/`,
    cMapUrl: `${vendor}/cmaps/`,
    wasmUrl: `${vendor}/wasm/`,
    iccUrl: `${vendor}/iccs/`,
  });
  let doc;
  try {
    doc = await task.promise;
  } catch {
    void task.destroy();
    throw new Error("This Illustrator file couldn't be opened. In Illustrator, re-save it with “Create PDF Compatible File” turned on.");
  }

  try {
    const pages = Math.min(doc.numPages, MAX_PAGES);
    const warnings = doc.numPages > MAX_PAGES ? [`Only the first ${MAX_PAGES} of ${doc.numPages} artboards were converted.`] : [];
    const out: RenderedPage[] = [];
    for (let n = 1; n <= pages; n++) {
      onStep?.(pages > 1 ? `Rendering artboard ${n} of ${pages}` : "Rendering artboard");
      const page = await doc.getPage(n);
      const base1 = page.getViewport({ scale: 1 });
      // Respect canvas limits: cap the long side and the total pixel count.
      const scale = Math.min(o.aiScale, MAX_SIDE / Math.max(base1.width, base1.height), Math.sqrt(MAX_PIXELS / (base1.width * base1.height)));
      const pageWarnings = scale < o.aiScale ? [`Artboard ${n} was rendered smaller than requested to stay within browser limits.`] : [];
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("2D canvas unavailable.");
      await page.render({
        canvas,
        canvasContext: ctx,
        viewport,
        // PNG keeps the artboard's transparency; JPEG has none, so use white.
        background: o.format === "png" ? "rgba(0,0,0,0)" : "#ffffff",
      }).promise;
      const mime = o.format === "png" ? "image/png" : "image/jpeg";
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, o.format === "jpeg" ? o.quality : undefined));
      if (!blob) throw new Error(`This browser couldn't encode ${o.format.toUpperCase()}.`);
      out.push({ bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height, page: n, pages, warnings: [...(n === 1 ? warnings : []), ...pageWarnings] });
      canvas.width = canvas.height = 0; // release the bitmap
      page.cleanup();
    }
    return out;
  } finally {
    void task.destroy();
  }
}
