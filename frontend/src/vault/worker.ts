// This entry is bundled locally into a dedicated worker. Never imported by a product screen.
import { VaultCrypto } from "./crypto";
import { VaultError } from "./format";

const engine = new VaultCrypto();
type Method = Exclude<keyof VaultCrypto, never>;
type Request = { id: number; method: Method; args: unknown[]; };
const scope = globalThis as unknown as {
  onmessage: (event: MessageEvent<Request>) => void;
  postMessage: (value: unknown) => void;
};
// Serial RPC avoids overlapping KDF jobs and mutable key-state races inside a worker.
let chain = Promise.resolve();
scope.onmessage = ({ data }) => {
  chain = chain.then(async () => {
    try {
      if (!Number.isSafeInteger(data.id) || !["create", "unlock", "changePassphrase", "newRecovery", "verifyKit",
        "seal", "open", "openBatch", "stamp", "verifyHeader"].includes(data.method) || !Array.isArray(data.args)) {
        throw new VaultError("INVALID_REQUEST");
      }
      const method = engine[data.method] as (...args: unknown[]) => Promise<unknown>;
      const value = await method.apply(engine, data.args);
      scope.postMessage({ id: data.id, ok: true, value });
    } catch (error) {
      scope.postMessage({ id: data.id, ok: false, code: error instanceof VaultError ? error.code : "CRYPTO_FAILED" });
    }
  });
};
