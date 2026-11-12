import { ChevronRight } from "lucide-react";
import { TOOLS, type ToolKey } from "@/lib/seo/tools";
import { toolJsonLd } from "@/lib/seo/json-ld";
import { JsonLd } from "./json-ld";

/** Visible FAQ for a tool plus its structured data (same source). */
export function ToolFaq({ tool }: { tool: ToolKey }) {
  const t = TOOLS[tool];
  return (
    <section className="mt-14 space-y-4" aria-labelledby={`faq-${tool}`}>
      <h2 id={`faq-${tool}`} className="text-base font-semibold">Frequently asked questions</h2>
      <div className="divide-y rounded-xl border bg-card">
        {t.faq.map((f) => (
          <details key={f.q} className="group px-4 py-3">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
              <h3>{f.q}</h3>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden />
            </summary>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.a}</p>
          </details>
        ))}
      </div>
      <JsonLd data={toolJsonLd(tool)} />
    </section>
  );
}
