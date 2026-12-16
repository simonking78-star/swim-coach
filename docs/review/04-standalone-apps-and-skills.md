# Standalone apps, related sites and skills

Everything here shares the production Supabase project with Coach Tools. A weakness here is a weakness for Coach Tools too.

## Standalone apps in this repository (`apps/`)

Each is a single static `index.html`, with inline JS, supabase-js from a CDN, its own `sw.js` and `manifest.json`, and a Netlify site whose base directory is the app folder.

| App | Netlify site | Purpose | Tables and RPCs used |
|---|---|---|---|
| `apps/swipe-register` | swipe-register.netlify.app | Coaches swipe swimmers In/Out. Squads appear as icon buttons. Each register links to that session's plan, but the app never creates or edits plans. | `attendance_records`, `swimmers`, `squads`, `squad_memberships`, `clubs`, `timetables`, `timetable_sessions`, `timetable_session_overrides`, `micro_sessions`, `session_plans`, `user_roles` |
| `apps/session-planner` | swim-session-planner | Free-text session planner. Follows the Coach Tools session writer (Season plan / Feedback to date / Write plan). Has an archive labelled by author and gated per club (feature gate). | `session_plans`, `session_plan_sets`, `planner_glossary`, `drills_library`, `seasons`, `macros`, `micro_sessions`, `season_windows`, `season_breaks`, `season_competitions`, `squad_feedback`, `swimmer_feedback`, `swimmers`, `squads`, `clubs`, `timetable_sessions`, `user_roles`; RPCs `my_features`, `my_plan_squads`, `link_attendance_to_plan`; edge function `analyse-session-plan` |
| `apps/club-awards` | Club-Awards-app | Swim England Club Awards 1–6 marking, standalone. | `club_award_levels`, `club_award_outcomes`, `swimmer_club_awards`, `swimmer_award_outcomes`, `swimmers`, `squads`, `clubs`, `attendance_records`, `user_roles`; RPC `my_features` |

**Review each app for:**
1. The same attendance, award and plan logic as `web/` (`lib/attendance.ts`, `lib/awards.ts`, `lib/sessionWriter.ts`). Compare the results for one squad and month.
2. The same rules: deactivated swimmers hidden, helpers limited to their own squads, no hard deletes, "AI" not "Claude", tight padding, stroke lookup.
3. Feature gating: a user without the app's entitlement (`my_features`) gets nothing (spec `claude/specs/feature-gate.md`; Coach Tools and Session Planner access split on 21 Nov 2026).
4. The CDN script is pinned to a version, ideally with a Subresource Integrity hash.
5. Only the publishable (anon) key appears in the HTML. Never the service role.
6. The service worker updates cleanly after a deploy.
7. The phone layout first, but usable on a desktop (project instruction).

## Related site outside this repository

- **coach-cpd** (repo `simonking78-star/coach-cpd`, coach-cpd.netlify.app). This is the CPD and Recognition of Prior Learning builder (Session Coach, Coach Practitioner, Senior Coach Practitioner). It's open to any coach, with a planned Stripe paywall. It uses the same production Supabase project: tables `rpl_awards`, `rpl_criteria`, `rpl_evidence`, `rpl_evidence_files`, `rpl_portfolios` (migrations `cpd_rpl_builder_v1`, `cpd_rpl_add_session_coach`).
  - **Check:** open sign-up for coaches outside any club must give those users no route into club data. Run the role-impersonation check from checklist A.3 as a "CPD-only" user with no club role, against every club-owned table. RPL evidence files must be private to their owner. Payments are a "stop and ask Simon" area.

## Claude skills that write to this database

These run outside the app, in Claude with the Supabase connector. A review should confirm that what they write keeps the app's rules: `club_id` set, no duplicates, nothing hard-deleted.

| Skill | Writes |
|---|---|
| `rrsc-register-attendance` | `attendance_records` from SportsEngine Motion register PDFs |
| `rrsc-swimresults-retrieval` (weekly) | `swim_results`, `swimmers` (matched on Swim England ID; unmatched swimmers held for the coach) |
| `swim-results-archive`, `web-swim-archive` (club_id editions) | `swimmers`, `swim_results` (club resolved through `clubs` / `club_codes`); unique key `swim_results_no_dupe` |
| `competition-scrape` | `competitions`, `competition_events`, `competition_files` |
| `coach-app` | `app_dev_tasks`, `app_dev_specs` |
| `rrsc-squad-standing`, `rrsc-swimmer-feedback`, `rrsc-club-attendance-report`, `surrey-qualifying-gap`, `sussex-coach-report` | Read only. Their figures should match the in-app Squad Standing, Results tab and Statistics. |

The older free-text-club skills (`swimming-results-archive`, `web-results-archive`, `coachreport-sussex`) predate the Phase 6b removal of the club name columns. Running one against production now would fail or write bad rows. Flag this if a review finds rows written without `club_id`.
