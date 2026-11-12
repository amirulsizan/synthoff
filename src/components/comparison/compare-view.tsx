"use client";

import { useEffect, useMemo, useState } from "react";
import { Equal, EqualNot, Loader2 } from "lucide-react";
import type { LoadedImage } from "@/components/session/session-provider";
import { ImagePreview } from "@/components/image-preview/image-preview";
import { HashValue } from "@/components/image-preview/hash-value";
import { StatusBadge } from "@/components/inspection-results/status-badge";
import { diffReports, type DiffKind } from "@/utils/metadata-diff";
import { runPixelDiff } from "@/lib/processing/workers";
import type { PixelDiff } from "@/lib/processing/pixel-analysis";
import { FORMAT_LABEL } from "@/lib/processing/format";
import { formatBytes } from "@/utils/format";
import { cn } from "@/lib/utils";

function usePixelDiff(a: LoadedImage, b: LoadedImage) {
  const [state, setState] = useState<{ key: string; diff: PixelDiff } | null>(null);
  const key = `${a.key}|${b.key}`;
  useEffect(() => {
    let alive = true;
    runPixelDiff(a.blob, b.blob)
      .then((diff) => alive && setState({ key, diff }))
      .catch((e) => alive && setState({ key, diff: { comparable: false, reason: e instanceof Error ? e.message : String(e) } }));
    return () => {
      alive = false;
    };
  }, [a.blob, b.blob, key]);
  return state?.key === key ? state.diff : null;
}

export function CompareView({ a, b }: { a: LoadedImage; b: LoadedImage }) {
  const ra = a.report!;
  const rb = b.report!;
  const pixel = usePixelDiff(a, b);
  const [filter, setFilter] = useState<DiffKind | "all-changes">("all-changes");
  const diff = useMemo(() => diffReports(ra, rb), [ra, rb]);
  const counts = {
    removed: diff.filter((d) => d.kind === "removed").length,
    added: diff.filter((d) => d.kind === "added").length,
    changed: diff.filter((d) => d.kind === "changed").length,
    unchanged: diff.filter((d) => d.kind === "unchanged").length,
  };
  const shown = diff.filter((d) => (filter === "all-changes" ? d.kind !== "unchanged" : d.kind === filter));
  const sameHash = ra.file.sha256 === rb.file.sha256;

  const rows: [string, React.ReactNode, React.ReactNode, boolean][] = [
    ["File name", ra.file.name, rb.file.name, ra.file.name === rb.file.name],
    ["Format", FORMAT_LABEL[ra.file.format], FORMAT_LABEL[rb.file.format], ra.file.format === rb.file.format],
    ["Dimensions", ra.file.width ? `${ra.file.width} × ${ra.file.height}` : "Unknown", rb.file.width ? `${rb.file.width} × ${rb.file.height}` : "Unknown", ra.file.width === rb.file.width && ra.file.height === rb.file.height],
    ["File size", formatBytes(ra.file.size), `${formatBytes(rb.file.size)} (${rb.file.size - ra.file.size >= 0 ? "+" : ""}${(rb.file.size - ra.file.size).toLocaleString()} bytes)`, ra.file.size === rb.file.size],
    ["SHA-256", <HashValue key="a" hash={ra.file.sha256} highlight={!sameHash} />, <HashValue key="b" hash={rb.file.sha256} highlight={!sameHash} />, sameHash],
  ];

  return (
    <div className="space-y-6" data-testid="compare-view">
      <div className="grid gap-4 md:grid-cols-2">
        <ImagePreview url={a.url} alt={a.name} label="A" />
        <ImagePreview url={b.url} alt={b.name} label="B" />
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr><th className="w-32 px-4 py-2 font-medium" /><th className="px-4 py-2 font-medium">A</th><th className="px-4 py-2 font-medium">B</th><th className="w-10 px-2" /></tr>
          </thead>
          <tbody>
            {rows.map(([k, va, vb, same]) => (
              <tr key={k} className="border-b last:border-0 align-top">
                <th scope="row" className="px-4 py-2.5 text-left font-normal text-muted-foreground">{k}</th>
                <td className="min-w-0 px-4 py-2.5 break-all">{va}</td>
                <td className="min-w-0 px-4 py-2.5 break-all">{vb}</td>
                <td className="px-2 py-2.5">{same ? <Equal className="size-4 text-muted-foreground" aria-label="same" /> : <EqualNot className="size-4 text-status-detected" aria-label="different" />}</td>
              </tr>
            ))}
            <tr className="align-top">
              <th scope="row" className="px-4 py-2.5 text-left font-normal text-muted-foreground">Pixels</th>
              <td colSpan={3} className="px-4 py-2.5" data-testid="pixel-diff">
                {!pixel ? (
                  <span className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Comparing decoded pixels locally…</span>
                ) : !pixel.comparable ? (
                  <span className="text-muted-foreground">Not comparable: {pixel.reason}</span>
                ) : pixel.identical ? (
                  <span className="font-medium text-status-local">Decoded pixels are identical ({pixel.totalPixels?.toLocaleString()} pixels compared).</span>
                ) : (
                  <span>
                    {pixel.differingPixels?.toLocaleString()} of {pixel.totalPixels?.toLocaleString()} pixels differ ({(((pixel.differingPixels ?? 0) / (pixel.totalPixels ?? 1)) * 100).toFixed(2)}%), mean difference {pixel.meanAbsoluteDifference}, max {pixel.maxDifference}/255.
                  </span>
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {sameHash
          ? "The SHA-256 hashes match, so the two files are byte-for-byte identical."
          : "The SHA-256 hashes differ, so the file bytes differ. That doesn't mean the picture changed: removing a few bytes of metadata is enough to change the hash completely. The pixel comparison above shows whether the image itself is different."}
      </p>

      <div className="space-y-3">
        <h2 className="text-sm font-semibold">Signal status</h2>
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[520px] text-sm">
            <tbody>
              {ra.modules.map((m) => {
                const o = rb.modules.find((x) => x.id === m.id);
                return (
                  <tr key={m.id} className="border-b last:border-0">
                    <th scope="row" className="px-4 py-2 text-left font-normal">{m.title}</th>
                    <td className="px-4 py-2"><span className="flex flex-wrap items-center gap-2"><StatusBadge status={m.status} /><span className="text-xs text-muted-foreground">{m.state}</span></span></td>
                    <td className="px-4 py-2">{o && <span className="flex flex-wrap items-center gap-2"><StatusBadge status={o.status} /><span className="text-xs text-muted-foreground">{o.state}</span></span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Metadata differences</h2>
          <div className="flex flex-wrap gap-1 text-xs" role="tablist">
            {([
              ["all-changes", `All changes (${counts.removed + counts.added + counts.changed})`],
              ["removed", `Only in A (${counts.removed})`],
              ["added", `Only in B (${counts.added})`],
              ["changed", `Changed (${counts.changed})`],
              ["unchanged", `Unchanged (${counts.unchanged})`],
            ] as const).map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} className={cn("rounded-md border px-2 py-1", filter === k ? "border-foreground/30 bg-accent" : "hover:bg-accent/50")}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <div className="max-h-[480px] overflow-auto rounded-xl border bg-card">
          <table className="w-full min-w-[640px] text-xs">
            <thead className="sticky top-0 bg-muted text-left text-muted-foreground">
              <tr><th className="px-3 py-1.5 font-medium">Field</th><th className="px-3 py-1.5 font-medium">A</th><th className="px-3 py-1.5 font-medium">B</th></tr>
            </thead>
            <tbody>
              {shown.slice(0, 500).map((d, i) => (
                <tr key={i} className="border-t align-top">
                  <td className="px-3 py-1.5"><span className="block font-mono">{d.key}</span><span className="text-muted-foreground">{d.moduleTitle.split(" (")[0]} · {d.group}</span></td>
                  <td className={cn("px-3 py-1.5 font-mono break-all", d.kind === "removed" && "text-status-detected")}>{d.before ?? "Not present"}</td>
                  <td className={cn("px-3 py-1.5 font-mono break-all", d.kind === "added" && "text-status-privacy")}>{d.after ?? "Not present"}</td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={3} className="px-3 py-6 text-center text-muted-foreground">No fields in this view.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
