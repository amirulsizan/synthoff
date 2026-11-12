"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { CheckCircle2, ChevronRight, Download, Loader2 } from "lucide-react";
import type { CleanedImage, LoadedImage } from "@/components/session/session-provider";
import { Button } from "@/components/ui/button";
import { downloadBlob } from "@/utils/download";
import { formatBytes } from "@/utils/format";
import { cn } from "@/lib/utils";

/**
 * Downloads a newly created copy once, as soon as it exists (the session goes
 * on to verify it in the background). Call `request()` from the button click.
 */
export function useAutoDownload(copy: CleanedImage | null) {
  const pending = useRef(false);
  const done = useRef<string | null>(null);
  useEffect(() => {
    if (!copy || !pending.current || done.current === copy.key) return;
    pending.current = false;
    done.current = copy.key;
    downloadBlob(copy.blob, copy.name);
  }, [copy]);
  return { request: () => { pending.current = true; } };
}

/** The finished copy: one big download button, the essentials, details folded away. */
export function ResultCard({
  original,
  copy,
  headline,
  note,
  details,
  testId,
  downloadTestId,
}: {
  original: LoadedImage;
  copy: CleanedImage;
  headline: string;
  note?: ReactNode;
  details: ReactNode;
  testId: string;
  downloadTestId: string;
}) {
  const ext = copy.result.extension.toUpperCase();
  const dims = copy.report?.file.width ? `${copy.report.file.width}×${copy.report.file.height}` : null;
  const delta = copy.blob.size - original.blob.size;
  return (
    <section className="space-y-4 rounded-xl border border-status-local/30 bg-status-local/5 p-4" data-testid={testId} aria-live="polite">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- local blob: URL */}
        <img src={copy.url} alt="Clean copy" className="size-14 shrink-0 rounded-lg border bg-checker object-cover" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-sm font-semibold"><CheckCircle2 className="size-4 text-status-local" aria-hidden /> {headline}</p>
          <p className="truncate text-xs text-muted-foreground" title={copy.name}>
            {[ext, dims, formatBytes(copy.blob.size)].filter(Boolean).join(" · ")}
            <span className={cn("ml-1", delta >= 0 ? "text-muted-foreground" : "text-status-local")}>
              ({delta === 0 ? "same size" : `${delta > 0 ? "+" : "−"}${formatBytes(Math.abs(delta))}`})
            </span>
          </p>
        </div>
      </div>
      <Button size="lg" className="w-full" onClick={() => downloadBlob(copy.blob, copy.name)} data-testid={downloadTestId}>
        <Download /> Download {ext}
      </Button>
      {note}
      <details className="group text-sm">
        <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
          <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" aria-hidden /> Details
          {copy.status === "inspecting" && <Loader2 className="ml-1 size-3 animate-spin" aria-label="Verifying" />}
        </summary>
        <div className="mt-3 space-y-3">{details}</div>
      </details>
    </section>
  );
}

/** Two-column action list used inside the details. */
export function ActionList({ actions, testId }: { actions: { category: string; description: string }[]; testId: string }) {
  return (
    <ul className="space-y-1 text-xs" data-testid={testId}>
      {actions.map((a, i) => (
        <li key={i} className="flex gap-2"><span className="w-16 shrink-0 text-muted-foreground">{a.category}</span><span className="break-words">{a.description}</span></li>
      ))}
    </ul>
  );
}
