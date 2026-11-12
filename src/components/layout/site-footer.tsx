import Link from "next/link";
import { CREDITS, SITE } from "@/lib/site";

const year = new Date().getFullYear();
const link = "font-medium text-foreground/80 underline-offset-4 hover:text-foreground hover:underline";

/** Footer: pages on the left, credits on the right. The copyright sits in the sidebar (and here on phones). */
export function SiteFooter() {
  return (
    <footer className="border-t pb-20 md:pb-0" data-testid="site-footer">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-4 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between md:px-8">
        <nav aria-label="Footer" className="flex items-center gap-4" data-testid="footer-pages">
          <Link href="/about/" className={link}>About</Link>
          <Link href="/privacy/" className={link}>Privacy policy</Link>
        </nav>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="footer-credits">
          <span>
            Dev by{" "}
            <a href={CREDITS.author.url} target="_blank" rel="author noopener" className={link}>{CREDITS.author.name}</a>
          </span>
          <span aria-hidden>·</span>
          <span>
            Powered by{" "}
            <a href={CREDITS.publisher.url} target="_blank" rel="noopener" className={link}>{CREDITS.publisher.name}</a>
          </span>
        </p>
        {/* Phones have no sidebar, so the copyright lives here on small screens. */}
        <p className="md:hidden">© {year} {SITE.name}</p>
      </div>
    </footer>
  );
}
