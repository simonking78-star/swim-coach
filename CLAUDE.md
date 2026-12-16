# Coach Tools (swim-coach)

Coach Tools is Simon King's swimming-club app: attendance, swimmer feedback, session plans, season planning, results and statistics, Metrics & Measures testing, Club Awards, Squad Standing, membership administration and more. It runs as a responsive PWA that works on a phone and stretches to a desktop browser.

The pilot club is Redhill and Reigate Swimming Club (RRSC, club code RERS). Simon is head coach there and the app's developer and administrator. Data protection roles for the pilot: RRSC is the controller, and Simon King (sole trader) is the processor. The app is free to RRSC.

## Repository layout

- `web/`: the live app. Vite, React 18, TypeScript, React Router, TanStack Query, supabase-js, Chart.js, jsPDF, vite-plugin-pwa.
  - `src/lib/access.ts` mirrors the roles × sections permission matrix. Row-level security (RLS) in Supabase is the real control.
  - `src/lib/database.types.ts` holds the generated schema types. Regenerate them after every migration.
  - `RELEASE_NOTES.md`: add an entry for each user-facing change.
- `apps/`: standalone static apps, each its own Netlify site sharing the same Supabase project (`club-awards`, `session-planner`, `swipe-register`). Each has its own `netlify.toml`, with the base directory set to its folder.
- `supabase/migrations/`: every schema change, as timestamped SQL. `supabase/functions/`: edge functions (`ai-assist`, `analyse-session-plan`, `invite-user`, `review-vocabulary-term`). `supabase/templates/new_table_rls.sql` is the template for new tables. `supabase/seed/`: seed data.
- `scripts/build-web.sh`: the Netlify build. It builds `web/` into `site/`.
- `coach-tools-deploy/`: the retired single-file classic app. Don't build on it. Old `/classic/` and `/v2/` links redirect to the root.

## Deploys

- Netlify site `swimmers-gb` (https://swimmers-gb.netlify.app) deploys from `main` automatically.
- Deploy previews and branch deploys point at the **staging** Supabase project. Production builds use the production keys in `web/src/lib/supabase.ts`.
- A commit that only touches `apps/` doesn't redeploy Coach Tools (see the `ignore` rule in `netlify.toml`).
- Local: `cd web && npm install && npm run dev`.

## Supabase

- Production: `swimmers-gb`, project ref `nxlgeykipnvswyeshrbl` (eu-west-2). The sign-in account is held under simonking78@hotmail.co.uk.
- Staging: `swimmers-gb-staging`, project ref `zefgaemhqgczyqwamfjs`. Apply migrations to staging first, check, then apply to production.
- **Tenancy guard:** every new public table must either have `club_id uuid not null references public.clubs` (see the template) or be registered first in `app_private.tenancy_scope` as `shared`, `child`, `platform` or `legacy`, with a reason. Otherwise the migration is blocked.
- The development action list lives in the `app_dev_tasks` table and specs in `app_dev_specs`. These are the source of truth, and the /coach-app skill reads and updates them. Older specs referred to as `claude/specs/...` were project documents in Claude, not files in this repository.

## Rules Simon has set

- UK English. On screen, say "AI", never "Claude".
- Keep buttons, dropdowns and date pickers tightly padded, never widely spaced or overlapping.
- Never hard-delete records. "Delete" disables them (`is_active = false`, `disabled_at`).
- Roles: superadmin, club admin, head coach, coach, helper, parent, swimmer. Helpers see only their own squads' swimmers. All coaches of a swimmer's squad may see that swimmer's medical and emergency information.
- Records belong to the club where they were recorded: attendance, feedback, stopwatch times, squad membership and tests. A swimmer who moves club doesn't take them along. A club sees race results only for its own swimmers, including their past swims for other clubs. Cross-club figures appear only as grouped statistics.
- Erasure requests anonymise: personal details are removed, and race times, test results, year of birth and development data move to the `anon_*` archive tables.
- Deactivated swimmers vanish from every search except the admin deactivation tool, and their results stay, anonymised, in group statistics.
- Attendance counts a session as attended, or the fraction attended for partial attendance. Session length comes from the squad timetable.
- Stroke labels come from one lookup. Dropdowns use the long form (Freestyle, Backstroke, Breaststroke, Butterfly, Individual Medley, Dolphin). Compact spaces use Fr, Bk, Brs, Fly, IM, DLK.
- The roadmap (App dev) and the Suggestions button and inbox are developer level only. Everyone else sees just two numbers in the footer: jobs queued and jobs completed (`app_dev_progress()`).
- Test-set comparisons show every squad tested and its average score as information. They never label squads "above" or "below".
- Test-set scoring uses the swimmer's age at the end of the year.

## How changes are made

Simon wants Claude to own delivery: take a job through to live without asking, and only involve him when something genuinely needs him. Don't ask for approval of plans, layouts or routine changes. Make the sensible call, ship it, and keep a record.

Four specialists live in `.claude/agents/`. Use them as follows:

0. **Choose:** at the start of each session, run `backlog-planner`. It triages new suggestions (the Suggestions button feeds `app_feedback`) and picks the next jobs.
1. **Plan:** for screen or layout work, run `design-reviewer` first and build from its list. Write the plan into the App dev spec (`app_dev_specs`), not to Simon.
2. **Build:** work on a branch. Branch deploys and deploy previews point at staging. Apply migrations to staging first.
3. **Check:** after any migration, edge function or change to who can see what, run `security-auditor`. Before merging, run `release-tester`. Fix what they find and run them again until they pass.
4. **Ship:** when both pass, apply the migration to production, merge to `main` (which deploys), add a line to `web/RELEASE_NOTES.md`, and mark the item done in `app_dev_tasks` with a one-line note of what changed.

Stop and ask Simon **only** when:
- a check still fails and you can't fix it;
- a change would delete or overwrite real club data, drop a column or table holding data, or can't be undone;
- a change would widen who can see swimmer, child, medical or membership data, or share data between clubs;
- it involves money (prices, Stripe, payments), legal or data-protection wording (privacy notices, terms, consent), or messages sent to real parents, coaches or clubs;
- it's a product decision only Simon can make (what to charge, what a club may see, whether to drop a feature).

Then ask one short question with your recommendation. Otherwise, carry on. When a batch of work ships, send Simon a short summary of what went live, nothing more.

## Reviewing the app

`docs/review/` is the review pack: a map of every section (files, tables, RPCs, access, rules), the review checklist, known issues and the standalone apps. Run `/review-app <section | all | standalone | known-issues>`, which uses the `section-reviewer` agent. Keep the section map up to date when you add a section, route, table or RPC.

## Related

- The coach CPD and RPL builder site is a separate repository and Netlify site, `coach-cpd`, sharing this Supabase project.
