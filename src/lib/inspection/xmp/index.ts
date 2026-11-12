/** Module D: XMP metadata inspection (namespace-aware). */
import type { Finding, MetadataField, ModuleResult } from "@/types/inspection";
import type { InspectionContext } from "../context";
import { dedupeFindings, softwareFindings, statusFromFindings } from "../findings";
import { NAMESPACE_INFO, NS } from "./namespaces";
import { firstString, readHistory, valueToString, type ParsedXmp, type XmpProperty } from "./rdf";

function nsLabel(uri: string): string {
  return NAMESPACE_INFO[uri]?.label ?? uri;
}

function propFields(props: XmpProperty[], groupSuffix = ""): MetadataField[] {
  const fields: MetadataField[] = [];
  for (const p of props) {
    if (p.ns === NS.xmpMM && p.local === "History") continue; // shown as its own group
    const value = valueToString(p.value);
    fields.push({
      group: `${nsLabel(p.ns)}${groupSuffix}`,
      key: `${p.prefix}:${p.local}`,
      value: value.length > 2000 ? `${value.slice(0, 2000)}… (${value.length} characters)` : value,
      namespace: p.ns,
    });
  }
  return fields;
}

export function inspectXmp(ctx: InspectionContext): ModuleResult {
  const base = { id: "xmp" as const, title: "XMP metadata" };
  const limitations = [
    "XMP is unsigned, editable XML. Values can be added, changed or removed with common tools.",
    "Software names in XMP show which applications touched a file, not whether AI features were used.",
  ];
  if (!ctx.blocks.xmp) {
    return {
      ...base,
      status: "not-detected",
      state: "No XMP packet",
      summary: "The file contains no XMP packet. Its absence says nothing about how the image was made.",
      findings: [],
      fields: [],
      limitations,
    };
  }
  if (!ctx.xmp) {
    return {
      ...base,
      status: "inconclusive",
      state: "Malformed XMP",
      summary: "An XMP packet was found but is not well-formed XML, so it could not be interpreted.",
      findings: [],
      fields: [{ group: "Raw XMP", key: "packet", value: ctx.blocks.xmp.xml.slice(0, 4000) }],
      limitations,
      error: ctx.xmpError,
    };
  }

  const xmp: ParsedXmp = ctx.xmp;
  const fields = propFields(xmp.properties);
  if (ctx.xmpExtended) fields.push(...propFields(ctx.xmpExtended.properties, " (Extended XMP)"));

  const history = readHistory(xmp);
  history.forEach((h, i) => {
    fields.push({
      group: "Editing history (xmpMM:History)",
      key: `${i + 1}. ${h.action ?? "event"}`,
      value: [h.softwareAgent, h.when, h.changed && `changed ${h.changed}`, h.parameters].filter(Boolean).join(" · "),
    });
  });

  const findings: Finding[] = [];
  const creatorTool = firstString(xmp, NS.xmp, "CreatorTool");
  findings.push(...softwareFindings("xmp-creatortool", creatorTool, "XMP · xmp:CreatorTool"));
  for (const h of history) {
    findings.push(...softwareFindings("xmp-history", h.softwareAgent, "XMP · xmpMM:History softwareAgent"));
  }

  const aiNamespaces = Object.keys(xmp.namespaces).filter((uri) => uri === NS.tc260);
  for (const uri of aiNamespaces) {
    findings.push({
      id: "xmp-ns-tc260",
      kind: "info",
      label: "AI-labelling namespace declared",
      value: uri,
      explanation: "The packet declares the TC260 AIGC namespace. See Additional provenance signals for its values.",
      source: "XMP namespaces",
    });
  }

  const provenanceRef = firstString(xmp, NS.dcterms, "provenance");
  if (provenanceRef) {
    findings.push({
      id: "xmp-c2pa-ref",
      kind: "info",
      label: "Content Credentials reference",
      value: provenanceRef,
      explanation:
        "dcterms:provenance points to a C2PA manifest. PixelProof never fetches remote manifests, to keep everything on your device.",
      source: "XMP · dcterms:provenance",
    });
  }

  const created = firstString(xmp, NS.xmp, "CreateDate");
  const modified = firstString(xmp, NS.xmp, "ModifyDate");
  const metaDate = firstString(xmp, NS.xmp, "MetadataDate");
  const deduped = dedupeFindings(findings);
  const status = statusFromFindings(deduped);
  return {
    ...base,
    status,
    state: `${xmp.properties.length} properties · ${Object.keys(xmp.namespaces).length} namespaces`,
    summary:
      status === "detected"
        ? "XMP names an AI image generator in its creator or history fields."
        : "XMP contains no AI-generation identifiers. IPTC declarations stored in XMP are evaluated by the IPTC module.",
    findings: deduped,
    fields,
    limitations,
    details: {
      source: ctx.blocks.xmp.source,
      toolkit: xmp.toolkit,
      creatorTool,
      createDate: created,
      modifyDate: modified,
      metadataDate: metaDate,
      historyCount: history.length,
      namespaces: Object.entries(xmp.namespaces).map(([uri, prefix]) => ({ uri, prefix, label: NAMESPACE_INFO[uri]?.label })),
      hasExtended: !!ctx.xmpExtended,
    },
  };
}
