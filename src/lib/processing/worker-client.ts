/**
 * Tiny promise-based RPC wrapper around dedicated Web Workers, with an
 * in-thread fallback when workers cannot be created.
 */
import type { WorkerResponse } from "@/types/worker";

type Pending = {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  onProgress?: (step: string, fraction: number) => void;
};

export class WorkerRpc {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, Pending>();

  constructor(private readonly factory: () => Worker) {}

  private ensure(): Worker {
    if (this.worker) return this.worker;
    const w = this.factory();
    w.onmessage = (e: MessageEvent<WorkerResponse<unknown>>) => {
      const msg = e.data;
      const p = this.pending.get(msg.id);
      if (!p) return;
      if (msg.type === "progress") p.onProgress?.(msg.step, msg.fraction);
      else {
        this.pending.delete(msg.id);
        if (msg.type === "result") p.resolve(msg.result);
        else p.reject(new Error(msg.message));
      }
    };
    w.onerror = (e) => {
      const err = new Error(e.message || "Worker crashed");
      for (const p of this.pending.values()) p.reject(err);
      this.pending.clear();
      this.terminate();
    };
    this.worker = w;
    return w;
  }

  call<T>(
    message: Record<string, unknown>,
    transfer: Transferable[] = [],
    onProgress?: (step: string, fraction: number) => void,
  ): Promise<T> {
    const id = (this.seq += 1);
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, onProgress });
      try {
        this.ensure().postMessage({ ...message, id }, transfer);
      } catch (e) {
        this.pending.delete(id);
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }

  terminate(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const p of this.pending.values()) p.reject(new Error("Cancelled"));
    this.pending.clear();
  }
}

export function workersSupported(): boolean {
  return typeof Worker !== "undefined";
}
