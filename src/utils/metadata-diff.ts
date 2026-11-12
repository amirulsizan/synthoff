import type { InspectionReport, ModuleId } from "@/types/inspection";

export type DiffKind = "removed" | "added" | "changed" | "unchanged";

export interface FieldDiff {
  module: ModuleId;
  moduleTitle: string;
  group: string;
  key: string;
  before?: string;
  after?: string;
  kind: DiffKind;
}

export function diffReports(a: InspectionReport, b: InspectionReport): FieldDiff[] {
  const out: FieldDiff[] = [];
  const index = (r: InspectionReport) => {
    const map = new Map<string, { module: ModuleId; moduleTitle: string; group: string; key: string; value: string }>();
    for (const m of r.modules) {
      for (const f of m.fields) {
        // Group names can differ slightly between files; key on module + group + key.
        const id = `${m.id}\u0000${f.group}\u0000${f.key}`;
        let unique = id;
        let n = 1;
        while (map.has(unique)) unique = `${id}\u0000${(n += 1)}`;
        map.set(unique, { module: m.id, moduleTitle: m.title, group: f.group, key: f.key, value: f.value });
      }
    }
    return map;
  };
  const ia = index(a);
  const ib = index(b);
  for (const [id, fa] of ia) {
    const fb = ib.get(id);
    if (!fb) out.push({ ...fa, before: fa.value, kind: "removed" });
    else out.push({ ...fa, before: fa.value, after: fb.value, kind: fa.value === fb.value ? "unchanged" : "changed" });
  }
  for (const [id, fb] of ib) if (!ia.has(id)) out.push({ ...fb, after: fb.value, kind: "added" });
  return out;
}

export interface SignalChange {
  module: ModuleId;
  title: string;
  before: string;
  after: string;
}

/**
 * AI-related metadata declarations present in the original but absent from
 * the export. SynthID results are excluded: they describe a pixel watermark
 * recorded by the user, which removing metadata does not affect.
 */
export function lostAiSignals(a: InspectionReport, b: InspectionReport): string[] {
  const ai = (r: InspectionReport) =>
    new Map(
      r.modules.filter((m) => m.id !== "synthid").flatMap((m) =>
        m.findings
          .filter((f) => f.kind === "ai-generated" || f.kind === "ai-assisted" || f.kind === "possibly-ai")
          .map((f) => [`${f.id}|${f.value ?? ""}`, `${f.label}${f.value ? ` (${f.value})` : ""}`] as const),
      ),
    );
  const before = ai(a);
  const after = ai(b);
  return [...before.entries()].filter(([k]) => !after.has(k)).map(([, v]) => v);
}

export function statusChanges(a: InspectionReport, b: InspectionReport): SignalChange[] {
  return a.modules
    .map((m) => {
      const other = b.modules.find((x) => x.id === m.id);
      return other && (other.status !== m.status || other.state !== m.state)
        ? { module: m.id, title: m.title, before: m.state, after: other.state }
        : null;
    })
    .filter((x): x is SignalChange => !!x);
}
