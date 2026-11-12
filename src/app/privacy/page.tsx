"use client";

import { useSyncExternalStore } from "react";
import { Cpu, FileLock2, HardDrive, Network, ShieldCheck, Waves } from "lucide-react";
import { PrivacyIndicator } from "@/components/layout/privacy-indicator";
import { usePrivacyStatus } from "@/hooks/use-network-log";
import { CSP_HEADER, CSP_META } from "@/lib/privacy/csp";
import { cspIsActive } from "@/lib/privacy/network-guard";
import { SYNTHID_EXPLANATION } from "@/lib/inspection/synthid";
import { GENERAL_LIMITATIONS, REPORT_DISCLAIMER } from "@/lib/pdf/report";
import { cn } from "@/lib/utils";

const noop = () => () => undefined;

function NetworkLog() {
  const { events, crossOrigin, blocked, installed } = usePrivacyStatus();
  const cspActive = useSyncExternalStore(noop, cspIsActive, () => false);
  const withBody = events.filter((e) => e.kind === "fetch" || e.kind === "xhr" || e.kind === "beacon");
  return (
    <div className="space-y-3">
      <div className="grid gap-2 text-sm sm:grid-cols-4">
        {([
          ["Runtime guard", installed ? "Active" : "Not active", installed],
          ["Content Security Policy", cspActive ? "Active" : "Production builds only", cspActive],
          ["Cross-origin requests", String(crossOrigin.length), crossOrigin.length === 0],
          ["Blocked requests", String(blocked.length), blocked.length === 0],
        ] as const).map(([k, v, ok]) => (
          <div key={k} className="rounded-lg border bg-card px-3 py-2">
            <p className="text-xs text-muted-foreground">{k}</p>
            <p className={cn("font-medium", ok ? "text-status-local" : "text-status-detected")} data-testid={`privacy-${k.toLowerCase().replace(/\s+/g, "-")}`}>{v}</p>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {events.length} network events since this page loaded, {withBody.length} from scripts (fetch/XHR/beacon). Expected traffic is limited to this site&apos;s own static files (JavaScript chunks, styles, fonts and the C2PA WebAssembly binary).
      </p>
      <div className="max-h-72 overflow-auto rounded-lg border bg-card">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-muted text-left text-muted-foreground">
            <tr><th className="px-3 py-1.5 font-medium">Type</th><th className="px-3 py-1.5 font-medium">Method</th><th className="px-3 py-1.5 font-medium">URL</th><th className="px-3 py-1.5 font-medium">Origin</th></tr>
          </thead>
          <tbody>
            {[...events].reverse().map((e, i) => (
              <tr key={i} className="border-t">
                <td className="px-3 py-1">{e.kind}{e.initiator ? ` · ${e.initiator}` : ""}</td>
                <td className="px-3 py-1">{e.method ?? "GET"}</td>
                <td className="max-w-[420px] truncate px-3 py-1 font-mono" title={e.url}>{typeof location === "undefined" ? e.url : e.url.replace(location.origin, "")}</td>
                <td className={cn("px-3 py-1", e.blocked ? "text-status-detected" : e.sameOrigin ? "text-muted-foreground" : "text-status-detected")}>
                  {e.blocked ? `Blocked (${e.reason})` : e.sameOrigin ? "Same origin" : "Cross-origin"}
                </td>
              </tr>
            ))}
            {!events.length && <tr><td colSpan={4} className="px-3 py-4 text-center text-muted-foreground">No events recorded.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function PrivacyPage() {
  return (
    <div className="space-y-10">
      <header className="space-y-3">
        <PrivacyIndicator />
        <h1 className="text-2xl font-semibold tracking-tight">Privacy &amp; About</h1>
        <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
          PixelProof is a static web application. The server only delivers the app&apos;s own files; there is no backend, no database, no account, no analytics and no upload endpoint. Every inspection, cleaning operation, hash and report is computed in this browser tab.
        </p>
      </header>

      <section className="grid gap-4 md:grid-cols-3">
        {[
          { Icon: FileLock2, t: "Read locally", d: "Files are opened with the File API. Bytes are passed to Web Workers with postMessage (transferred, not copied to any server)." },
          { Icon: Cpu, t: "Processed in workers", d: "EXIF, IPTC and XMP parsers, the cleaner and pixel analysis run in dedicated Web Workers. The C2PA SDK runs as WebAssembly in its own worker." },
          { Icon: Network, t: "No outbound connections", d: "A Content Security Policy with connect-src 'self' and form-action 'none' stops connections to other servers. A runtime guard additionally blocks any request carrying binary data." },
          { Icon: HardDrive, t: "Nothing stored", d: "Images exist only in memory as Blobs and temporary object URLs, which are revoked when replaced or when you clear the session. Optional history stores summaries only, never image data." },
          { Icon: ShieldCheck, t: "Remote manifests never fetched", d: "C2PA remote manifests, OCSP and trust-list downloads are disabled, so reading credentials never reveals your image's identifiers to a third party." },
          { Icon: Waves, t: "Works offline", d: "After the first visit, a service worker caches the app's own files, so inspection keeps working without a connection." },
        ].map(({ Icon, t, d }) => (
          <div key={t} className="rounded-xl border bg-card p-4">
            <Icon className="size-4 text-muted-foreground" aria-hidden />
            <h2 className="mt-2 text-sm font-semibold">{t}</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{d}</p>
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Live network log</h2>
        <p className="max-w-3xl text-sm text-muted-foreground">
          You can check this yourself. The table lists every network request this tab has made since it loaded. You can also keep your browser&apos;s developer tools open on the Network tab while you inspect an image.
        </p>
        <NetworkLog />
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Content Security Policy</h2>
        <p className="text-sm text-muted-foreground">Delivered as a &lt;meta&gt; tag in production builds, and as an HTTP header by the provided hosting configurations:</p>
        <pre className="overflow-x-auto rounded-lg border bg-card p-3 text-xs leading-relaxed whitespace-pre-wrap">{CSP_META.split("; ").join(";\n")}</pre>
        <p className="text-xs text-muted-foreground">Header form additionally sets: {CSP_HEADER.replace(CSP_META, "").replace(/^;\s*/, "")}</p>
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <div className="space-y-2">
          <h2 className="text-base font-semibold">About SynthID</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">{SYNTHID_EXPLANATION}</p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            On its own, PixelProof reports SynthID as <strong>verification unavailable</strong>. It never infers a result from metadata and never shows a confidence score. If you choose, the SynthID module links to Google&apos;s official SynthID Detector and the Gemini app. You upload the image there yourself (PixelProof sends nothing), then record Google&apos;s answer, which is labelled as recorded by you everywhere it appears.
          </p>
        </div>
        <div className="space-y-2">
          <h2 className="text-base font-semibold">What PixelProof does and doesn&apos;t do</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
            <li>It reads the metadata and provenance data in your files and explains what it means.</li>
            <li>It is not an AI detector. It reports declarations and records; it does not judge pixels.</li>
            <li>It is not a watermark-removal tool, and it does not alter, remove or forge Content Credentials.</li>
            <li>It does not predict or guarantee how Facebook, Instagram or any platform will label an image.</li>
          </ul>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-base font-semibold">Technical limitations</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
          {GENERAL_LIMITATIONS.map((l) => <li key={l}>{l}</li>)}
          <li>The runtime network guard covers this page&apos;s main thread. Worker scripts are covered by the Content Security Policy when it is delivered as an HTTP header (see the deployment guide).</li>
        </ul>
        <p className="rounded-lg border bg-card p-3 text-sm">{REPORT_DISCLAIMER}</p>
      </section>
    </div>
  );
}
