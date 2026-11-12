/**
 * IPTC Digital Source Type controlled vocabulary
 * (https://cv.iptc.org/newscodes/digitalsourcetype/) plus the C2PA-specific
 * additions. Meanings are paraphrased from the IPTC definitions.
 */
import type { FindingKind } from "@/types/inspection";

export interface DigitalSourceTypeInfo {
  code: string;
  label: string;
  meaning: string;
  kind: FindingKind;
}

const V: DigitalSourceTypeInfo[] = [
  { code: "trainedAlgorithmicMedia", label: "Trained algorithmic media", kind: "ai-generated",
    meaning: "Created by a generative model trained on sampled content (typical generative AI output)." },
  { code: "compositeWithTrainedAlgorithmicMedia", label: "Composite with trained algorithmic media", kind: "ai-assisted",
    meaning: "A composite or edit that includes elements produced by generative AI (for example an inpainted or generatively filled region)." },
  { code: "trainedAlgorithmicData", label: "Trained algorithmic data (C2PA)", kind: "ai-generated",
    meaning: "Data produced by a trained model (C2PA vocabulary)." },
  { code: "algorithmicMedia", label: "Algorithmic media", kind: "possibly-ai",
    meaning: "Created purely by an algorithm that is not based on sampled training data (e.g. procedural or rule-based generation). Not necessarily generative AI, but some platforms may still treat it as synthetic." },
  { code: "compositeSynthetic", label: "Composite synthetic", kind: "possibly-ai",
    meaning: "A mix of synthetic elements; any of them may or may not be generative AI. The value alone does not establish AI use." },
  { code: "algorithmicallyEnhanced", label: "Algorithmically enhanced", kind: "possibly-ai",
    meaning: "Captured or created content that was enhanced or corrected by an algorithm. This may or may not involve AI." },
  { code: "dataDrivenMedia", label: "Data-driven media", kind: "info",
    meaning: "Media generated from data, such as a chart or visualisation." },
  { code: "digitalCapture", label: "Digital capture", kind: "human-declared",
    meaning: "Captured from a real-world scene with a digital camera or scanner." },
  { code: "computationalCapture", label: "Computational capture", kind: "human-declared",
    meaning: "Captured from a real-world scene using computational photography (e.g. multi-frame smartphone processing)." },
  { code: "negativeFilm", label: "Negative film", kind: "human-declared", meaning: "Digitised from a film negative." },
  { code: "positiveFilm", label: "Positive film", kind: "human-declared", meaning: "Digitised from a positive transparency." },
  { code: "print", label: "Print", kind: "human-declared", meaning: "Digitised from a printed image." },
  { code: "humanEdits", label: "Human edits", kind: "human-declared", meaning: "Original content augmented, corrected or enhanced by a human." },
  { code: "minorHumanEdits", label: "Minor human edits", kind: "human-declared", meaning: "Original content with minor edits by a human." },
  { code: "digitalCreation", label: "Digital creation", kind: "human-declared",
    meaning: "Created by a human using digital tools (e.g. drawn or designed in software), without generative AI." },
  { code: "digitalArt", label: "Digital art (legacy)", kind: "human-declared", meaning: "Legacy term for content created by a human using software." },
  { code: "screenCapture", label: "Screen capture", kind: "human-declared", meaning: "A capture of a screen display." },
  { code: "virtualRecording", label: "Virtual recording", kind: "info", meaning: "A recording of a virtual or game environment." },
  { code: "composite", label: "Composite", kind: "info", meaning: "A mix of elements from several sources; does not by itself indicate AI." },
  { code: "compositeCapture", label: "Composite capture", kind: "human-declared", meaning: "A composite of several captures (e.g. HDR or panorama)." },
  { code: "softwareImage", label: "Software image (legacy)", kind: "info", meaning: "Legacy term for an image created by software." },
  { code: "empty", label: "Empty (C2PA)", kind: "info", meaning: "The asset has no content (C2PA vocabulary)." },
];

const BY_CODE = new Map(V.map((v) => [v.code.toLowerCase(), v]));

/** Normalise a full URI or bare code (case-insensitive) and look it up. */
export function lookupDigitalSourceType(raw: string): DigitalSourceTypeInfo | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const code = trimmed.replace(/\/+$/, "").split(/[/#]/).pop() ?? trimmed;
  return BY_CODE.get(code.toLowerCase()) ?? null;
}

export const DIGITAL_SOURCE_TYPES = V;
