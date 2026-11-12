"use client";

import { useMemo, useState } from "react";
import type { MetadataField } from "@/types/inspection";

/** Fields grouped by their group label, each group collapsible. */
export function FieldTable({ fields, query = "" }: { fields: MetadataField[]; query?: string }) {
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const map = new Map<string, MetadataField[]>();
    for (const f of fields) {
      if (q && !`${f.group} ${f.key} ${f.value} ${f.namespace ?? ""}`.toLowerCase().includes(q)) continue;
      const list = map.get(f.group) ?? [];
      list.push(f);
      map.set(f.group, list);
    }
    return [...map.entries()];
  }, [fields, query]);

  if (!groups.length) return <p className="text-xs text-muted-foreground">No matching fields.</p>;
  return (
    <div className="space-y-2">
      {groups.map(([group, list]) => (
        <FieldGroup key={group} group={group} fields={list} defaultOpen={groups.length <= 3 || !!query} />
      ))}
    </div>
  );
}

function FieldGroup({ group, fields, defaultOpen }: { group: string; fields: MetadataField[]; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)} className="group rounded-lg border">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-xs font-medium select-none">
        <span>{group}</span>
        <span className="text-muted-foreground">{fields.length}</span>
      </summary>
      <div className="max-h-96 overflow-auto border-t">
        <table className="w-full text-xs">
          <tbody>
            {fields.map((f, i) => (
              <tr key={`${f.key}-${i}`} className="border-b last:border-0 align-top">
                <th scope="row" className="w-2/5 max-w-[240px] px-3 py-1.5 text-left font-mono font-normal break-all text-muted-foreground" title={f.namespace}>
                  {f.key}
                </th>
                <td className="px-3 py-1.5 font-mono break-all whitespace-pre-wrap">{f.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
