/**
 * Lazy loader for the official C2PA WebAssembly SDK (@contentauth/c2pa-web).
 *
 * Privacy configuration:
 *  - The WASM binary is self-hosted under /vendor/c2pa (copied at install time).
 *  - remoteManifestFetch and ocspFetch are disabled, and no trust-list URLs are
 *    configured, so the SDK makes no network requests while reading an image.
 *  - The SDK runs in its own Web Worker.
 */
import type { ImageFormat } from "@/types/inspection";
import type { C2paStore } from "./interpret";

type C2paModule = typeof import("@contentauth/c2pa-web");
type C2paHandle = Awaited<ReturnType<C2paModule["createC2pa"]>>;

const SDK_FORMATS: Partial<Record<ImageFormat, string>> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  tiff: "image/tiff",
  heic: "image/heic",
  avif: "image/avif",
};

export function c2paSupportsFormat(format: ImageFormat): boolean {
  return format in SDK_FORMATS;
}

let loading: Promise<{ mod: C2paModule; c2pa: C2paHandle }> | null = null;

export function wasmUrl(): string {
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  return `${base}/vendor/c2pa/c2pa_bg.wasm`;
}

async function load() {
  if (!loading) {
    loading = (async () => {
      const mod = await import("@contentauth/c2pa-web");
      const c2pa = await mod.createC2pa({ wasmSrc: wasmUrl() });
      return { mod, c2pa };
    })();
    loading.catch(() => {
      loading = null; // allow a retry later
    });
  }
  return loading;
}

/** Warm up the SDK (download + compile WASM) without reading any image. */
export async function preloadC2pa(): Promise<boolean> {
  try {
    await load();
    return true;
  } catch {
    return false;
  }
}

export function disposeC2pa(): void {
  if (!loading) return;
  const p = loading;
  loading = null;
  p.then(({ c2pa }) => c2pa.dispose()).catch(() => undefined);
}

function timeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what} timed out after ${ms / 1000}s`)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

export type C2paReadResult = { ok: true; store: C2paStore | null } | { ok: false; error: string };

export async function readC2paManifest(blob: Blob, format: ImageFormat): Promise<C2paReadResult> {
  const mime = SDK_FORMATS[format];
  if (!mime) return { ok: false, error: "unsupported-format" };
  try {
    const { mod, c2pa } = await timeout(load(), 30_000, "Loading the C2PA SDK");
    const context = new mod.Context({
      verify: {
        verifyTrust: false,
        verifyTimestampTrust: false,
        remoteManifestFetch: false,
        ocspFetch: false,
      },
    });
    const reader = await timeout(mod.Reader.fromBlob(c2pa, mime, blob, context), 60_000, "Reading C2PA data");
    if (!reader) return { ok: true, store: null };
    try {
      const store = (await reader.manifestStore()) as unknown as C2paStore;
      return { ok: true, store };
    } finally {
      await reader.free().catch(() => undefined);
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // The SDK reports "no manifest" as an error in some versions.
    if (/no\s*(jumbf|manifest|claim)|JumbfNotFound|ManifestNotFound/i.test(message)) {
      return { ok: true, store: null };
    }
    return { ok: false, error: message };
  }
}
