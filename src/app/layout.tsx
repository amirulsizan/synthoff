import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { CSP_META } from "@/lib/privacy/csp";
import { Providers } from "@/components/layout/providers";
import { AppShell } from "@/components/layout/app-shell";
import { SiteFooter } from "@/components/layout/site-footer";
import { CREDITS, INDEXABLE, SITE, SITE_URL } from "@/lib/site";
import { siteJsonLd } from "@/lib/seo/json-ld";
import { JsonLd } from "@/components/seo/json-ld";

export const metadata: Metadata = {
  metadataBase: SITE_URL,
  title: {
    default: `${SITE.name}: ${SITE.tagline}`,
    template: `%s | ${SITE.name}`,
  },
  description: SITE.description,
  applicationName: SITE.name,
  authors: [{ name: CREDITS.author.name, url: CREDITS.author.url }],
  creator: CREDITS.author.name,
  publisher: CREDITS.publisher.name,
  keywords: [...SITE.keywords],
  category: "technology",
  referrer: "no-referrer",
  formatDetection: { telephone: false, email: false, address: false },
  alternates: { canonical: "/" },
  robots: INDEXABLE
    ? { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } }
    : { index: false, follow: false },
  openGraph: {
    type: "website",
    siteName: SITE.name,
    locale: SITE.locale,
    url: "/",
    title: `${SITE.name}: ${SITE.tagline}`,
    description: SITE.description,
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE.name}: ${SITE.tagline}`,
    description: SITE.description,
  },
  appleWebApp: { title: SITE.name, capable: true, statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: SITE.themeLight },
    { media: "(prefers-color-scheme: dark)", color: SITE.themeDark },
  ],
};

const isProd = process.env.NODE_ENV === "production";

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Strict CSP for the static build. connect-src 'self' prevents any cross-origin upload. */}
        {isProd && <meta httpEquiv="Content-Security-Policy" content={CSP_META} />}
        <JsonLd data={siteJsonLd()} />
      </head>
      <body className="min-h-full">
        <Providers>
          <AppShell footer={<SiteFooter />}>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
