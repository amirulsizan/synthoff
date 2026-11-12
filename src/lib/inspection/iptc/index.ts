/** Module B: IPTC metadata inspection (IPTC-IIM and IPTC Core/Extension in XMP). */
import type { Finding, MetadataField, ModuleResult } from "@/types/inspection";
import { allXmpProps, type InspectionContext } from "../context";
import { dedupeFindings, softwareFindings, statusFromFindings } from "../findings";
import { clip } from "../provenance/patterns";
import { NS } from "../xmp/namespaces";
import { valueStrings, valueToString } from "../xmp/rdf";
import { lookupDigitalSourceType } from "./digital-source-type";

const AI_PROPS: Record<string, string> = {
  AISystemUsed: "AI system used",
  AISystemVersionUsed: "AI system version",
  AIPromptInformation: "AI prompt information",
  AIPromptWriterName: "AI prompt writer",
};

/** Digital source type values found anywhere in XMP, with their source labels. */
export function collectDigitalSourceTypes(ctx: InspectionContext): { value: string; source: string }[] {
  const out: { value: string; source: string }[] = [];
  for (const p of allXmpProps(ctx)) {
    if (p.ns === NS.Iptc4xmpExt && p.local === "DigitalSourceType") {
      for (const v of valueStrings(p.value)) out.push({ value: v, source: "XMP · Iptc4xmpExt:DigitalSourceType" });
    }
    // Some writers (incorrectly) use other namespaces with the same local name.
    if (p.ns !== NS.Iptc4xmpExt && p.local === "DigitalSourceType") {
      for (const v of valueStrings(p.value)) out.push({ value: v, source: `XMP · ${p.prefix}:DigitalSourceType` });
    }
  }
  return out;
}

export function digitalSourceFinding(value: string, source: string, signed = false): Finding {
  const info = lookupDigitalSourceType(value);
  if (!info) {
    return {
      id: `dst:${value}`,
      kind: "possibly-ai",
      label: "Unrecognised digital source type",
      value,
      explanation: "The value is not in the IPTC or C2PA vocabularies PixelProof knows, so its meaning cannot be determined.",
      source,
      signed,
    };
  }
  return {
    id: `dst:${info.code}`,
    kind: info.kind,
    label: `Digital source type: ${info.label}`,
    value,
    explanation: info.meaning,
    source,
    signed,
  };
}

export function inspectIptc(ctx: InspectionContext): ModuleResult {
  const base = { id: "iptc" as const, title: "IPTC metadata" };
  const limitations = [
    "IPTC fields, including Digital Source Type, are unsigned declarations. They can be written by software automatically, by a person, or removed entirely.",
    "Not every platform reads every IPTC field. A declaration being present does not mean a platform used it.",
  ];

  const fields: MetadataField[] = [];
  const findings: Finding[] = [];

  for (const r of ctx.iptcIim) {
    fields.push({ group: "IPTC-IIM (Photoshop APP13)", key: r.name, value: r.value });
  }
  const iptcXmpProps = allXmpProps(ctx).filter(
    (p) => p.ns === NS.Iptc4xmpCore || p.ns === NS.Iptc4xmpExt,
  );
  for (const p of iptcXmpProps) {
    fields.push({
      group: p.ns === NS.Iptc4xmpCore ? "IPTC Core (XMP)" : "IPTC Extension (XMP)",
      key: `${p.prefix}:${p.local}`,
      value: valueToString(p.value),
      namespace: p.ns,
    });
  }

  for (const d of collectDigitalSourceTypes(ctx)) findings.push(digitalSourceFinding(d.value, d.source));

  for (const p of iptcXmpProps) {
    if (p.ns !== NS.Iptc4xmpExt || !(p.local in AI_PROPS)) continue;
    findings.push({
      id: `iptc-ai-${p.local}`,
      kind: p.local === "AISystemUsed" ? "ai-generated" : "info",
      label: `IPTC AI field: ${AI_PROPS[p.local]}`,
      value: clip(valueToString(p.value)),
      explanation:
        p.local === "AISystemUsed"
          ? "The IPTC 'AI System Used' property names the AI system used to create this content."
          : "An IPTC property describing how AI was used to create this content.",
      source: `XMP · Iptc4xmpExt:${p.local}`,
    });
  }

  // Credit lines and originating programs sometimes carry generator statements.
  const credit = ctx.iptcIim.find((r) => r.key === "2:110")?.value;
  const program = ctx.iptcIim.find((r) => r.key === "2:65")?.value;
  const xmpCredit = allXmpProps(ctx).find((p) => p.ns === NS.photoshop && p.local === "Credit");
  findings.push(...softwareFindings("iptc-credit", credit, "IPTC-IIM · Credit"));
  findings.push(...softwareFindings("iptc-program", program, "IPTC-IIM · OriginatingProgram"));
  findings.push(...softwareFindings("iptc-xmpcredit", xmpCredit ? valueToString(xmpCredit.value) : undefined, "XMP · photoshop:Credit"));

  const hasAny = ctx.iptcIim.length > 0 || iptcXmpProps.length > 0;
  const deduped = dedupeFindings(findings);
  const status = statusFromFindings(deduped);
  const dsts = deduped.filter((f) => f.id.startsWith("dst:"));
  const kinds = new Set(dsts.map((f) => f.kind));
  const conflicting = (kinds.has("ai-generated") || kinds.has("ai-assisted")) && kinds.has("human-declared");

  return {
    ...base,
    status: conflicting ? "inconclusive" : status,
    state: !hasAny
      ? "No IPTC metadata"
      : dsts.length
        ? `Digital Source Type: ${dsts.map((d) => d.value?.split("/").pop()).join(", ")}`
        : `${fields.length} IPTC fields · no Digital Source Type`,
    summary: conflicting
      ? "IPTC contains conflicting Digital Source Type declarations (both AI and non-AI)."
      : status === "detected"
        ? "IPTC metadata declares AI involvement in creating this image."
        : status === "inconclusive"
          ? "IPTC contains a source declaration that may or may not involve generative AI."
          : hasAny
            ? "IPTC metadata is present but contains no AI-related source declaration."
            : "No IPTC metadata found. An absent declaration is not evidence either way.",
    findings: deduped,
    fields,
    limitations,
    details: { conflicting, digitalSourceTypes: dsts.map((d) => d.value) },
  };
}
