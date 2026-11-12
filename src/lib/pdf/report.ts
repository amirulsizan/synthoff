/**
 * In-browser PDF report generation (jsPDF, lazy-loaded). The PDF is built
 * entirely in memory and handed to the user as a download.
 */
import {
  ASSESSMENT_LABEL,
  SIGNAL_STATUS_LABEL,
  type InspectionReport,
  type ModuleId,
  type ModuleResult,
} from "@/types/inspection";
import { formatBytes } from "@/lib/processing/bytes";
import { FORMAT_LABEL } from "@/lib/processing/format";
import { SYNTHID_EXPLANATION } from "@/lib/inspection/synthid";

export const REPORT_DISCLAIMER =
  "This report documents locally observed technical properties and provenance signals. It does not establish definitive authorship, prove that an image is human-created, or guarantee how Facebook or another platform will classify the image.";

export const GENERAL_LIMITATIONS = [
  "Metadata (EXIF, IPTC, XMP) is unsigned and can be added, edited or removed by anyone. It is evidence of what a file declares, not proof of how it was made.",
  "The absence of AI-related metadata does not show that an image was made without AI; most platforms and many tools strip metadata.",
  "Content Credentials (C2PA) signatures are checked for integrity, but signer trust lists are not evaluated offline.",
  "SynthID and other invisible pixel watermarks cannot be detected through metadata, and no official SynthID detector runs locally in a browser.",
  "Pixel statistics and Error Level Analysis are descriptive. They are not AI detectors.",
];

/** jsPDF's built-in fonts only cover WinAnsi; map common punctuation and drop the rest. */
export function pdfSafe(s: string): string {
  return s
    .replace(/[‘’‚]/g, "'")
    .replace(/[“”„]/g, '"')
    .replace(/[–—−]/g, "-")
    .replace(/…/g, "...")
    .replace(/→/g, "->")
    .replace(/ /g, " ")
    .replace(/[^\x09\x0A\x0D\x20-\x7E¡-ÿ]/g, "?");
}

const MODULE_SECTIONS: { id: ModuleId; title: string }[] = [
  { id: "c2pa", title: "C2PA / Content Credentials findings" },
  { id: "iptc", title: "IPTC findings" },
  { id: "exif", title: "EXIF findings" },
  { id: "xmp", title: "XMP findings" },
  { id: "synthid", title: "SynthID verification status" },
  { id: "provenance", title: "Additional provenance signals" },
];

export async function generatePdfReport(report: InspectionReport): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 48;
  const contentW = W - M * 2;
  let y = M;

  const ensure = (h: number) => {
    if (y + h > H - M) {
      doc.addPage();
      y = M;
    }
  };
  const text = (s: string, opts: { size?: number; bold?: boolean; color?: [number, number, number]; indent?: number; gap?: number; mono?: boolean } = {}) => {
    const size = opts.size ?? 9.5;
    doc.setFont(opts.mono ? "courier" : "helvetica", opts.bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(...(opts.color ?? [30, 30, 30]));
    const lines = doc.splitTextToSize(pdfSafe(s), contentW - (opts.indent ?? 0)) as string[];
    const lh = size * 1.32;
    for (const line of lines) {
      ensure(lh);
      doc.text(line, M + (opts.indent ?? 0), y + size);
      y += lh;
    }
    y += opts.gap ?? 2;
  };
  const heading = (s: string) => {
    ensure(40);
    y += 10;
    doc.setDrawColor(220, 220, 220);
    doc.line(M, y, W - M, y);
    y += 8;
    text(s, { size: 12.5, bold: true, gap: 4 });
  };
  const kv = (rows: [string, string][]) => {
    for (const [k, v] of rows) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(90, 90, 90);
      const valueLines = doc.splitTextToSize(pdfSafe(v || "-"), contentW - 140) as string[];
      const h = Math.max(1, valueLines.length) * 12;
      ensure(h);
      doc.text(pdfSafe(k), M, y + 9);
      doc.setFont(k.includes("SHA-256") ? "courier" : "helvetica", "normal");
      doc.setTextColor(30, 30, 30);
      valueLines.forEach((l, i) => doc.text(l, M + 140, y + 9 + i * 12));
      y += h + 2;
    }
  };

  // Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(20, 20, 20);
  doc.text("PixelProof Inspection Report", M, y + 20);
  y += 30;
  text("Locally generated image forensics and metadata inspection report", { size: 10, color: [110, 110, 110], gap: 8 });

  kv([
    ["Inspection ID", report.id],
    ["Date and time", new Date(report.createdAt).toLocaleString() + ` (${report.createdAt})`],
    ["Original filename", report.file.name],
    ["SHA-256", report.file.sha256],
    ["Engine version", `PixelProof ${report.engineVersion}`],
  ]);

  heading("Image properties");
  kv([
    ["Format", FORMAT_LABEL[report.file.format]],
    ["MIME type", report.file.mimeType],
    ["Dimensions", report.file.width ? `${report.file.width} x ${report.file.height} px` : "Unknown"],
    ["File size", `${formatBytes(report.file.size)} (${report.file.size.toLocaleString()} bytes)`],
    ["Colour profile", report.container.structure.some((s) => s.kind === "icc" || s.name === "iCCP" || s.name === "ICCP") ? "Embedded ICC profile" : "None embedded"],
    ...(report.pixel.jpegQualityEstimate ? [["Estimated JPEG quality", `~${report.pixel.jpegQualityEstimate} (IJG scale)`] as [string, string]] : []),
    ...(report.pixel.sampledUniqueColors ? [["Sampled distinct colours", `${report.pixel.sampledUniqueColors.toLocaleString()} of ${report.pixel.sampleSize?.toLocaleString()} sampled pixels`] as [string, string]] : []),
  ]);

  heading("Investigation summary");
  text(`${ASSESSMENT_LABEL[report.summary.assessment]} - ${report.summary.headline}`, { bold: true, size: 10.5 });
  text(report.summary.detail, { gap: 6 });
  for (const f of report.summary.findings) {
    text(f.title, { bold: true, indent: 8 });
    text(f.explanation, { indent: 8, color: [70, 70, 70] });
    for (const e of f.evidence) text(`- ${e}`, { indent: 16, size: 8.5, color: [70, 70, 70] });
    y += 3;
  }
  if (report.summary.conflicts.length) {
    text("Conflicting signals", { bold: true, indent: 8 });
    for (const c of report.summary.conflicts) text(`- ${c}`, { indent: 16 });
  }

  for (const section of MODULE_SECTIONS) {
    const m = report.modules.find((x) => x.id === section.id);
    if (!m) continue;
    moduleSection(section.title, m);
  }

  heading("Technical limitations");
  for (const l of GENERAL_LIMITATIONS) text(`- ${l}`, { indent: 4 });
  for (const w of report.container.warnings) text(`- File structure: ${w}`, { indent: 4 });
  if (report.container.parseError) text(`- Container parse error: ${report.container.parseError}`, { indent: 4 });

  heading("Disclaimer");
  text(REPORT_DISCLAIMER, { bold: true, size: 10 });

  // Footer on every page
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(140, 140, 140);
    doc.text(pdfSafe(`PixelProof - generated locally in the browser - ${report.id} - page ${i} of ${pages}`), M, H - 24);
  }
  return doc.output("blob");

  function moduleSection(title: string, m: ModuleResult) {
    heading(title);
    kv([
      ["Status", SIGNAL_STATUS_LABEL[m.status]],
      ["State", m.state],
    ]);
    text(m.summary, { gap: 4 });
    if (m.id === "synthid") text(SYNTHID_EXPLANATION, { color: [70, 70, 70] });
    if (m.error) text(`Error: ${m.error}`, { color: [160, 40, 40] });
    if (m.findings.length) {
      text("Findings", { bold: true, gap: 2 });
      for (const f of m.findings) {
        text(`[${f.kind}] ${f.label}${f.value ? `: ${f.value}` : ""}`, { indent: 8, bold: true, size: 9 });
        text(`${f.explanation} Source: ${f.source}${f.signed ? " (signed)" : ""}.`, { indent: 16, size: 8.5, color: [70, 70, 70] });
      }
    }
    if (m.fields.length) {
      text(`Recorded fields (${m.fields.length})`, { bold: true, gap: 2 });
      const shown = m.fields.slice(0, 60);
      kv(shown.map((f) => [`${f.key}`.slice(0, 40), f.value.length > 400 ? `${f.value.slice(0, 400)}...` : f.value]));
      if (m.fields.length > shown.length) {
        text(`${m.fields.length - shown.length} more fields are available in the JSON export.`, { size: 8.5, color: [110, 110, 110] });
      }
    }
  }
}

export function reportJson(report: InspectionReport): Blob {
  const { pixel, ...rest } = report;
  const { elaImage: _ela, ...pixelRest } = pixel;
  void _ela;
  return new Blob([JSON.stringify({ ...rest, pixel: pixelRest, disclaimer: REPORT_DISCLAIMER }, null, 2)], { type: "application/json" });
}
