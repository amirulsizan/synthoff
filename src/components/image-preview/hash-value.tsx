"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

export function HashValue({ hash, className, highlight }: { hash: string; className?: string; highlight?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className={cn("group inline-flex max-w-full items-start gap-1.5", className)}>
      <code className={cn("break-all font-mono text-[11px] leading-relaxed", highlight && "rounded bg-status-detected/10 px-1")} data-testid="sha256">
        {hash}
      </code>
      <button
        type="button"
        className="mt-0.5 shrink-0 text-muted-foreground hover:text-foreground"
        aria-label="Copy SHA-256"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(hash);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            /* clipboard unavailable */
          }
        }}
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </button>
    </span>
  );
}
