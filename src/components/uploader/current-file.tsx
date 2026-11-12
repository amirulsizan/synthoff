"use client";

import { useId } from "react";
import { Loader2, RefreshCcw } from "lucide-react";
import type { LoadedImage } from "@/components/session/session-provider";
import { FORMAT_LABEL } from "@/lib/processing/format";
import { formatBytes } from "@/utils/format";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ACCEPT } from "./drop-zone";

/** One-line summary of the loaded image with a Replace control. */
export function CurrentFile({ image, onReplace, disabled, className }: { image: LoadedImage; onReplace: (f: File) => void; disabled?: boolean; className?: string }) {
  const id = useId();
  const f = image.report?.file;
  const meta = [f ? FORMAT_LABEL[f.format] : null, f?.width ? `${f.width} × ${f.height}` : null, formatBytes(image.blob.size)].filter(Boolean).join(" · ");
  return (
    <div className={cn("flex items-center gap-3 rounded-xl border bg-card p-2.5 pr-3", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- local blob: URL */}
      <img src={image.url} alt="" className="size-10 shrink-0 rounded-lg border bg-checker object-cover" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium" title={image.name}>{image.name}</p>
        <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
          {image.status === "inspecting" && <Loader2 className="size-3 animate-spin" aria-hidden />}
          {image.status === "inspecting" ? image.progress?.step ?? "Reading…" : meta}
        </p>
      </div>
      <label htmlFor={id} className={cn(buttonVariants({ size: "sm", variant: "outline" }), "cursor-pointer", disabled && "pointer-events-none opacity-50")}>
        <RefreshCcw /> Replace
      </label>
      <input
        id={id}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        disabled={disabled}
        data-testid="replace-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onReplace(file);
          e.target.value = "";
        }}
      />
    </div>
  );
}
