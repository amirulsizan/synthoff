/**
 * Content Security Policy.
 *
 * The decisive directive is `connect-src 'self'`: scripts may only open
 * network connections to the origin that served the app (to load its own
 * static chunks and WASM). Cross-origin fetch/XHR/WebSocket/beacon requests
 * are refused by the browser. `form-action 'none'` blocks form posts.
 *
 * 'unsafe-inline' for scripts is required by Next.js static export (no
 * per-request nonces). 'wasm-unsafe-eval' is required to compile the C2PA
 * WebAssembly SDK. blob: workers are required by the C2PA SDK's worker.
 */
export const CSP_DIRECTIVES: Record<string, string[]> = {
  "default-src": ["'self'"],
  "script-src": ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'"],
  "style-src": ["'self'", "'unsafe-inline'"],
  "img-src": ["'self'", "blob:", "data:"],
  "font-src": ["'self'", "data:"],
  "connect-src": ["'self'"],
  "worker-src": ["'self'", "blob:"],
  "media-src": ["'self'", "blob:"],
  "object-src": ["'none'"],
  "base-uri": ["'self'"],
  "form-action": ["'none'"],
  "manifest-src": ["'self'"],
};

/** Directives that are only honoured as an HTTP header (not in a <meta> tag). */
export const HEADER_ONLY_DIRECTIVES: Record<string, string[]> = {
  "frame-ancestors": ["'none'"],
};

export function serializeCsp(directives: Record<string, string[]>): string {
  return Object.entries(directives)
    .map(([k, v]) => `${k} ${v.join(" ")}`)
    .join("; ");
}

export const CSP_META = serializeCsp(CSP_DIRECTIVES);
export const CSP_HEADER = serializeCsp({ ...CSP_DIRECTIVES, ...HEADER_ONLY_DIRECTIVES });
