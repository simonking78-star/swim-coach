---
description: Review Coach Tools — one section, every section, or the standalone apps — using the docs/review pack
argument-hint: <section key> | all | standalone | known-issues
---

Review Coach Tools using the pack in `docs/review/`. Argument: `$ARGUMENTS`

1. Read `CLAUDE.md` and `docs/review/README.md`.
2. Always start by checking `docs/review/03-known-issues.md`: confirm each issue as still open, fixed or not reproducible, and update that file.
3. Then:
   - **`known-issues`**: stop after step 2. Report back.
   - **a section key** (`core`, `attendance`, `feedback`, `monthly-log`, `stopwatch`, `season`, `timetables`, `sessions`, `drills`, `competitions`, `swimmers`, `awards`, `measures`, `statistics`, `membership`, `admin`, `appdev`, `edge-functions`): run the `section-reviewer` agent for that section. If the section touches children's, medical or membership data, or changes who can see what, also run `security-auditor` on the section's tables.
   - **`standalone`**: run `section-reviewer` once for each app in `apps/`, plus the coach-cpd check in `04-standalone-apps-and-skills.md`.
   - **`all`**: run `security-auditor` once for the whole database first. Then run `section-reviewer` for every section in the order of `01-section-map.md`; independent sections can run in parallel. Then run `standalone`, then `design-reviewer` across the main screens.
4. Merge the results into `docs/review/findings/<YYYY-MM-DD>-summary.md`: a table of every P0/P1 finding across sections, and the counts per section.
5. Put each P0/P1 into `app_dev_tasks` (area = section; Must for P0, Should for P1), unless it duplicates an item. In that case, add a note to the existing item.
6. Follow `CLAUDE.md` "How changes are made". Fix P0s now unless they hit a stop-and-ask case. Commit the findings files on a branch named `review/<YYYY-MM-DD>`.
7. Send Simon only a short summary: how many issues at each severity, what was fixed and went live, and anything that needs his decision (one question, with your recommendation).
