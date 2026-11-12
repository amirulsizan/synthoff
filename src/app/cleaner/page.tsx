"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, Download, Eraser, Info, Loader2, ShieldAlert, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { DropZone } from "@/components/uploader/drop-zone";
import { useSession } from "@/components/session/session-provider";
import { ImagePreview } from "@/components/image-preview/image-preview";
import { HashValue } from "@/components/image-preview/hash-value";
import { ProgressCard } from "@/components/inspection-results/progress-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Slider } from "@/components/ui/slider";
import { CLEAN_CATEGORIES, DEFAULT_CLEAN_OPTIONS, type CleanOptions, type OutputFormat } from "@/lib/metadata-cleaner/options";
import { CLEANABLE, FORMAT_LABEL } from "@/lib/processing/format";
import { diffReports, lostAiSignals } from "@/utils/metadata-diff";
import { downloadBlob } from "@/utils/download";
import { formatBytes } from "@/utils/format";
import { cn } from "@/lib/utils";

const OUTPUTS: { value: OutputFormat; label: string; hint: string }[] = [
  { value: "original", label: "Original format", hint: "Lossless · pixels untouched" },
  { value: "jpeg", label: "JPEG", hint: "Re-encode" },
  { value: "png", label: "PNG", hint: "Re-encode, lossless" },
  { value: "webp", label: "WebP", hint: "Re-encode" },
];

export default function CleanerPage() {
  const { original, cleaned, loadOriginal, clean, busy, compareSessionImages } = useSession();
  const router = useRouter();
  const [opts, setOpts] = useState<CleanOptions>(DEFAULT_CLEAN_OPTIONS);
  const [ackC2pa, setAckC2pa] = useState(false);

  const report = original?.report;
  const c2paState = report?.modules.find((m) => m.id === "c2pa")?.details?.c2paState as string | undefined;
  const hasC2pa = !!c2paState && !["none", "unsupported-format", "unavailable"].includes(c2paState);
  const cleanable = report ? CLEANABLE.includes(report.file.format) : false;
  const anySelected = CLEAN_CATEGORIES.some((c) => opts[c.key]);
  const canRun = !!report && cleanable && (anySelected || opts.output !== "original") && (!hasC2pa || ackC2pa) && !busy;

  const set = (patch: Partial<CleanOptions>) => setOpts((o) => ({ ...o, ...patch }));

  const cleanedReport = cleaned?.report;
  const diff = useMemo(
    () => (report && cleanedReport ? diffReports(report, cleanedReport) : []),
    [report, cleanedReport],
  );
  const removed = diff.filter((d) => d.kind === "removed");
  const changed = diff.filter((d) => d.kind === "changed");
  const lost = report && cleaned?.report ? lostAiSignals(report, cleaned.report) : [];

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Metadata Cleaner</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Create a separate copy without selected metadata. The original file is never modified, Content Credentials are never removed or rewritten, and nothing is uploaded.
        </p>
      </header>

      {!original && <DropZone acceptPaste onFile={(f) => void loadOriginal(f)} title="Choose an image to clean" />}
      {original?.status === "inspecting" && <ProgressCard progress={original.progress} title="Inspecting before cleaning" />}
      {original?.status === "error" && (
        <Alert variant="destructive"><AlertTitle>Cannot clean this file</AlertTitle><AlertDescription>{original.error}</AlertDescription></Alert>
      )}

      {report && original && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <section className="space-y-5 rounded-xl border bg-card p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">What to remove</h2>
              <span className="truncate text-xs text-muted-foreground" title={original.name}>{original.name} · {FORMAT_LABEL[report.file.format]}</span>
            </div>
            {!cleanable && (
              <Alert><Info /><AlertTitle>Unsupported format for cleaning</AlertTitle><AlertDescription>The cleaner supports JPEG, PNG and WebP. This file is {FORMAT_LABEL[report.file.format]}.</AlertDescription></Alert>
            )}
            <ul className="space-y-2.5" data-testid="clean-options">
              {CLEAN_CATEGORIES.map((c) => {
                const disabled = (c.key === "xmpExtras" && opts.xmpAll) || opts.output !== "original";
                return (
                  <li key={c.key}>
                    <label className={cn("flex cursor-pointer gap-3 rounded-lg border p-3 transition-colors hover:bg-accent/40", opts[c.key] && "border-foreground/20 bg-accent/30", disabled && "pointer-events-none opacity-50")}>
                      <Checkbox
                        checked={opts[c.key] || (c.key === "xmpExtras" && opts.xmpAll)}
                        disabled={disabled}
                        onCheckedChange={(v) => set({ [c.key]: v } as Partial<CleanOptions>)}
                        data-testid={`opt-${c.key}`}
                        className="mt-0.5"
                      />
                      <span className="space-y-0.5">
                        <span className="block text-sm font-medium">{c.label}</span>
                        <span className="block text-xs text-muted-foreground">{c.description}</span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>

            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold">Output</h3>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Output format">
                {OUTPUTS.map((o) => {
                  const disabled = o.value !== "original" && hasC2pa;
                  return (
                    <button
                      key={o.value}
                      type="button"
                      role="radio"
                      aria-checked={opts.output === o.value}
                      disabled={disabled}
                      onClick={() => set({ output: o.value })}
                      className={cn("rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:opacity-40", opts.output === o.value ? "border-foreground/40 bg-accent" : "hover:bg-accent/50")}
                    >
                      <span className="block font-medium">{o.label}</span>
                      <span className="block text-[11px] text-muted-foreground">{o.hint}</span>
                    </button>
                  );
                })}
              </div>
              {opts.output !== "original" && (
                <div className="space-y-3 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
                  <p>Re-encoding draws the pixels onto a canvas and saves a new file. All metadata is dropped regardless of the selections above, colours are converted to sRGB, and lossy formats lose some quality.</p>
                  {opts.output !== "png" && (
                    <label className="flex items-center gap-3">
                      <span className="w-20 shrink-0">Quality {Math.round(opts.quality * 100)}</span>
                      <Slider min={50} max={100} step={1} value={Math.round(opts.quality * 100)} onValueChange={(v) => set({ quality: (Array.isArray(v) ? v[0] : v) / 100 })} />
                    </label>
                  )}
                </div>
              )}
              {hasC2pa && <p className="text-xs text-muted-foreground">Format conversion is disabled because it would discard this file&apos;s Content Credentials.</p>}
            </div>

            {hasC2pa && (
              <Alert>
                <ShieldAlert />
                <AlertTitle>This file carries Content Credentials (C2PA)</AlertTitle>
                <AlertDescription className="space-y-2">
                  <p>PixelProof keeps the manifest exactly as it is. It never removes, forges or re-signs credentials. The manifest is tied to the file&apos;s exact bytes, though, so once anything changes, validators will report that the credentials no longer match the cleaned copy.</p>
                  <label className="flex items-center gap-2 font-medium text-foreground">
                    <Checkbox checked={ackC2pa} onCheckedChange={setAckC2pa} data-testid="ack-c2pa" /> I understand
                  </label>
                </AlertDescription>
              </Alert>
            )}

            <div className="flex flex-wrap items-center gap-3 border-t pt-4">
              <Button
                disabled={!canRun}
                data-testid="run-clean"
                onClick={async () => {
                  try {
                    const out = await clean(opts);
                    if (out?.status === "ready") toast.success("Cleaned copy created", { description: "The original file was not modified." });
                  } catch (e) {
                    toast.error("Cleaning failed", { description: e instanceof Error ? e.message : String(e) });
                  }
                }}
              >
                {busy ? <Loader2 className="animate-spin" /> : <Eraser />} Create cleaned copy
              </Button>
              {!anySelected && opts.output === "original" && <span className="text-xs text-muted-foreground">Select at least one category.</span>}
            </div>
          </section>

          <aside className="space-y-4">
            <ImagePreview url={original.url} alt="Original" label="Original" />
            <div className="space-y-2 rounded-xl border bg-card p-4 text-xs leading-relaxed text-muted-foreground">
              <p className="font-medium text-foreground">Safeguards</p>
              <ul className="list-disc space-y-1 pl-4">
                <li>The original file is never modified. Cleaning always produces a separate download.</li>
                <li>Cleaning metadata does not remove SynthID or any other pixel watermark, and PixelProof does not attempt to.</li>
                <li>Removing metadata does not guarantee that Facebook or any other platform will remove or avoid an AI label.</li>
                <li>Content Credentials are never removed, forged or rewritten.</li>
                <li>Metadata and pixel watermarks are separate. Metadata sits in data blocks around the image; a watermark is part of the pixels.</li>
              </ul>
            </div>
          </aside>
        </div>
      )}

      {cleaned && (
        <section className="space-y-5 rounded-xl border bg-card p-5" data-testid="clean-result">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold"><CheckCircle2 className="size-4 text-status-local" /> Cleaned copy</h2>
              <p className="text-xs text-muted-foreground">{cleaned.result.lossless ? "Only the metadata was rewritten. The compressed image data was copied unchanged." : "Re-encoded image."}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                data-testid="download-clean"
                onClick={() => downloadBlob(cleaned.blob, cleaned.name)}
              >
                <Download /> Download {cleaned.name.split(".").pop()?.toUpperCase()}
              </Button>
              <Button size="sm" variant="outline" disabled={cleaned.status !== "ready" || original?.status !== "ready"} onClick={() => { compareSessionImages(); router.push("/compare"); }}>
                Compare in detail <ArrowRight />
              </Button>
            </div>
          </div>

          {cleaned.status === "inspecting" && <ProgressCard progress={cleaned.progress} title="Verifying the cleaned copy" />}

          {lost.length > 0 && (
            <Alert>
              <TriangleAlert />
              <AlertTitle>AI-related declarations are not present in the cleaned copy</AlertTitle>
              <AlertDescription className="space-y-2">
                <ul className="list-disc pl-4">{lost.map((l) => <li key={l} className="break-words">{l}</li>)}</ul>
                <p>If this image does contain AI-generated or AI-edited content, platform rules may still require you to disclose it. Invisible watermarks, if any, are unaffected by metadata removal.</p>
              </AlertDescription>
            </Alert>
          )}
          {cleaned.result.warnings.map((w) => (
            <Alert key={w}><Info /><AlertDescription>{w}</AlertDescription></Alert>
          ))}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <ImagePreview url={original!.url} alt="Original" label="Before" />
              <SideStats label="Original" size={original!.blob.size} hash={report?.file.sha256} dims={report?.file.width ? `${report.file.width} × ${report.file.height}` : undefined} />
            </div>
            <div className="space-y-2">
              <ImagePreview url={cleaned.url} alt="Cleaned copy" label="After" />
              <SideStats label="Cleaned copy" size={cleaned.blob.size} hash={cleaned.report?.file.sha256} dims={cleaned.report?.file.width ? `${cleaned.report.file.width} × ${cleaned.report.file.height}` : undefined} />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Changes made</h3>
              <ul className="space-y-1 text-sm" data-testid="clean-actions">
                {cleaned.result.actions.map((a, i) => (
                  <li key={i} className="flex gap-2"><span className="w-20 shrink-0 text-xs text-muted-foreground">{a.category}</span><span className="break-words">{a.description}</span></li>
                ))}
              </ul>
              {cleaned.result.preserved.length > 0 && (
                <>
                  <h3 className="pt-2 text-sm font-semibold">Preserved</h3>
                  <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">{cleaned.result.preserved.map((p) => <li key={p}>{p}</li>)}</ul>
                </>
              )}
            </div>
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Metadata difference</h3>
              {cleaned.report ? (
                <>
                  <p className="text-xs text-muted-foreground">{removed.length} fields removed · {changed.length} changed · {diff.filter((d) => d.kind === "unchanged").length} unchanged</p>
                  <ul className="max-h-64 space-y-0.5 overflow-auto rounded-lg border p-2 font-mono text-xs">
                    {removed.slice(0, 200).map((d, i) => (
                      <li key={i} className="break-all text-status-detected">− {d.moduleTitle.split(" (")[0]} · {d.key}: <span className="text-muted-foreground">{d.before?.slice(0, 80)}</span></li>
                    ))}
                    {changed.slice(0, 50).map((d, i) => (
                      <li key={`c${i}`} className="break-all text-status-inconclusive">~ {d.key}: {d.before?.slice(0, 40)} → {d.after?.slice(0, 40)}</li>
                    ))}
                    {!removed.length && !changed.length && <li className="text-muted-foreground">No field-level differences.</li>}
                  </ul>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">Inspecting the cleaned copy…</p>
              )}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">A different SHA-256 only means the file bytes differ. It doesn&apos;t mean the picture changed. Use Compare Images to check the pixels.</p>
        </section>
      )}
    </div>
  );
}

function SideStats({ label, size, hash, dims }: { label: string; size: number; hash?: string; dims?: string }) {
  return (
    <dl className="grid grid-cols-[72px_1fr] gap-x-3 gap-y-1 rounded-lg border p-3 text-xs">
      <dt className="text-muted-foreground">File</dt><dd>{label}</dd>
      <dt className="text-muted-foreground">Size</dt><dd className="tabular-nums">{formatBytes(size)}</dd>
      <dt className="text-muted-foreground">Pixels</dt><dd>{dims ?? "Unknown"}</dd>
      <dt className="text-muted-foreground">SHA-256</dt><dd>{hash ? <HashValue hash={hash} /> : "…"}</dd>
    </dl>
  );
}
