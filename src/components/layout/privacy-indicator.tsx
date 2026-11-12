"use client";

import { ShieldAlert, ShieldCheck } from "lucide-react";
import { usePrivacyStatus } from "@/hooks/use-network-log";
import { cn } from "@/lib/utils";

export const LOCAL_PROMISE = "100% local processing. Your images stay on your device.";

/**
 * Persistent privacy indicator. The "100% local" message is only shown while
 * the runtime guard is active and no cross-origin or blocked request has been
 * observed in this tab.
 */
export function PrivacyIndicator({ compact = false, className }: { compact?: boolean; className?: string }) {
  const { ok, installed, blocked, crossOrigin } = usePrivacyStatus();
  if (!installed) {
    return (
      <span className={cn("inline-flex items-center gap-1.5 text-xs text-muted-foreground", className)}>
        <ShieldCheck className="size-3.5" aria-hidden /> Checking privacy guard…
      </span>
    );
  }
  return (
    <span
      role="status"
      title={ok ? "A runtime guard and a strict Content-Security-Policy block every connection to other servers. Images are read with the File API and never leave this tab." : "Something on this page tried to reach another server. Your image was not sent: the guard blocks uploads."}
      data-testid="privacy-indicator"
      data-ok={ok}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
        ok
          ? "border-status-local/30 bg-status-local/10 text-status-local "
          : "border-status-detected/40 bg-status-detected/10 text-status-detected ",
        className,
      )}
    >
      {ok ? <ShieldCheck className="size-3.5" aria-hidden /> : <ShieldAlert className="size-3.5" aria-hidden />}
      <span className={cn(compact && "hidden sm:inline")}>
        {ok
          ? LOCAL_PROMISE
          : `Network alert: ${blocked.length} blocked, ${crossOrigin.length} cross-origin request(s).`}
      </span>
      {compact && <span className="sm:hidden">{ok ? "100% local" : "Network alert"}</span>}
    </span>
  );
}
