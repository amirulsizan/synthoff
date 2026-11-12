"use client";

import { Loader2, Repeat } from "lucide-react";
import { DropZone } from "@/components/uploader/drop-zone";
import { useSession, type CompareSlot, type LoadedImage } from "@/components/session/session-provider";
import { CompareView } from "@/components/comparison/compare-view";
import { ImagePreview } from "@/components/image-preview/image-preview";
import { ErrorBoundary } from "@/components/layout/error-boundary";
import { Button } from "@/components/ui/button";

function Slot({ slot, img }: { slot: CompareSlot; img: LoadedImage | null }) {
  const { loadCompare } = useSession();
  const label = slot.toUpperCase();
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">Image {label}</p>
      {img && (
        <div className="space-y-2">
          <ImagePreview url={img.url} alt={img.name} label={label} />
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            {img.status === "inspecting" ? (
              <><Loader2 className="size-3.5 animate-spin" /> {img.progress?.step ?? "Inspecting"}</>
            ) : img.status === "error" ? (
              <span className="text-destructive">{img.error}</span>
            ) : (
              <span className="truncate" title={img.name}>{img.name} · ready</span>
            )}
          </p>
        </div>
      )}
      <DropZone compact testId={`compare-input-${slot}`} title={img ? `Replace image ${label}` : `Choose image ${label}`} hint="Drop or click" onFile={(f) => void loadCompare(slot, f)} />
    </div>
  );
}

export default function ComparePage() {
  const { compare, original, cleaned, compareSessionImages } = useSession();
  const ready = compare.a?.status === "ready" && compare.b?.status === "ready";
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Compare Images</h1>
          <p className="text-sm text-muted-foreground">Compare two images: dimensions, file size, SHA-256 hash, pixels and metadata. Everything is worked out in your browser.</p>
        </div>
        {original?.status === "ready" && cleaned?.status === "ready" && (
          <Button size="sm" variant="outline" onClick={compareSessionImages}>
            <Repeat /> Use original &amp; cleaned copy
          </Button>
        )}
      </header>

      {!ready && (
        <div className="grid gap-4 md:grid-cols-2">
          <Slot slot="a" img={compare.a} />
          <Slot slot="b" img={compare.b} />
        </div>
      )}

      {ready && compare.a && compare.b && (
        <>
          <ErrorBoundary label="Comparison">
            <CompareView a={compare.a} b={compare.b} />
          </ErrorBoundary>
          <div className="grid gap-4 md:grid-cols-2">
            <Slot slot="a" img={null} />
            <Slot slot="b" img={null} />
          </div>
        </>
      )}
    </div>
  );
}
