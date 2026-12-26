// Browser test entry only; never imported by Expo feature code or included in the release export.
import Dexie from "dexie";
import { argon2id } from "hash-wasm";
import { Vault, capabilities } from "../../src/vault/vault";
import { VaultDB, reserveNonces } from "../../src/vault/database";
import { CryptoWorker } from "../../src/vault/worker-client";
import * as format from "../../src/vault/format";
import * as portable from "../../src/vault/portable";
import { LocalDomain } from "../../src/domain/commands";
import { LocalQueries } from "../../src/domain/queries";
import { canonical, digest, orderPending } from "../../src/domain/contracts";
import { SyncCoordinator } from "../../src/sync/coordinator";
import { SyncStorage } from "../../src/sync/storage";
import { SyncTransport, sessionCsrf } from "../../src/sync/transport";
Object.assign(window, {
  vaultTest: { ...portable, Vault, VaultDB, Dexie, reserveNonces, CryptoWorker, capabilities, argon2id, ...format },
  domainTest: { LocalDomain, LocalQueries, canonical, digest, orderPending },
  syncTest: { SyncCoordinator, SyncStorage, SyncTransport, sessionCsrf },
  violations: []
});
document.addEventListener("securitypolicyviolation", event => {
  (window as unknown as { violations: string[]; }).violations.push(event.violatedDirective);
});
