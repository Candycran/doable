# Phase 07 | Phone test sheet

**No device results yet.** Follow the [authoritative procedure](PHASE_07_DEVICE_PLAN.md) on each phone independently. Use a fresh copy of the [evidence sheet](verification/PHASE_07_PHONE_TEMPLATE.csv) per phone, OS/browser version and build pair. Start with a constrained phone. Cover the oldest and newest supported versions once the owner sets the support range.

**Before picking up a phone**

Codex can check local build hashes, run isolated desktop tests and validate sanitised counts. Once authorised, a staging operator must supply a private HTTPS origin, compatible A/B builds, a way to withhold one B asset, a second enrolled device, two synthetic identities, and test cuts with known counts. Agree how to expire a session, drop one reply after commit, and compare receipts server-side without logging bodies. Mark missing fixtures blocked. Only a person with the phones can attest to installation, restart, OS behaviour and assistive technology.

**Stop rules**

Use disposable profiles or loan phones only. Verify an encrypted backup and store its kit separately before destructive tests. Stop on unexpected access, missing records, duplicate credit or a false save. Disconnect, preserve both copies and record the failed step. Never reset a real vault. No secrets, contents, identities, raw logs, file-picker captures or identifiers in evidence.

## Operator run

| Plan | Action and pass condition |
| --- | --- |
| 1 | Deny the non-owner. Sign in as the test owner. Android Chrome menu → Install app. iPhone Safari → Share → Add to Home Screen, open as web app. Start **from the icon** online. Enrol there. Verify kit saved, initial sync, offline files and persistence status. |
| 2 | Airplane mode, Wi-Fi off. Close the app and browser. Tap the icon. Check standalone layout, fonts, mascots and locked content. Reject a wrong passphrase, then unlock locally without Google. Reboot offline and repeat. |
| 3 | Offline, create a cycle, goal, habit and confirmed week. Record twice, correct, skip and add extra work. Check one credit per occurrence and a fixed denominator. Complete both check-ins, review and export. Close and reopen. Compare score, counts and history. Interrupt a separate save and check for no premature success or partial write. |
| 4 | Export an encrypted backup. Pick file and kit separately. Check lock on hide, cleared fields and retry. Reject a wrong kit, damaged copy and wrong owner. Kill a mid-restore, reopen the original vault, retry, confirm the new kit and unlock both vaults. Repeat on a clean disposable install. |
| 5 | Expire the session, continue locally, then reconnect. Decline adoption and check pending work survives. With a lost reply and an unknown sibling, require consent and fresh server-verified Google sign-in. Only an individual 403 OPERATION_ADOPTION_REQUIRED permits audited receipt authorisation with the original digest, then an exact re-query. Never resend known work. Compare receipt, score and upload counts. Retain both conflicting edits until explicit resolution. Revoke one device and confirm server denial with local unlock. Use an authorised device for later steps. |
| 6 | On A keep pending changes, a receipt and an open edit. Interrupt B delivery. Check A opens offline. Resume delivery online with a second client open. Check waiting state, finish save, lock and close every client. Start B offline from the icon, compare queue, receipts and score. Reconnect once. Check repair after missing files without a wipe. |
| 7 | On a verified disposable copy only, reduce available space safely. Try a write, update and restore. Failures must leave prior commits intact and report no success. Test shell-only loss, deliberate full origin clearing and natural OS eviction separately. Reprepare online, recover accepted data and use backup plus kit for unsent work. Mark unobserved eviction untested. |
| 8 | Test portrait, landscape, safe areas, 200% zoom/text, real keyboard, password manager and autofill. Reach every control including the last action. Check 44 px targets, focus, errors, save announcements and two-step consent with TalkBack or VoiceOver. Check all seven events with reduced motion, task switcher privacy, hide/idle lock and sign-out. |
| 9 | Run the measurements below on a fresh copy. Recheck prior history, receipt equality, queue and score on restart and after reconciliation. |

## Constrained-phone measurements

1. Record free storage, battery/thermal state, network, persistence grant and OS memory tool. Use the same build, test cut and device settings for each comparison. Start at normal free space, then repeat under controlled low space and memory pressure separately. Use normal multitasking on the loan phone. Stop before OS safety limits. Do not disable locks or weaken storage checks.
2. Time 20 independent cached cold starts per phone from icon tap to usable unlock form. Time unlock submission to usable dashboard separately. Time 30 each of records, corrections and dashboard opens. Start at tap, stop at durable confirmation or usable view. Use a stopwatch or external timing with no recorded content. Keep raw durations, failed attempts and interrupted runs separate. Report milliseconds, sample count, median, sorted rank ceil(0.95 × n) and max. Flag misses against proposed 5,000 ms launch and 500 ms save targets. A small sample cannot clear the gate.
3. Repeat interactions under each load separately. Match desktop cuts where available (8,058 retained rows, 110 pending across resnapshot, 113 receipts, 8 MiB change group, 64 MiB snapshot, backup, restore and update). Record actual sizes, elapsed time, rate-limit waits, retries, OS kills and free space before/after. Accumulate the same sample counts over independent runs. Mark short or unmatched runs partial. Never enlarge protocol limits.
4. Every five seconds during a long run, time a harmless scroll or permitted navigation to first visible response. Report worst delay, frozen periods and whether a control was intentionally unavailable. Keep background time separate. With consent use an OS profiler and record metric, process scope, interval and peak. If unavailable, write “unknown” and record observed reloads or kills. Phone memory and input delay cannot be inferred from desktop working sets or timer gaps.
5. On separate disposable repeats interrupt transfer, restore staging or update by disconnecting or closing the app. Reopen locked, compare the last durable state, resume and check each receipt once. Have the operator verify reservation/transaction failures with the isolated harness when the phone cannot expose those boundaries. Record those as lab evidence only.

## Evidence handoff

Keep filled sheets outside Git. Use an anonymous run label and UTC time in the filename. Enter the setup details once in the first row, then duplicate rows for substeps, failures, retries and different loads. Use PASS, FAIL, BLOCKED or UNTESTED. Do not combine a blocked substep with a pass. Attach timings as a separate sanitised table with columns `run,step,load,trial,action,ms,outcome`. Record counts and equality only. Include the expected and actual result, failure point, recovery action, evidence location and reviewer. Return redacted copies for review before deleting test data under the approved retention policy.
