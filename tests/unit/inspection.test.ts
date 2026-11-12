import { describe, expect, it } from "vitest";
import { inspectCore } from "@/lib/inspection/engine-core";
import { interpretC2pa, type C2paStore } from "@/lib/inspection/c2pa/interpret";
import type { NativeC2paScan } from "@/lib/inspection/c2pa/native";
import { buildSummary } from "@/lib/inspection/summary";
import { applySynthIdVerification, inspectSynthId } from "@/lib/inspection/synthid";
import { interpretTc260 } from "@/lib/inspection/provenance";
import type { ModuleResult } from "@/types/inspection";
import { lostAiSignals } from "@/utils/metadata-diff";
import { buildExif, buildIptcIrb, buildJpeg, buildPng, buildWebp, buildXmp, fakeJumbfApp11 } from "../fixtures/builders";

const run = (bytes: Uint8Array, mime = "image/jpeg") => inspectCore(bytes, mime, { pixel: false, ela: false });
const mod = (mods: ModuleResult[], id: string) => mods.find((m) => m.id === id)!;
const DST = (code: string) => `http://cv.iptc.org/newscodes/digitalsourcetype/${code}`;
const noNative: NativeC2paScan = { present: false, sources: [], totalBytes: 0, digitalSourceTypeStrings: [], generatorHints: [] };

describe("worker-side adapters", () => {
  it("reports nothing for a file without metadata", async () => {
    const r = await run(buildJpeg());
    expect(r.hasAnyMetadata).toBe(false);
    for (const m of r.modules) expect(m.status).toBe("not-detected");
  });

  it("does not treat editing software as an AI signal", async () => {
    const r = await run(buildJpeg({
      exif: buildExif({ software: "Adobe Photoshop 26.1 (Windows)" }),
      xmp: buildXmp({ attrs: 'xmp:CreatorTool="Adobe Illustrator 29.0"' }),
    }));
    expect(mod(r.modules, "exif").status).toBe("not-detected");
    expect(mod(r.modules, "xmp").status).toBe("not-detected");
    expect(mod(r.modules, "exif").findings.some((f) => f.label.includes("Photoshop") && f.kind === "info")).toBe(true);
  });

  it("detects IPTC Digital Source Type declarations in XMP", async () => {
    const r = await run(buildJpeg({ xmp: buildXmp({ attrs: `Iptc4xmpExt:DigitalSourceType="${DST("trainedAlgorithmicMedia")}"` }) }));
    const iptc = mod(r.modules, "iptc");
    expect(iptc.status).toBe("detected");
    expect(iptc.findings[0]).toMatchObject({ kind: "ai-generated", source: "XMP · Iptc4xmpExt:DigitalSourceType" });
  });

  it("flags conflicting DST declarations as inconclusive", async () => {
    const xmp = buildXmp({
      elements: `<Iptc4xmpExt:DigitalSourceType><rdf:Bag><rdf:li>${DST("digitalCapture")}</rdf:li><rdf:li>${DST("trainedAlgorithmicMedia")}</rdf:li></rdf:Bag></Iptc4xmpExt:DigitalSourceType>`,
    });
    const r = await run(buildJpeg({ xmp }));
    expect(mod(r.modules, "iptc").status).toBe("inconclusive");
  });

  it("detects AI generators named in EXIF Software and A1111 parameters", async () => {
    const r = await run(buildJpeg({
      exif: buildExif({ software: "Midjourney", userComment: "a cat\nNegative prompt: blurry\nSteps: 20, Sampler: Euler a, CFG scale: 7, Seed: 1" }),
    }));
    const exif = mod(r.modules, "exif");
    expect(exif.status).toBe("detected");
    expect(exif.findings.map((f) => f.id)).toEqual(expect.arrayContaining(["exif-software:midjourney", "exif-genparams-UserComment"]));
  });

  it("detects generation parameters in PNG text chunks", async () => {
    const r = await run(buildPng({ text: [["parameters", "portrait\nSteps: 30, Sampler: DPM++ 2M, CFG scale: 6, Seed: 42, Size: 512x512"]] }), "image/png");
    const prov = mod(r.modules, "provenance");
    expect(prov.status).toBe("detected");
    expect(prov.findings[0].label).toContain("AUTOMATIC1111");
  });

  it("detects ComfyUI workflows", async () => {
    const r = await run(buildPng({ text: [["prompt", '{"3": {"class_type": "KSampler", "inputs": {}}}']] }), "image/png");
    expect(mod(r.modules, "provenance").findings[0].label).toContain("ComfyUI");
  });

  it("reports GPS and author fields as privacy findings", async () => {
    const r = await run(buildJpeg({ exif: buildExif({ artist: "Jane", gps: { lat: 51.5, lon: -0.12 } }) }));
    const kinds = mod(r.modules, "exif").findings.filter((f) => f.kind === "privacy").map((f) => f.id);
    expect(kinds).toEqual(expect.arrayContaining(["exif-gps", "exif-artist"]));
    expect(mod(r.modules, "exif").status).toBe("not-detected");
  });

  it("parses IPTC-IIM credit lines", async () => {
    const r = await run(buildJpeg({ irb: buildIptcIrb([[110, "Made with Google AI"]]) }));
    const iptc = mod(r.modules, "iptc");
    expect(iptc.fields[0]).toMatchObject({ key: "Credit", value: "Made with Google AI" });
    expect(iptc.status).toBe("detected");
  });

  it("finds embedded JUMBF / C2PA stores structurally", async () => {
    const r = await run(buildJpeg({ jumbf: fakeJumbfApp11("digitalsourcetype/trainedAlgorithmicMedia") }));
    expect(r.nativeC2pa.present).toBe(true);
    expect(r.nativeC2pa.digitalSourceTypeStrings).toEqual(["trainedAlgorithmicMedia"]);
  });

  it("handles malformed XMP without failing other modules", async () => {
    const r = await run(buildJpeg({ xmp: "<x:xmpmeta><broken>", exif: buildExif({ make: "Nikon" }) }));
    expect(mod(r.modules, "xmp").status).toBe("inconclusive");
    expect(mod(r.modules, "exif").fields.some((f) => f.value === "Nikon")).toBe(true);
  });

  it("reads WebP EXIF and XMP chunks", async () => {
    const r = await run(buildWebp({ exif: buildExif({ software: "DALL-E 3" }), xmp: buildXmp({ attrs: 'xmp:CreatorTool="Figma"' }) }), "image/webp");
    expect(mod(r.modules, "exif").status).toBe("detected");
    expect(mod(r.modules, "xmp").findings[0].label).toContain("Figma");
  });

  it("interprets TC260 AIGC labels", () => {
    expect(interpretTc260('{"Label":"1","ContentProducer":"x"}').kind).toBe("ai-generated");
    expect(interpretTc260('{"Label":"2"}').kind).toBe("possibly-ai");
  });
});

describe("C2PA interpretation", () => {
  const store = (opts: { dst?: string; state?: "Valid" | "Invalid" | "Trusted"; failure?: string; ingredientDst?: string }): C2paStore => ({
    active_manifest: "urn:active",
    validation_state: opts.state ?? "Valid",
    validation_status: opts.failure ? [{ code: opts.failure }] : [],
    manifests: {
      "urn:active": {
        claim_generator_info: [{ name: "Adobe Photoshop", version: "26.0" }],
        title: "poster.jpg",
        signature_info: { issuer: "Adobe Inc.", time: "2026-01-01T00:00:00Z", alg: "Ps256" },
        assertions: [
          { label: "c2pa.actions.v2", data: { actions: [{ action: "c2pa.edited", softwareAgent: { name: "Adobe Photoshop" }, digitalSourceType: opts.dst }] } },
          { label: "c2pa.hash.data", data: {} },
        ],
        ingredients: opts.ingredientDst ? [{ title: "stock.jpg", relationship: "componentOf", active_manifest: "urn:ing" }] : [],
      },
      ...(opts.ingredientDst
        ? { "urn:ing": { claim_generator: "Adobe Firefly", assertions: [{ label: "c2pa.actions", data: { actions: [{ action: "c2pa.created", digitalSourceType: opts.ingredientDst }] } }] } }
        : {}),
    },
  });

  it("detects signed AI-assisted declarations", () => {
    const r = interpretC2pa({ store: store({ dst: DST("compositeWithTrainedAlgorithmicMedia") }), native: noNative });
    expect(r.status).toBe("detected");
    expect(r.details?.c2paState).toBe("valid");
    const f = r.findings.find((x) => x.kind === "ai-assisted")!;
    expect(f.signed).toBe(true);
  });

  it("reports valid manifests without AI as not detected", () => {
    const r = interpretC2pa({ store: store({}), native: noNative });
    expect(r.status).toBe("not-detected");
    expect(r.state).toBe("Valid manifest");
  });

  it("treats AI claims in invalid manifests as inconclusive", () => {
    const r = interpretC2pa({ store: store({ dst: DST("trainedAlgorithmicMedia"), state: "Invalid", failure: "assertion.dataHash.mismatch" }), native: noNative });
    expect(r.status).toBe("inconclusive");
    expect(r.details?.c2paState).toBe("invalid");
    expect(r.fields.find((f) => f.key === "assertion.dataHash.mismatch")?.value).toMatch(/changed after/);
  });

  it("reports ingredient AI declarations", () => {
    const r = interpretC2pa({ store: store({ ingredientDst: DST("trainedAlgorithmicMedia") }), native: noNative });
    expect(r.findings.some((f) => f.id.endsWith("-ingredient") && f.kind === "ai-generated")).toBe(true);
  });

  it("distinguishes absent, unavailable and unsupported", () => {
    expect(interpretC2pa({ store: null, native: noNative }).details?.c2paState).toBe("none");
    expect(interpretC2pa({ store: null, native: noNative, unsupportedFormat: true }).status).toBe("unsupported");
    const unavailable = interpretC2pa({ store: null, native: noNative, sdkError: "wasm failed", bestEffortContainer: true });
    expect(unavailable.status).toBe("unavailable");
    const present = interpretC2pa({ store: null, native: { ...noNative, present: true, sources: ["JPEG APP11"] }, sdkError: "wasm failed" });
    expect(present.status).toBe("inconclusive");
    expect(present.details?.c2paState).toBe("present-unread");
  });
});

describe("SynthID adapter", () => {
  it("is always 'verification unavailable' and never infers a result", () => {
    const r = inspectSynthId([]);
    expect(r.status).toBe("unavailable");
    expect(r.state).toBe("Verification unavailable on this device");
    expect(JSON.stringify(r)).not.toMatch(/confidence|synthid-free|not watermarked/i);
  });
});

describe("investigation summary", () => {
  const synth = inspectSynthId([]);
  const c2paNone = interpretC2pa({ store: null, native: noNative });

  it("never says human-made when nothing was found", async () => {
    const r = await run(buildJpeg());
    const s = buildSummary([c2paNone, ...r.modules, synth], r.hasAnyMetadata);
    expect(s.assessment).toBe("unknown");
    expect(s.findings.map((f) => f.code)).toEqual(expect.arrayContaining(["no-relevant-ai-metadata", "provenance-unavailable", "synthid-unavailable"]));
    expect(JSON.stringify(s)).not.toMatch(/human verified|definitely/i);
  });

  it("classifies AI-assisted C2PA declarations and suggests checking generative features", () => {
    const c2pa = interpretC2pa({
      store: {
        active_manifest: "a",
        validation_state: "Valid",
        manifests: { a: { claim_generator: "Adobe Photoshop", assertions: [{ label: "c2pa.actions", data: { actions: [{ action: "c2pa.edited", digitalSourceType: DST("compositeWithTrainedAlgorithmicMedia") }] } }] } },
      },
      native: noNative,
    });
    const s = buildSummary([c2pa, synth], true);
    expect(s.assessment).toBe("ai-assisted");
    expect(s.findings[0].code).toBe("c2pa-ai-declaration");
    expect(s.nextSteps[0]).toMatch(/Generative Fill/);
    expect(s.possibleLabelTriggers.length).toBe(1);
  });

  it("reports declared human origin as a declaration only", async () => {
    const r = await run(buildJpeg({ xmp: buildXmp({ attrs: `Iptc4xmpExt:DigitalSourceType="${DST("digitalCreation")}"` }) }));
    const s = buildSummary([c2paNone, ...r.modules, synth], true);
    expect(s.assessment).toBe("manually-created-declared");
    expect(s.detail).toMatch(/not a verification/);
  });

  it("marks conflicting signals as inconclusive", async () => {
    const r = await run(buildJpeg({
      exif: buildExif({ make: "Canon", model: "EOS R5" }),
      xmp: buildXmp({ attrs: `Iptc4xmpExt:DigitalSourceType="${DST("trainedAlgorithmicMedia")}"` }),
    }));
    const s = buildSummary([c2paNone, ...r.modules, synth], true);
    expect(s.assessment).toBe("inconclusive");
    expect(s.conflicts[0]).toMatch(/Camera metadata/);
  });
});

describe("SynthID external verification (user-recorded)", () => {
  const base = async () => {
    const r = await run(buildJpeg());
    const modules = [interpretC2pa({ store: null, native: noNative }), ...r.modules, inspectSynthId([])];
    return {
      id: "r1", createdAt: "2026-01-01T00:00:00Z", engineVersion: "1",
      file: { name: "a.jpg", size: 1, mimeType: "image/jpeg", lastModified: 0, format: "jpeg" as const, sha256: "x" },
      modules, pixel: { decoded: false, notes: [] },
      summary: buildSummary(modules, false),
      container: { structure: [], warnings: [], bestEffort: false, hasAnyMetadata: false },
    };
  };

  it("records a watermark found by Google's checker, labelled as user-entered", async () => {
    const report = applySynthIdVerification(await base(), { verdict: "edited-with-google-ai", checker: "synthid-detector", recordedAt: "2026-01-02T00:00:00Z" });
    const m = mod(report.modules, "synthid");
    expect(m.status).toBe("detected");
    expect(m.state).toMatch(/result entered by you/);
    expect(m.findings[0]).toMatchObject({ kind: "ai-assisted", signed: false });
    expect(report.summary.assessment).toBe("ai-assisted");
    expect(report.summary.headline).toMatch(/recorded by you/);
    expect(report.summary.findings.map((f) => f.code)).toContain("synthid-checked-externally");
    expect(report.summary.findings.map((f) => f.code)).not.toContain("synthid-unavailable");
    expect(report.summary.findings.map((f) => f.code)).not.toContain("ai-metadata-detected");
  });

  it("a 'not detected' result never implies human creation", async () => {
    const report = applySynthIdVerification(await base(), { verdict: "not-detected", checker: "gemini", recordedAt: "2026-01-02T00:00:00Z" });
    expect(mod(report.modules, "synthid").status).toBe("not-detected");
    expect(report.summary.assessment).toBe("unknown");
    expect(mod(report.modules, "synthid").findings[0].explanation).toMatch(/does not show the image was made without AI/);
  });

  it("keeps the conflict explanation when SynthID is the only AI signal but the file is inconclusive", async () => {
    const r = await run(buildJpeg({ xmp: buildXmp({ attrs: `Iptc4xmpExt:DigitalSourceType="${DST("digitalCapture")}"` }) }));
    const modules = [interpretC2pa({ store: null, native: noNative }), ...r.modules, inspectSynthId([])];
    const report = applySynthIdVerification({ ...(await base()), modules, summary: buildSummary(modules, true) }, {
      verdict: "created-with-google-ai", checker: "synthid-detector", recordedAt: "x",
    });
    expect(report.summary.assessment).toBe("inconclusive");
    expect(report.summary.detail).toMatch(/conflicting/);
    expect(report.summary.headline).toBe("Signals are inconclusive");
  });

  it("is not reported as a lost AI declaration when a copy no longer carries it", async () => {
    const before = applySynthIdVerification(await base(), { verdict: "created-with-google-ai", checker: "gemini", recordedAt: "x" });
    expect(lostAiSignals(before, await base())).toEqual([]);
  });

  it("can be removed, restoring 'verification unavailable'", async () => {
    const withResult = applySynthIdVerification(await base(), { verdict: "inconclusive", checker: "gemini", recordedAt: "x" });
    expect(mod(withResult.modules, "synthid").status).toBe("inconclusive");
    const cleared = applySynthIdVerification(withResult, null);
    expect(mod(cleared.modules, "synthid").status).toBe("unavailable");
    expect(cleared.summary.findings.map((f) => f.code)).toContain("synthid-unavailable");
  });
});
