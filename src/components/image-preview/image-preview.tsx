"use client";

import { useState } from "react";
import { ImageOff } from "lucide-react";
import { cn } from "@/lib/utils";

/** Displays an image from a local object URL. */
export function ImagePreview({ url, alt, className, label }: { url: string; alt: string; className?: string; label?: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const failed = failedUrl === url;
  return (
    <figure className={cn("relative overflow-hidden rounded-lg border bg-checker", className)}>
      {label && (
        <figcaption className="absolute left-2 top-2 z-10 rounded-md bg-background/85 px-2 py-0.5 text-xs font-medium shadow-xs backdrop-blur">
          {label}
        </figcaption>
      )}
      {failed ? (
        <div className="flex aspect-[4/3] flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
          <ImageOff className="size-6" aria-hidden />
          Your browser cannot display this format. Metadata inspection still works.
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- local blob: URL, next/image does not apply
        <img
          src={url}
          alt={alt}
          onError={() => setFailedUrl(url)}
          className="mx-auto block max-h-[420px] w-auto max-w-full object-contain"
          draggable={false}
        />
      )}
    </figure>
  );
}
