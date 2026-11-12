import { CREDITS, SITE, absoluteUrl } from "@/lib/site";
import { TOOLS, type ToolKey } from "./tools";

export const ids = {
  website: () => `${absoluteUrl("/")}#website`,
  publisher: () => `${absoluteUrl("/")}#publisher`,
  author: () => `${absoluteUrl("/")}#author`,
};

/** Site-wide graph: the website, its publisher and its author. */
export function siteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": ids.website(),
        name: SITE.name,
        url: absoluteUrl("/"),
        description: SITE.description,
        inLanguage: "en",
        publisher: { "@id": ids.publisher() },
        author: { "@id": ids.author() },
      },
      { "@type": "Organization", "@id": ids.publisher(), name: CREDITS.publisher.name, url: CREDITS.publisher.url },
      { "@type": "Person", "@id": ids.author(), name: CREDITS.author.name, url: CREDITS.author.url },
    ],
  };
}

/** Per-tool graph: the web app, its breadcrumb trail and its FAQ. */
export function toolJsonLd(key: ToolKey) {
  const t = TOOLS[key];
  const url = absoluteUrl(t.path);
  const crumbs = [{ name: SITE.name, url: absoluteUrl("/") }, ...(t.path === "/" ? [] : [{ name: t.name, url }])];
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        "@id": `${url}#app`,
        name: t.path === "/" ? `${SITE.name} – ${t.name}` : `${t.name} – ${SITE.name}`,
        url,
        description: t.description,
        applicationCategory: "MultimediaApplication",
        operatingSystem: "Any (runs in a web browser)",
        browserRequirements: "Requires JavaScript, Web Workers and WebAssembly",
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        featureList: t.features,
        isPartOf: { "@id": ids.website() },
        publisher: { "@id": ids.publisher() },
        author: { "@id": ids.author() },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: c.url })),
      },
      {
        "@type": "FAQPage",
        mainEntity: t.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
    ],
  };
}
