import { AlertTriangle } from "lucide-react";
import { ASSESSMENT_LABEL, type InspectionReport, type OriginAssessment } from "@/types/inspection";
import { MODULE_CATALOG } from "@/lib/inspection/registry";
import { cn } from "@/lib/utils";
import { StatusBadge } from "./status-badge";

const TONE: Record<OriginAssessment, string> = {
  "ai-generated": "border-status-detected/40 bg-status-detected/[0.06]",
  "ai-assisted": "border-status-detected/40 bg-status-detected/[0.06]",
  inconclusive: "border-status-inconclusive/40 bg-status-inconclusive/[0.06]",
  "manually-created-declared": "border-border bg-card",
  unknown: "border-border bg-card",
};

export function AssessmentCard({ report }: { report: InspectionReport }) {
  const s = report.summary;
  return (
    <section className={cn("space-y-4 rounded-xl border p-5", TONE[s.assessment])} data-testid="assessment" data-assessment={s.assessment}>
      <div className="space-y-1.5">
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Origin assessment</p>
        <h2 className="text-lg font-semibold tracking-tight">{s.headline.startsWith("SynthID") ? s.headline : ASSESSMENT_LABEL[s.assessment]}</h2>
        <p className="text-sm text-muted-foreground">{s.detail}</p>
      </div>
      {s.conflicts.length > 0 && (
        <ul className="space-y-1 rounded-lg bg-background/60 p-3 text-xs">
          {s.conflicts.map((c) => (
            <li key={c} className="flex gap-2"><AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-status-inconclusive" />{c}</li>
          ))}
        </ul>
      )}
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {MODULE_CATALOG.map((m) => {
          const r = report.modules.find((x) => x.id === m.id);
          if (!r) return null;
          return (
            <li key={m.id} className="flex items-center justify-between gap-2 rounded-md bg-background/60 px-2.5 py-1.5 text-xs">
              <span className="truncate" title={m.title}><span className="mr-1.5 font-mono text-muted-foreground">{m.letter}</span>{m.short}</span>
              <StatusBadge status={r.status} />
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        These statuses describe AI-related signals in the file. “Not detected” only means none were found. It doesn&apos;t prove the image was made without AI.
      </p>
    </section>
  );
}
