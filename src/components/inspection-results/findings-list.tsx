import { Lock } from "lucide-react";
import type { Finding } from "@/types/inspection";
import { KindChip } from "./status-badge";

export function FindingsList({ findings }: { findings: Finding[] }) {
  if (!findings.length) return null;
  const order = ["ai-generated", "ai-assisted", "possibly-ai", "human-declared", "privacy", "info"];
  const sorted = [...findings].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  return (
    <ul className="divide-y rounded-lg border">
      {sorted.map((f) => (
        <li key={`${f.id}-${f.value ?? ""}`} className="space-y-1 p-3" data-finding-kind={f.kind}>
          <div className="flex flex-wrap items-center gap-2">
            <KindChip kind={f.kind} />
            <span className="text-sm font-medium">{f.label}</span>
            {f.signed && (
              <span className="inline-flex items-center gap-1 text-[11px] text-status-local" title="From a cryptographically signed record that passed validation">
                <Lock className="size-3" aria-hidden /> signed
              </span>
            )}
          </div>
          {f.value && <p className="break-words font-mono text-xs text-foreground/80">{f.value}</p>}
          <p className="text-xs leading-relaxed text-muted-foreground">{f.explanation}</p>
          <p className="text-[11px] text-muted-foreground/80">Source: {f.source}</p>
        </li>
      ))}
    </ul>
  );
}
