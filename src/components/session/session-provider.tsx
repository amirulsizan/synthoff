"use client";

/**
 * In-memory session state. Images live only as Blobs and object URLs in this
 * tab. Nothing is persisted (except optional history summaries) and
 * "Clear session" revokes every URL and terminates every worker.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { InspectionReport } from "@/types/inspection";
import { inspectFile, type Progress } from "@/lib/inspection/engine";
import { disposeC2pa } from "@/lib/inspection/c2pa/reader";
import { runCleanerWorker, terminateWorkers } from "@/lib/processing/workers";
import type { CleanOptions, CleanResult } from "@/lib/metadata-cleaner/options";
import { addHistory } from "@/lib/history/store";
import { applySynthIdVerification } from "@/lib/inspection/synthid";
import type { SynthIdVerification } from "@/types/inspection";

export interface LoadedImage {
  key: string;
  name: string;
  blob: Blob;
  url: string;
  status: "inspecting" | "ready" | "error";
  progress?: Progress;
  report?: InspectionReport;
  error?: string;
}

export interface CleanedImage extends LoadedImage {
  result: Omit<CleanResult, "bytes">;
  options: CleanOptions;
  sourceKey: string;
}

export type CompareSlot = "a" | "b";

interface SessionValue {
  original: LoadedImage | null;
  cleaned: CleanedImage | null;
  compare: Record<CompareSlot, LoadedImage | null>;
  ela: boolean;
  setEla: (v: boolean) => void;
  loadOriginal: (file: File) => Promise<void>;
  reinspectOriginal: () => Promise<void>;
  clean: (options: CleanOptions) => Promise<CleanedImage | null>;
  discardCleaned: () => void;
  /** Record (or clear) a SynthID result read from an official Google checker. Applies to the original and any lossless copy. */
  recordSynthId: (v: SynthIdVerification | null) => void;
  loadCompare: (slot: CompareSlot, file: File) => Promise<void>;
  compareSessionImages: () => void;
  clearSession: () => void;
  busy: boolean;
}

const SessionContext = createContext<SessionValue | null>(null);

let keySeq = 0;
const nextKey = () => `img-${Date.now().toString(36)}-${(keySeq += 1)}`;

export function cleanedFileName(name: string, ext: string): string {
  const base = name.replace(/\.[^.]+$/, "");
  return `${base}.pixelproof-clean.${ext}`;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [original, setOriginal] = useState<LoadedImage | null>(null);
  const [cleaned, setCleaned] = useState<CleanedImage | null>(null);
  const [compare, setCompare] = useState<Record<CompareSlot, LoadedImage | null>>({ a: null, b: null });
  const [ela, setEla] = useState(true);
  const [busy, setBusy] = useState(false);
  const urls = useRef(new Set<string>());
  // Bumped only by clearSession: work started before a clear must not write back.
  const epoch = useRef(0);
  // Operations in flight, so one finishing does not clear `busy` while another runs.
  const inFlight = useRef(0);
  const originalKey = useRef<string | null>(null);
  // The SynthID result the user recorded for the current original, read when an inspection finishes.
  const synthId = useRef<SynthIdVerification | null>(null);

  const begin = useCallback(() => {
    inFlight.current += 1;
    setBusy(true);
    return epoch.current;
  }, []);
  const end = useCallback((ep: number) => {
    if (ep !== epoch.current) return; // clearSession already reset the counter
    inFlight.current = Math.max(0, inFlight.current - 1);
    setBusy(inFlight.current > 0);
  }, []);

  const makeUrl = useCallback((blob: Blob) => {
    const u = URL.createObjectURL(blob);
    urls.current.add(u);
    return u;
  }, []);

  // Every slot owns its own object URL, so revoking one never breaks another view.
  const revoke = useCallback((img: LoadedImage | null | undefined) => {
    if (!img) return;
    URL.revokeObjectURL(img.url);
    urls.current.delete(img.url);
  }, []);

  /**
   * Inspect an image and write the result through `update`. Callers' update
   * functions check the slot's key, so a result for an image that has since
   * been replaced is dropped. `carry` re-applies a user-recorded SynthID
   * result that must survive re-inspection.
   */
  const runInspect = useCallback(
    async (
      img: LoadedImage,
      update: (fn: (prev: LoadedImage) => LoadedImage) => void,
      ep: number,
      carry: () => SynthIdVerification | null = () => null,
    ) => {
      try {
        const inspected = await inspectFile(img.blob, img.name, { ela }, (progress) => {
          if (epoch.current === ep) update((p) => ({ ...p, progress }));
        });
        if (epoch.current !== ep) return null;
        const v = carry();
        const report = v ? applySynthIdVerification(inspected, v) : inspected;
        update((p) => ({ ...p, status: "ready", report, progress: undefined }));
        addHistory(report).catch(() => undefined);
        return report;
      } catch (e) {
        if (epoch.current === ep) {
          update((p) => ({ ...p, status: "error", error: e instanceof Error ? e.message : String(e), progress: undefined }));
        }
        return null;
      }
    },
    [ela],
  );

  const loadOriginal = useCallback(
    async (file: File) => {
      revoke(original);
      revoke(cleaned);
      setCleaned(null);
      const img: LoadedImage = { key: nextKey(), name: file.name || "image", blob: file, url: makeUrl(file), status: "inspecting" };
      originalKey.current = img.key;
      synthId.current = null;
      setOriginal(img);
      const ep = begin();
      await runInspect(img, (fn) => setOriginal((p) => (p && p.key === img.key ? fn(p) : p)), ep);
      end(ep);
    },
    [original, cleaned, makeUrl, revoke, runInspect, begin, end],
  );

  const reinspectOriginal = useCallback(async () => {
    if (!original) return;
    const img = { ...original, status: "inspecting" as const, report: undefined, error: undefined };
    setOriginal(img);
    const ep = begin();
    // Re-running the local inspection must not discard a SynthID result the user recorded.
    await runInspect(img, (fn) => setOriginal((p) => (p && p.key === img.key ? fn(p) : p)), ep, () => synthId.current);
    end(ep);
  }, [original, runInspect, begin, end]);

  const clean = useCallback(
    async (options: CleanOptions) => {
      if (!original?.report) return null;
      const source = original;
      const ep = begin();
      try {
        const c2pa = source.report!.modules.find((m) => m.id === "c2pa");
        const state = c2pa?.details?.c2paState as string | undefined;
        const hasC2pa = !!state && !["none", "unsupported-format", "unavailable"].includes(state);
        const buffer = await source.blob.arrayBuffer();
        const result = await runCleanerWorker(buffer, options, hasC2pa);
        // Dropped if the session was cleared or a different image was loaded meanwhile.
        if (epoch.current !== ep || originalKey.current !== source.key) return null;
        const blob = new Blob([result.bytes as Uint8Array<ArrayBuffer>], { type: result.mimeType });
        const meta: Omit<CleanResult, "bytes"> = {
          mimeType: result.mimeType, extension: result.extension, actions: result.actions,
          preserved: result.preserved, warnings: result.warnings, lossless: result.lossless,
        };
        revoke(cleaned);
        const img: CleanedImage = {
          key: nextKey(),
          name: cleanedFileName(source.name, result.extension),
          blob,
          url: makeUrl(blob),
          status: "inspecting",
          result: meta,
          options,
          sourceKey: source.key,
        };
        setCleaned(img);
        let final = img;
        await runInspect(
          img,
          (fn) => setCleaned((p) => {
            if (!p || p.key !== img.key) return p;
            final = fn(p) as CleanedImage;
            return final;
          }),
          ep,
          // A lossless copy has byte-identical pixels, so the watermark result recorded for the original applies to it.
          () => (meta.lossless && originalKey.current === source.key ? synthId.current : null),
        );
        return final;
      } finally {
        end(ep);
      }
    },
    [original, cleaned, makeUrl, revoke, runInspect, begin, end],
  );

  const recordSynthId = useCallback((v: SynthIdVerification | null) => {
    synthId.current = v;
    const update = <T extends LoadedImage>(img: T | null): T | null =>
      img?.report ? { ...img, report: applySynthIdVerification(img.report, v) } : img;
    setOriginal((o) => update(o));
    // A lossless copy has identical pixels, so the watermark result applies to it too.
    setCleaned((c) => (c?.result.lossless ? update(c) : c));
  }, []);

  const discardCleaned = useCallback(() => {
    revoke(cleaned);
    setCleaned(null);
  }, [cleaned, revoke]);

  const loadCompare = useCallback(
    async (slot: CompareSlot, file: File) => {
      const ep = epoch.current;
      revoke(compare[slot]);
      const img: LoadedImage = { key: nextKey(), name: file.name || `image-${slot}`, blob: file, url: makeUrl(file), status: "inspecting" };
      setCompare((c) => ({ ...c, [slot]: img }));
      await runInspect(img, (fn) => setCompare((c) => (c[slot]?.key === img.key ? { ...c, [slot]: fn(c[slot]!) } : c)), ep);
    },
    [compare, makeUrl, revoke, runInspect],
  );

  const compareSessionImages = useCallback(() => {
    // Copies are snapshots and are not updated later, so only finished inspections can be compared.
    if (original?.status !== "ready" || cleaned?.status !== "ready") return;
    const copy = (img: LoadedImage): LoadedImage => ({ ...img, key: nextKey(), url: makeUrl(img.blob) });
    revoke(compare.a);
    revoke(compare.b);
    setCompare({ a: copy(original), b: copy(cleaned) });
  }, [original, cleaned, compare, makeUrl, revoke]);

  const clearSession = useCallback(() => {
    epoch.current += 1;
    inFlight.current = 0;
    originalKey.current = null;
    synthId.current = null;
    for (const u of urls.current) URL.revokeObjectURL(u);
    urls.current.clear();
    setOriginal(null);
    setCleaned(null);
    setCompare({ a: null, b: null });
    setBusy(false);
    terminateWorkers();
    disposeC2pa();
  }, []);

  // Revoke everything when the tab closes.
  useEffect(() => {
    const set = urls.current;
    const onHide = () => {
      for (const u of set) URL.revokeObjectURL(u);
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  const value = useMemo<SessionValue>(
    () => ({
      original, cleaned, compare, ela, setEla, loadOriginal, reinspectOriginal, clean, discardCleaned, recordSynthId,
      loadCompare, compareSessionImages, clearSession, busy,
    }),
    [original, cleaned, compare, ela, loadOriginal, reinspectOriginal, clean, discardCleaned, recordSynthId, loadCompare, compareSessionImages, clearSession, busy],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(SessionContext);
  if (!v) throw new Error("useSession must be used inside <SessionProvider>");
  return v;
}
