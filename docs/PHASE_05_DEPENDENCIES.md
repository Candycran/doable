# Phase 05 dependency review

## Handoff recheck · 24 December 2026

Closed for the pinned lockfile. GitHub's [structured advisory](https://github.com/advisories/GHSA-rwwr-mcmf-whxp) changed on 23 December at 15:33:47 UTC to `>= 5.0.0, < 5.0.1`, patched in 5.0.1. Its narrative still describes earlier versions more broadly. A fresh `npm audit --json` exited 0 with zero findings across all severities. `npm ls plist simple-plist xcode --all` confirmed the exact path below. The installed 3.1.1 exports parse and build, and simple-plist routes binary input through bplist-parser. No parseBinary implementation was identified in the installed plist or exported app. No new runtime exposure identified. No dependencies, overrides or audit settings changed. Recheck at release.

## Original Phase 05 assessment

**Release blocker at that checkpoint** · [GHSA-rwwr-mcmf-whxp](https://github.com/advisories/GHSA-rwwr-mcmf-whxp) flags versions below 5.0.1 for uncontrolled recursion in the binary plist parser. Keep this open pending a supported fix or a corrected upstream advisory and a clean audit.

- From frontend, `npm explain plist` and `npm ls plist simple-plist xcode --all` show one installed path. Doable → expo 58.1.4 → @expo/config-plugins 58.0.14 → xcode 4.0.0 → simple-plist 1.3.1 → plist 3.1.1.
- `npm audit --json` reports 11 high, zero critical. In addition to the five packages above it flags @expo/cli, @expo/config, @expo/inline-modules, @expo/local-build-cache-provider, @expo/metro-config and @expo/prebuild-config. These propagate one advisory.
- No plist imports in the app or tests and no parseBinary symbol in the inspected production export. The installed plist entry exports parse and build. Its parser handles XML. Xcode's pbxProject.js reads model version files using simple-plist. In dist/parse.js the binary branch goes to bplist-parser, the XML branch to plist. Development and build tools can load the dependency. No call to the affected implementation was identified in those paths. Static inspection does not certify all parser code or future inputs.
- Registry checks with `npm view` found expo 58.1.4 already tagged latest, config-plugins 58.0.14 using xcode ^4.0.0 and xcode 4.0.0 using simple-plist ^1.3.1. The latest simple-plist still requires plist ^3.0.5, excluding 5.0.1 and 6.0.1. Even Expo next 59.0.6 uses config-plugins ~59.0.4 with the same Xcode range.
- The audit's proposed Expo 46.0.21 is a breaking downgrade across SDK generations, incompatible with keeping the approved SDK 58 dependency set. A forced plist replacement crosses the declared major range and changes the module interface to ESM. Neither option was installed or run. No safe compatible upgrade was identified, so the application and lockfile remain unchanged.
- Recheck the upstream range and advisory, then test a supported dependency combination in isolation. Follow [Expo's SDK upgrade checks](https://docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough/), rerun audit, type checking, export and affected access and offline journeys. Obtain owner approval before a breaking change. No override, suppression or forced fix.
