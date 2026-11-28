# Acceptance test matrix
Status: NOT RUN (application not built). Preserve blueprint AT-01 to AT-09. Add test implementation, environment and actual result later.

| ID | Required evidence |
|---|---|
| AT-01 | On enrolled installed PWA, airplane mode cold-launch/PIN, create cycle/habit, log, both check-ins, review/export; kill/reopen; records persist, assets/fonts work. |
| AT-02 | 84-day cycle inclusive dates across month/year/time zones; one active cycle; sixth goal rejected both offline and server-side; reset week excluded. |
| AT-03 | 34/40 = 85%; no commitments = Not scored; locked planned denominator; partial/missed/skipped/extra/duplicate/revised cases; weighted cycle aggregate; local/server parity. |
| AT-04 | One editable morning and evening entry per local date; no duplicate activity records; check-ins do not affect score; no sleeping mascot. |
| AT-05 | Future schedule edits preserve snapshots, corrections audited, archive retains records, copying habits does not copy completions. |
| AT-06 | Google verification, ownership, auth expiry, CSRF/CORS, XSS/SQLi, rate limits, secrets, vault, headers, TLS, prod config. |
| AT-07 | Encrypted backup incl. pending edits, wrong key rejected, malformed import safely rejected, atomic restore/pre-restore snapshot. |
| AT-08 | Screens compared to V1.5 at 320/360/390/430 CSS px, safe areas, keyboard open, 200% zoom, touch targets, contrast, no prohibited styles, actual fonts, meaningful reduced motion, mascot placements and GIF playback. |
| AT-09 | Interrupted sync, reconnect/manual retry, reauthentication, duplicate replay, concurrent conflicts and interrupted update; no loss or false Synced, pending records recoverable. |
| AT-10 | Google unavailable offline: local unlock still works for enrolled user, unenrolled device explains connection needed; official button online. |
| AT-11 | Device lock/sign-out distinction; lost device, forgotten PIN and storage eviction explained; no silent deletion of pending edits. |
| AT-12 | Actual Android Chrome and iOS Safari/home-screen installation and cold offline launch; desktop secondary. Log device/browser/version. |

Proposed performance targets (not verified): cached launch ≤5 s, local save ≤500 ms on reference phone. Measure on hardware. Treat critical security, offline or data integrity failures as release blockers.
