import Dexie, { Table } from "dexie";
import { ATTEMPT_LIMIT, Header, hex, Packet, random, requireThat, unhex, uuid, validateHeader, VaultError } from "./format";

export type Rotation = {
  key: "rotation"; sourceGeneration: string; sourceRevision: number;
  target: Header; completed: boolean; count: number;
};
export class VaultDB extends Dexie {
  meta!: Table<{ key: string; value: unknown; }, string>;
  packets!: Table<Packet, string[]>;
  nonces!: Table<{ keyId: string; nonce: string; }, string[]>;
  budgets!: Table<{ keyId: string; count: number; }, string>;
  constructor(vaultId: string) {
    super(`doable-vault-${uuid(vaultId)}`);
    this.version(1).stores({
      meta: "&key", packets: "&[generation+purpose+id],generation",
      nonces: "&[keyId+nonce]", budgets: "&keyId"
    });
    // Structural only. Payload crypto/migration must never run inside versionchange.
    this.version(2).stores({ packets: "&[generation+purpose+id],generation,[generation+purpose]" });
    this.on("versionchange", () => this.close());
  }
  async header() {
    const h = (await this.meta.get("header"))?.value as Header | undefined;
    requireThat(h, "NOT_ENROLLED"); validateHeader(h); return h;
  }
  async rotation() { return (await this.meta.get("rotation"))?.value as Rotation | undefined; }
}

// The reservation transaction MUST finish before any worker encrypt call. Aborted later saves
// never delete these rows or decrement budgets. Random collision is rejected before encryption.
export async function reserveNonces(db: VaultDB, keyIds: string[], candidate = () => hex(random(12))) {
  requireThat(keyIds.length > 0 && keyIds.length <= 32);
  for (let attempt = 0; attempt < 8; attempt++) {
    const nonces = keyIds.map(() => candidate()); nonces.forEach(n => unhex(n, 12));
    try {
      await db.transaction("rw", db.nonces, db.budgets, async () => {
        // A batch may contain many writes under one purpose key. Charge every
        // attempt, but only read and write the durable counter once per key.
        const charges = new Map<string, number>();
        for (const keyId of keyIds) charges.set(keyId, (charges.get(keyId) ?? 0) + 1);
        const keys = [...charges.keys()];
        const budgets = await db.budgets.bulkGet(keys);
        const updates = keys.map((keyId, i) => {
          const count = budgets[i]?.count ?? 0;
          const charge = charges.get(keyId)!;
          requireThat(Number.isSafeInteger(count) && count >= 0 && count <= ATTEMPT_LIMIT - charge, "KEY_ROTATION_REQUIRED");
          return { keyId, count: count + charge };
        });
        // Each add still enforces uniqueness. Any collision aborts this entire transaction.
        await Promise.all(keyIds.map((keyId, i) => db.nonces.add({ keyId, nonce: nonces[i]! })));
        await Promise.all(updates.map(row => db.budgets.put(row)));
      });
      return nonces;
    } catch (error) {
      if ((error as Error).name !== "ConstraintError") throw error;
    }
  }
  throw new VaultError("NONCE_COLLISION");
}

export function storageError(error: unknown): never {
  const name = (error as Error)?.name;
  if (name === "QuotaExceededError") throw new VaultError("STORAGE_FULL_NOT_SAVED");
  if (name === "AbortError" || name === "UnknownError") throw new VaultError("STORAGE_FAILED_NOT_SAVED");
  throw error;
}
