# Section map

One block per area of Coach Tools. Each block lists where the code lives, which data it touches, who may use it and the rules it must keep. Paths are relative to `web/src/` unless they start with `supabase/` or `apps/`.

Access levels come from `lib/access.ts`: **E** edit · **SE** edit own squads · **R** read · **SR** read own squads · **CR** read own child or self · blank means no access. RLS is the real control; a mismatch between the matrix and the policies is a finding.

The menu groups (`sections.ts` → `NAV_GROUPS`) are Daily, Planning, Swimmers & data and Admin. Specs cited as `claude/specs/…` are Claude project documents, not repository files. Live specs are in `app_dev_specs`.

Roadmap section numbers (S1–S17) match the roadmap PDF *Coach Tools: path to commercial launch and section completion* (21 Nov 2026).

---

## 0. Platform core (shell, sign-in, clubs, home, PWA)

- **Files:** `main.tsx`, `App.tsx` (routes and the `Gate`), `auth/AuthProvider.tsx`, `auth/SignIn.tsx`, `auth/AppNotIncluded.tsx`, `club/ClubProvider.tsx`, `club/ClubPicker.tsx`, `components/Layout.tsx`, `components/AccountMenu.tsx`, `components/IdleGuard.tsx`, `components/PageErrorBoundary.tsx`, `components/SendFeedback.tsx`, `pages/Home.tsx`, `home/Panels.tsx`, `home/layout.ts`, `lib/coverage.ts` (feedback coverage panel), `pages/Settings.tsx`, `pages/SectionPage.tsx`, `lib/apps.ts`, `lib/lazyPage.ts`, `lib/offline.ts`, `lib/device.ts`, `lib/pageWidth.ts`, `lib/util.ts` (app_events logging), `lib/supabase.ts`, `vite.config.ts` (PWA), `styles.css`.
- **Data:** RPCs `my_access`, `my_features`, `app_dev_progress`; tables `app_users`, `user_roles`, `user_home_layout`, `app_events`, `club_features`, `app_features`, `user_app_limits`, `role_test_mode`, `clubs`.
- **Rules:** sign-in is required (anon cut over in Oct 2026). Users who have no Coach Tools entitlement at any club see `AppNotIncluded`. Home shows role-based panels, and users can arrange their own buttons. The Feedback coverage panel (A-163) reads `squads`, `swimmers` and `swimmer_feedback` under the caller's RLS and shows squad-level coverage only, never per-coach counts. On screen the app says "AI", never "Claude". The footer shows the version and the queued/completed counts.
- **Check especially:** a role-less signed-in user sees nothing that belongs to a club. Role test mode (`role_test_mode`) can't outlive its `expires_at` and is superadmin only. Every page sits inside the error boundary. The service worker doesn't serve a stale shell after a deploy. Idle sign-out works. `my_features` failure is handled.
- **Roadmap:** S1, S3. A-021 (version in footer), A-041 (iOS Add to Home Screen help).

## 1. Attendance (Daily)

- **Route:** `/attendance`
- **Files:** `pages/Attendance.tsx`, `lib/attendance.ts`, `lib/offline.ts`
- **Data:** `attendance_records`, `timetables`, `timetable_sessions`, `timetable_session_overrides`, `session_plans`, `swimmers`, `squad_memberships`
- **Migrations:** `a093_*` (states, minutes-based partials), `attendance_register_fields`, `attendance_linked_to_timetable`, `a096_session_series_details`, `records_stay_with_club`
- **Access:** attendance: superadmin E, club_admin E, head_coach E, coach E, helper SE
- **Rules:** attended = 1; a partial counts as the fraction of the session attended. Session length comes from the squad timetable. A register for a session that isn't on the timetable must confirm the date and the start and finish times. Registers link to that session's plan. Guest swimmers are allowed. Notes, lane and distance can be recorded on a register. Records stay with the club that recorded them.
- **Check especially:** the fraction maths on partials and overrides. Timezone at the edges of a day (Europe/London; BST changes). Offline queueing and replay without duplicates. Helpers limited to their own squads. Deactivated swimmers hidden.
- **Roadmap:** S4. A-093 to A-096 (doing), A-097 safeguarding flags, A-102/A-103 reports.

## 2. Feedback and squad feedback (Daily)

- **Route:** `/feedback`
- **Files:** `pages/Feedback.tsx`, `pages/SquadFeedback.tsx`, `components/feedbackParts.tsx`, `components/RemedialPicker.tsx`, `components/ParentUpdates.tsx`, `lib/feedback.ts`, `lib/feedbackPdf.ts`, `lib/digests.ts`, `lib/stats.ts`
- **Data:** `swimmer_feedback`, `squad_feedback`, `squad_drill_weeks`, `seasons`, `macros`, `feedback_digests` (AI parent summaries); edge function `ai-assist`
- **Migrations:** `squad_feedback`, `swimmer_feedback_remedial_drills`, `squad_feedback_multiple_remedial_drills`, `a159_feedback_digests`, `a156_ai_gateway`
- **Access:** feedback: superadmin E, club_admin E, head_coach E, coach SE, parent CR, swimmer CR
- **Rules:** stroke labels come from the lookup. AI turns coach feedback into simple parent messages, which a coach approves before release. Text sent to AI goes through `_redact.ts`. Parents and swimmers see only their own record.
- **Layout:** at 1280px+ coaches (not CR) get the swimmer list beside the feedback pane (A-123 part 3, `SwimmerFeedbackSplit`); the open swimmer is `?swimmer=<id>`, ↑/↓ via `useArrowSelect`, unsaved form or parent update asks before switching. `/feedback` is a wide page; non-split views cap at 1016px with `.fb-narrow`.
- **Check especially:** `ParentUpdates` and digests depend on `feedback_digests`, which is **not in production** (see known issues). Remedial drill links to `drills_library`. Media storage policies (feedback media bucket). Parent CR scope.
- **Roadmap:** S12. A-159 to A-163.

## 3. Monthly log (Daily)

- **Routes:** `/monthly-log`, `/monthly-log/:swimmerId`, `/monthly-log/swimmer/:swimmerId`
- **Files:** `pages/monthlylog/MonthlyLog.tsx`, `components/monthlyLogParts.tsx`, `lib/monthlyLog.ts`
- **Data:** `swimmer_monthly_logs`, `swimmer_monthly_log_history`, view `swimmer_monthly_logs_public`, RPC `monthly_log_refresh_snapshot`, `swimmer_feedback`
- **Migration:** `20261209171000_coach_monthly_log.sql`. **Not applied to production.**
- **Access:** monthlylog: superadmin E, club_admin E, head_coach E, coach SE. Parents see published entries on the profile Results tab only.
- **Rules:** the form follows the Coach Feedback Form, questions 1–9 plus a technique table. It saves as you type. A frozen data snapshot is kept and can be refreshed. Every change goes into history. **Question 9 (welfare) is for coaches only and must never reach the public view or the parent PDF.**
- **Check especially:** that the public view really excludes Q9, at column level as well as in the UI. History is append-only. Draft and Published states.
- **Spec:** `claude/specs/coach-monthly-log.md`, A-195 to A-202.

## 4. Stopwatch (Daily)

- **Route:** `/stopwatch`
- **Files:** `pages/Stopwatch.tsx`, `lib/stopwatch.ts`
- **Data:** `stopwatch_times`
- **Access:** stopwatch: superadmin E, club_admin E, head_coach E, coach E, helper SE
- **Rules:** start, stop and rep buttons. Pick a swimmer or squad. Times post to the swimmer's profile labelled with stroke (from the lookup) and distance. Times stay with the club.
- **Check especially:** timer accuracy when the phone screen locks or the tab is in the background (use timestamps, not intervals). Rep splits. What happens to a session that isn't saved.

## 5. Season planner (Planning)

- **Routes:** `/season`, `/season/plan`, `/season/competition/new|:id`, `/season/macro/new|:id`, `/season/macro/:id/weeks`
- **Files:** `pages/season/*` (Season, Planning, SeasonBoard, SeasonDesktop, SeasonPanels, BoardEditors, CompForm, CompMacroModal, MacroForm, Micros), `components/seasonParts.tsx`, `lib/season.ts`, `lib/seasonBoard.ts`, `lib/cqt.ts` (1,010 lines of county/club qualifying-time logic)
- **Data:** `seasons`, `season_squads`, `season_windows`, `season_breaks`, `season_competitions`, `season_competition_squads`, `season_competition_docs`, `macros`, `macro_squads`, `macro_competitions`, `micros`, `micro_sessions`, `club_events`, `club_competition_standards`, `competition_registrations`, `qualifying_times`, `galas`, `mm_sessions`; RPCs `season_plan_panels`, `season_plan_mm`
- **Access:** season: superadmin E, club_admin E, head_coach E, coach R. registrations: coach SE.
- **Rules:** the desktop shows an annual view (104 half-week columns), squad bands with macro and meso brackets, competition markers, volume shading, and training, metrics and competition panels. Test windows sit in `season_windows`, owned by the season plan. A test run outside a window prompts the coach to add one. The layout must work on a phone as well as a desktop (a project instruction).
- **Check especially:** the `cqt.ts` banding (gender is missing for most swimmers, which limits CQT/CCT bands). Paint in 1 s or less on desktop (A-142). Edit drawers. That coaches really are read-only.
- **Roadmap:** S6. A-131 to A-144 (all "doing", awaiting signed-in checks), S7 links A-145 to A-151.

## 6. Timetables (Planning)

- **Routes:** `/timetables`, `/timetables/new`, `/timetables/:id/edit`
- **Files:** `pages/timetables/Timetables.tsx`, `pages/timetables/TimetableForm.tsx`
- **Data:** `timetables`, `timetable_sessions`, `timetable_session_overrides`, `session_plans` (week plan), `squads` (club order); RPC `my_plan_squads` decides who sees "+ Write" per squad.
- **Week plan:** below 1024px, one card per squad; at 1024px and wider, a squads × Mon–Sun grid (A-125) with "Show details" for the cards. The week is kept in `?wk=`. Cancelled dates don't count as written or missing.
- **Access:** timetables: superadmin E, club_admin E, head_coach E, coach R, helper R, parent R, swimmer R
- **Rules:** "Delete" disables the record. Session times drive attendance length.
- **Check especially:** that a change to a timetable doesn't silently rewrite past attendance fractions, unless that is the intended recalculation (see the Oct 2026 decision to recalculate monthly figures). Overrides.

## 7. Session plans, session writer, archive and glossary (Planning)

- **Routes:** `/sessions/:id?` (one route; `PlanList` shows the plan full page on phones or when opened from Timetables/Season/Archive, and list + plan side by side at 1280px and wider, A-123 part 2), `/sessions/archive`, `/sessions/new`, `/sessions/new/blocks`, `/sessions/:id/edit`, `/sessions/:id/blocks`
- **Files:** `pages/plans/*` (PlanList, PlanArchive, PlanView, PlanEditor, SessionWriter), `components/planParts.tsx`, `lib/plans.ts`, `lib/planPdf.ts`, `lib/sessionWriter.ts`
- **Data:** `session_plans` (`created_by` author; `focus_categories` **missing in production**), `session_plan_sets`, `planner_glossary`, `plan_line_usage`, `drill_set_line_archive`, `micro_sessions`, `micros`, `macros`, `season_windows`, `swimmer_feedback`, `squad_feedback`; RPCs `my_plan_squads`, `link_attendance_to_plan`, `can_write_plans_for`; edge function `analyse-session-plan` (with `_redact.ts` and `_review.ts`)
- **Migrations:** `freetext_session_planner`, `planner_glossary`, `session_writer_focus` (**not in production**), `session_plan_author`, `coach_own_squad_plans`, `a154_*`
- **Access:** plans: superadmin E, club_admin E, head_coach E, coach E, helper R. Coaches write plans for their own squads (`coach_own_squad_plans`).
- **Rules:** on desktop the writer has three panes: write; season macro/meso/micro; feedback. On a phone it shows layers in this order: 1 Season plan, 2 Feedback to date, 3 Write plan. Unknown terms are flagged to the glossary. Obvious duplicates are merged, and only the head coach is told. Coaches aren't told when a term is rejected. Plans are labelled with their author, and the archive can be filtered by author. AI analysis goes only by what is on the plan.
- **Check especially:** what the writer does when the `focus_categories` column doesn't exist in production. Redaction before AI. Glossary scoping per club.
- **Roadmap:** S8. A-154 (doing). Entitlements not started.

## 8. Drills & Skills and vocabulary review (Planning)

- **Routes:** `/drills`, `/drills/review`
- **Files:** `pages/Drills.tsx`, `pages/vocab/Review.tsx`, `pages/vocab/ClubTerms.tsx`, `components/drillParts.tsx`, `components/DrillEditModal.tsx`, `components/vocabParts.tsx`, `lib/drills.ts`, `lib/vocab.ts`
- **Data:** `drills_library`, `drill_periodisation`, `vocabulary_terms`; RPCs `vocab_approve`, `vocab_reject`, `vocab_merge`, `vocab_ack_merge`, `vocab_can_review`; edge function `review-vocabulary-term`
- **Access:** plans row (coach E, helper R). Only reviewers may approve or merge (`vocab_can_review`).
- **Rules:** each drill records its intended development (technical, skills, physical, mindset/race craft, tied to OADF). The development target lists were confirmed in Nov 2026.
- **Layout (A-123 part 5):** the open drill is `?drill=<id>` on `/drills`. At 1280px+ it shows beside a compact list (`.pane-layout.split`, `useArrowSelect`; the shared body is `DrillInfo` in `drillParts.tsx`); below 1280px it opens `DrillInfoModal`, which the plan editor also uses. Filters never close the open drill; a club change closes it and clears ticked drills. Club terms never splits.
- **Check especially:** that the `vocab_*` SECURITY DEFINER functions check the caller's role and club inside the function. Shared library rows compared with club rows.

## 9. Competitions (Planning)

- **Route:** `/competitions`
- **Files:** `pages/Competitions.tsx` (`MeetDetail` is shared by the accordion and the pane), `lib/season.ts`, `lib/useArrowSelect.ts`, `pages/season/CompMacroModal.tsx`, `components/seasonParts.tsx` (`QtModal`)
- **Data:** `competitions` (shared, filled by the `competition-scrape` skill), `competition_events`, `competition_files`
- **Access:** uses the timetables row.
- **Rules:** meets are listed by Level and by Short/Long Course, with a link input and file icons.
- **Layout (A-123 part 6):** below 1280px each meet opens as an accordion (one at a time under 768px). At 1280px and wider, a selected meet (`?focus=<id>`, replaced in the URL, other params such as `q` kept) shows beside the list and Up / Down move through the filtered meets; "Close ✕" removes `focus`. Inbound `/competitions?focus=` links from Season open, scroll to and select the meet; `?q=` links (used when a season meet has no linked competition) only prefill the search and filter the list. A `focus` not in the upcoming list shows "That competition is no longer in the upcoming list." with the list unsplit. Eligibility and Entry are placeholder buttons awaiting a decision.
- **Check especially:** that external links open safely (`rel="noopener"`). That shared rows can't be edited by a club user.

## 10. Swimmers roster and swimmer profile (Swimmers & data)

- **Routes:** `/swimmers/:id?` (one route; `Swimmers` renders the full-page profile on phones and for parents, and list + profile side by side at 1280px and wider, A-123)
- **Files:** `pages/Swimmers.tsx`, `pages/SwimmerProfile.tsx` (`inPane` prop), `lib/useArrowSelect.ts`, `pages/swimmer/ResultsTab.tsx`, `components/resultsCharts.tsx`, `components/EventChart.tsx`, `lib/swimmers.ts`, `lib/results.ts`, `lib/profileResults.ts`, `lib/swimmerPdf.ts`, `lib/resultsPdf.ts`, `lib/reportSummary.ts`
- **Data:** `swimmers`, `swim_results`, `attendance_records`, `swimmer_feedback`, `stopwatch_times`; RPC `swimmer_results_summary` (**not in production**); `ai-assist` for the PDF summary
- **Migrations:** `swimmer_results`, `ai_report_summary` (**neither in production**)
- **Access:** roster: superadmin E, club_admin E, head_coach R, coach SR, helper SR, parent CR
- **Rules:** squad and age filters with a live count. Tapping a swimmer nests into their attendance, feedback and results. The PDF has a tick-list of the parts to include, Club Awards progress, and an AI summary of all coaches' feedback written for parents. Test positions show levels only, never ages. Race results are visible only for the club's own swimmers (including their past swims for other clubs). Deactivated swimmers are hidden.
- **Check especially:** the Results tab in production (depends on the missing RPC). That the PDF never includes Monthly log Q9 or medical data. Year of birth only, never a full date of birth, on outputs.

## 11. Club Awards (Swimmers & data)

- **Routes:** `/awards`, `/awards/squad/:sq`, `/awards/squad/:sq/award/:aw`, `/awards/squad/:sq/award/:aw/c/:outcome`, `/awards/squad/:sq/swimmer/:sw`; Statistics → `/statistics/awards`
- **Files:** `pages/awards/Awards.tsx`, `components/awardParts.tsx`, `lib/awards.ts`, `lib/awardStats.ts`, `pages/stats/AwardsProgress.tsx`
- **Data:** `club_award_levels`, `club_award_outcomes`, `swimmer_club_awards`, `swimmer_award_outcomes`, views `swimmer_award_points` and `swimmer_award_progress`, `attendance_records` (marking by register); RPC `set_award_squads`
- **Migrations:** `club_awards`, `club_award_points`, `squad_order_and_award_squads`, `award_marks_session`
- **Access:** awards: superadmin E, club_admin E, head_coach E, coach SE, helper SR, parent CR, swimmer CR
- **Rules:** awards 1–6, with each criterion on a 5-point scale (20% each). "All complete" quick marking. Mark by squad, by criterion, by swimmer, or for one register's swimmers. Points = award number × % complete, 2,100 maximum. The head coach chooses which squads the scheme applies to.
- **Standalone twin:** `apps/club-awards` (see `04-standalone-apps-and-skills.md`). Both must give the same results.

## 12. Metrics & Measures and legacy Test & Assess (Swimmers & data)

- **Routes:** `/measures`, `/measures/library`, `/measures/protocol/:id`, `/measures/run`, `/measures/session/:id`, `/measures/results`, `/measures/monthly`, `/measures/windows`, `/measures/work`, `/measures/work/:id`. Legacy: `/tests/run/:id`; other `/tests/*` paths redirect.
- **Files:** `pages/measures/*`, `components/TestSetCard.tsx`, `components/TestWindowCharts.tsx`, `lib/measures.ts`, `lib/tests.ts`, `lib/testPdf.ts`, `pages/tests/*` (legacy; only `RunTest` is routed)
- **Data:** `mm_protocols`, `mm_protocol_versions`, `mm_sessions`, `mm_trials`, `mm_results`, `mm_reliability`, `mm_determinants`, `mm_questions`, `season_windows`, `season_squads`; RPCs `mm_cycle_week`, `mm_plan_lines`, `mm_refresh_exposure`, `mm_set_rebaseline`, `mm_swimmer_compare`, `mm_swimmer_exposure`, `mm_window_rows`, `mm_window_months`, `mm_variant_window_rows`. Legacy: `test_set_templates`, `test_sessions`, `test_results`, RPC `set_swimmer_birth_year`.
- **Migrations:** `metrics_and_measures`, `mm_exposure`, `mm_monthly_window`, `mm_compare_all_squads`, `a179_mm_compare_min_group` (**not in production**), `mm_kick_gap_test`, `metrics_season_link*`
- **Access:** uses the stopwatch row (coach E, helper SE).
- **Rules:** test protocols are fixed and graded by level, and coaches can't edit them. Score = age × test level × reps completed, using age at year end. Comparisons list every squad tested with its average, and never label squads "above" or "below". The monthly testing window has bar and line charts. The 50 m kick test is with fins, then without. Only tested swimmers' results are kept.
- **Check especially:** whether the minimum group size for comparisons (a179) is enforced in production. Without it, small groups could reveal individuals. Whether the `pages/tests/*` files are dead code. That no "above/below" wording survives.
- **Roadmap:** S7. MM-01 to MM-13 are not yet all in `app_dev_tasks`.

## 13. Statistics (Swimmers & data)

- **Routes:** `/statistics`, `/statistics/regression`, `/statistics/compare`, `/statistics/squad-review`, `/statistics/tests`, `/statistics/test-window`, `/statistics/awards`, `/statistics/standing`
- **Files:** `pages/stats/*` (StatsHub, Regression, Compare, SquadReview, TestResults, AwardsProgress, SquadStanding), `lib/regression.ts`, `lib/compare.ts`, `lib/squadReview.ts`, `lib/standing.ts`, `lib/chartSetup.ts`
- **Data:** `swim_results`, `swimmers`, `squad_month_snapshots`, `standing_times`, `standing_levels`; RPCs `squad_month_figures`, `squad_review_allowed`, `squad_standing_inputs`, `squad_standing_times`
- **Access:** stats: superadmin E, club_admin R, head_coach R, coach R, parent CR, swimmer CR. Squad Standing is head coach and above. Squad review is gated by `SquadReviewGate` and `squad_review_allowed` (A-092: tighten).
- **Rules:** Swimmer Comparison works across clubs only through grouped figures. Monthly squad review uses the single attendance rule. Squad Standing = 25% best events + 25% other races + 25% test set + 25% attendance (rolling 90 days), with the labels Above / Meets / Not meeting / Not assessed for swimmers (not for squads).
- **Check especially:** that parents and swimmers can't reach other swimmers' data through Compare or Regression. That Squad Standing's figures match the `rrsc-squad-standing` skill. Chart performance on large result sets (`swim_results` is about 16k rows).

## 14. Membership (Admin)

- **Route:** `/membership`
- **Files:** `pages/membership/*` (Membership, AccountProfile, AthleteProfile, FeesEditor, parts), `components/DataTable.tsx`, `lib/membership.ts`
- **Data:** `member_accounts`, `member_guardians`, `member_fees`, `member_audit`, `swim_england_registrations`, `swimmer_medical`, `swimmer_emergency_contacts`, `swimmers`, `user_roles`
- **Access:** membership: superadmin E, club_admin E, head_coach R. medical: superadmin E, club_admin E, head_coach R, coach SR.
- **Rules:** the app is the club's master member record. Billing is fee amounts and paid status only. **Medical and emergency data are special category:** all coaches of the swimmer's squad may read them, nobody else below club admin. No real medical data goes in until the DPIA, privacy notice and retention items are done (S11).
- **Check especially:** column-level exposure of medical fields through the general `swimmers` select. `member_audit` coverage. CSV export, if any.
- **Roadmap:** S9. M-02 to M-11, A-061, A-109.

## 15. Admin, users and data protection (Admin)

- **Routes:** `/admin`, `/admin/squads`, `/admin/add-member`, `/admin/move-squad`, `/admin/move-club`, `/admin/deactivate`, `/admin/users`, `/admin/data-protection`
- **Files:** `pages/admin/Admin.tsx`, `pages/admin/Users.tsx`, `pages/admin/DataProtection.tsx`, `components/adminParts.tsx`, `lib/admin.ts`, `lib/squadOrder.ts`, `lib/clubs.ts`
- **Data:** `squads`, `squad_memberships`, `swimmers`, `clubs`, `app_users`, `user_roles`, `user_squads`, `user_swimmers`, `role_test_mode`, `swimmer_archive`, `anon_*`, `erasure_log`; RPCs `deactivate_swimmer`, `reactivate_swimmer`, `list_deactivated_swimmers`, `set_squad_order`, `dsar_export`, `dsar_text_mentions`, `erase_swimmer`, `retention_due`, `apply_retention`; edge function `invite-user`
- **Access:** admin: superadmin E, club_admin E. Head coaches see only Manage squads (squad order).
- **Rules:** deactivation hides a swimmer from every search except this tool and keeps their results, anonymised, in group statistics. Reactivation repopulates the records. Erasure anonymises personal details into the `anon_*` tables. Moving a club leaves records with the old club. Nothing is ever hard-deleted.
- **Check especially:** that `erase_swimmer`, `dsar_export` and `apply_retention` check role and club inside the function. They are executable by every signed-in user (advisor 0029). `swimmer_archive` has RLS on but no policy (fine if it's only reached through definer functions; confirm). `invite-user` can't grant a role above the caller's own.

## 16. App dev, roadmap and suggestions (Admin, developer only)

- **Route:** `/appdev`
- **Files:** `pages/AppDev.tsx`, `components/Roadmap.tsx`, `components/SendFeedback.tsx`, `lib/suggestions.ts`, `lib/specs.ts`
- **Data:** `app_dev_tasks`, `app_dev_specs`, `app_feedback`; storage bucket `app-suggestions` (private); RPC `app_dev_progress` (counts for everyone)
- **Access:** appdev: superadmin only. Everyone else sees only the two footer numbers.
- **Layout:** at 1280px+ the open action (`?task=<id>`, replaced not pushed) or a new action shows in a `.pane-detail` beside the milestone-grouped list (A-123 part 7); ↑/↓ via `useArrowSelect` follow milestone group order, search `#ad-q`. One `TaskEditor` keyed by task id; it registers `useLeaveGuard` and every switch calls `confirmLeave`. Save keeps the pane open. The open row's status select is disabled. Milestones, Role test, Roadmap, Suggestions and Specs stay full width above; `#ad-list` (`.ad-anchor`, scroll-margin-top) is the Roadmap jump target. Below 1280px the editor opens inline under its row.
- **Check especially:** that `app_dev_progress()` returns counts only. That suggestion documents can't be read by non-developers. That a sender's identity is never shown to other coaches.

---

## Supabase edge functions (shared)

| Function | Used by | Check |
|---|---|---|
| `ai-assist` (`_ai.ts`, `_redact.ts`) | Feedback digests, swimmer PDF summary | Redaction of names, DOB and medical data before sending; per-club budget (needs `ai_budgets`/`ai_runs` from the a156 migration, **not in production**); refuses callers with no role |
| `analyse-session-plan` (`_redact.ts`, `_review.ts`) | Session writer, standalone Session Planner | Redaction; result written only for the caller's club |
| `review-vocabulary-term` (`_review.ts`) | Glossary review | Caller must be able to review for that club |
| `invite-user` | Admin → Users | Can't grant a role above the caller's own, or at another club |

Check that the model name, API keys and secrets live only in function secrets, never in `web/`.
