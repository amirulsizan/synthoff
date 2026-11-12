/**
 * Runtime network guard (defence in depth on top of the CSP).
 *
 * - Wraps fetch, XMLHttpRequest, navigator.sendBeacon and WebSocket.
 * - Blocks any request that carries a binary body (Blob, ArrayBuffer,
 *   typed array, FormData, ReadableStream), which is how image bytes would be sent.
 * - Blocks any cross-origin request.
 * - Records every network resource the page loads (via PerformanceObserver)
 *   so the Privacy page can show a live, verifiable log.
 *
 * blob: and data: URLs are local to the browser and are not network traffic.
 */

export interface NetworkEvent {
  time: number;
  kind: "fetch" | "xhr" | "beacon" | "websocket" | "resource";
  url: string;
  method?: string;
  sameOrigin: boolean;
  blocked: boolean;
  reason?: string;
  initiator?: string;
}

type Listener = () => void;

const log: NetworkEvent[] = [];
const listeners = new Set<Listener>();
let installed = false;
let snapshot: { events: NetworkEvent[]; installed: boolean } = { events: [], installed: false };

function emit(e: NetworkEvent) {
  log.push(e);
  if (log.length > 500) log.shift();
  snapshot = { events: [...log], installed };
  listeners.forEach((l) => l());
}

export class BlockedRequestError extends Error {
  constructor(reason: string, url: string) {
    super(`PixelProof blocked a network request (${reason}): ${url}`);
  }
}

function isLocalScheme(url: URL): boolean {
  return url.protocol === "blob:" || url.protocol === "data:";
}

function resolve(input: string | URL): URL {
  return new URL(String(input), location.href);
}

export function isBinaryBody(body: unknown): boolean {
  if (body === null || body === undefined) return false;
  if (typeof body === "string" || body instanceof URLSearchParams) return false;
  if (typeof Blob !== "undefined" && body instanceof Blob) return true;
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return true;
  if (typeof FormData !== "undefined" && body instanceof FormData) return true;
  if (typeof ReadableStream !== "undefined" && body instanceof ReadableStream) return true;
  return true; // unknown body types are treated as unsafe
}

function check(kind: NetworkEvent["kind"], rawUrl: string | URL, method: string | undefined, body: unknown): void {
  const url = resolve(rawUrl);
  if (isLocalScheme(url)) return;
  const sameOrigin = url.origin === location.origin;
  let reason: string | undefined;
  if (!sameOrigin) reason = "cross-origin request";
  else if (isBinaryBody(body)) reason = "request with a binary body";
  emit({ time: Date.now(), kind, url: url.href, method, sameOrigin, blocked: !!reason, reason });
  if (reason) throw new BlockedRequestError(reason, url.href);
}

export function installNetworkGuard(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;

  const origFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const url = input instanceof Request ? input.url : input;
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      const body = init?.body ?? (input instanceof Request && input.body ? input.body : undefined);
      check("fetch", url, method, body);
    } catch (e) {
      return Promise.reject(e);
    }
    return origFetch(input, init);
  };

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  const meta = new WeakMap<XMLHttpRequest, { url: string; method: string }>();
  XMLHttpRequest.prototype.open = function open(this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    meta.set(this, { url: String(url), method });
    return (origOpen as (...a: unknown[]) => void).call(this, method, url, ...rest);
  } as typeof XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.send = function send(this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    const m = meta.get(this);
    if (m) check("xhr", m.url, m.method, body);
    return origSend.call(this, body as XMLHttpRequestBodyInit | null | undefined);
  };

  if (navigator.sendBeacon) {
    const origBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) => {
      try {
        check("beacon", url, "POST", data ?? "");
      } catch {
        return false;
      }
      return origBeacon(url, data);
    };
  }

  const OrigWS = window.WebSocket;
  if (OrigWS) {
    const Guarded = function (this: WebSocket, url: string | URL, protocols?: string | string[]) {
      const u = resolve(url);
      // Same-origin WebSockets are only used by the development server (HMR).
      const sameHost = u.host === location.host;
      emit({ time: Date.now(), kind: "websocket", url: u.href, sameOrigin: sameHost, blocked: !sameHost, reason: sameHost ? undefined : "cross-origin WebSocket" });
      if (!sameHost) throw new BlockedRequestError("cross-origin WebSocket", u.href);
      const ws = new OrigWS(url, protocols);
      const origWsSend = ws.send.bind(ws);
      ws.send = (data: string | ArrayBufferLike | Blob | ArrayBufferView) => {
        if (typeof data !== "string") throw new BlockedRequestError("binary WebSocket message", u.href);
        origWsSend(data);
      };
      return ws;
    } as unknown as typeof WebSocket;
    Guarded.prototype = OrigWS.prototype;
    Object.assign(Guarded, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
    window.WebSocket = Guarded;
  }

  // Observe every network resource the document loads (scripts, styles, wasm, fonts).
  try {
    const record = (entry: PerformanceResourceTiming) => {
      const u = new URL(entry.name, location.href);
      if (isLocalScheme(u)) return;
      if (entry.initiatorType === "fetch" || entry.initiatorType === "xmlhttprequest") return; // already logged
      emit({ time: Math.round(performance.timeOrigin + entry.startTime), kind: "resource", url: u.href, sameOrigin: u.origin === location.origin, blocked: false, initiator: entry.initiatorType });
    };
    (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).forEach(record);
    new PerformanceObserver((list) => (list.getEntries() as PerformanceResourceTiming[]).forEach(record)).observe({ type: "resource", buffered: false });
  } catch {
    /* PerformanceObserver unsupported; the guard itself still works */
  }

  // Report CSP violations into the same log.
  document.addEventListener("securitypolicyviolation", (e) => {
    emit({ time: Date.now(), kind: "resource", url: e.blockedURI || "(inline)", sameOrigin: false, blocked: true, reason: `CSP ${e.violatedDirective}` });
  });

  snapshot = { events: [...log], installed };
  listeners.forEach((l) => l());
}

export function subscribeNetwork(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function getNetworkSnapshot() {
  return snapshot;
}

const serverSnapshot = { events: [] as NetworkEvent[], installed: false };
export function getServerNetworkSnapshot() {
  return serverSnapshot;
}

export function cspIsActive(): boolean {
  if (typeof document === "undefined") return false;
  return !!document.querySelector('meta[http-equiv="Content-Security-Policy"]');
}
