# Proposed route and reference map

This is a planning map, not implemented navigation. The 54 views include two flow guides
and multiple states of the same routes. Five tabs remain Home, Today, Plan, Insights and More.
Focused authentication, onboarding and form flows hide tabs as specified. All private routes
require an unlocked vault; server requests independently require a valid owner session.
Deep links return to a safe intended route after unlock. Route parameters are identifiers,
never secrets. Public /privacy and /terms remain required even though no standalone V1.5
screen is supplied. Final component routing belongs to Phase 04.

| Reference | Approved view | Proposed route family | State / supplied poses |
| --- | --- | --- | --- |
| [01A](../design/screens/01a-first-use-experience-map-flow-guide.html) | First-use experience map (flow guide) | No runtime route | Flow guides only; poses: none |
| [01B](../design/screens/01b-returning-user-experience-map-flow-guide.html) | Returning-user experience map (flow guide) | No runtime route | Flow guides only; poses: none |
| [02A](../design/screens/02a-google-sign-in.html) | Google sign-in | /sign-in; /unlock | Public entry; no private data before vault unlock; poses: walk |
| [02B](../design/screens/02b-offline-unlock.html) | Offline unlock | /sign-in; /unlock | Public entry; no private data before vault unlock; poses: sit |
| [03A](../design/screens/03a-offline-access-setup.html) | Offline access setup | /setup/offline; /setup/readiness | Online-verified enrolment and readiness; poses: none |
| [03B](../design/screens/03b-install-and-readiness.html) | Install and readiness | /setup/offline; /setup/readiness | Online-verified enrolment and readiness; poses: none |
| [04A](../design/screens/04a-welcome.html) | Welcome | /welcome; /vision | Unlocked onboarding; poses: wave |
| [04B](../design/screens/04b-vision.html) | Vision | /welcome; /vision | Unlocked onboarding; poses: planner |
| [05A](../design/screens/05a-create-cycle.html) | Create cycle | /cycle/new; /cycle/new/identity | Unlocked cycle draft; poses: none |
| [05B](../design/screens/05b-cycle-identity-selection.html) | Cycle identity selection | /cycle/new; /cycle/new/identity | Unlocked cycle draft; poses: explorer, builder, athlete, zen, scholar |
| [06A](../design/screens/06a-cycle-goals.html) | Cycle goals | /cycle/new/goals; /cycle/new/review | Unlocked cycle draft; poses: none |
| [06B](../design/screens/06b-review-cycle.html) | Review cycle | /cycle/new/goals; /cycle/new/review | Unlocked cycle draft; poses: builder |
| [07A](../design/screens/07a-dashboard-before-check-in.html) | Dashboard before check-in | /dashboard | Home tab; before/after check-in states; poses: sit |
| [07B](../design/screens/07b-dashboard-after-check-in.html) | Dashboard after check-in | /dashboard | Home tab; before/after check-in states; poses: sit |
| [08A](../design/screens/08a-today.html) | Today | /today; /today/activities/[id] | Today tab; list/detail/empty states; poses: sit |
| [08B](../design/screens/08b-activity-details.html) | Activity details | /today; /today/activities/[id] | Today tab; list/detail/empty states; poses: none |
| [08C](../design/screens/08c-today-no-planned-activities.html) | Today: no planned activities | /today; /today/activities/[id] | Today tab; list/detail/empty states; poses: encourage |
| [09A](../design/screens/09a-morning-check-in.html) | Morning check-in | /today/check-in/morning; /today | Morning wizard, saved state and return guidance; poses: calm |
| [09B](../design/screens/09b-check-in-saved.html) | Check-in saved | /today/check-in/morning; /today | Morning wizard, saved state and return guidance; poses: celebrate |
| [09C](../design/screens/09c-morning-check-in-intention.html) | Morning check-in: intention | /today/check-in/morning; /today | Morning wizard, saved state and return guidance; poses: planner |
| [09D](../design/screens/09d-morning-check-in-energy.html) | Morning check-in: energy | /today/check-in/morning; /today | Morning wizard, saved state and return guidance; poses: sit |
| [09E](../design/screens/09e-return-after-a-missed-streak.html) | Return after a missed streak | /today/check-in/morning; /today | Morning wizard, saved state and return guidance; poses: encourage |
| [10A](../design/screens/10a-evening-check-in.html) | Evening check-in | /today/check-in/evening | Evening form and saved state; poses: reflect |
| [10B](../design/screens/10b-evening-reflection-saved.html) | Evening reflection saved | /today/check-in/evening | Evening form and saved state; poses: encourage |
| [11A](../design/screens/11a-12-week-plan.html) | 12-week plan | /cycle; /weekly/[cycleId]/[week] | Plan tab; cycle timeline/week detail; poses: builder |
| [11B](../design/screens/11b-week-details.html) | Week details | /cycle; /weekly/[cycleId]/[week] | Plan tab; cycle timeline/week detail; poses: none |
| [12A](../design/screens/12a-weekly-plan-draft.html) | Weekly plan draft | /weekly/[cycleId]/[week] | Plan tab; draft/confirmed states; poses: planner |
| [12B](../design/screens/12b-confirmed-week.html) | Confirmed week | /weekly/[cycleId]/[week] | Plan tab; draft/confirmed states; poses: none |
| [13A](../design/screens/13a-habit-library.html) | Habit library | /habits; /habits/[id] | Today section; habit list/detail; poses: none |
| [13B](../design/screens/13b-habit-detail.html) | Habit detail | /habits; /habits/[id] | Today section; habit list/detail; poses: none |
| [14A](../design/screens/14a-goals.html) | Goals | /goals; /goals/[id]/outcomes/new | Plan section; outcomes separate from score; poses: none |
| [14B](../design/screens/14b-update-outcome.html) | Update outcome | /goals; /goals/[id]/outcomes/new | Plan section; outcomes separate from score; poses: none |
| [15A](../design/screens/15a-reviews.html) | Reviews | /reviews; /reviews/[cycleId]/[week] | Insights section; review list/form; poses: none |
| [15B](../design/screens/15b-weekly-reflection.html) | Weekly reflection | /reviews; /reviews/[cycleId]/[week] | Insights section; review list/form; poses: reflect |
| [16A](../design/screens/16a-insights.html) | Insights | /insights; /insights/patterns | Insights tab; real data or empty state; poses: none |
| [16B](../design/screens/16b-activity-patterns.html) | Activity patterns | /insights; /insights/patterns | Insights tab; real data or empty state; poses: none |
| [17A](../design/screens/17a-archive.html) | Archive | /archive; /archive/[cycleId] | More section; read-only cycle history; poses: none |
| [17B](../design/screens/17b-archived-cycle.html) | Archived cycle | /archive; /archive/[cycleId] | More section; read-only cycle history; poses: explorer |
| [18A](../design/screens/18a-more.html) | More | /more; /settings | More tab; lock distinct from sign-out; poses: none |
| [18B](../design/screens/18b-settings.html) | Settings | /more; /settings | More tab; lock distinct from sign-out; poses: none |
| [19A](../design/screens/19a-offline-status.html) | Offline status | /settings/sync; /reauthenticate | Sync status; reauth never blocks local access; poses: none |
| [19B](../design/screens/19b-reauthentication.html) | Reauthentication | /settings/sync; /reauthenticate | Sync status; reauth never blocks local access; poses: none |
| [20A](../design/screens/20a-record-activity.html) | Record activity | /today/activities/[id]/record | Focused logging and successful-save state; poses: none |
| [20B](../design/screens/20b-activity-saved.html) | Activity saved | /today/activities/[id]/record | Focused logging and successful-save state; poses: encourage |
| [21A](../design/screens/21a-add-goal.html) | Add goal | /goals/new; /habits/new | Focused creation forms; poses: planner |
| [21B](../design/screens/21b-add-habit.html) | Add habit | /goals/new; /habits/new | Focused creation forms; poses: none |
| [22A](../design/screens/22a-closed-weekly-scorecard.html) | Closed weekly scorecard | /weekly/[cycleId]/[week]/scorecard; /weekly/[cycleId]/[week]/history | Closed score and audit history; poses: celebrate |
| [22B](../design/screens/22b-correction-history.html) | Correction history | /weekly/[cycleId]/[week]/scorecard; /weekly/[cycleId]/[week]/history | Closed score and audit history; poses: none |
| [23A](../design/screens/23a-cycle-retrospective.html) | Cycle retrospective | /reviews/[cycleId]/retrospective; /cycle/[id]/close | Retrospective/explicit close; poses: reflect |
| [23B](../design/screens/23b-close-cycle.html) | Close cycle | /reviews/[cycleId]/retrospective; /cycle/[id]/close | Retrospective/explicit close; poses: calm |
| [24A](../design/screens/24a-backup-and-restore.html) | Backup and restore | /settings/backup; /settings/sync/conflicts/[id] | Backup/recovery and explicit conflict resolution; poses: none |
| [24B](../design/screens/24b-conflict-review.html) | Conflict review | /settings/backup; /settings/sync/conflicts/[id] | Backup/recovery and explicit conflict resolution; poses: none |
| [25A](../design/screens/25a-save-failure.html) | Save failure | Contextual state, not a separate feature route | Save failure or safe-update prompt; poses: none |
| [25B](../design/screens/25b-application-update.html) | Application update | Contextual state, not a separate feature route | Save failure or safe-update prompt; poses: none |

10B has an unresolved reflect/encourage conflict. Cycle identity samples must use the actual
selected identity at runtime. See PHASE_00_ARCHITECTURE.md for precedence and decisions.
