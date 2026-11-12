/**
 * Module F: additional provenance signals, such as generator parameter blocks,
 * text chunks, comments, AI-labelling namespaces and embedded manifests.
 */
import type { Finding, MetadataField, ModuleResult } from "@/types/inspection";
import { allXmpProps, type InspectionContext } from "../context";
import { dedupeFindings, softwareFindings, statusFromFindings } from "../findings";
import { NS } from "../xmp/namespaces";
import { valueToString } from "../xmp/rdf";
import { clip, detectGenerationParameters } from "./patterns";
import { PNG_XMP_KEYWORD } from "@/lib/processing/containers/png";

const SOFTWARE_KEYWORDS = new Set(["software", "source", "creator", "generator", "tool"]);

/** Parse a TC260 AIGC JSON label. */
export function interpretTc260(raw: string): Finding {
  let label: string | undefined;
  let producer: string | undefined;
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    label = obj.Label !== undefined ? String(obj.Label) : undefined;
    producer = obj.ContentProducer !== undefined ? String(obj.ContentProducer) : undefined;
  } catch {
    const m = /"?Label"?\s*[:=]\s*"?(\w+)/i.exec(raw);
    label = m?.[1];
  }
  const declared = label === "1";
  return {
    id: "tc260-aigc",
    kind: declared ? "ai-generated" : "possibly-ai",
    label: declared ? "TC260 AIGC label: AI-generated content" : "TC260 AIGC label present",
    value: clip(raw),
    explanation: declared
      ? "The China TC260 implicit-labelling property marks this file as AI-generated content (Label = 1)."
      : `The TC260 AIGC property is present${label ? ` with Label = ${label}` : ""}. Values other than 1 may indicate possible or suspected AI generation.${producer ? ` Content producer: ${producer}.` : ""}`,
    source: "XMP · TC260:AIGC",
  };
}

export function inspectProvenance(ctx: InspectionContext): ModuleResult {
  const base = { id: "provenance" as const, title: "Additional provenance signals" };
  const findings: Finding[] = [];
  const fields: MetadataField[] = [];

  // PNG text chunks (tEXt / zTXt / iTXt)
  for (const t of ctx.blocks.pngText) {
    if (t.keyword === PNG_XMP_KEYWORD) continue;
    fields.push({
      group: `PNG text chunks`,
      key: `${t.keyword} (${t.chunkType})`,
      value: t.undecoded ? "(compressed text could not be decoded)" : clip(t.text, 2000),
    });
    const params = detectGenerationParameters(t.keyword, t.text);
    if (params) {
      findings.push({
        id: `png-genparams-${params.tool}`,
        kind: "ai-generated",
        label: `AI generation parameters (${params.tool})`,
        value: clip(t.text),
        explanation: `${params.evidence}. Generation front-ends write these blocks when saving images they produced.`,
        source: `PNG ${t.chunkType} · ${t.keyword}`,
      });
    } else if (t.keyword.toLowerCase() === "description" && /job id:\s*[0-9a-f-]{20,}/i.test(t.text)) {
      findings.push({
        id: "png-midjourney-job",
        kind: "ai-generated",
        label: "Midjourney-style job identifier",
        value: clip(t.text),
        explanation: "The description contains a prompt followed by a 'Job ID', the layout Midjourney uses for downloaded images.",
        source: `PNG ${t.chunkType} · Description`,
      });
    }
    if (SOFTWARE_KEYWORDS.has(t.keyword.toLowerCase())) {
      findings.push(...softwareFindings(`png-${t.keyword}`, t.text, `PNG ${t.chunkType} · ${t.keyword}`));
    }
  }

  // JPEG comments
  for (const c of ctx.blocks.comments) {
    fields.push({ group: "Comments", key: c.source, value: clip(c.text, 2000) });
    const params = detectGenerationParameters("comment", c.text);
    if (params) {
      findings.push({
        id: "comment-genparams",
        kind: "ai-generated",
        label: `AI generation parameters in comment (${params.tool})`,
        value: clip(c.text),
        explanation: params.evidence,
        source: c.source,
      });
    }
    findings.push(...softwareFindings("comment-software", c.text, c.source).filter((f) => f.kind !== "info"));
  }

  // TC260 AIGC implicit label (China)
  for (const p of allXmpProps(ctx)) {
    if (p.ns === NS.tc260 && p.local.toUpperCase() === "AIGC") {
      const raw = valueToString(p.value);
      findings.push(interpretTc260(raw));
      fields.push({ group: "AI-labelling metadata", key: "TC260:AIGC", value: raw, namespace: p.ns });
    }
  }

  // Embedded manifest stores (presence only; the C2PA module validates them)
  for (const j of ctx.blocks.jumbf) {
    fields.push({
      group: "Embedded provenance manifests",
      key: j.source,
      value: `${j.size} bytes${j.hasC2paLabel ? " · C2PA label present" : ""}`,
    });
    findings.push({
      id: `jumbf-${j.source}`,
      kind: "info",
      label: j.hasC2paLabel ? "Embedded C2PA manifest store" : "Embedded JUMBF box",
      value: `${j.size} bytes`,
      explanation:
        "A provenance manifest is embedded in the file. Its contents and signature are evaluated by the Content Credentials (C2PA) module.",
      source: j.source,
    });
  }

  const deduped = dedupeFindings(findings);
  const status = statusFromFindings(deduped);
  const anySource = fields.length > 0;
  return {
    ...base,
    status,
    state: anySource ? `${fields.length} additional records examined` : "No additional provenance records",
    summary:
      status === "detected"
        ? "Generator-specific metadata was found outside the standard EXIF/IPTC/XMP fields."
        : status === "inconclusive"
          ? "Provenance records with uncertain meaning were found."
          : "No generator parameter blocks, AI-labelling namespaces or AI-related comments were found.",
    findings: deduped,
    fields,
    limitations: [
      "Pattern matching only recognises known tools and formats. New or private tools may leave no recognisable trace.",
      "These records are unsigned and are often stripped by editors and social platforms.",
    ],
  };
}
