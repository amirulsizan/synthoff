import type { MetadataRoute } from "next";
import { PAGES, absoluteUrl } from "@/lib/site";

export const dynamic = "force-static";

// The site is rebuilt on every content change, so the build time is the last modification.
const lastModified = new Date();

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map((p) => ({ url: absoluteUrl(p.path), lastModified, changeFrequency: "monthly", priority: p.priority }));
}
