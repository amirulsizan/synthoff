import { createHash } from "node:crypto";
import type { Page, Request } from "@playwright/test";

export interface RecordedRequest {
  url: string;
  method: string;
  hasBody: boolean;
  bodySize: number;
  resourceType: string;
}

/** Record every request the page (and its workers) make. */
export function recordRequests(page: Page): RecordedRequest[] {
  const log: RecordedRequest[] = [];
  const onRequest = (r: Request) => {
    const body = r.postDataBuffer();
    log.push({ url: r.url(), method: r.method(), hasBody: !!body && body.length > 0, bodySize: body?.length ?? 0, resourceType: r.resourceType() });
  };
  page.on("request", onRequest);
  page.context().on("request", onRequest);
  return log;
}

export function sha256(buf: Uint8Array): string {
  return createHash("sha256").update(buf).digest("hex");
}

/** Assert that no request carried a body, used a non-GET method, or left the origin. */
export function assertNoUploads(log: RecordedRequest[], origin: string): string[] {
  const problems: string[] = [];
  for (const r of log) {
    if (r.url.startsWith("blob:") || r.url.startsWith("data:")) continue;
    if (!r.url.startsWith(origin)) problems.push(`cross-origin ${r.method} ${r.url}`);
    if (r.method !== "GET" && r.method !== "HEAD") problems.push(`non-GET ${r.method} ${r.url}`);
    if (r.hasBody) problems.push(`request body (${r.bodySize} bytes) ${r.url}`);
  }
  return problems;
}

export function fileArg(name: string, mimeType: string, bytes: Uint8Array) {
  return { name, mimeType, buffer: Buffer.from(bytes) };
}
