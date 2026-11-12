"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Eraser, Loader2, ScanSearch, ShieldCheck } from "lucide-react";
import { DropZone } from "@/components/uploader/drop-zone";
import { useSession } from "@/components/session/session-provider";
import { ModuleCatalog } from "@/components/dashboard/module-catalog";
import { RecentInspections } from "@/components/dashboard/recent-inspections";
import { PrivacyIndicator } from "@/components/layout/privacy-indicator";
import { StatusBadge } from "@/components/inspection-results/status-badge";
import { ASSESSMENT_LABEL } from "@/types/inspection";
import { buttonVariants } from "@/components/ui/button";

function ProcessingStatus() {
  const { original, cleaned } = useSession();
  if (!original) {
    return <p className="text-sm text-muted-foreground">No image in this session. Drop one above to start an inspection.</p>;
  }
  return (
    <ul className="space-y-2 text-sm">
      <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2.5">
        <span className="min-w-0 truncate font-medium">{original.name}</span>
        {original.status === "inspecting" ? (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" />{original.progress?.step ?? "Inspecting"}</span>
        ) : original.status === "error" ? (
          <span className="text-xs text-destructive">{original.error}</span>
        ) : (
          <span className="text-xs text-muted-foreground">{original.report && ASSESSMENT_LABEL[original.report.summary.assessment]}</span>
        )}
      </li>
      {original.report && (
        <li className="flex flex-wrap gap-1.5">
          {original.report.modules.map((m) => (
            <span key={m.id} className="inline-flex items-center gap-1.5 rounded-md border bg-card px-2 py-1 text-xs">
              {m.title.split(" (")[0]} <StatusBadge status={m.status} />
            </span>
          ))}
        </li>
      )}
      {cleaned && (
        <li className="flex items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2.5">
          <span className="truncate">{cleaned.name}</span>
          <span className="text-xs text-muted-foreground">Cleaned copy · {cleaned.status === "ready" ? "ready" : cleaned.status}</span>
        </li>
      )}
      <li className="flex flex-wrap gap-2 pt-1">
        <Link href="/inspect" className={buttonVariants({ size: "sm" })}>Open inspection <ArrowRight /></Link>
        <Link href="/cleaner" className={buttonVariants({ size: "sm", variant: "outline" })}><Eraser /> Metadata cleaner</Link>
      </li>
    </ul>
  );
}

export default function DashboardPage() {
  const { loadOriginal } = useSession();
  const router = useRouter();
  return (
    <div className="space-y-10">
      <section className="relative space-y-6">
        <div aria-hidden className="bg-grid-fade pointer-events-none absolute inset-x-0 -top-8 h-56" />
        <div className="relative space-y-3">
          <PrivacyIndicator />
          <h1 className="max-w-2xl text-3xl font-semibold tracking-tight text-balance md:text-4xl">
            Check what your image says about itself before you post it.
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-pretty text-muted-foreground">
            PixelProof reads the Content Credentials, IPTC, EXIF and XMP data in an image file and explains which parts could lead a platform to label it as AI. You can also save a copy with personal metadata removed. It all runs in your browser.
          </p>
        </div>
        <div className="relative">
          <DropZone
            acceptPaste
            onFile={(f) => {
              void loadOriginal(f);
              router.push("/inspect");
            }}
          />
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-3 lg:col-span-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><ScanSearch className="size-4" /> Inspection workspace</h2>
          <ProcessingStatus />
          <RecentInspections />
        </div>
        <div className="space-y-3 lg:col-span-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="size-4" /> Inspection modules</h2>
          <ModuleCatalog />
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {[
          ["Several signals, checked separately", "Platforms can read C2PA and IPTC data and may also look for invisible watermarks. PixelProof checks everything it can on your device and tells you what it can't check."],
          ["We don't guess about SynthID", "SynthID is hidden in the pixels, and Google's detector only runs on Google's servers. PixelProof shows it as “verification unavailable” unless you check it with Google and record the answer."],
          ["Nothing is uploaded", "There's no account and no server-side processing. Your browser reads the file directly, and the site's security policy blocks connections to other servers."],
        ].map(([t, d]) => (
          <div key={t} className="rounded-xl border bg-card p-4">
            <h3 className="text-sm font-semibold">{t}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{d}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
