"use client";

import { useEffect, useState } from "react";
import { Info } from "lucide-react";
import type { InspectionReport } from "@/types/inspection";
import { ImagePreview } from "@/components/image-preview/image-preview";

function useObjectUrl(blob?: Blob) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return;
    const u = URL.createObjectURL(blob);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncing an external resource (object URL) to state
    setUrl(u);
    return () => {
      URL.revokeObjectURL(u);
      setUrl(null);
    };
  }, [blob]);
  return blob ? url : null;
}

export function PixelPanel({ report, originalUrl }: { report: InspectionReport; originalUrl: string }) {
  const p = report.pixel;
  const elaUrl = useObjectUrl(p.elaImage);
  const stats: [string, string | undefined][] = [
    ["Decoded size", p.width ? `${p.width} × ${p.height} px` : undefined],
    ["Transparency used", p.hasAlphaChannelData === undefined ? undefined : p.hasAlphaChannelData ? "Yes" : "No"],
    ["Distinct colours (sample)", p.sampledUniqueColors !== undefined ? `${p.sampledUniqueColors.toLocaleString()} in ${p.sampleSize?.toLocaleString()} sampled pixels` : undefined],
    ["Mean luminance", p.meanLuminance !== undefined ? `${p.meanLuminance} / 255 (σ ${p.luminanceStdDev})` : undefined],
    ["Estimated JPEG quality", p.jpegQualityEstimate !== undefined ? `≈ ${p.jpegQualityEstimate} (IJG scale, ${p.jpegQuantTables} tables)` : undefined],
    ["ELA difference", p.elaMaxDifference !== undefined ? `max ${p.elaMaxDifference}, mean ${p.elaMeanDifference}` : undefined],
  ];
  return (
    <section className="space-y-4" data-testid="pixel-panel">
      <div className="flex gap-2 rounded-lg border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        Pixel-level measurements are descriptive. They are not an AI detector and cannot reveal invisible watermarks such as SynthID.
      </div>
      {p.error && <p className="text-sm text-muted-foreground">{p.error}</p>}
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {stats.filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 border-b py-1.5">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="text-right tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {elaUrl && (
        <div className="grid gap-3 md:grid-cols-2">
          <ImagePreview url={originalUrl} alt="Original" label="Original" />
          <ImagePreview url={elaUrl} alt="Error Level Analysis" label="Error Level Analysis" />
        </div>
      )}
      {p.notes.map((n) => <p key={n} className="text-xs leading-relaxed text-muted-foreground">{n}</p>)}
    </section>
  );
}
