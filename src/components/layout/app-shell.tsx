"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowRightLeft, Eraser, FingerprintPattern, Loader2, ScanSearch, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useSession } from "@/components/session/session-provider";
import { FORMAT_LABEL } from "@/lib/processing/format";
import { cn } from "@/lib/utils";
import { PrivacyIndicator } from "./privacy-indicator";
import { ThemeToggle } from "./theme-toggle";
import { ErrorBoundary } from "./error-boundary";
import { BrandMark } from "./brand-mark";

export const NAV = [
  { href: "/", label: "Synth Off", short: "Synth Off", hint: "Strip everything, disrupt pixels", icon: FingerprintPattern },
  { href: "/cleaner", label: "Metadata Cleaner", short: "Cleaner", hint: "Remove selected metadata", icon: Eraser },
  { href: "/inspect", label: "Inspect Image", short: "Inspect", hint: "Read C2PA, IPTC, EXIF and XMP", icon: ScanSearch },
  { href: "/convert", label: "Convert", short: "Convert", hint: "WebP, PSD and AI to PNG/JPG", icon: ArrowRightLeft },
] as const;

function useActive() {
  const pathname = usePathname().replace(/\/$/, "") || "/";
  return (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));
}

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 px-1" aria-label="SynthOff home">
      <BrandMark />
      <span className="text-[15px] font-semibold tracking-tight">Synth<span className="text-[#ff5a36]">Off</span></span>
    </Link>
  );
}

function SidebarNav() {
  const isActive = useActive();
  return (
    <nav className="flex flex-col gap-1" aria-label="Main">
      {NAV.map(({ href, label, hint, icon: Icon }) => {
        const active = isActive(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group flex items-center gap-3 rounded-lg px-2 py-2 transition-colors",
              active ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
            )}
          >
            <span className={cn("grid size-8 shrink-0 place-items-center rounded-md border transition-colors", active ? "border-foreground/15 bg-background text-foreground shadow-xs" : "border-transparent bg-transparent")}>
              <Icon className="size-4" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className={cn("block text-sm", active && "font-medium")}>{label}</span>
              <span className="block truncate text-[11px] text-muted-foreground">{hint}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

function MobileTabs() {
  const isActive = useActive();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Tools">
      {NAV.map(({ href, short, icon: Icon }) => {
        const active = isActive(href);
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cn("flex flex-col items-center gap-1 py-2.5 text-[11px]", active ? "font-medium text-foreground" : "text-muted-foreground")}>
            <Icon className="size-5" aria-hidden />
            {short}
          </Link>
        );
      })}
    </nav>
  );
}

function useClear() {
  const { clearSession } = useSession();
  return () => {
    clearSession();
    toast.success("Session cleared", { description: "Images, previews and worker memory were released." });
  };
}

/** The image shared by all three tools. */
function SessionCard() {
  const { original, cleaned } = useSession();
  const clear = useClear();
  if (!original) {
    return <p className="rounded-lg border border-dashed px-3 py-3 text-xs leading-relaxed text-muted-foreground">No image loaded. The image you open is shared by Synth Off, Cleaner and Inspect.</p>;
  }
  const f = original.report?.file;
  return (
    <div className="space-y-2.5 rounded-lg border bg-card p-2.5" data-testid="session-card">
      <div className="flex items-center gap-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element -- local blob: URL */}
        <img src={original.url} alt="" className="size-9 shrink-0 rounded-md border bg-checker object-cover" />
        <div className="min-w-0">
          <p className="truncate text-xs font-medium" title={original.name}>{original.name}</p>
          <p className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
            {original.status === "inspecting" && <Loader2 className="size-3 animate-spin" aria-hidden />}
            {original.status === "inspecting" ? "Reading…" : original.status === "error" ? "Could not read" : f ? `${FORMAT_LABEL[f.format]}${f.width ? ` · ${f.width}×${f.height}` : ""}` : ""}
            {cleaned && original.status === "ready" ? " · copy ready" : ""}
          </p>
        </div>
      </div>
      <Button variant="ghost" size="xs" className="w-full justify-center text-muted-foreground" onClick={clear}>
        <Trash2 /> Clear session
      </Button>
    </div>
  );
}

export function AppShell({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const { original } = useSession();
  const clear = useClear();
  return (
    <div className="flex min-h-svh">
      <aside className="sticky top-0 hidden h-svh w-64 shrink-0 flex-col gap-6 border-r border-sidebar-border bg-sidebar px-3 py-4 md:flex">
        <Logo />
        <div className="space-y-2">
          <p className="px-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Tools</p>
          <SidebarNav />
        </div>
        <div className="mt-auto space-y-3">
          <p className="px-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Current image</p>
          <SessionCard />
          <p className="px-2 text-[11px] text-muted-foreground" data-testid="sidebar-copyright" suppressHydrationWarning>
            © {new Date().getFullYear()} SynthOff
          </p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/70 md:px-8">
          <div className="md:hidden">
            <Logo />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <PrivacyIndicator compact />
            {original && (
              <Button variant="ghost" size="icon-sm" className="md:hidden" aria-label="Clear session" onClick={clear}>
                <Trash2 />
              </Button>
            )}
            <ThemeToggle />
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-10">
          <ErrorBoundary label="This page">{children}</ErrorBoundary>
        </main>
        {footer}
      </div>
      <MobileTabs />
    </div>
  );
}
