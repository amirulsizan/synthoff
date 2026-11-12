/**
 * Optional, user-controlled local inspection history (IndexedDB).
 *
 * Stores *summaries only*: file name, size, SHA-256, format, dimensions and
 * module statuses. Image bytes, thumbnails and metadata values are never
 * stored. History is off by default.
 */
import type { InspectionReport, OriginAssessment, SignalStatus, ModuleId } from "@/types/inspection";

export interface HistoryEntry {
  id: string;
  createdAt: string;
  fileName: string;
  size: number;
  sha256: string;
  format: string;
  width?: number;
  height?: number;
  assessment: OriginAssessment;
  statuses: Partial<Record<ModuleId, SignalStatus>>;
}

const DB = "pixelproof";
const STORE = "history";
const PREF_KEY = "pixelproof:history-enabled";

export function historyEnabled(): boolean {
  try {
    return localStorage.getItem(PREF_KEY) === "1";
  } catch {
    return false;
  }
}

export function setHistoryEnabled(on: boolean): void {
  try {
    localStorage.setItem(PREF_KEY, on ? "1" : "0");
  } catch {
    /* storage blocked */
  }
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const r = fn(t.objectStore(STORE));
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  } finally {
    db.close();
  }
}

export function toHistoryEntry(r: InspectionReport): HistoryEntry {
  return {
    id: r.id,
    createdAt: r.createdAt,
    fileName: r.file.name,
    size: r.file.size,
    sha256: r.file.sha256,
    format: r.file.format,
    width: r.file.width,
    height: r.file.height,
    assessment: r.summary.assessment,
    statuses: Object.fromEntries(r.modules.map((m) => [m.id, m.status])),
  };
}

export async function addHistory(r: InspectionReport): Promise<void> {
  if (!historyEnabled()) return;
  await tx("readwrite", (s) => s.put(toHistoryEntry(r)));
}

export async function listHistory(): Promise<HistoryEntry[]> {
  try {
    const all = await tx<HistoryEntry[]>("readonly", (s) => s.getAll() as IDBRequest<HistoryEntry[]>);
    return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 50);
  } catch {
    return [];
  }
}

export async function clearHistory(): Promise<void> {
  try {
    await tx("readwrite", (s) => s.clear());
  } catch {
    /* nothing stored */
  }
}
