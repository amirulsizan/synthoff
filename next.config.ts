import type { NextConfig } from "next";

/**
 * SynthOff is exported as a fully static site (`out/`). There is no Node
 * server at runtime, no API routes and no server actions — so there is no
 * server-side code path that could receive an image.
 */
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || undefined;

/** Production domain. Override with NEXT_PUBLIC_SITE_URL (e.g. for a staging host). */
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://synthoff.com";

const nextConfig: NextConfig = {
  output: "export",
  env: { NEXT_PUBLIC_SITE_URL: siteUrl },
  trailingSlash: true,
  basePath,
  images: { unoptimized: true },
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
