# Deployment

`npm run build` produces a fully static site in `out/`. Any static host works.
No server runtime, environment secrets or database are needed.

The build runs `scripts/postbuild.mjs`, which:

1. hoists the CSP `<meta>` tag above all scripts in every HTML page (the build
   fails if any page lacks it);
2. writes `out/_headers` (Netlify, Cloudflare Pages) and `out/serve.json`
   (`npm start`) with the CSP and other security headers;
3. fills the service-worker precache list with every build asset.

## Netlify (production: synthoff.com)

`netlify.toml` holds everything Netlify needs:

- build `npm run build`, publish `out/`, Node 22;
- `NEXT_PUBLIC_SITE_URL=https://synthoff.com` (canonical, Open Graph, sitemap);
- a 301 from `www.synthoff.com` to the apex domain, and from the old
  `/no-synth/` URL to `/`;
- long-lived caching for content-hashed assets and `no-cache` for `sw.js`.

The security headers come from `out/_headers`, which the build writes.
Netlify sets `CONTEXT` during the build: deploy previews and branch deploys
get `noindex` and a disallow-all `robots.txt`, so only synthoff.com is indexed.

Domain setup in the Netlify UI: add `synthoff.com` as the primary domain and
`www.synthoff.com` as an alias, and enable HTTPS. After the first deploy,
submit `https://synthoff.com/sitemap.xml` in Google Search Console.

If Netlify auto-detects Next.js and adds its Next.js runtime, keep the publish
directory as `out`: this is a static export with no server functions.

## Other hosts

Set `NEXT_PUBLIC_SITE_URL` if the site is not served from synthoff.com.

## Always serve the security headers

The meta-tag CSP protects the page by itself, but the HTTP header version also
covers worker scripts and adds `frame-ancestors 'none'`. Use one of these:

### Vercel

`vercel.json` is included (static export from `out/`, headers on every path).
Import the repository and deploy; no settings are required.

### Netlify / Cloudflare Pages

- Build command: `npm run build`
- Publish directory: `out`
- `out/_headers` is picked up automatically (Netlify settings are in `netlify.toml`).

### Nginx

```nginx
server {
  root /var/www/synthoff/out;
  location / { try_files $uri $uri/ $uri.html =404; }
  types { application/wasm wasm; }
  add_header Content-Security-Policy "<value of CSP_HEADER from out/_headers>" always;
  add_header Referrer-Policy no-referrer always;
  add_header X-Content-Type-Options nosniff always;
  add_header X-Frame-Options DENY always;
  add_header Cross-Origin-Opener-Policy same-origin always;
}
```

### GitHub Pages / sub-path hosting

Set `NEXT_PUBLIC_BASE_PATH=/repo-name` at build time. GitHub Pages cannot set
headers, so only the meta-tag CSP applies there (see the limits in
[privacy-architecture.md](privacy-architecture.md)).

## Requirements for the host

- HTTPS (Web Crypto and service workers need a secure context).
- Serve `.wasm` as `application/wasm` so the browser can stream-compile it.
- Do **not** add analytics, tag managers or third-party scripts. The CSP would
  block their network calls, and they would break the privacy promise.

## Updating the C2PA SDK

`@contentauth/c2pa-web` pins the WASM binary by SRI hash. After upgrading the
package, `npm install` (postinstall) and `npm run build` (prebuild) copy the
matching binary into `public/vendor/c2pa/`. Never load it from a CDN.
