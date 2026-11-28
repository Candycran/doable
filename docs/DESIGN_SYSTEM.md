# Doable | Design system V1.1
Implementation specification for the mobile-first offline PWA

Companion to Doable Product Blueprint V1.1. The approved brand, feature scope and anti-vibe-coding rules remain unchanged. Specific component dimensions, semantic colour assignments and breakpoint values below are proposed implementation defaults; approve them during visual design. This specification does not contain approved screen mockups or establish that the application has been built.

## 1. Brand and design tokens

The visual direction is playful editorial productivity design: open, structured layouts, strong typography, fine borders and an original mascot. Use one dominant action per view. The mascot provides personality; the tracker, planner and data views remain readable and calm.

| Token | Value | Use |
|---|---|---|
| brand.red | #E24A33 | Brand marks, illustration and non-text emphasis |
| brand.green | #4CAF50 | Progress fills and illustration |
| text.heading | #1E293B | Headings and navigation |
| accent.yellow | #FFF975 | Rare highlight with slate text |
| surface.canvas | #F7F7F2 | Main background |
| surface.secondary | #EEF1EB | Secondary panels and rows |
| text.body | #152033 | Main text |
| status.error | #C53B28 | Error text and destructive action |
| status.success / action.primary | #2E7D32 | Success text and primary button fill |
| text.muted (proposed) | #475569 | Supporting labels and captions |
| border.control (proposed) | #64748B | Essential control outlines |
| border.divider (proposed) | #CDD4C9 | Non-essential separators |

Use solid colours for interface surfaces. White may be used for text on deep green, but never as the main background. Cycle markers use the approved palette and never override status colours. Do not convey meaning through colour alone.

Contrast checks: white on deep green = 5.13:1; body text on warm white = 15.19:1; white on brand red = 3.99:1; white on bright green = 2.78:1. The latter two fail 4.5:1 for normal text. Use deep green for primary buttons and slate text on bright green when a label is required. Test all actual states; target WCAG 2.2 AA.

## 2. Typography, spacing and layout

| Role | Typeface | Size / line height | Weight |
|---|---|---|---|
| Display heading | Fredoka | 40 / 48 px | 600 |
| Page heading | Fredoka | 36 / 44 px | 600 |
| Section heading | Fredoka | 24 / 32 px | 500 |
| Subheading | Plus Jakarta Sans | 20 / 28 px | 600 |
| Body | Plus Jakarta Sans | 16 / 24 px | 400 |
| Control | Plus Jakarta Sans | 14–16 / 20–24 px | 600 |
| Label / caption | Plus Jakarta Sans | 12–14 / 16–20 px | 500 |
| Hero statistic | Fredoka | 48 / 56 px | 600 |
| Data and timer | Plus Jakarta Sans | 14–16 / 20–24 px | 500 |

Use tabular numerals in aligned data where supported; verify the actual font feature on web and use fixed-width numeric columns if necessary. Bundle both fonts and their licenses locally. Do not fetch from a CDN. Use responsive type scaling and natural wrapping. Font weights and line heights are proposed defaults.

Spacing tokens: 4, 8, 12, 16, 24, 32, 48, 64 px. Standard radius tokens: 0, 2, 4, 6 px. Use a 4 px radius for controls, 6 px for larger bounded panels, 0–2 px for dividers and compact elements. No drop shadows, ornamental gradients or glass effects.

| Viewport (proposed) | Layout |
|---|---|
| 1200 px and above | Optional 232 px sidebar; 32 px content padding; content max 1200 px |
| 768–1199 px | Bottom navigation or compact sidebar; 24 px padding; stack secondary content as needed |
| Below 768 px | Five-tab bottom navigation; one-column content; 16 px padding; safe-area insets |

Use 44 px minimum interactive target size (including invisible hit area if required). Page headings and primary actions share a clear reading order. Use separators and open rows instead of nested cards. Main content must reflow at narrow widths and 200% zoom; avoid fixed-height text regions. Phone layout is primary. Test 320, 360, 390 and 430 CSS px, keyboard-open and landscape. Use 48 px preferred touch targets, bottom safe-area padding and scrollable forms. Never obscure focused fields or sticky actions.

## 3. Component library: controls and feedback

| Component | Specification and behaviour |
|---|---|
| Primary button | Deep green fill, white label, 4 px radius, min height 44 px, horizontal padding 16 px. One dominant action per view. |
| Secondary button | Transparent or secondary surface, dark label, 1 px control border; same size and radius. |
| Quiet / destructive action | Text action with visible label and focus. Destructive action uses error styling, confirmation and undo when safe. |
| Text field / textarea | Visible label above, 1 px border, 12 px padding, min 44 px height. Placeholder is an example, never a replacement label. Error text linked to field. |
| Select / segmented control | Clear selected state using label, border and fill; keyboard-operable; no hover animation. |
| Checkbox / toggle | Use for actual selection or binary settings only. Text label and state; no checkmark bullets. |
| Dialog / bottom sheet | Flat bottom sheet on phone or dialog on desktop; no glass or shadow. Visible close, safe-area padding, keyboard/focus containment and return; scroll content; confirm before discarding drafts. |
| Feedback / status | Inline text: Saving, Saved on device, Pending sync, Synced, Sync paused, Conflict, Could not save. Announce meaningful changes; show Saved on device only after local transaction; Synced only after server acknowledgement. |
| Loading / empty state | Small progress indicator with text; no skeleton loaders. Empty state explains what is missing and offers a relevant action. |

Every control has default, focused, pressed, disabled and (where applicable) invalid, selected and busy states. Use a visible 2 px focus outline with adequate contrast and offset. Do not remove browser focus indication without replacing it. Disabled controls explain the reason when it is not obvious; no colour-only selection or error state. Use restrained press feedback, never hover animation. Preserve typed text if a request fails; allow retry without duplicating records.

## 4. Component library: execution and screens

| Component | Specification and behaviour |
|---|---|
| Navigation | Five labelled phone tabs: Home (Dashboard), Today (activities, habits, check-ins), Plan (cycle, weekly plan, goals), Insights (charts, reviews), More (archive, settings). Optional desktop sidebar. Active state uses text/weight and surface change; no left stripe. |
| Cycle header / identity picker | Title, mission, dates, week/day and one selected static identity. Five options in a list or wrapping selection layout; no bento grid. |
| 12-week timeline | Numbered weeks 1–12 with current/complete/future text states. Optional reset week separate. Avoid confusing elapsed time with execution. |
| Activity row | Habit name, goal, scheduled target, recorded quantity and explicit pending/completed/missed/skipped state. Use checkboxes only for binary logging; numeric/duration entry for other types. |
| Weekly scorecard | Prominent percentage, completed/committed count, 85% target by default; provisional label midweek, Not scored for zero commitments. Use local calculated results offline and reconcile server results on sync. |
| Check-in form | Morning or evening flow; text-labelled mood choices, energy 1–5, reflection fields. Show saved status and allow edits. No duplicate activity entry. |
| Goal progress | Baseline, actual, target and units; distinguish lead actions from lag outcomes. Up to five active goals. |
| Chart / history | Flat plots, labelled axes/units, actual observations and denominator, accessible table alternative. No invented trends or decorative data. |
| Archive / backup | Clear read-only cycle history, explicit export and restore actions; confirmation and recovery information. |

Screen hierarchy: Dashboard prioritises the next daily action; Today prioritises scheduled activity rows and both check-ins; Weekly Plan prioritises commitment confirmation; Cycle and Goals prioritise outcomes and the 12-week horizon. Habits uses searchable/list-based organisation if needed, Reviews uses readable reflection forms, Insights prioritises data, Archive uses dated entries, Settings groups preferences and local security. First sign-in uses the official Google button online; local unlock uses PIN/passphrase with show/hide and recovery guidance. Onboarding uses welcome mascot and offline-readiness confirmation. Google-provided branding is the sole external icon exception. Wireframes and approved visual references will define the final arrangement.

## 5. Mascot, motion and assets

Five static cycle identities, separate from animation feedback: Explorer (trailblazing_mascot_adventure.png), Builder (chibi_builder_mascot_laying_bricks.png), Athlete (energetic_fruit_mascot_workout_pose.png), Zen (zen_mascot_with_warm_tea.png), Scholar (scholar_strategist_mascot_study_scene.png). The main reference is Doable-refined-mascot.png. Preserve character proportions, red body, green scarf and leaf; do not substitute emoji, stock mascots or alternate characters. Render with contain scaling, no stretching; preserve transparency where supplied.

| Release animation | Trigger | Playback |
|---|---|---|
| welcome.gif | Onboarding | Once, 2–4 s target |
| idle.gif | Dashboard ready | Gentle loop; stop off-screen |
| check-in.gif | Morning check-in saved | Once |
| recovery.gif | Missed streak / recovery | Once; supportive, not punitive |
| habit-success.gif | Planned action completed | Once; deduplicate |
| milestone.gif | Weekly target or goal milestone | Once per milestone |
| wind-down.gif | Evening check-in saved | Once |
| planning.gif | Weekly planning | Brief contextual loop |

Current eight source animation files have GIF data despite .png extensions (see blueprint manifest). Correct file extensions; verify frame alignment, transparency, decoding and loop behaviour on web. Keep animation library at eight, maximum ten without scope expansion. If one-shot GIF control is unavailable, switch to static art after the intended playback or re-encode. Use static assets for reduced motion.

Motion durations: button press 100–150 ms; completion 200–400 ms; navigation 200–300 ms; progress 400–600 ms; score reveal 600–1,000 ms; mascot event 1–3 s. These are targets, not measured performance. Never block persistence, navigation or accessibility for motion. Stop off-screen playback; respect OS preference and app motion settings. Use Reanimated for UI movement where compatible with the chosen Expo stack.

## 6. Design acceptance and developer handoff

All 30 original exclusions remain binding: no harsh gradients, Lucide icons, pure white backgrounds, rainbow colouring, drop shadows, three feature cards in a row, emojis, liquid glass, em dashes, Inter/Geist/Space Grotesk, coloured left stripes, fake testimonials, bento grids, terminal windows, “it's not X, it's Y” copy, checkmark bullets, three pricing tiers, fake product demos, soft corner radii, purple-and-black schemes, skeleton loaders, radial orbs, dot grids, decorative sparkle icons, animated arrows, missing terms or privacy policy, hover animations, neon colours or basic pastel schemes. Decorative elements embedded in approved mascot illustrations do not authorize corresponding UI effects or icons.

Additional requirements: no redundant badges/labels, gradient text, arbitrary type sizes, awkward text wrapping, misleading charts, filler copy or fake controls. Group related content; ensure optical alignment, accessible contrasts, keyboard access, labels, empty/error states and visible save feedback. Show meaningful real product workflows rather than fabricated marketing content. Terms and privacy must be accessible locally. Retain the full security and offline acceptance requirements in the product blueprint.

Developer handoff: create a single shared theme/token module (colours, typography, spacing, geometry, motion, breakpoints) and reusable React Native components. Use custom consistent SVG icons only where useful. Define shared states once; do not hardcode new colour values or spacing inside screens. Build a development-only component gallery to verify the states before assembling pages; exclude it from the release. Use the blueprint for business logic and security, this document for the design system and approved mockups for screen layout. If the references conflict, flag the conflict and resolve before implementation.

Acceptance gate: compare actual screenshots with approved phone-first designs, then tablet/desktop; verify all states, contrast, zoom, keyboard order, real data, mascot triggers and cold offline restart. Do not call the design system implemented until the components and screens are tested. Remaining deliverables: wireframes, high-fidelity screen references, icon assets, verified animation pack and implementation instructions. No screen layout or final icon artwork is approved by this specification alone.


## 7. Mobile PWA states and interaction rules

### Installation and identity

Use official Google sign-in online. After enrolment, show offline readiness only when the shell, core assets and vault are prepared. Provide platform-specific Add to Home Screen instructions, a skip option and a standalone-browser fallback. Show local unlock as the primary returning action.

### Navigation and touch

Keep five bottom tabs available on main routes; hide them for authentication, onboarding and focused modal tasks. Use back labels, preserve nested navigation history, reserve safe-area space and avoid fixed-height content. Use 48 px preferred touch targets, 44 px minimum. A mobile keyboard must not cover the field or save action.

### Connectivity and saving

Use a restrained text status near the header or relevant action. Saved on device is success even when offline; pending count and last sync live in Settings and appear when relevant. Sync paused requires Google reauth online; offer retry without losing local access. Conflicts show both versions and explicit resolution. Do not show an offline banner on every screen if nothing is blocked.

### Data protection and recovery

Lock hides personal content and preserves the outbox. Sign-out and clearing device data are distinct actions with pending-change warnings. Forgot PIN explains recovery of synced data and encrypted backups; never imply that unsynced encrypted records can always be recovered. Backup, restore and export remain accessible offline after unlock.

### Responsive and release checks

Test actual iOS and Android browsers and installed PWA, safe areas, touch, back gestures, keyboard, offline cold restart, font/GIF loading, storage pressure, conflict and reauthentication. No continuous loading animation or modal blocking ordinary offline activities.
