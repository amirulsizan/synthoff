export { formatBytes } from "@/lib/processing/bytes";

export function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return iso;
  }
}

export function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}
