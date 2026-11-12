import Link from "next/link";
import { SearchX } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { TOOLS, TOOL_ORDER } from "@/lib/seo/tools";

// Override the site-wide "index, follow" so every robots tag on the 404 agrees.
export const metadata = { title: "Page not found", robots: { index: false, follow: true } };

export default function NotFound() {
  return (
    <div className="space-y-6">
      <PageHeader icon={SearchX} title="Page not found" description="That page doesn't exist. Try one of the tools instead." />
      <ul className="grid gap-3 sm:grid-cols-2">
        {TOOL_ORDER.map((k) => (
          <li key={k}>
            <Link href={TOOLS[k].path} className="block rounded-xl border bg-card p-4 transition-colors hover:bg-accent/40">
              <span className="block text-sm font-medium">{TOOLS[k].name}</span>
              <span className="block text-xs text-muted-foreground">{TOOLS[k].description}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
