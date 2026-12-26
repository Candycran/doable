# Doable web package

Run `npm --prefix frontend run build:web` and serve frontend/dist at the origin root.
Serve /sw.js with a JavaScript MIME type and revalidation, /app.webmanifest as
application/manifest+json and the vault worker as JavaScript. Route only known
application paths to index.html. Exclude /api, /sw.js and static files from fallback.
Publish immutable files before the new index and worker. Retain prior versions for
in-flight clients. An update requires the same readable vault, operation and cache
contracts. Block incompatible releases until a separately tested migration exists.

The post-export script fingerprints public files. Worker installation and verification
reject missing or incorrect content. A waiting build activates after app windows close.
Keep a browser running long enough to finish activation. If it terminates early, reopen
and check the offline version. Repair online without deleting origin storage.

Cache only the app shell and approved public assets. Never cache private API responses,
Google identity responses or authentication tokens. Verify all core routes, fonts,
legal pages and assets before declaring offline readiness. Updates must preserve the
encrypted vault and pending outbox. No background-sync dependency on iOS.

Production should serve the web bundle and /api/v1 under the same HTTPS origin.
Independent phone use must not require Metro, Expo Go or a Python process on a desktop.
