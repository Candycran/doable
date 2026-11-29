import type { VaultCrypto } from "./crypto";
import { requireThat, VaultError } from "./format";

export class CryptoWorker {
  private worker: Worker;
  private next = 1;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; }>();
  private stopped = false;
  constructor(url = new URL("/vault-crypto.js", location.origin)) {
    requireThat(url.origin === location.origin, "UNSUPPORTED_WORKER_URL");
    this.worker = new Worker(url, { name: "Doable vault crypto" });
    this.worker.onmessage = ({ data }) => {
      const pending = this.pending.get(data.id);
      if (!pending || this.stopped) return;
      this.pending.delete(data.id);
      if (data.ok) pending.resolve(data.value);
      else pending.reject(new VaultError(typeof data.code === "string" ? data.code : "CRYPTO_FAILED"));
    };
    this.worker.onerror = () => this.terminate("WORKER_FAILED");
    this.worker.onmessageerror = () => this.terminate("WORKER_FAILED");
  }
  call<M extends keyof VaultCrypto>(method: M, ...args: Parameters<VaultCrypto[M]>): ReturnType<VaultCrypto[M]> {
    if (this.stopped) return Promise.reject(new VaultError("LOCKED")) as ReturnType<VaultCrypto[M]>;
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ id, method, args });
    }) as ReturnType<VaultCrypto[M]>;
  }
  terminate(code = "LOCKED") {
    this.stopped = true; this.worker.terminate();
    for (const p of this.pending.values()) p.reject(new VaultError(code));
    this.pending.clear();
  }
}
