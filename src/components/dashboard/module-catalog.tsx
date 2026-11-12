"use client";

import { useEffect, useState } from "react";
import { MODULE_CATALOG } from "@/lib/inspection/registry";

type Avail = "ready" | "on-demand" | "unavailable" | "checking";

function useCapabilities() {
  const [caps, setCaps] = useState<{ workers: boolean; offscreen: boolean; crypto: boolean; wasm: boolean; idb: boolean } | null>(null);
  useEffect(() => {
    // Capability probing must run on the client after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCaps({
      workers: typeof Worker !== "undefined",
      offscreen: typeof OffscreenCanvas !== "undefined",
      crypto: !!globalThis.crypto?.subtle,
      wasm: typeof WebAssembly !== "undefined",
      idb: typeof indexedDB !== "undefined",
    });
  }, []);
  return caps;
}

export function ModuleCatalog() {
  const caps = useCapabilities();
  const availability = (id: string): Avail => {
    if (!caps) return "checking";
    if (id === "synthid") return "unavailable";
    if (id === "c2pa") return caps.wasm ? "on-demand" : "unavailable";
    return "ready"; // falls back to the main thread when Workers are unavailable
  };
  const label: Record<Avail, string> = { ready: "Ready", "on-demand": "Loads on demand", unavailable: "Unavailable", checking: "…" };
  const tone: Record<Avail, string> = {
    ready: "text-status-local",
    "on-demand": "text-status-unavailable",
    unavailable: "text-status-unsupported",
    checking: "text-muted-foreground",
  };
  return (
    <div className="space-y-4">
      <ul className="divide-y rounded-xl border bg-card">
        {MODULE_CATALOG.map((m) => {
          const a = availability(m.id);
          return (
            <li key={m.id} className="flex items-start gap-3 p-3.5">
              <span className="grid size-6 shrink-0 place-items-center rounded-md border bg-muted font-mono text-[11px] font-semibold text-muted-foreground">{m.letter}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">{m.title}</p>
                  <span className={`text-xs font-medium ${tone[a]}`}>{m.id === "synthid" ? "Opt-in Google check" : label[a]}</span>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">{m.description}</p>
              </div>
            </li>
          );
        })}
      </ul>
      {caps && (
        <ul className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
          {([
            ["Web Workers", caps.workers],
            ["OffscreenCanvas", caps.offscreen],
            ["Web Crypto", caps.crypto],
            ["WebAssembly", caps.wasm],
            ["IndexedDB", caps.idb],
          ] as const).map(([k, v]) => (
            <li key={k} className="flex items-center justify-between rounded-md border bg-card px-2.5 py-1.5">
              <span className="truncate text-muted-foreground">{k}</span>
              <span className={v ? "text-status-local" : "text-status-detected"}>{v ? "✓" : "✗"}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
