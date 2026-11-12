"use client";

import { useCallback, useEffect, useState } from "react";
import { History, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { clearHistory, historyEnabled, listHistory, setHistoryEnabled, type HistoryEntry } from "@/lib/history/store";
import { ASSESSMENT_LABEL } from "@/types/inspection";
import { useSession } from "@/components/session/session-provider";
import { formatBytes, formatDateTime } from "@/utils/format";

export function RecentInspections() {
  const { original } = useSession();
  const [enabled, setEnabled] = useState(false);
  const [entries, setEntries] = useState<HistoryEntry[]>([]);

  const refresh = useCallback(async () => {
    setEntries(await listHistory());
  }, []);

  useEffect(() => {
    // Read the user's preference from localStorage after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEnabled(historyEnabled());
    void refresh();
  }, [refresh, original?.report?.id]);

  return (
    <div className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-sm font-medium"><History className="size-4" aria-hidden /> Recent local inspections</p>
          <p className="text-xs text-muted-foreground">Optional. Saves a short summary of each inspection (name, size, hash, results) in this browser. Images are never saved.</p>
        </div>
        <label className="flex items-center gap-2 text-xs">
          <Switch
            checked={enabled}
            onCheckedChange={(v) => {
              setHistoryEnabled(v);
              setEnabled(v);
              toast(v ? "Local history enabled" : "Local history disabled", { description: v ? "Future inspections will be summarised locally." : "Existing entries are kept until you clear them." });
            }}
            aria-label="Keep local inspection history"
          />
          Keep history
        </label>
      </div>
      {entries.length === 0 ? (
        <p className="rounded-lg bg-muted/50 px-3 py-4 text-center text-xs text-muted-foreground">
          {enabled ? "No inspections recorded yet." : "History is off. Nothing is being recorded."}
        </p>
      ) : (
        <>
          <ul className="divide-y rounded-lg border">
            {entries.slice(0, 8).map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2 text-xs">
                <span className="min-w-0 flex-1 truncate font-medium" title={e.fileName}>{e.fileName}</span>
                <span className="text-muted-foreground">{ASSESSMENT_LABEL[e.assessment]}</span>
                <span className="text-muted-foreground tabular-nums">{formatBytes(e.size)}</span>
                <span className="font-mono text-muted-foreground" title={e.sha256}>{e.sha256.slice(0, 10)}…</span>
                <span className="text-muted-foreground">{formatDateTime(e.createdAt)}</span>
              </li>
            ))}
          </ul>
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              await clearHistory();
              await refresh();
              toast.success("Local history cleared");
            }}
          >
            <Trash2 /> Clear history
          </Button>
        </>
      )}
    </div>
  );
}
