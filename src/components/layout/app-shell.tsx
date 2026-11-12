"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Columns2, Eraser, LayoutDashboard, Menu, ScanSearch, ShieldCheck, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useSession } from "@/components/session/session-provider";
import { cn } from "@/lib/utils";
import { PrivacyIndicator } from "./privacy-indicator";
import { ThemeToggle } from "./theme-toggle";
import { ErrorBoundary } from "./error-boundary";

export const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/inspect", label: "Inspect Image", icon: ScanSearch },
  { href: "/cleaner", label: "Metadata Cleaner", icon: Eraser },
  { href: "/compare", label: "Compare Images", icon: Columns2 },
  { href: "/privacy", label: "Privacy & About", icon: ShieldCheck },
] as const;

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 px-1">
      <span className="grid size-7 place-items-center rounded-lg bg-primary text-primary-foreground">
        <svg viewBox="0 0 16 16" className="size-4" aria-hidden>
          <rect x="2" y="2" width="5" height="5" rx="1" fill="currentColor" />
          <rect x="9" y="2" width="5" height="5" rx="1" fill="currentColor" opacity=".5" />
          <rect x="2" y="9" width="5" height="5" rx="1" fill="currentColor" opacity=".5" />
          <circle cx="11.3" cy="11.3" r="2.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </span>
      <span className="text-[15px] font-semibold tracking-tight">PixelProof</span>
    </Link>
  );
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-0.5" aria-label="Main">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors",
              active
                ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

function ClearSessionButton({ className }: { className?: string }) {
  const { clearSession, original, cleaned, compare } = useSession();
  const hasData = !!(original || cleaned || compare.a || compare.b);
  return (
    <Button
      variant="outline"
      size="sm"
      className={className}
      disabled={!hasData}
      onClick={() => {
        clearSession();
        toast.success("Session cleared", { description: "Images, previews and worker memory were released." });
      }}
    >
      <Trash2 /> Clear session
    </Button>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-svh">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar px-3 py-4 md:flex">
        <Logo />
        <div className="mt-6">
          <NavLinks />
        </div>
        <div className="mt-auto space-y-3 border-t border-sidebar-border pt-4 text-xs text-muted-foreground">
          <p className="leading-relaxed">
            Images are processed in this browser tab. Nothing is uploaded, stored, or logged.
          </p>
          <ClearSessionButton className="w-full" />
        </div>
      </aside>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button className="absolute inset-0 bg-black/40" aria-label="Close menu" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-sidebar px-3 py-4 shadow-xl">
            <div className="flex items-center justify-between">
              <Logo />
              <Button variant="ghost" size="icon-sm" aria-label="Close menu" onClick={() => setOpen(false)}>
                <X />
              </Button>
            </div>
            <div className="mt-6">
              <NavLinks onNavigate={() => setOpen(false)} />
            </div>
            <ClearSessionButton className="mt-auto w-full" />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/70 md:px-6">
          <Button variant="ghost" size="icon-sm" className="md:hidden" aria-label="Open menu" onClick={() => setOpen(true)}>
            <Menu />
          </Button>
          <div className="md:hidden">
            <Logo />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <PrivacyIndicator compact />
            <ClearSessionButton className="hidden sm:inline-flex md:hidden lg:inline-flex" />
            <ThemeToggle />
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-8">
          <ErrorBoundary label="This page">{children}</ErrorBoundary>
        </main>
        <footer className="border-t px-4 py-4 text-xs text-muted-foreground md:px-8">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
            <span>PixelProof runs entirely in your browser. Your images are never uploaded.</span>
            <span>It inspects files. It doesn&apos;t detect AI or remove watermarks.</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
