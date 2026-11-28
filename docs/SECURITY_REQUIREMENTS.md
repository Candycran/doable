# Security and privacy release checklist
Read blueprint section 15 for full design. No release until evidence exists for each applicable control. This file is a verification plan, not completed compliance.

| Control | Required implementation and test |
|---|---|
| API keys and environment | Server-only secrets, empty example configuration, fail closed when missing, inspect Git history for secrets. No secret in bundle. |
| Admin routes | No admin routes in V1; test unauthorized paths and ensure production debug/docs disabled. |
| Auth and permissions | Server verify Google signature/issuer/audience/expiry and relevant CSRF/nonce; owner allowlist; enforce ownership on every resource; expiring opaque sessions. |
| Local unlock | Separate device vault, encrypted at rest, vetted KDF and authenticated encryption, unique nonces, PIN throttling/auto-lock, no plaintext keys, documented recovery and offline threat limits. PIN entropy is limited; offer passphrase. |
| XSS and inputs | Validate schemas/ranges/length; render plain text; no untrusted HTML; test malicious inputs and CSP. |
| SQL injection / DB rules | Parameterized ORM, database constraints, private DB, scoped ownership, validate sync payloads, test cross-user requests. |
| Rate limits and spend caps | Auth and sync limits; size/batch bounds; budget cap/alerts if provider supports them; no paid spend without approval. |
| File uploads/imports | Only approved backup/CSV formats, validate sizes and content, no executable content or path traversal, stage restore atomically. |
| CSRF and CORS | CSRF tokens and Origin validation for mutations; same-origin production; exact dev CORS allowlist, no credentialed wildcard. |
| HTTPS and headers | TLS production, Secure/HttpOnly/SameSite host-only session cookie; tested CSP/Google compatibility, frame-ancestors, nosniff, referrer policy, cache-control. |
| Debug and production | No debug/reload or exposed stack traces; production settings verified, dependency audits, no secret logging. |
| Recovery | Encrypted backup incl. pending outbox, wrong-key/malformed import rejection, pre-restore snapshot, export/deletion; storage eviction and device loss guidance. |
| Offline and sync | No private responses in service-worker cache; cache version changes preserve records/outbox, duplicate operation IDs idempotent, conflicts retain both versions, expired session pauses sync not unlock. |
| Legal | Truthful terms/privacy disclosures of Google identity, storage, hosting, retention, sync, data deletion and absence of external analytics. No invented privacy claims. |
