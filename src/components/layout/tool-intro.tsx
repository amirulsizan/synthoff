import type { LucideIcon } from "lucide-react";

/**
 * Short explainer under the empty-state drop zone. It is static HTML, so it
 * also gives search engines real content for each tool.
 */
export function ToolIntro({ heading, points }: { heading: string; points: { icon: LucideIcon; title: string; text: string }[] }) {
  return (
    <section className="space-y-4 pt-2" aria-labelledby="tool-intro">
      <h2 id="tool-intro" className="text-sm font-semibold">{heading}</h2>
      <div className="grid gap-3 md:grid-cols-3">
        {points.map(({ icon: Icon, title, text }) => (
          <div key={title} className="space-y-2 rounded-xl border bg-card p-4">
            <span className="grid size-8 place-items-center rounded-lg border bg-background"><Icon className="size-4" aria-hidden /></span>
            <h3 className="text-sm font-medium">{title}</h3>
            <p className="text-xs leading-relaxed text-muted-foreground">{text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
