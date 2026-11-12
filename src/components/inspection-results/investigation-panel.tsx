import { CheckCircle2, CircleDashed, CircleHelp, FileSearch, Info, TriangleAlert } from "lucide-react";
import type { InvestigationCode, InspectionReport } from "@/types/inspection";
import { META_SIGNALS_STATEMENT } from "@/lib/inspection/summary";

const ICON: Record<InvestigationCode, typeof Info> = {
  "ai-metadata-detected": TriangleAlert,
  "c2pa-ai-declaration": TriangleAlert,
  "iptc-ai-source": TriangleAlert,
  "no-relevant-ai-metadata": CheckCircle2,
  "provenance-unavailable": FileSearch,
  "synthid-unavailable": CircleDashed,
  "synthid-checked-externally": FileSearch,
  inconclusive: CircleHelp,
};

const TONE: Record<InvestigationCode, string> = {
  "ai-metadata-detected": "text-status-detected",
  "c2pa-ai-declaration": "text-status-detected",
  "iptc-ai-source": "text-status-detected",
  "no-relevant-ai-metadata": "text-status-not-detected",
  "provenance-unavailable": "text-status-unsupported",
  "synthid-unavailable": "text-status-unavailable",
  "synthid-checked-externally": "text-status-unavailable",
  inconclusive: "text-status-inconclusive",
};

export function InvestigationPanel({ report }: { report: InspectionReport }) {
  const s = report.summary;
  return (
    <section className="space-y-5" data-testid="investigation">
      <div className="space-y-2">
        <h2 className="text-lg font-semibold tracking-tight">Why did Facebook label my image as AI?</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">{META_SIGNALS_STATEMENT}</p>
        <p className="text-sm leading-relaxed text-muted-foreground">
          PixelProof can show which of those signals are present in <em>this file</em>. It cannot see what the platform received, which signal it acted on, or any invisible watermark.
        </p>
      </div>

      <ol className="space-y-3">
        {s.findings.map((f) => {
          const Icon = ICON[f.code];
          return (
            <li key={f.code} className="rounded-xl border bg-card p-4" data-code={f.code}>
              <div className="flex items-start gap-3">
                <Icon className={`mt-0.5 size-4 shrink-0 ${TONE[f.code]}`} aria-hidden />
                <div className="min-w-0 space-y-1.5">
                  <h3 className="text-sm font-semibold">{f.title}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{f.explanation}</p>
                  {f.evidence.length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {f.evidence.map((e) => (
                        <li key={e} className="rounded-md bg-muted/60 px-2.5 py-1.5 font-mono text-xs break-words">{e}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {s.possibleLabelTriggers.length > 0 && (
        <div className="rounded-xl border border-status-detected/30 bg-status-detected/[0.05] p-4">
          <h3 className="text-sm font-semibold">Signals in this file that a platform could plausibly read</h3>
          <p className="mt-1 text-xs text-muted-foreground">These are possibilities, not confirmed causes. Platforms do not disclose which signal triggered a label.</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
            {s.possibleLabelTriggers.map((t) => <li key={t} className="break-words">{t}</li>)}
          </ul>
        </div>
      )}

      <div className="rounded-xl border bg-card p-4">
        <h3 className="text-sm font-semibold">Practical next steps</h3>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-foreground/90">
          {s.nextSteps.map((n) => <li key={n}>{n}</li>)}
        </ol>
        <p className="mt-4 flex gap-2 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Removing metadata from a copy does not guarantee a platform will remove or avoid an AI label, and it does not affect invisible pixel watermarks. If your image does contain AI-generated elements, platform policies may require you to disclose that.
        </p>
      </div>
    </section>
  );
}
