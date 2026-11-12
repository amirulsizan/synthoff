/**
 * Native (SDK-free) C2PA presence detection. This never validates anything:
 * it only reports whether a manifest store appears to be embedded and which
 * well-known vocabulary strings it contains, so the UI can say
 * "present but unverified" when the WebAssembly SDK is unavailable.
 */
import type { MetadataBlocks } from "@/lib/processing/extract";
import { indexOfAscii, latin1 } from "@/lib/processing/bytes";

export interface NativeC2paScan {
  present: boolean;
  sources: string[];
  totalBytes: number;
  /** Digital source type codes appearing as plain strings in the manifest bytes. */
  digitalSourceTypeStrings: string[];
  /** Claim generator-ish strings (best effort). */
  generatorHints: string[];
}

const DST_CODES = [
  "trainedAlgorithmicMedia",
  "compositeWithTrainedAlgorithmicMedia",
  "trainedAlgorithmicData",
  "algorithmicMedia",
  "compositeSynthetic",
  "algorithmicallyEnhanced",
  "digitalCapture",
  "digitalCreation",
  "computationalCapture",
  "humanEdits",
];

export function scanC2paNative(blocks: MetadataBlocks): NativeC2paScan {
  const present = blocks.jumbf.some((j) => j.hasC2paLabel);
  const result: NativeC2paScan = {
    present,
    sources: blocks.jumbf.map((j) => j.source),
    totalBytes: blocks.jumbf.reduce((n, j) => n + j.size, 0),
    digitalSourceTypeStrings: [],
    generatorHints: [],
  };
  for (const j of blocks.jumbf) {
    for (const code of DST_CODES) {
      // Match the URI form to avoid substrings (e.g. algorithmicMedia inside trainedAlgorithmicMedia)
      if (indexOfAscii(j.bytes, `digitalsourcetype/${code}`) >= 0 && !result.digitalSourceTypeStrings.includes(code)) {
        result.digitalSourceTypeStrings.push(code);
      }
    }
    const text = latin1(j.bytes, 0, Math.min(j.bytes.length, 64 * 1024));
    const m = text.match(/claim_generator.{0,4}?([A-Za-z][\w .\-/()]{2,80})/);
    if (m) result.generatorHints.push(m[1].trim());
  }
  return result;
}
