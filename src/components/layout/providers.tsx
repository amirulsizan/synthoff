"use client";

import { useEffect, type ReactNode } from "react";
import { ThemeProvider } from "next-themes";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { SessionProvider } from "@/components/session/session-provider";
import { installNetworkGuard } from "@/lib/privacy/network-guard";

// Install the guard as early as possible on the client (module evaluation).
if (typeof window !== "undefined") installNetworkGuard();

function ServiceWorkerRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch(() => undefined);
  }, []);
  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <TooltipProvider>
        <SessionProvider>
          {children}
          <ServiceWorkerRegistration />
          <Toaster position="bottom-right" mobileOffset={{ bottom: 84 }} />
        </SessionProvider>
      </TooltipProvider>
    </ThemeProvider>
  );
}
