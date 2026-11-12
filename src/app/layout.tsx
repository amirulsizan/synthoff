import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { CSP_META } from "@/lib/privacy/csp";
import { Providers } from "@/components/layout/providers";
import { AppShell } from "@/components/layout/app-shell";

export const metadata: Metadata = {
  title: "PixelProof: image metadata and provenance checker",
  description:
    "See why an image might get an AI label. PixelProof reads C2PA, IPTC, EXIF and XMP metadata in your browser, without uploading the file.",
  applicationName: "PixelProof",
  referrer: "no-referrer",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fcfcfd" },
    { media: "(prefers-color-scheme: dark)", color: "#111114" },
  ],
};

const isProd = process.env.NODE_ENV === "production";

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Strict CSP for the static build. connect-src 'self' prevents any cross-origin upload. */}
        {isProd && <meta httpEquiv="Content-Security-Policy" content={CSP_META} />}
      </head>
      <body className="min-h-full">
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
