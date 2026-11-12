import type { Metadata } from "next";
import { SITE } from "./site";
import { TOOLS, type ToolKey } from "./seo/tools";

const image = (url: string, alt: string) => ({ url, width: 1200, height: 630, alt });

/** Title, description, canonical, Open Graph and Twitter for one page. */
export function pageMetadata({ title, description, path, ogImage = "/opengraph-image.png", absoluteTitle = false }: { title: string; description: string; path: string; ogImage?: string; absoluteTitle?: boolean }): Metadata {
  const full = absoluteTitle ? title : `${title} | ${SITE.name}`;
  // A page-level openGraph object replaces the root one, so the image is set every time.
  const img = image(ogImage, full);
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: SITE.name, locale: SITE.locale, url: path, title: full, description, images: [img] },
    twitter: { card: "summary_large_image", title: full, description, images: [img] },
  };
}

export function toolMetadata(key: ToolKey): Metadata {
  const t = TOOLS[key];
  return pageMetadata({ title: t.title, description: t.description, path: t.path, ogImage: t.ogImage, absoluteTitle: t.absoluteTitle });
}
