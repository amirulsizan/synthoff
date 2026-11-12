import { cn } from "@/lib/utils";

/** SynthOff mark: a waveform with a slash through it. Adapts to the theme. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden>
      <rect width="32" height="32" rx="8" className="fill-primary" />
      <path d="M6 16.5c1.6-4.2 3.4-4.2 5 0s3.4 4.2 5 0 3.4-4.2 5 0 3.4 4.2 5 0" fill="none" strokeWidth="2.2" strokeLinecap="round" className="stroke-primary-foreground" />
      <path d="M9.5 24.5 22.5 7.5" strokeWidth="5.5" strokeLinecap="round" className="stroke-primary" />
      <path d="M9.5 24.5 22.5 7.5" strokeWidth="2.4" strokeLinecap="round" stroke="#ff5a36" />
    </svg>
  );
}
