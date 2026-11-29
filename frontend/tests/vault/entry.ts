// Browser test entry only; never imported by Expo feature code or included in the release export.
import Dexie from "dexie";
import { argon2id } from "hash-wasm";
import { Vault, capabilities } from "../../src/vault/vault";
import { VaultDB, reserveNonces } from "../../src/vault/database";
import { CryptoWorker } from "../../src/vault/worker-client";
import * as format from "../../src/vault/format";
Object.assign(window, {
  vaultTest: { Vault, VaultDB, Dexie, reserveNonces, CryptoWorker, capabilities, argon2id, ...format },
  violations: []
});
document.addEventListener("securitypolicyviolation", event => {
  (window as unknown as { violations: string[]; }).violations.push(event.violatedDirective);
});
