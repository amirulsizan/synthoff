import Link from "next/link";
import { Info } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { JsonLd } from "@/components/seo/json-ld";
import { pageMetadata } from "@/lib/page-metadata";
import { ids } from "@/lib/seo/json-ld";
import { TOOLS, TOOL_ORDER } from "@/lib/seo/tools";
import { CREDITS, SITE, absoluteUrl } from "@/lib/site";

const DESCRIPTION =
  "SynthOff is a set of free image tools that run entirely in your browser. Remove metadata and Content Credentials, inspect AI labels, and convert to WebP, PNG or JPG. Your files are never uploaded.";

export const metadata = pageMetadata({ title: "About SynthOff", description: DESCRIPTION, path: "/about/" });

const link = "font-medium text-foreground underline underline-offset-4";

export default function AboutPage() {
  return (
    <article className="max-w-3xl space-y-10">
      <PageHeader icon={Info} title="About SynthOff" description="Most image tools ask you to upload your files. SynthOff never does." />

      <section className="space-y-3">
        <h2 className="text-base font-semibold">What SynthOff is</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          SynthOff is a free toolkit for the hidden side of images: the metadata, labels and credentials that travel inside a file. It has four tools.
        </p>
        <ul className="grid gap-3 sm:grid-cols-2">
          {TOOL_ORDER.map((k) => (
            <li key={k}>
              <Link href={TOOLS[k].path} className="block h-full rounded-xl border bg-card p-4 transition-colors hover:bg-accent/40">
                <span className="block text-sm font-medium">{TOOLS[k].name}</span>
                <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{TOOLS[k].features[0]}.</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Why it exists</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          A photo can carry your GPS location, your name and your camera&apos;s serial number. An AI image can carry labels that platforms read and act on. Most people never see any of it.
        </p>
        <p className="text-sm leading-relaxed text-muted-foreground">
          SynthOff shows you what is inside a file, lets you remove what you don&apos;t want to share, and converts files without sending them anywhere.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">How it stays private</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Every tool runs inside your browser tab. The heavy work uses WebAssembly builds of proven libraries, served from this website. There is no upload endpoint, no account and no database, and the site blocks connections to any other server. Read the <Link href="/privacy/" className={link}>privacy policy</Link> for the details.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">What it doesn&apos;t do</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          SynthOff doesn&apos;t detect AI from pixels. It reads what a file declares. It can&apos;t confirm whether an invisible watermark such as SynthID is still present after cleaning. And removing metadata doesn&apos;t change platform rules: if an image uses AI, you may still need to disclose it.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Who makes it</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          SynthOff is developed by{" "}
          <a href={CREDITS.author.url} target="_blank" rel="author noopener" className={link}>{CREDITS.author.name}</a>, a digital media entrepreneur based in Bangladesh. It is powered by{" "}
          <a href={CREDITS.publisher.url} target="_blank" rel="noopener" className={link}>{CREDITS.publisher.name}</a>, a youth-focused digital news and storytelling platform.
        </p>
      </section>

      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "AboutPage",
          "@id": `${absoluteUrl("/about/")}#page`,
          url: absoluteUrl("/about/"),
          name: `About ${SITE.name}`,
          description: DESCRIPTION,
          isPartOf: { "@id": ids.website() },
          about: { "@id": ids.website() },
          author: { "@id": ids.author() },
          publisher: { "@id": ids.publisher() },
        }}
      />
    </article>
  );
}
