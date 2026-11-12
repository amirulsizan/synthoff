/**
 * Brand and SEO facts in one place. The public URL is NEXT_PUBLIC_SITE_URL,
 * which next.config.ts defaults to the production domain (kept out of src/
 * so the privacy checks can forbid hard-coded hosts here).
 * On Netlify, CONTEXT is "production" only for the live site; deploy previews
 * and branch deploys are marked noindex.
 */
const configured = process.env.NEXT_PUBLIC_SITE_URL ?? "";

export const SITE_URL_CONFIGURED = configured !== "";
export const SITE_URL = new URL((configured || "http://localhost:3000").replace(/\/+$/, "") + (process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/");
export const INDEXABLE = !process.env.CONTEXT || process.env.CONTEXT === "production";

export const SITE = {
  name: "SynthOff",
  tagline: "Strip, clean and check AI image metadata",
  description:
    "Free, private image tools. Strip all metadata and Content Credentials with Synth Off, remove selected metadata losslessly, inspect C2PA, IPTC, EXIF and XMP, or convert to WebP, PNG and JPG. Runs in your browser; nothing is uploaded.",
  keywords: [
    "AI image metadata",
    "AI image checker",
    "C2PA checker",
    "Content Credentials",
    "remove Content Credentials",
    "remove image metadata",
    "EXIF remover",
    "remove GPS from photo",
    "IPTC digital source type",
    "XMP viewer",
    "SynthID",
    "AI label Facebook",
    "Made with AI label",
    "JPG to WebP",
    "PNG to WebP",
    "PSD to PNG",
    "AI to PNG",
  ],
  locale: "en_US",
  themeLight: "#fcfcfd",
  themeDark: "#111114",
} as const;

/** Indexable pages, in sitemap order. */
export const PAGES = [
  { path: "/", priority: 1 },
  { path: "/cleaner/", priority: 0.8 },
  { path: "/inspect/", priority: 0.8 },
  { path: "/convert/", priority: 0.8 },
  { path: "/about/", priority: 0.5 },
  { path: "/privacy/", priority: 0.3 },
] as const;

export const absoluteUrl = (path: string) => new URL(path.replace(/^\//, ""), SITE_URL).toString();

/**
 * Credits shown in the footer and in structured data. These are plain links
 * the visitor may follow; nothing is ever fetched from them.
 */
export const CREDITS = {
  author: { name: "Amirul Sizan", url: "https://amirulsizan.com/" },
  publisher: { name: "Bongo Wiki", url: "https://bongowiki.com/" },
} as const;
