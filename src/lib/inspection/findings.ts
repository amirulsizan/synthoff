import type { Finding, ModuleResult, SignalStatus } from "@/types/inspection";
import { matchGenerators, clip } from "./provenance/patterns";

/** Derive a module's AI-signal status from its findings. */
export function statusFromFindings(findings: Finding[], fallback: SignalStatus = "not-detected"): SignalStatus {
  if (findings.some((f) => f.kind === "ai-generated" || f.kind === "ai-assisted")) return "detected";
  if (findings.some((f) => f.kind === "possibly-ai")) return "inconclusive";
  return fallback;
}

/** Turn a software/tool string into findings using the shared pattern list. */
export function softwareFindings(idBase: string, text: string | undefined, source: string): Finding[] {
  if (!text) return [];
  const out: Finding[] = [];
  for (const m of matchGenerators(text)) {
    if (m.pattern.category === "ai-generator") {
      out.push({
        id: `${idBase}:${m.pattern.id}`,
        kind: "ai-generated",
        label: `AI image generator named in metadata: ${m.pattern.name}`,
        value: clip(text),
        explanation:
          "The software field names a tool whose main purpose is generating images with AI. Metadata can be edited, so treat this as a strong hint rather than proof.",
        source,
      });
    } else {
      out.push({
        id: `${idBase}:${m.pattern.id}`,
        kind: "info",
        label: `Editing software: ${m.pattern.name}`,
        value: clip(text),
        explanation:
          m.pattern.note ??
          "General-purpose creative software. Its presence does not indicate AI generation.",
        source,
      });
    }
  }
  return out;
}

export function dedupeFindings(findings: Finding[]): Finding[] {
  const seen = new Set<string>();
  return findings.filter((f) => {
    const key = `${f.id}|${f.value ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function errorResult(base: Pick<ModuleResult, "id" | "title">, error: unknown): ModuleResult {
  return {
    ...base,
    status: "inconclusive",
    state: "Inspection failed",
    summary: "This module could not complete. Other modules are unaffected.",
    findings: [],
    fields: [],
    limitations: [],
    error: error instanceof Error ? error.message : String(error),
  };
}
