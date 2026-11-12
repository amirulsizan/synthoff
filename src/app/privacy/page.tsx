import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { pageMetadata } from "@/lib/page-metadata";
import { CREDITS, SITE } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Privacy Policy",
  description: "SynthOff processes every image in your browser. No uploads, no cookies, no analytics and no accounts. Here is exactly what is and isn't stored.",
  path: "/privacy/",
});

const UPDATED = "13 November 2026";

const SECTIONS: { h: string; p: string[] }[] = [
  {
    h: "Your images never leave your device",
    p: [
      `Every ${SITE.name} tool reads, cleans, converts and inspects files inside your browser tab, using the browser's own APIs and WebAssembly. There is no upload endpoint, server-side processing, account or database.`,
      "The site's Content Security Policy only allows connections back to this website, and a runtime guard blocks any request that tries to send file data, even to this website.",
    ],
  },
  {
    h: "No cookies, analytics or ads",
    p: [
      `${SITE.name} sets no cookies and runs no analytics, advertising or tracking scripts. The only thing stored in your browser is your light or dark theme preference. Images and results exist in memory until you close the tab or press Clear session.`,
    ],
  },
  {
    h: "Hosting",
    p: [
      "The site is served by Netlify. Like any web host, Netlify may keep standard server logs, such as IP address, browser type and the pages requested, for security and reliability. Those logs never contain your images, because images are never sent.",
    ],
  },
  {
    h: "Optional SynthID check",
    p: [
      "Inspect Image can link to Google's SynthID Detector. Nothing is sent unless you choose to open Google's site and upload the image there yourself, in which case Google's terms and privacy policy apply.",
    ],
  },
  {
    h: "Contact",
    p: [`${SITE.name} is developed by ${CREDITS.author.name} and powered by ${CREDITS.publisher.name}. For privacy questions, get in touch through ${CREDITS.author.name}\u2019s website.`],
  },
];

export default function PrivacyPage() {
  return (
    <article className="max-w-3xl space-y-8">
      <PageHeader icon={ShieldCheck} title="Privacy Policy" description={`Last updated ${UPDATED}. In short: your files stay on your device.`} />
      {SECTIONS.map((s) => (
        <section key={s.h} className="space-y-2">
          <h2 className="text-base font-semibold">{s.h}</h2>
          {s.p.map((t) => <p key={t} className="text-sm leading-relaxed text-muted-foreground">{t}</p>)}
        </section>
      ))}
      <p className="text-sm"><Link href="/" className="font-medium underline underline-offset-4">Back to the tools</Link></p>
    </article>
  );
}
