"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ImageUp, Lock } from "lucide-react";
import { cn } from "@/lib/utils";

interface DropZoneProps {
  onFile?: (file: File) => void;
  /** Multi-file mode: receives every selected or dropped file. */
  onFiles?: (files: File[]) => void;
  /** Overrides the default image accept list. */
  accept?: string;
  title?: string;
  hint?: string;
  compact?: boolean;
  disabled?: boolean;
  /** Listen for pasted images while mounted. */
  acceptPaste?: boolean;
  testId?: string;
}

export const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,image/tiff,image/heic,image/heif,image/avif,.jpg,.jpeg,.png,.webp,.gif,.tif,.tiff,.heic,.heif,.avif";

/**
 * Drag-and-drop / file-picker. Files are read with the File API only; there is
 * no <form>, no upload endpoint, and no network request.
 */
export function DropZone({ onFile, onFiles, accept = ACCEPT, title, hint, compact, disabled, acceptPaste, testId = "file-input" }: DropZoneProps) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  const pick = useCallback(
    (files: FileList | null | undefined) => {
      if (disabled || !files?.length) return;
      if (onFiles) onFiles([...files]);
      else onFile?.(files[0]);
    },
    [onFile, onFiles, disabled],
  );

  useEffect(() => {
    if (!acceptPaste || disabled) return;
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
      if (!files.length) return;
      if (onFiles) onFiles(files);
      else onFile?.(files[0]);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [acceptPaste, disabled, onFile, onFiles]);

  return (
    <label
      htmlFor={id}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        pick(e.dataTransfer.files);
      }}
      className={cn(
        "group relative flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border border-dashed bg-card text-center transition-colors",
        compact ? "px-4 py-6" : "px-6 py-14",
        over ? "border-foreground/40 bg-accent" : "hover:border-foreground/25 hover:bg-accent/40",
        disabled && "pointer-events-none opacity-60",
      )}
    >
      <span className="grid size-11 place-items-center rounded-full border bg-background shadow-xs">
        <ImageUp className="size-5 text-muted-foreground" aria-hidden />
      </span>
      <span className="space-y-1">
        <span className="block text-sm font-medium">{title ?? "Drop an image here, or click to choose"}</span>
        <span className="block text-xs text-muted-foreground">
          {hint ?? "JPEG, PNG, WebP fully supported · HEIC, AVIF, TIFF, GIF best-effort · up to 200 MB"}
        </span>
      </span>
      {!compact && (
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <Lock className="size-3" aria-hidden /> Read locally with the File API. Never uploaded.
        </span>
      )}
      <input
        ref={input}
        id={id}
        data-testid={testId}
        type="file"
        accept={accept}
        multiple={!!onFiles}
        className="sr-only"
        disabled={disabled}
        onChange={(e) => {
          pick(e.target.files);
          e.target.value = "";
        }}
      />
    </label>
  );
}
