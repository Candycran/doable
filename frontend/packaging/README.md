# Deferred PWA packaging

Expo exports a client-only web bundle. Phase 06 must add the web manifest, approved
install icons, HTTPS hosting configuration and a versioned service worker.
Offline support is not automatic and is not implemented by this scaffold.

Cache only the app shell and approved public assets. Never cache private API responses,
Google identity responses or authentication tokens. Verify all core routes, fonts,
legal pages and assets before declaring offline readiness. Updates must preserve the
encrypted vault and pending outbox. No background-sync dependency on iOS.

Production should serve the web bundle and /api/v1 under the same HTTPS origin.
Independent phone use must not require Metro, Expo Go or a Python process on a desktop.
