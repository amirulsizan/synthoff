import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** Shared title block for the three tools. */
export function PageHeader({ icon: Icon, title, description, actions }: { icon: LucideIcon; title: string; description: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl border bg-card shadow-xs">
          <Icon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 space-y-1">
          <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{title}</h1>
          <p className="max-w-2xl text-sm leading-relaxed text-pretty text-muted-foreground">{description}</p>
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
