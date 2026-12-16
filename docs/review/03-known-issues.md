# Known issues to confirm first

Found on 16 Dec 2026 while this pack was being prepared, from the repository at commit `35d483b` and read-only queries on production (`nxlgeykipnvswyeshrbl`). Staging couldn't be queried through the connector (password authentication failed); check it with the CLI. Confirm each issue, then mark it fixed, open (with an `app_dev_tasks` id) or not reproducible.

## P0: live app depends on database changes that production doesn't have

`main` deploys to production, but six migrations in `supabase/migrations/` have not been applied there. Checked by name in `supabase_migrations.schema_migrations` and by looking for the objects themselves:

| Migration | Missing in production | Live code that needs it |
|---|---|---|
| `20261209171000_coach_monthly_log.sql` | `swimmer_monthly_logs`, `swimmer_monthly_log_history`, `swimmer_monthly_logs_public`, `monthly_log_refresh_snapshot()` | Monthly log section (in the Daily menu); Results tab "monthly log" block |
| `20261209170000_swimmer_results.sql` | `swimmer_results_summary()` | Swimmer profile → Results tab (`lib/profileResults.ts`) |
| `20261126160000_a159_feedback_digests.sql` | `feedback_digests` | `components/ParentUpdates.tsx` in Feedback; `lib/digests.ts` |
| `20261124100000_a156_ai_gateway.sql` | `ai_budgets`, `ai_prompts`, `ai_runs` | `ai-assist` edge function budget and logging |
| `20261209090000_ai_report_summary.sql` | (check what it creates) | Swimmer PDF AI summary (`lib/reportSummary.ts`) |
| `20261119090000_session_writer_focus.sql` | `session_plans.focus_categories` | Session writer focus buttons (`lib/sessionWriter.ts`); the roadmap PDF records this as "awaiting approval" |
| `20261126150000_a179_mm_compare_min_group.sql` | (new body of `mm_swimmer_compare`) | Minimum group size in Metrics & Measures comparisons, a privacy safeguard |

The repository and production migration histories don't line up one-to-one; several older files were applied under different names or versions. Confirm the rest by object, not by name.

**To do:**
1. Open each affected screen in production as the developer admin (read only) and record what breaks.
2. Apply the missing migrations to staging, check them, and run `security-auditor`. Then apply them to production, in timestamp order. They add objects and don't remove data, so under `CLAUDE.md` this doesn't need Simon. The exception is `focus_categories`, which was waiting on his approval: check `app_dev_tasks` first.
3. Add a guard to the workflow so this can't recur: `release-tester` should fail when `database.types.ts` references objects that production lacks, or when `supabase/migrations/` has files whose objects production doesn't have.

## P1: SECURITY DEFINER functions open to every signed-in user

Advisor 0029 lists 29 SECURITY DEFINER functions executable by `authenticated`. Those that change or reveal sensitive data matter most: `erase_swimmer`, `dsar_export`, `dsar_text_mentions`, `apply_retention`, `deactivate_swimmer`, `reactivate_swimmer`, `list_deactivated_swimmers`, `set_swimmer_birth_year`, `mm_set_rebaseline`, `vocab_merge`, `vocab_approve`, `vocab_reject`, `set_squad_order`, `set_award_squads`. Confirm that each checks role and club inside its body. Revoke execute where the app never calls the function directly. This is roadmap item A-178.

## P1: hard deletes in client code

Simon's rule is that nothing is hard-deleted. Review each call and decide whether it's a link table (acceptable) or a record (not acceptable):

- `web/src/lib/admin.ts:35`: `squads` delete. **Likely breaks the rule**; squads should be disabled.
- `web/src/lib/measures.ts:314`: `mm_results` delete for a swimmer in a session. Check whether this is correcting a test entry or losing a result.
- `web/src/lib/season.ts:98` (`timetable_session_overrides`), `:377` (`season_squads`), `lib/admin.ts:233–265` (`user_roles`, `user_squads`, `user_swimmers`, `role_test_mode`), `lib/vocab.ts:119` (`term_targets`): link and settings rows. Probably fine, but role removals should leave an audit trail (A-100).

## P1: auth hardening

- Leaked-password protection is off (advisor). It needs Supabase Pro (A-017, blocked on Simon's decision about Pro at about $25 a month).
- No MFA for superadmin and club admin (A-017).
- No restore test from backup (A-020).

## P2: other items to check

- `swimmer_archive` has RLS enabled and no policy (advisor 0008). That's fine if only definer functions reach it; confirm, and register it in `tenancy_scope` if it isn't already.
- Requests over 1,000 rows. `lib/swimmers.ts:135` uses `.limit(10000)` and `lib/membership.ts:202` uses `.limit(5000)`. PostgREST still caps each response at the project's `max_rows` (default 1,000), so results may be silently cut short. Check `max_rows` and page with `.range()` or move the work into an RPC.
- `app_dev_tasks` doesn't match reality. 54 items are "doing" (most of S6 and S7, awaiting signed-in checks). A-116 and A-117 are still "todo" although Phases 6a and 6b went live on 19 Nov. MM-01 to MM-13 aren't all in the table, and their provisional numbers clash with A-120 to A-132. Run `backlog-planner` to tidy it.
- `web/package.json` is still at version 0.2.0, with several "Unreleased" sections in `RELEASE_NOTES.md`. Cut a release, so the footer version means something to testers.
- There are no automated tests. See checklist section G.
- Dead code. `pages/tests/Tests.tsx`, `StartTest.tsx` and `TemplateEditor.tsx` are reachable only through each other and `RunTest`. `coach-tools-deploy/` is retired. Decide whether to remove them or keep them as an archive.
- `pages/vocab/Review.tsx:13` has a comment that names Claude. It's a comment, not on-screen text; confirm nothing user-visible says "Claude".
- Gender is missing for most swimmers, which limits CQT/CCT banding in `lib/cqt.ts` (Season planner, Squad Standing).
- Membership: no real medical data should go in until the S11 compliance items (DPIA, privacy notice, retention) are done. Check whether any is already there (`select count(*) from swimmer_medical`; count only).

## Snapshot (16 Dec 2026, production)

- `app_dev_tasks`: 36 done, 54 doing, 76 todo, 3 blocked, 1 dropped.
- `app_feedback`: 1 suggestion.
- RLS is enabled on all 99 public tables.
- Rows (estimated): `swim_results` 16k, `swimmers` 1.8k, `attendance_records` 2.8k, `swimmer_award_outcomes` 3.3k, `app_events` 2.1k, `swimmer_feedback` 77, `session_plans` 45.
