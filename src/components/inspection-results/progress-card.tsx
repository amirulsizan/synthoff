import { Loader2 } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import type { Progress as ProgressInfo } from "@/lib/inspection/engine";

export function ProgressCard({ progress, title = "Inspecting locally" }: { progress?: ProgressInfo; title?: string }) {
  const value = Math.round((progress?.fraction ?? 0.02) * 100);
  return (
    <div className="space-y-3 rounded-xl border bg-card p-5" role="status" aria-live="polite" data-testid="progress">
      <div className="flex items-center gap-2 text-sm font-medium">
        <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
        {title}
        <span className="ml-auto text-xs tabular-nums text-muted-foreground">{value}%</span>
      </div>
      <Progress value={value} />
      <p className="text-xs text-muted-foreground">{progress?.step ?? "Starting…"} · running in Web Workers on this device</p>
    </div>
  );
}
