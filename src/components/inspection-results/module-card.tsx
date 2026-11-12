"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, Info } from "lucide-react";
import type { ModuleResult } from "@/types/inspection";
import { MODULE_CATALOG } from "@/lib/inspection/registry";
import { cn } from "@/lib/utils";
import { StatusBadge } from "./status-badge";
import { FindingsList } from "./findings-list";
import { FieldTable } from "@/components/metadata-viewer/field-table";

export function ModuleCard({ result, defaultOpen, extra }: { result: ModuleResult; defaultOpen?: boolean; extra?: ReactNode }) {
  const [open, setOpen] = useState(!!defaultOpen);
  const meta = MODULE_CATALOG.find((m) => m.id === result.id);
  const meaningful = result.findings.filter((f) => f.kind !== "info").length;
  return (
    <section className="rounded-xl border bg-card" data-testid={`module-${result.id}`} data-status={result.status}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-start gap-3 p-4 text-left"
      >
        <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md border bg-muted font-mono text-[11px] font-semibold text-muted-foreground">
          {meta?.letter}
        </span>
        <span className="min-w-0 flex-1 space-y-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">{result.title}</span>
            <StatusBadge status={result.status} />
          </span>
          <span className="block text-xs text-muted-foreground">{result.state}</span>
          <span className="block text-sm text-foreground/85">{result.summary}</span>
        </span>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          {meaningful > 0 && <span className="hidden rounded-full bg-muted px-2 py-0.5 sm:inline">{meaningful} signal{meaningful === 1 ? "" : "s"}</span>}
          <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
        </span>
      </button>
      {open && (
        <div className="space-y-4 border-t p-4">
          {result.error && (
            <p className="rounded-md bg-destructive/5 px-3 py-2 font-mono text-xs text-destructive">Error: {result.error}</p>
          )}
          {extra}
          <FindingsList findings={result.findings} />
          {result.fields.length > 0 && <FieldTable fields={result.fields} />}
          {result.limitations.length > 0 && (
            <div className="space-y-1.5 rounded-lg bg-muted/50 p-3">
              <p className="flex items-center gap-1.5 text-xs font-medium"><Info className="size-3.5" aria-hidden /> Limitations</p>
              <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                {result.limitations.map((l) => <li key={l}>{l}</li>)}
              </ul>
            </div>
          )}
          {meta && <p className="text-[11px] text-muted-foreground">Runtime: {meta.runtime}{result.durationMs !== undefined ? ` · ${result.durationMs} ms` : ""}</p>}
        </div>
      )}
    </section>
  );
}
