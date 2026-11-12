"use client";

import { useMemo, useState } from "react";
import { Binary, ChevronRight, Eraser, Loader2, MapPinOff, ShieldCheck, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { DropZone } from "@/components/uploader/drop-zone";
import { CurrentFile } from "@/components/uploader/current-file";
import { PageHeader } from "@/components/layout/page-header";
import { ToolIntro } from "@/components/layout/tool-intro";
import { useSession } from "@/components/session/session-provider";
import { ImagePreview } from "@/components/image-preview/image-preview";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Slider } from "@/components/ui/slider";
import { Segmented } from "@/components/tools/segmented";
import { ActionList, ResultCard, useAutoDownload } from "@/components/tools/result-card";
import { CLEAN_CATEGORIES, DEFAULT_CLEAN_OPTIONS, type CleanCategoryInfo, type CleanOptions, type OutputFormat } from "@/lib/metadata-cleaner/options";
import { CLEANABLE } from "@/lib/processing/format";
import { diffReports, lostAiSignals } from "@/utils/metadata-diff";

type Category = CleanCategoryInfo["key"];
type Preset = "personal" | "all" | "custom";

const OFF: Record<Category, boolean> = { gps: false, author: false, exif: false, xmpExtras: false, xmpAll: false, iptc: false, comments: false };
const PRESETS: Record<Exclude<Preset, "custom">, { cats: Record<Category, boolean>; summary: string }> = {
  personal: { cats: { ...OFF, gps: true, author: true }, summary: "Removes GPS location, author names, contacts and device serial numbers. Everything else stays." },
  all: { cats: { gps: true, author: true, exif: true, xmpExtras: true, xmpAll: true, iptc: true, comments: true }, summary: "Removes EXIF, XMP, IPTC, comments and AI prompts. Orientation and Content Credentials are kept." },
};
const SHORT: Record<Category, [string, string]> = {
  gps: ["GPS location", "Coordinates"],
  author: ["Author & device", "Names, contacts, serials"],
  exif: ["All EXIF", "Camera, dates, software"],
  xmpExtras: ["Extra XMP", "History, IDs, thumbnails"],
  xmpAll: ["All XMP", "Every XMP property"],
  iptc: ["IPTC", "Incl. AI source type"],
  comments: ["Comments & prompts", "Text chunks, thumbnails"],
};

export default function CleanerPage() {
  const { original, cleaned: sessionCopy, loadOriginal, clean, busy } = useSession();
  // The session holds one copy; show it here only if this tool made it (Synth Off sets removeC2pa).
  const cleaned = sessionCopy && original && sessionCopy.sourceKey === original.key && !sessionCopy.options.removeC2pa ? sessionCopy : null;
  const autoDownload = useAutoDownload(cleaned);

  const [preset, setPreset] = useState<Preset>("personal");
  const [custom, setCustom] = useState<Record<Category, boolean>>(PRESETS.personal.cats);
  const [output, setOutput] = useState<OutputFormat>("original");
  const [quality, setQuality] = useState(DEFAULT_CLEAN_OPTIONS.quality);
  const [ackC2pa, setAckC2pa] = useState(false);

  const cats = preset === "custom" ? custom : PRESETS[preset].cats;
  const report = original?.report;
  const c2paState = report?.modules.find((m) => m.id === "c2pa")?.details?.c2paState as string | undefined;
  const hasC2pa = !!c2paState && !["none", "unsupported-format", "unavailable"].includes(c2paState);
  const lossless = output === "original";
  const cleanable = !!report && (CLEANABLE.includes(report.file.format) || (!lossless && report.file.format !== "unknown"));
  const anySelected = Object.values(cats).some(Boolean);
  const canRun = !!report && cleanable && (anySelected || !lossless) && (!hasC2pa || ackC2pa) && !busy;

  const copyReport = cleaned?.report;
  const diff = useMemo(() => (report && copyReport ? diffReports(report, copyReport) : []), [report, copyReport]);
  const removed = diff.filter((d) => d.kind === "removed");
  const changed = diff.filter((d) => d.kind === "changed");
  const lost = report && cleaned?.report ? lostAiSignals(report, cleaned.report) : [];

  const run = async () => {
    const opts: CleanOptions = { ...DEFAULT_CLEAN_OPTIONS, ...cats, output, quality };
    autoDownload.request();
    try {
      await clean(opts);
    } catch (e) {
      toast.error("Cleaning failed", { description: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Eraser}
        title="Metadata Cleaner"
        description="Remove the metadata you choose, without touching image quality. Content Credentials are kept."
      />

      {!original && (
        <>
          <DropZone acceptPaste onFile={(f) => void loadOriginal(f)} title="Drop an image to clean" />
          <ToolIntro
            heading="How the Metadata Cleaner works"
            points={[
              { icon: MapPinOff, title: "Pick what goes", text: "GPS, author details, EXIF, XMP, IPTC, comments or AI prompts. One click for the common cases." },
              { icon: Binary, title: "Lossless", text: "Only metadata is rewritten; image data is copied byte for byte. JPEG, PNG and WebP." },
              { icon: ShieldCheck, title: "Credentials kept", text: "Content Credentials stay. Use Synth Off if you want them gone too." },
            ]}
          />
        </>
      )}

      {original?.status === "error" && (
        <Alert variant="destructive"><AlertTitle>Can&apos;t read this file</AlertTitle><AlertDescription>{original.error}</AlertDescription></Alert>
      )}

      {original && original.status !== "error" && (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="order-2 space-y-3 lg:order-1">
            <ImagePreview url={original.url} alt="Original" />
            <CurrentFile image={original} onReplace={(f) => void loadOriginal(f)} disabled={busy} className="hidden lg:flex" />
          </div>

          <div className="order-1 space-y-4 lg:order-2">
            <CurrentFile image={original} onReplace={(f) => void loadOriginal(f)} disabled={busy} className="lg:hidden" />
            <section className="space-y-5 rounded-xl border bg-card p-4" aria-label="Settings">
              <div className="space-y-2">
                <span className="block text-sm font-medium">Remove</span>
                <Segmented
                  label="What to remove"
                  value={preset}
                  onChange={(p) => { if (p === "custom" && preset !== "custom") setCustom(cats); setPreset(p); }}
                  options={[{ value: "personal", label: "Personal info" }, { value: "all", label: "All metadata" }, { value: "custom", label: "Custom" }]}
                />
                {preset !== "custom" ? (
                  <p className="text-xs text-muted-foreground" data-testid="preset-summary">{PRESETS[preset].summary}</p>
                ) : (
                  <ul className="grid grid-cols-2 gap-1.5" data-testid="clean-options">
                    {CLEAN_CATEGORIES.map(({ key }) => {
                      const implied = key === "xmpExtras" && custom.xmpAll;
                      return (
                        <li key={key}>
                          <label className="flex h-full cursor-pointer items-start gap-2 rounded-lg border p-2 transition-colors hover:bg-accent/40">
                            <Checkbox
                              checked={custom[key] || implied}
                              disabled={implied}
                              onCheckedChange={(v) => setCustom((c) => ({ ...c, [key]: !!v }))}
                              data-testid={`opt-${key}`}
                              className="mt-0.5"
                            />
                            <span className="min-w-0">
                              <span className="block text-xs font-medium">{SHORT[key][0]}</span>
                              <span className="block text-[11px] leading-tight text-muted-foreground">{SHORT[key][1]}</span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
                  <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" aria-hidden /> More options
                  {!lossless && <span className="ml-1 rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase">{output}</span>}
                </summary>
                <div className="mt-3 space-y-2">
                  <span className="block text-sm font-medium">Format</span>
                  <Segmented
                    label="Output format"
                    value={output}
                    onChange={setOutput}
                    options={[
                      { value: "original", label: "Original", hint: "lossless" },
                      { value: "jpeg", label: "JPEG", disabled: hasC2pa },
                      { value: "png", label: "PNG", disabled: hasC2pa },
                      { value: "webp", label: "WebP", disabled: hasC2pa },
                    ]}
                  />
                  {!lossless && <p className="text-xs text-muted-foreground">Converting re-encodes the pixels and drops all metadata.</p>}
                  {(output === "jpeg" || output === "webp") && (
                    <label className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span className="w-16 shrink-0 tabular-nums">Quality {Math.round(quality * 100)}</span>
                      <Slider min={50} max={100} step={1} value={Math.round(quality * 100)} onValueChange={(v) => setQuality((Array.isArray(v) ? v[0] : v) / 100)} />
                    </label>
                  )}
                  {hasC2pa && <p className="text-xs text-muted-foreground">Conversion is off for files with Content Credentials.</p>}
                </div>
              </details>

              {hasC2pa && (
                <label className="flex cursor-pointer items-start gap-2 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
                  <Checkbox checked={ackC2pa} onCheckedChange={(v) => setAckC2pa(!!v)} data-testid="ack-c2pa" className="mt-0.5" />
                  <span>This file has Content Credentials. They&apos;re kept, but won&apos;t validate on the edited copy.</span>
                </label>
              )}

              <Button size="lg" className="w-full" disabled={!canRun} onClick={() => void run()} data-testid="run-clean">
                {busy ? <Loader2 className="animate-spin" /> : <Eraser />}
                {original.status === "inspecting" ? "Reading image…" : busy ? "Cleaning…" : "Clean & download"}
              </Button>
              {report && !cleanable && <p className="text-xs text-muted-foreground">Lossless cleaning supports JPEG, PNG and WebP. Pick a format under More options, or use Synth Off.</p>}
              {report && cleanable && !anySelected && lossless && <p className="text-xs text-muted-foreground">Pick at least one thing to remove.</p>}
            </section>

            {cleaned && (
              <ResultCard
                original={original}
                copy={cleaned}
                testId="clean-result"
                downloadTestId="download-clean"
                headline={!cleaned.report ? "Clean copy ready" : removed.length ? `Removed ${removed.length} metadata field${removed.length === 1 ? "" : "s"}` : "No matching metadata found"}
                note={
                  lost.length > 0 && (
                    <p className="flex gap-2 rounded-lg bg-status-detected/10 px-3 py-2 text-xs text-foreground" data-testid="ai-disclosure">
                      <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-status-detected" aria-hidden />
                      AI declarations were removed. If the image uses AI, platforms may still require you to disclose it.
                    </p>
                  )
                }
                details={
                  <>
                    <ActionList actions={cleaned.result.actions} testId="clean-actions" />
                    {cleaned.result.preserved.length > 0 && <p className="text-xs text-muted-foreground">Kept: {cleaned.result.preserved.join(" · ")}</p>}
                    {lost.length > 0 && <ul className="list-disc pl-4 text-xs text-muted-foreground">{lost.map((l) => <li key={l} className="break-words">{l}</li>)}</ul>}
                    {(removed.length > 0 || changed.length > 0) && (
                      <ul className="max-h-48 space-y-0.5 overflow-auto rounded-lg border bg-background p-2 font-mono text-[11px]">
                        {removed.slice(0, 200).map((d, i) => (
                          <li key={i} className="break-all text-status-detected">− {d.moduleTitle.split(" (")[0]} · {d.key}</li>
                        ))}
                        {changed.slice(0, 50).map((d, i) => (
                          <li key={`c${i}`} className="break-all text-status-inconclusive">~ {d.key}</li>
                        ))}
                      </ul>
                    )}
                    <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                      {cleaned.result.warnings.map((w) => <li key={w}>{w}</li>)}
                    </ul>
                  </>
                }
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
