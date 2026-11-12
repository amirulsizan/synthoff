"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import type { InspectionReport } from "@/types/inspection";
import { formatBytes } from "@/utils/format";
import { FieldTable } from "./field-table";

export function MetadataExplorer({ report }: { report: InspectionReport }) {
  const [query, setQuery] = useState("");
  const total = report.modules.reduce((n, m) => n + m.fields.length, 0);
  return (
    <section className="space-y-5" data-testid="metadata-explorer">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Filter ${total} fields by name, value or namespace…`}
            className="h-8 w-full rounded-md border bg-background pr-3 pl-8 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            aria-label="Filter metadata fields"
          />
        </div>
      </div>
      {report.modules.filter((m) => m.fields.length).map((m) => (
        <div key={m.id} className="space-y-2">
          <h3 className="text-sm font-semibold">{m.title} <span className="font-normal text-muted-foreground">· {m.fields.length} fields</span></h3>
          <FieldTable key={query ? "q" : "all"} fields={m.fields} query={query} />
        </div>
      ))}
      {total === 0 && <p className="text-sm text-muted-foreground">This file carries no readable metadata fields.</p>}

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">File structure</h3>
        <p className="text-xs text-muted-foreground">
          Containers found in the file, in order.{report.container.bestEffort ? " This format was scanned on a best-effort basis." : ""}
        </p>
        <div className="max-h-80 overflow-auto rounded-lg border">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-muted text-left text-muted-foreground">
              <tr><th className="px-3 py-1.5 font-medium">Block</th><th className="px-3 py-1.5 font-medium">Type</th><th className="px-3 py-1.5 text-right font-medium">Offset</th><th className="px-3 py-1.5 text-right font-medium">Size</th></tr>
            </thead>
            <tbody>
              {report.container.structure.map((s, i) => (
                <tr key={i} className="border-t font-mono">
                  <td className="px-3 py-1">{s.name}</td>
                  <td className="px-3 py-1 text-muted-foreground">{s.kind}</td>
                  <td className="px-3 py-1 text-right tabular-nums">{s.offset.toLocaleString()}</td>
                  <td className="px-3 py-1 text-right tabular-nums">{formatBytes(s.size)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {report.container.warnings.map((w) => <p key={w} className="text-xs text-muted-foreground">⚠ {w}</p>)}
        {report.container.parseError && <p className="text-xs text-destructive">Parse error: {report.container.parseError}</p>}
      </div>
    </section>
  );
}
