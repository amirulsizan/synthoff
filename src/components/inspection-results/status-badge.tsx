import { CircleDashed, CircleHelp, CircleSlash, Minus, TriangleAlert } from "lucide-react";
import { SIGNAL_STATUS_LABEL, type FindingKind, type SignalStatus } from "@/types/inspection";
import { cn } from "@/lib/utils";

const STYLE: Record<SignalStatus, { className: string; Icon: typeof Minus }> = {
  detected: { className: "border-status-detected/35 bg-status-detected/10 text-status-detected", Icon: TriangleAlert },
  "not-detected": { className: "border-border bg-muted/60 text-status-not-detected", Icon: Minus },
  inconclusive: { className: "border-status-inconclusive/35 bg-status-inconclusive/10 text-status-inconclusive", Icon: CircleHelp },
  unsupported: { className: "border-border bg-transparent text-status-unsupported", Icon: CircleSlash },
  unavailable: { className: "border-status-unavailable/35 bg-status-unavailable/10 text-status-unavailable", Icon: CircleDashed },
};

export function StatusBadge({ status, className }: { status: SignalStatus; className?: string }) {
  const { className: c, Icon } = STYLE[status];
  return (
    <span
      data-status={status}
      className={cn("inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap", c, className)}
    >
      <Icon className="size-3" aria-hidden />
      {SIGNAL_STATUS_LABEL[status]}
    </span>
  );
}

const KIND_LABEL: Record<FindingKind, string> = {
  "ai-generated": "AI-generated",
  "ai-assisted": "AI-assisted",
  "possibly-ai": "Uncertain",
  "human-declared": "Non-AI declared",
  privacy: "Privacy",
  info: "Context",
};

const KIND_STYLE: Record<FindingKind, string> = {
  "ai-generated": "text-status-detected bg-status-detected/10",
  "ai-assisted": "text-status-detected bg-status-detected/10",
  "possibly-ai": "text-status-inconclusive bg-status-inconclusive/10",
  "human-declared": "text-status-local bg-status-local/10",
  privacy: "text-status-privacy bg-status-privacy/10",
  info: "text-muted-foreground bg-muted",
};

export function KindChip({ kind }: { kind: FindingKind }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase", KIND_STYLE[kind])}>
      {KIND_LABEL[kind]}
    </span>
  );
}
