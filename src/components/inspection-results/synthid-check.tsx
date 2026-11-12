"use client";

import { useState } from "react";
import { ExternalLink, ShieldAlert, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useSession } from "@/components/session/session-provider";
import { OFFICIAL_SYNTHID_CHECKERS, SYNTHID_VERDICT_LABEL, getSynthIdVerification } from "@/lib/inspection/synthid";
import type { SynthIdChecker, SynthIdVerdict } from "@/types/inspection";
import { formatDateTime } from "@/utils/format";
import { cn } from "@/lib/utils";

const VERDICTS: SynthIdVerdict[] = ["created-with-google-ai", "edited-with-google-ai", "not-detected", "inconclusive"];

/**
 * Opt-in handoff to Google's official SynthID checkers. PixelProof only opens
 * a link; the user uploads the image to Google themselves and records the
 * verdict here. No image data is sent by PixelProof.
 */
export function SynthIdCheck() {
  const { original, recordSynthId } = useSession();
  const report = original?.report;
  const recorded = report ? getSynthIdVerification(report) : null;
  const [ack, setAck] = useState(false);
  const [checker, setChecker] = useState<SynthIdChecker>("synthid-detector");
  const [verdict, setVerdict] = useState<SynthIdVerdict | null>(null);
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState(false);

  if (!report || !original) return null;

  if (recorded && !editing) {
    const c = OFFICIAL_SYNTHID_CHECKERS[recorded.checker];
    return (
      <div className="space-y-2 rounded-lg border bg-muted/40 p-3 text-sm" data-testid="synthid-recorded">
        <p className="font-medium">{SYNTHID_VERDICT_LABEL[recorded.verdict]}</p>
        <p className="text-xs text-muted-foreground">
          From {c.name} ({c.by}), recorded by you on {formatDateTime(recorded.recordedAt)}. PixelProof did not run this check and cannot confirm it.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="xs" variant="outline" onClick={() => setEditing(true)}>Change result</Button>
          <Button size="xs" variant="ghost" onClick={() => { recordSynthId(null); toast("SynthID result removed"); }}>
            <Trash2 /> Remove
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-lg border p-4" data-testid="synthid-check">
      <div className="space-y-1">
        <p className="text-sm font-semibold">Check with Google&apos;s official SynthID checker</p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          SynthID can only be read by Google&apos;s own detectors, which run on Google&apos;s servers. PixelProof won&apos;t send your image anywhere. If you want this check, upload the image to Google yourself and record the answer here.
        </p>
      </div>

      <div className="flex gap-2 rounded-md border border-status-detected/30 bg-status-detected/[0.06] p-3 text-xs leading-relaxed">
        <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-status-detected" aria-hidden />
        <div className="space-y-2">
          <p>
            This step leaves PixelProof&apos;s local-only processing: the image you upload is handled by Google under Google&apos;s terms and privacy policy. Google may require you to sign in, and may limit how many checks you can run.
          </p>
          <label className="flex items-center gap-2 font-medium">
            <Checkbox checked={ack} onCheckedChange={setAck} data-testid="synthid-ack" />
            I understand I will be uploading this image to Google myself
          </label>
        </div>
      </div>

      <ol className="space-y-3 text-sm">
        <li className="space-y-2">
          <p><span className="mr-1.5 font-mono text-xs text-muted-foreground">1</span>Open an official checker in a new tab:</p>
          <div className="flex flex-wrap gap-2 pl-5">
            {(Object.keys(OFFICIAL_SYNTHID_CHECKERS) as SynthIdChecker[]).map((id) => {
              const c = OFFICIAL_SYNTHID_CHECKERS[id];
              return (
                <a
                  key={id}
                  href={ack ? c.url : undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-disabled={!ack}
                  data-testid={`synthid-open-${id}`}
                  onClick={(e) => {
                    if (!ack) e.preventDefault();
                    else setChecker(id);
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors",
                    ack ? "hover:bg-accent" : "cursor-not-allowed opacity-50",
                  )}
                >
                  {c.name} <span className="font-normal text-muted-foreground">by {c.by}</span> <ExternalLink className="size-3" aria-hidden />
                </a>
              );
            })}
          </div>
        </li>
        <li>
          <span className="mr-1.5 font-mono text-xs text-muted-foreground">2</span>
          Upload <span className="font-medium break-all">{original.name}</span> there. {OFFICIAL_SYNTHID_CHECKERS[checker].how}
        </li>
        <li className="space-y-2">
          <p><span className="mr-1.5 font-mono text-xs text-muted-foreground">3</span>Record the result:</p>
          <div className="grid gap-2 pl-5 sm:grid-cols-2" role="radiogroup" aria-label="SynthID result">
            {VERDICTS.map((v) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={verdict === v}
                data-testid={`synthid-verdict-${v}`}
                onClick={() => setVerdict(v)}
                className={cn("rounded-md border px-3 py-2 text-left text-xs transition-colors", verdict === v ? "border-foreground/40 bg-accent font-medium" : "hover:bg-accent/50")}
              >
                {SYNTHID_VERDICT_LABEL[v]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 pl-5 text-xs">
            <span className="text-muted-foreground">Checked with</span>
            {(Object.keys(OFFICIAL_SYNTHID_CHECKERS) as SynthIdChecker[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setChecker(id)}
                aria-pressed={checker === id}
                className={cn("rounded-md border px-2 py-1", checker === id ? "border-foreground/40 bg-accent" : "hover:bg-accent/50")}
              >
                {OFFICIAL_SYNTHID_CHECKERS[id].name}
              </button>
            ))}
          </div>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 300))}
            placeholder="Optional: copy the checker's wording, e.g. which part was flagged"
            className="ml-5 h-8 w-[calc(100%-1.25rem)] rounded-md border bg-background px-2.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            aria-label="Note about the result"
          />
          <div className="flex gap-2 pl-5">
            <Button
              size="sm"
              disabled={!verdict}
              data-testid="synthid-save"
              onClick={() => {
                if (!verdict) return;
                recordSynthId({ verdict, checker, recordedAt: new Date().toISOString(), note: note.trim() || undefined });
                setEditing(false);
                toast.success("SynthID result recorded", { description: "The assessment, investigation and report now include it, labelled as recorded by you." });
              }}
            >
              Save result
            </Button>
            {editing && <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>}
          </div>
        </li>
      </ol>
    </div>
  );
}
