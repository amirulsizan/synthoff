"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ArrowRightLeft, Download, FileImage, Layers, Loader2, Lock, PenTool, Plus, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { ToolIntro } from "@/components/layout/tool-intro";
import { DropZone } from "@/components/uploader/drop-zone";
import { Segmented } from "@/components/tools/segmented";
import { Button, buttonVariants } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { detectInput, stem, uniqueNames } from "@/lib/convert/detect";
import { EXT, MIME, type DesignOptions, type InputKind, type WebpOptions } from "@/lib/convert/types";
import { zipFiles } from "@/lib/convert/zip";
import { runConvertWorker } from "@/lib/processing/workers";
import { downloadBlob } from "@/utils/download";
import { formatBytes } from "@/utils/format";
import { cn } from "@/lib/utils";

const ACCEPT = ".jpg,.jpeg,.png,.psd,.psb,.ai,image/jpeg,image/png,image/vnd.adobe.photoshop,application/illustrator,application/postscript";
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const KIND_LABEL: Record<InputKind, string> = { jpeg: "JPG", png: "PNG", psd: "PSD", ai: "AI" };

interface Output {
  name: string;
  blob: Blob;
  url: string;
  width: number;
  height: number;
  note: string;
  warnings: string[];
}

interface Item {
  id: string;
  file: File;
  kind: InputKind | null;
  error?: string;
  status: "ready" | "working" | "done" | "error";
  step?: string;
  thumb?: string;
  outputs: Output[];
}

let seq = 0;
const isRaster = (k: InputKind | null) => k === "jpeg" || k === "png";
const isDesign = (k: InputKind | null) => k === "psd" || k === "ai";

export default function ConvertPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [running, setRunning] = useState(false);
  // JPG/PNG → WebP
  const [mode, setMode] = useState<WebpOptions["mode"]>("lossless");
  const [quality, setQuality] = useState(82);
  const [scale, setScale] = useState<"0.75" | "0.5" | "0.25" | "width">("0.5");
  const [width, setWidth] = useState(1600);
  const [target, setTarget] = useState(200);
  const [unit, setUnit] = useState<"KB" | "MB">("KB");
  // PSD/AI → PNG/JPG
  const [format, setFormat] = useState<DesignOptions["format"]>("png");
  const [jpegQuality, setJpegQuality] = useState(90);
  const [aiScale, setAiScale] = useState<"1" | "2" | "4">("2");

  const urls = useRef(new Set<string>());
  const makeUrl = (b: Blob) => {
    const u = URL.createObjectURL(b);
    urls.current.add(u);
    return u;
  };
  const revoke = (u?: string) => {
    if (!u) return;
    URL.revokeObjectURL(u);
    urls.current.delete(u);
  };
  useEffect(() => {
    const set = urls.current;
    return () => set.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const add = async (files: File[]) => {
    const added = await Promise.all(
      files.map(async (file): Promise<Item> => {
        const det = detectInput(new Uint8Array(await file.slice(0, 1024).arrayBuffer()));
        const kind = "kind" in det ? det.kind : null;
        return {
          id: `f${++seq}`,
          file,
          kind,
          error: "error" in det ? det.error : undefined,
          status: kind ? "ready" : "error",
          thumb: isRaster(kind) ? makeUrl(file) : undefined,
          outputs: [],
        };
      }),
    );
    setItems((prev) => [...prev, ...added]);
  };

  const remove = (id: string) =>
    setItems((prev) => {
      const it = prev.find((i) => i.id === id);
      revoke(it?.thumb);
      it?.outputs.forEach((o) => revoke(o.url));
      return prev.filter((i) => i.id !== id);
    });

  const clearAll = () => {
    items.forEach((it) => remove(it.id));
  };

  const valid = items.filter((i) => i.kind);
  const hasRaster = valid.some((i) => isRaster(i.kind));
  const hasDesign = valid.some((i) => isDesign(i.kind));
  const outputs = items.flatMap((i) => i.outputs);
  const doneItems = items.filter((i) => i.status === "done");
  const inBytes = doneItems.reduce((s, i) => s + i.file.size, 0);
  const outBytes = outputs.reduce((s, o) => s + o.blob.size, 0);

  const webpOptions = (): WebpOptions => ({
    mode,
    quality,
    scale: scale === "width" ? 1 : Number(scale),
    maxWidth: mode === "resize" && scale === "width" ? width : undefined,
    targetBytes: Math.round(target * (unit === "MB" ? 1024 * 1024 : 1024)),
  });
  const designOptions = (): DesignOptions => ({ format, quality: jpegQuality / 100, aiScale: Number(aiScale) });

  const update = (id: string, patch: Partial<Item>) => setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  const convertOne = async (it: Item): Promise<Omit<Output, "url">[]> => {
    const kind = it.kind!;
    const onStep = (step: string) => update(it.id, { step });
    if (isRaster(kind)) {
      const r = await runConvertWorker({ type: "webp", buffer: await it.file.arrayBuffer(), mime: MIME[kind as "png" | "jpeg"], base: BASE, options: webpOptions() }, onStep);
      return [{ name: `${stem(it.file.name)}.webp`, blob: new Blob([r.bytes as Uint8Array<ArrayBuffer>], { type: MIME.webp }), width: r.width, height: r.height, note: r.note, warnings: r.warnings }];
    }
    const o = designOptions();
    if (kind === "psd") {
      const r = await runConvertWorker({ type: "psd", buffer: await it.file.arrayBuffer(), base: BASE, options: o }, onStep);
      return [{ name: `${stem(it.file.name)}.${EXT[o.format]}`, blob: new Blob([r.bytes as Uint8Array<ArrayBuffer>], { type: MIME[o.format] }), width: r.width, height: r.height, note: r.note, warnings: r.warnings }];
    }
    const { renderAi } = await import("@/lib/convert/ai");
    const pages = await renderAi(new Uint8Array(await it.file.arrayBuffer()), o, BASE, onStep);
    return pages.map((p) => ({
      name: `${stem(it.file.name)}${p.pages > 1 ? `-artboard-${p.page}` : ""}.${EXT[o.format]}`,
      blob: new Blob([p.bytes as Uint8Array<ArrayBuffer>], { type: MIME[o.format] }),
      width: p.width,
      height: p.height,
      note: p.pages > 1 ? `artboard ${p.page} of ${p.pages}` : `${p.width}×${p.height}`,
      warnings: p.warnings,
    }));
  };

  const run = async () => {
    setRunning(true);
    const results: { name: string; blob: Blob }[] = [];
    try {
      for (const it of valid) {
        it.outputs.forEach((o) => revoke(o.url));
        update(it.id, { status: "working", step: "Starting", outputs: [], error: undefined });
        try {
          const outs = await convertOne(it);
          const withUrls = outs.map((o) => ({ ...o, url: makeUrl(o.blob) }));
          results.push(...withUrls);
          update(it.id, { status: "done", step: undefined, outputs: withUrls });
        } catch (e) {
          update(it.id, { status: "error", step: undefined, error: e instanceof Error ? e.message : String(e) });
        }
      }
      // Names stay unique inside the ZIP (a.webp, a-2.webp, …).
      const names = uniqueNames(results.map((r) => r.name));
      const files = results.map((r, i) => ({ ...r, name: names[i] }));
      setItems((prev) => {
        let k = 0;
        return prev.map((it) => ({ ...it, outputs: it.outputs.map((o) => ({ ...o, name: files[k++]?.name ?? o.name })) }));
      });
      await deliver(files);
    } finally {
      setRunning(false);
    }
  };

  const deliver = async (files: { name: string; blob: Blob }[]) => {
    if (!files.length) {
      toast.error("Nothing was converted", { description: "Check the errors in the list." });
      return;
    }
    if (files.length === 1) {
      downloadBlob(files[0].blob, files[0].name);
      return;
    }
    const zip = zipFiles(await Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.blob.arrayBuffer()) }))));
    downloadBlob(new Blob([zip as Uint8Array<ArrayBuffer>], { type: "application/zip" }), "synthoff-converted.zip");
  };

  const allOutputs = () => items.flatMap((i) => i.outputs.map((o) => ({ name: o.name, blob: o.blob })));

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ArrowRightLeft}
        title="Convert"
        description="Turn JPG and PNG into WebP, and Photoshop or Illustrator files into PNG or JPG. Batch-friendly, and nothing leaves your browser."
      />

      {items.length === 0 && (
        <>
          <DropZone acceptPaste onFiles={(f) => void add(f)} accept={ACCEPT} title="Drop images or design files" hint="JPG, PNG → WebP · PSD, AI → PNG or JPG · several at once" />
          <ToolIntro
            heading="How Convert works"
            points={[
              { icon: FileImage, title: "JPG & PNG → WebP", text: "Lossless, resized, or squeezed to fit a file size. Encoded with libwebp, right in your browser." },
              { icon: Layers, title: "PSD & AI → PNG/JPG", text: "Uses the Photoshop file's flattened image, and renders every Illustrator artboard." },
              { icon: Lock, title: "Never uploaded", text: "Every file is processed on your device. Several files download as one ZIP." },
            ]}
          />
        </>
      )}

      {items.length > 0 && (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          <section className="order-2 space-y-3 lg:order-1" aria-label="Files">
            <ul className="divide-y overflow-hidden rounded-xl border bg-card" data-testid="convert-list">
              {items.map((it) => (
                <FileRow key={it.id} item={it} onRemove={() => remove(it.id)} disabled={running} />
              ))}
            </ul>
            <div className="flex items-center justify-between gap-2">
              <AddFiles onFiles={(f) => void add(f)} disabled={running} />
              <Button variant="ghost" size="sm" onClick={clearAll} disabled={running}>Clear all</Button>
            </div>
          </section>

          <div className="order-1 space-y-4 lg:order-2">
            <section className="space-y-5 rounded-xl border bg-card p-4" aria-label="Settings">
              {hasRaster && (
                <div className="space-y-3" data-testid="webp-settings">
                  <p className="text-sm font-medium">JPG & PNG → WebP</p>
                  <Segmented label="WebP mode" value={mode} onChange={setMode} options={[{ value: "lossless", label: "Lossless" }, { value: "resize", label: "Resize" }, { value: "fit", label: "Fit size" }]} />
                  {mode === "lossless" && <p className="text-xs text-muted-foreground">Every pixel kept. Usually smaller than PNG, larger than JPG.</p>}
                  {mode === "resize" && (
                    <div className="space-y-3">
                      <Segmented label="New size" value={scale} onChange={setScale} options={[{ value: "0.75", label: "75%" }, { value: "0.5", label: "50%" }, { value: "0.25", label: "25%" }, { value: "width", label: "Width" }]} />
                      {scale === "width" && (
                        <label className="flex items-center gap-2 text-xs text-muted-foreground">
                          Max width
                          <input type="number" min={16} max={16384} value={width} onChange={(e) => setWidth(Math.max(16, Number(e.target.value) || 0))} className="h-8 w-24 rounded-md border bg-background px-2 text-sm text-foreground" aria-label="Max width in pixels" />
                          px · never upscales
                        </label>
                      )}
                      <QualitySlider value={quality} onChange={setQuality} />
                    </div>
                  )}
                  {mode === "fit" && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <input type="number" min={1} step={unit === "MB" ? 0.1 : 10} value={target} onChange={(e) => setTarget(Math.max(0, Number(e.target.value) || 0))} className="h-9 w-28 rounded-md border bg-background px-2 text-sm" aria-label="Target file size" data-testid="fit-target" />
                        <Segmented className="w-28" label="Unit" value={unit} onChange={setUnit} options={[{ value: "KB", label: "KB" }, { value: "MB", label: "MB" }]} />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[[100, "KB"], [200, "KB"], [500, "KB"], [1, "MB"]].map(([v, u]) => (
                          <button key={`${v}${u}`} type="button" onClick={() => { setTarget(v as number); setUnit(u as "KB" | "MB"); }} className={cn("rounded-full border px-2.5 py-0.5 text-xs", target === v && unit === u ? "border-foreground/40 bg-accent" : "text-muted-foreground hover:text-foreground")}>{v} {u}</button>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground">Picks the best quality under the limit, and shrinks the image only if it must.</p>
                    </div>
                  )}
                </div>
              )}

              {hasRaster && hasDesign && <hr />}

              {hasDesign && (
                <div className="space-y-3" data-testid="design-settings">
                  <p className="text-sm font-medium">PSD & AI → image</p>
                  <Segmented label="Design output format" value={format} onChange={setFormat} options={[{ value: "png", label: "PNG" }, { value: "jpeg", label: "JPG" }]} />
                  {format === "jpeg" && <QualitySlider value={jpegQuality} onChange={setJpegQuality} />}
                  {valid.some((i) => i.kind === "ai") && (
                    <div className="space-y-1.5">
                      <span className="block text-xs text-muted-foreground">Illustrator artboard size</span>
                      <Segmented label="Artboard size" value={aiScale} onChange={setAiScale} options={[{ value: "1", label: "1×" }, { value: "2", label: "2×" }, { value: "4", label: "4×" }]} />
                    </div>
                  )}
                </div>
              )}

              {!hasRaster && !hasDesign && <p className="text-sm text-muted-foreground">None of these files can be converted.</p>}

              <Button size="lg" className="w-full" disabled={running || !valid.length} onClick={() => void run()} data-testid="convert-run">
                {running ? <Loader2 className="animate-spin" /> : <ArrowRightLeft />}
                {running ? "Converting…" : valid.length > 1 ? `Convert ${valid.length} files & download` : "Convert & download"}
              </Button>
            </section>

            {outputs.length > 0 && !running && (
              <section className="space-y-3 rounded-xl border border-status-local/30 bg-status-local/5 p-4" data-testid="convert-result" aria-live="polite">
                <p className="text-sm font-semibold">
                  {outputs.length === 1 ? "1 file ready" : `${outputs.length} files ready`}
                  <span className="ml-1 font-normal text-muted-foreground">· {formatBytes(inBytes)} → {formatBytes(outBytes)}{inBytes > 0 && ` (${outBytes <= inBytes ? "−" : "+"}${Math.abs(Math.round((1 - outBytes / inBytes) * 100))}%)`}</span>
                </p>
                <Button size="lg" className="w-full" onClick={() => void deliver(allOutputs())} data-testid="convert-download">
                  <Download /> {outputs.length === 1 ? `Download ${outputs[0].name.split(".").pop()!.toUpperCase()}` : "Download all (ZIP)"}
                </Button>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function QualitySlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center gap-3 text-xs text-muted-foreground">
      <span className="w-16 shrink-0 tabular-nums">Quality {value}</span>
      <Slider min={30} max={100} step={1} value={value} onValueChange={(v) => onChange(Array.isArray(v) ? v[0] : v)} />
    </label>
  );
}

function AddFiles({ onFiles, disabled }: { onFiles: (f: File[]) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className={cn(buttonVariants({ size: "sm", variant: "outline" }), "cursor-pointer", disabled && "pointer-events-none opacity-50")}>
        <Plus /> Add files
      </label>
      <input
        id={id}
        type="file"
        multiple
        accept={ACCEPT}
        className="sr-only"
        disabled={disabled}
        data-testid="convert-add"
        onChange={(e) => {
          if (e.target.files?.length) onFiles([...e.target.files]);
          e.target.value = "";
        }}
      />
    </>
  );
}

function FileRow({ item, onRemove, disabled }: { item: Item; onRemove: () => void; disabled: boolean }) {
  const out = item.outputs;
  const target = out[0] ? out[0].name.split(".").pop()!.toUpperCase() : null;
  const thumb = out[0]?.url ?? item.thumb;
  const Icon = item.kind === "ai" ? PenTool : item.kind === "psd" ? Layers : FileImage;
  const outSize = out.reduce((s, o) => s + o.blob.size, 0);
  return (
    <li className="flex items-start gap-3 p-3" data-testid="convert-item" data-status={item.status}>
      {thumb ? (
        // eslint-disable-next-line @next/next/no-img-element -- local blob: URL
        <img src={thumb} alt="" className="size-11 shrink-0 rounded-lg border bg-checker object-cover" />
      ) : (
        <span className="grid size-11 shrink-0 place-items-center rounded-lg border bg-muted"><Icon className="size-5 text-muted-foreground" aria-hidden /></span>
      )}
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="truncate text-sm font-medium" title={item.file.name}>{item.file.name}</p>
        <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
          {item.kind && <span className="rounded bg-muted px-1.5 py-px text-[10px] font-medium">{KIND_LABEL[item.kind]}{target ? ` → ${target}` : ""}</span>}
          <span>{formatBytes(item.file.size)}{item.status === "done" && ` → ${formatBytes(outSize)}`}</span>
          {item.status === "done" && out.length === 1 && <span>· {out[0].width}×{out[0].height} · {out[0].note}</span>}
          {item.status === "done" && out.length > 1 && <span>· {out.length} artboards</span>}
          {item.status === "working" && <span className="flex items-center gap-1"><Loader2 className="size-3 animate-spin" aria-hidden />{item.step}</span>}
        </p>
        {item.error && <p className="text-xs text-destructive" data-testid="convert-error">{item.error}</p>}
        {out.flatMap((o) => o.warnings).map((w) => (
          <p key={w} className="flex gap-1 text-xs text-status-detected"><TriangleAlert className="mt-0.5 size-3 shrink-0" aria-hidden />{w}</p>
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {out.map((o) => (
          <Button key={o.url} size="icon-sm" variant="outline" onClick={() => downloadBlob(o.blob, o.name)} aria-label={`Download ${o.name}`} title={o.name}>
            <Download />
          </Button>
        ))}
        <Button size="icon-sm" variant="ghost" onClick={onRemove} disabled={disabled} aria-label={`Remove ${item.file.name}`}>
          <X />
        </Button>
      </div>
    </li>
  );
}
