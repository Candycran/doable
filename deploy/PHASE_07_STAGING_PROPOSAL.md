# Private staging approval request

**Proposal only. Authorised spend £0.** No host, DNS record, OAuth client, database or test account has been created. Approval to prepare a quote would confer no permission to build, deploy or enable users.

## Recommended trial

Use one seven-day synthetic test window in [AWS London (eu-west-2)](https://docs.aws.amazon.com/general/latest/gr/rds-service.html), assuming UK test devices and owner approval of the region and processors. Confirm latency, available PostgreSQL versions and actual residency of logs, identity services and backups. Do not infer residency from the compute region alone.

- Use an isolated account or project and private network. Allow only approved test devices through a private tunnel with private DNS and a trusted certificate on a dedicated owner-controlled hostname. No public app listener. Verify phone DNS, certificate trust, outbound Google access and the tunnel after reboot. No interception or login page injected into app requests.
- One small on-demand Linux VM running the [same-origin release configuration](README.md). Terminate HTTPS at a supervised proxy on that VM. Proxy to FastAPI on loopback only. Serve the verified PWA and API together. Keep the worker and shell revalidating, bypass all shared caches, and verify API no-store, headers, cookie flags and TLS at the device. Keep A and B immutable. Switch compatible artifacts atomically and retain A for rollback.
- Use single-AZ managed RDS PostgreSQL for the trial only, with encrypted storage, private access from the app and authorised migration job only, verified database TLS, separate roles and no live data. Confirm compatibility with tested 18.7 before approval. A version mismatch requires rehearsal. This topology cannot verify high availability.

## Approval and cost

Request **a quote first**. Calculate 168 hours each of [VM](https://aws.amazon.com/ec2/pricing/on-demand/) and [database](https://aws.amazon.com/rds/postgresql/pricing/) runtime plus a second isolated database during recovery. Add volumes, I/O, retained backups, DNS, certificate, tunnel, outbound network, IPs, secrets, metrics, tax and any minimum charges. Include charges after shutdown. No free-tier assumption.

Record the dated GBP estimate, worst-case bill, named operator, start and teardown times, and owner ceiling before provisioning. Set usage alerts at 50% and 80%, daily review and an automatic end-of-window shutdown. Alerts do not cap spend. Stop before forecast overrun. Require separate authority for any extension. Inventory remaining storage, snapshots, logs and network charges through deletion.

## Identity, data and recovery

1. After approval, use a separate Google test project and [Web client](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) with testing audience restricted to two dedicated synthetic accounts. Register only the exact HTTPS scheme and host, without a path. Use the existing GIS callback. Match the public client ID in build and server settings. Independently verify the allowed issuer and subject. The second account must be denied. No first-login enrolment, production credentials or PWA client secrets.
2. Follow the runbook for managed secrets, host checks, migration rehearsal, grants and redaction. Verify real sign-in under CSP, challenge and expiry, sign-out, revocation, CSRF, no private worker caching and the consent-gated lost-receipt case before phone acceptance. No personal records or data copied from a real vault. Restrict monitoring to aggregate metrics and sanitised events.
3. Proposed targets for approval are at most 15 minutes of lost server state and a two-hour recovery. Enable [seven days of point-in-time recovery](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_WorkingWithAutomatedBackups.BackupRetention.html) and retain an independently encrypted pre-migration copy through rehearsal. Restore into a separate empty target, reapply roles and verify schema, isolation, history, receipts, feed continuity, queue reconciliation and scores. Measure the recovered cut and elapsed time. Freeze writes on divergence. Never replay known operations or overwrite a vault. Server backups cannot recover unsent edits.
4. Proposed retention is seven days for sanitised operational logs and deletion of test records, profiles, credentials, exports and backup copies within seven days of trial closure, subject to approved recovery and evidence holds. Confirm provider deletion windows before approval. Revoke access at closure, keep only reviewed anonymous results and verify deletion and charges. Obtain separate privacy, terms, retention and production decisions.

**Owner response needed**

Approve or revise region, host and access path, synthetic identities, named operators and phones, trial dates, recovery targets and retention. Supply a spending ceiling for a quote. A separate recorded decision on the final price, credentials and private deployment is required before execution. Public release is outside this request.
