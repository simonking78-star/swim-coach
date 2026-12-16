# Review: <section> — <YYYY-MM-DD>

- **Reviewer:** <agent or session>
- **Commit:** <short sha>
- **Environments:** staging (writes), production (read only)
- **Roles tested:** none / helper / coach / head coach / club admin (other club) / parent / swimmer

## Summary

<Two or three sentences: overall state, the worst problem, what to do first.>

| Severity | Count |
|---|---|
| P0 | 0 |
| P1 | 0 |
| P2 | 0 |
| P3 | 0 |

## Findings

### <ID e.g. ATT-01> <short title> — P<0-3>

- **Where:** `path/to/file.tsx:123` · table/policy/function name · screen route
- **What happens:** <concrete inputs → wrong output, crash, leak or rule break>
- **Evidence:** <SQL with row counts, screenshot path, or code excerpt. No personal data; use ids or "swimmer A">
- **Rule or check:** <checklist item, e.g. A.3, B "no hard deletes">
- **Fix:** <specific change; SQL for policy fixes>
- **Roadmap:** <A-### added / existing item noted / none>
- **Needs Simon?:** no / yes, because <one of the CLAUDE.md stop-and-ask cases>

## Checklist results

| Item | Result | Note |
|---|---|---|
| A.1 RLS | pass/fail/n.a. | |
| A.3 Role impersonation | | |
| … | | |

## Not checked

<Anything skipped and why, so the next review picks it up.>
