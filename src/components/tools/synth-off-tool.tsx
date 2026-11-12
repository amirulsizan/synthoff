"use client";

import { useState } from "react";
import { Eraser, FingerprintPattern, Info, Loader2, Lock, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/components/session/session-provider";
import { DropZone } from "@/components/uploader/drop-zone";
import { CurrentFile } from "@/components/uploader/current-file";
import { ImagePreview } from "@/components/image-preview/image-preview";
import { PageHeader } from "@/components/layout/page-header";
import { ToolIntro } from "@/components/layout/tool-intro";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { DEFAULT_CLEAN_OPTIONS, type CleanOptions } from "@/lib/metadata-cleaner/options";
import { Segmented } from "./segmented";
import { ActionList, ResultCard, useAutoDownload } from "./result-card";

type Target = "png" | "jpeg" | "webp";

export function SynthOffTool() {
  const { original, cleaned, loadOriginal, clean, busy } = useSession();
  const [disrupt, setDisrupt] = useState(true);
  const [output, setOutput] = useState<Target>("png");
  const [quality, setQuality] = useState(0.95);

  const report = original?.report;
  const c2paState = report?.modules.find((m) => m.id === "c2pa")?.details?.c2paState as string | undefined;
  const hasC2pa = !!c2paState && !["none", "unsupported-format", "unavailable"].includes(c2paState);
  const decodable = !!report && report.file.format !== "unknown";
  // The session holds one copy; show it here only if this tool made it.
  const result = cleaned && original && cleaned.sourceKey === original.key && cleaned.options.removeC2pa ? cleaned : null;
  const disrupted = result?.result.actions.some((a) => a.category === "Pixels") ?? false;
  const autoDownload = useAutoDownload(result);

  const run = async () => {
    const opts: CleanOptions = { ...DEFAULT_CLEAN_OPTIONS, output, quality, pixelDisruption: disrupt, removeC2pa: true };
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
        icon={FingerprintPattern}
        title="Synth Off"
        description="Strip every piece of metadata from an image, Content Credentials included, and subtly disrupt its pixels. Private: it all happens in your browser."
      />

      {!original && (
        <>
          <DropZone acceptPaste onFile={(f) => void loadOriginal(f)} title="Drop an image to clean" />
          <ToolIntro
            heading="How Synth Off works"
            points={[
              { icon: Eraser, title: "Strips all metadata", text: "EXIF, GPS, IPTC, XMP, C2PA Content Credentials, AI prompts and colour profiles." },
              { icon: Sparkles, title: "Disrupts pixels", text: "Subtly reworks the pixels into a fresh image. The change is invisible to the eye." },
              { icon: Lock, title: "Never uploaded", text: "Runs in this tab. You download a new copy; the original is untouched." },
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
              <label className="flex items-start justify-between gap-4">
                <span>
                  <span className="block text-sm font-medium">Pattern disruption</span>
                  <span className="block text-xs text-muted-foreground">Subtle, invisible pixel changes</span>
                </span>
                <Switch checked={disrupt} onCheckedChange={(v) => setDisrupt(!!v)} data-testid="ns-disrupt" aria-label="Pattern disruption" className="mt-0.5" />
              </label>

              <div className="space-y-2">
                <span className="block text-sm font-medium">Format</span>
                <Segmented label="Output format" value={output} onChange={setOutput} options={[{ value: "png", label: "PNG" }, { value: "jpeg", label: "JPEG" }, { value: "webp", label: "WebP" }]} />
                {output !== "png" && (
                  <label className="flex items-center gap-3 pt-1 text-xs text-muted-foreground">
                    <span className="w-16 shrink-0 tabular-nums">Quality {Math.round(quality * 100)}</span>
                    <Slider min={50} max={100} step={1} value={Math.round(quality * 100)} onValueChange={(v) => setQuality((Array.isArray(v) ? v[0] : v) / 100)} />
                  </label>
                )}
              </div>

              {hasC2pa && (
                <p className="flex gap-2 rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground" data-testid="ns-c2pa-note">
                  <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden /> This file has Content Credentials. The copy won&apos;t.
                </p>
              )}

              <Button size="lg" className="w-full" disabled={!decodable || busy} onClick={() => void run()} data-testid="ns-run">
                {busy ? <Loader2 className="animate-spin" /> : <FingerprintPattern />}
                {original.status === "inspecting" ? "Reading image…" : busy ? "Cleaning…" : "Clean & download"}
              </Button>
              {report && !decodable && <p className="text-xs text-destructive">This doesn&apos;t look like an image a browser can decode.</p>}
            </section>

            {result && (
              <ResultCard
                original={original}
                copy={result}
                testId="ns-result"
                downloadTestId="ns-download"
                headline={disrupted ? "Metadata stripped, pixels disrupted" : "Metadata stripped"}
                details={
                  <>
                    <ActionList actions={result.result.actions} testId="ns-actions" />
                    <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                      {result.result.warnings.map((w) => <li key={w}>{w}</li>)}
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
