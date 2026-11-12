/**
 * Module A: interprets a C2PA manifest store (as returned by the
 * c2pa-web SDK) into PixelProof findings. Pure function; unit-testable.
 */
import type { C2paState, Finding, MetadataField, ModuleResult } from "@/types/inspection";
import { dedupeFindings, softwareFindings, statusFromFindings } from "../findings";
import { digitalSourceFinding } from "../iptc";
import { lookupDigitalSourceType } from "../iptc/digital-source-type";
import type { NativeC2paScan } from "./native";

/* Minimal structural types so we do not depend on a specific SDK version. */
export interface C2paValidationStatus {
  code: string;
  url?: string | null;
  explanation?: string | null;
}
export interface C2paAssertion {
  label: string;
  data?: unknown;
}
export interface C2paIngredient {
  title?: string | null;
  format?: string | null;
  relationship?: string | null;
  active_manifest?: string | null;
  validation_status?: C2paValidationStatus[] | null;
}
export interface C2paManifest {
  claim_generator?: string | null;
  claim_generator_info?: { name: string; version?: string | null }[] | null;
  title?: string | null;
  format?: string | null;
  label?: string | null;
  assertions?: C2paAssertion[];
  ingredients?: C2paIngredient[];
  signature_info?: {
    alg?: string | null;
    issuer?: string | null;
    common_name?: string | null;
    time?: string | null;
    cert_serial_number?: string | null;
  } | null;
}
export interface C2paStore {
  active_manifest?: string | null;
  manifests?: Record<string, C2paManifest>;
  validation_status?: C2paValidationStatus[] | null;
  validation_state?: "Invalid" | "Valid" | "Trusted" | null;
  validation_results?: {
    activeManifest?: { success?: C2paValidationStatus[]; informational?: C2paValidationStatus[]; failure?: C2paValidationStatus[] } | null;
  } | null;
}

export interface C2paInput {
  store: C2paStore | null;
  native: NativeC2paScan;
  sdkError?: string;
  unsupportedFormat?: boolean;
  /** True when the container was only byte-scanned (native absence is unreliable). */
  bestEffortContainer?: boolean;
}

const CODE_EXPLANATIONS: [RegExp, string][] = [
  [/dataHash\.mismatch|bmffHash\.mismatch|boxesHash\.mismatch/i, "The image bytes no longer match what was signed. The file was changed after the credential was created (for example re-exported, recompressed or metadata-edited)."],
  [/hashedURI\.mismatch/i, "An assertion was altered after signing."],
  [/claimSignature\.mismatch/i, "The claim signature does not verify."],
  [/signingCredential\.untrusted/i, "The signing certificate is not on a trust list available to PixelProof offline. This does not mean the signature is forged."],
  [/signingCredential\.expired/i, "The signing certificate had expired when the claim was signed."],
  [/signingCredential\.revoked/i, "The signing certificate has been revoked."],
  [/timeStamp/i, "A problem was found with the trusted timestamp."],
  [/manifest\.inaccessible|remote/i, "The manifest is stored remotely. PixelProof does not fetch remote resources, so it cannot be read."],
  [/ingredient/i, "A problem was found in an ingredient's manifest."],
];

export function explainValidationCode(code: string): string {
  for (const [re, text] of CODE_EXPLANATIONS) if (re.test(code)) return text;
  return "See the C2PA specification for this validation code.";
}

interface ActionRecord {
  action: string;
  softwareAgent?: string;
  digitalSourceType?: string;
  when?: string;
  description?: string;
  manifestLabel: string;
  isActive: boolean;
}

function agentName(a: unknown): string | undefined {
  if (!a) return undefined;
  if (typeof a === "string") return a;
  if (typeof a === "object" && a !== null && "name" in a) {
    const o = a as { name?: unknown; version?: unknown };
    return [o.name, o.version].filter(Boolean).join(" ");
  }
  return undefined;
}

export function readActions(manifest: C2paManifest, label: string, isActive: boolean): ActionRecord[] {
  const out: ActionRecord[] = [];
  for (const a of manifest.assertions ?? []) {
    if (!a.label.startsWith("c2pa.actions")) continue;
    const data = a.data as { actions?: Record<string, unknown>[] } | undefined;
    for (const act of data?.actions ?? []) {
      const params = (act.parameters ?? {}) as Record<string, unknown>;
      out.push({
        action: String(act.action ?? "unknown"),
        softwareAgent: agentName(act.softwareAgent) ?? agentName(params["com.adobe.tool"]),
        digitalSourceType: (act.digitalSourceType as string | undefined) ?? (params.digitalSourceType as string | undefined),
        when: act.when as string | undefined,
        description: (act.description as string | undefined) ?? (params.description as string | undefined),
        manifestLabel: label,
        isActive,
      });
    }
  }
  return out;
}

function generatorName(m: C2paManifest): string | undefined {
  const info = m.claim_generator_info?.map((g) => [g.name, g.version].filter(Boolean).join(" ")).join(", ");
  return info || m.claim_generator || undefined;
}

export function interpretC2pa(input: C2paInput): ModuleResult {
  const base = { id: "c2pa" as const, title: "Content Credentials (C2PA)" };
  const limitations = [
    "The absence of a C2PA manifest is not evidence of human creation: most software does not write one, and most platforms strip them.",
    "Signer trust is not evaluated offline. PixelProof checks the manifest's integrity and signature, but not whether the signer is on an official trust list.",
    "Remote manifests are never fetched, to keep your image and its identifiers on your device.",
  ];
  const { store, native } = input;

  if (input.unsupportedFormat) {
    return withState(base, "unsupported", "unsupported-format", "Unsupported format",
      "The C2PA SDK cannot read manifests from this file format.", [], [], limitations);
  }

  if (input.sdkError) {
    const findings: Finding[] = native.digitalSourceTypeStrings.map((code) => ({
      ...digitalSourceFinding(code, "C2PA manifest (unverified byte scan)"),
      signed: false,
      explanation: `${lookupDigitalSourceType(code)?.meaning ?? ""} Found by scanning the manifest bytes; the manifest could not be validated.`,
    }));
    if (native.present) {
      return withState(base, "inconclusive", "present-unread", "Manifest present, not validated",
        "A C2PA manifest store is embedded, but the validation SDK could not run, so its signature and contents were not verified.",
        findings, nativeFields(native), limitations, input.sdkError);
    }
    if (input.bestEffortContainer) {
      return withState(base, "unavailable", "unavailable", "Manifest unavailable",
        "The C2PA SDK could not run and this container could only be byte-scanned, so manifest presence cannot be confirmed.",
        [], [], limitations, input.sdkError);
    }
    return withState(base, "not-detected", "none", "No manifest detected (structural scan)",
      "The C2PA SDK could not run, but a structural scan found no embedded manifest store.", [], [], limitations, input.sdkError);
  }

  if (!store || !store.manifests || !Object.keys(store.manifests).length) {
    if (native.present) {
      return withState(base, "inconclusive", "present-unread", "Manifest present but unreadable",
        "A manifest store appears to be embedded, but the SDK could not read it. It may be damaged or use an unsupported version.",
        [], nativeFields(native), limitations);
    }
    return withState(base, "not-detected", "none", "No manifest detected",
      "No Content Credentials were found. This is normal for most images and is not evidence of how the image was made.",
      [], [], limitations);
  }

  const activeLabel = store.active_manifest ?? Object.keys(store.manifests)[0];
  const active = store.manifests[activeLabel];
  const failures = [
    ...(store.validation_results?.activeManifest?.failure ?? []),
    ...(store.validation_status ?? []),
  ].filter((v, i, arr) => arr.findIndex((x) => x.code === v.code && x.url === v.url) === i);
  const hardFailures = failures.filter((f) => !/signingCredential\.untrusted/i.test(f.code));
  const vState = store.validation_state ?? (hardFailures.length ? "Invalid" : "Valid");
  const c2paState: C2paState = vState === "Trusted" ? "trusted" : vState === "Valid" && !hardFailures.length ? "valid" : "invalid";
  const signed = c2paState !== "invalid";

  const fields: MetadataField[] = [];
  const findings: Finding[] = [];
  const g = "Active manifest";
  fields.push({ group: g, key: "Label", value: activeLabel });
  if (active) {
    const gen = generatorName(active);
    if (gen) fields.push({ group: g, key: "Claim generator", value: gen });
    if (active.title) fields.push({ group: g, key: "Title", value: active.title });
    if (active.format) fields.push({ group: g, key: "Format", value: active.format });
    const si = active.signature_info;
    if (si?.issuer) fields.push({ group: "Signature", key: "Issuer", value: si.issuer });
    if (si?.common_name) fields.push({ group: "Signature", key: "Common name", value: si.common_name });
    if (si?.time) fields.push({ group: "Signature", key: "Signed at", value: si.time });
    if (si?.alg) fields.push({ group: "Signature", key: "Algorithm", value: si.alg });
    for (const a of active.assertions ?? []) fields.push({ group: "Assertions", key: a.label, value: summarizeAssertion(a) });
    (active.ingredients ?? []).forEach((ing, i) =>
      fields.push({
        group: "Ingredients",
        key: `${i + 1}. ${ing.title ?? "Untitled"}`,
        value: [ing.format, ing.relationship, ing.active_manifest ? "has its own manifest" : "no manifest"].filter(Boolean).join(" · "),
      }),
    );
  }
  fields.push({ group: "Validation", key: "State", value: `${vState}${vState === "Valid" ? " (signer trust not evaluated offline)" : ""}` });
  for (const f of failures) {
    fields.push({ group: "Validation", key: f.code, value: f.explanation ?? explainValidationCode(f.code) });
  }

  // AI declarations in actions of every manifest (active + ingredients)
  const dstFindings: Finding[] = [];
  for (const [label, m] of Object.entries(store.manifests)) {
    const isActive = label === activeLabel;
    for (const act of readActions(m, label, isActive)) {
      fields.push({
        group: isActive ? "Actions (active manifest)" : "Actions (ingredient manifests)",
        key: act.action,
        value: [act.softwareAgent, act.digitalSourceType?.split("/").pop(), act.when, act.description].filter(Boolean).join(" · ") || "No details",
      });
      if (act.digitalSourceType) {
        const f = digitalSourceFinding(
          act.digitalSourceType,
          `C2PA · ${act.action}${isActive ? "" : " (ingredient manifest)"}`,
          signed,
        );
        f.id = `c2pa-${f.id}-${isActive ? "active" : "ingredient"}`;
        if (!signed) f.explanation += " Note: this manifest failed validation, so the declaration cannot be relied on.";
        if (!isActive) f.explanation += " This declaration belongs to an ingredient, meaning an earlier asset that was used to make this image.";
        dstFindings.push(f);
      }
    }
    for (const a of m.assertions ?? []) {
      if (/training-mining|ai[_-]?training|ai[_-]?inference/i.test(a.label)) {
        findings.push({
          id: `c2pa-training-${a.label}`,
          kind: "info",
          label: "AI training / data-mining preference",
          value: a.label,
          explanation: "This assertion states whether the content may be used to train AI. It describes usage permissions, not how the image was made.",
          source: "C2PA assertion",
          signed,
        });
      } else if (/generative|synthetic|ai[-_.]?(gen|disclosure)/i.test(a.label)) {
        findings.push({
          id: `c2pa-label-${a.label}`,
          kind: "possibly-ai",
          label: "AI-related assertion",
          value: a.label,
          explanation: "An assertion with an AI-related label is present. Its exact meaning depends on the vendor.",
          source: "C2PA assertion",
          signed,
        });
      }
    }
  }
  findings.push(...dstFindings);

  // Generator names: informative when a digital source type already explains AI use.
  const genFindings = [
    ...softwareFindings("c2pa-generator", active ? generatorName(active) : undefined, "C2PA · claim generator"),
    ...readActions(active ?? {}, activeLabel, true).flatMap((a) => softwareFindings("c2pa-agent", a.softwareAgent, `C2PA · ${a.action} softwareAgent`)),
  ].map((f) => ({ ...f, signed }));
  const hasDst = dstFindings.some((f) => f.kind === "ai-generated" || f.kind === "ai-assisted");
  findings.push(...genFindings.map((f) => (hasDst && f.kind === "ai-generated" ? { ...f, kind: "info" as const, label: f.label.replace("AI image generator named in metadata", "AI tool named in Content Credentials") } : f)));

  const deduped = dedupeFindings(findings);
  let status = statusFromFindings(deduped);
  if (status === "detected" && !signed) status = "inconclusive";
  if (c2paState === "invalid" && status === "not-detected") status = "inconclusive";

  const stateLabel = c2paState === "trusted" ? "Valid, trusted manifest" : c2paState === "valid" ? "Valid manifest" : "Invalid manifest";
  return withState(
    base,
    status,
    c2paState,
    stateLabel,
    c2paState === "invalid"
      ? "Content Credentials are present but failed validation. Their contents are shown but should not be relied on."
      : status === "detected"
        ? "Signed Content Credentials declare that generative AI was involved in creating this image."
        : "Signed Content Credentials are present and do not declare generative-AI involvement.",
    deduped,
    fields,
    limitations,
    undefined,
    { activeManifest: activeLabel, claimGenerator: active ? generatorName(active) : undefined, validationState: vState, failures: failures.map((f) => f.code), manifestCount: Object.keys(store.manifests).length },
  );
}

function summarizeAssertion(a: C2paAssertion): string {
  if (a.label.startsWith("c2pa.actions")) {
    const n = (a.data as { actions?: unknown[] } | undefined)?.actions?.length ?? 0;
    return `${n} action${n === 1 ? "" : "s"}`;
  }
  if (a.label.startsWith("c2pa.hash")) return "Hard binding to file bytes";
  if (a.label.startsWith("c2pa.thumbnail")) return "Embedded thumbnail";
  try {
    const s = JSON.stringify(a.data);
    return s && s.length > 240 ? `${s.slice(0, 240)}…` : (s ?? "No data");
  } catch {
    return "No data";
  }
}

function nativeFields(native: NativeC2paScan): MetadataField[] {
  return [
    ...native.sources.map((s) => ({ group: "Structural scan", key: "Manifest store location", value: s })),
    { group: "Structural scan", key: "Manifest store size", value: `${native.totalBytes} bytes` },
    ...native.generatorHints.map((h) => ({ group: "Structural scan", key: "Claim generator (unverified)", value: h })),
  ];
}

function withState(
  base: { id: "c2pa"; title: string },
  status: ModuleResult["status"],
  c2paState: C2paState,
  state: string,
  summary: string,
  findings: Finding[],
  fields: MetadataField[],
  limitations: string[],
  error?: string,
  extra: Record<string, unknown> = {},
): ModuleResult {
  return { ...base, status, state, summary, findings, fields, limitations, error, details: { c2paState, ...extra } };
}
