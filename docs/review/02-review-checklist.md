# Review checklist

Run every part that applies to the section under review. For each item, record pass, fail or not applicable, with evidence.

## A. Data protection and security

Most of the data in this app is about children. Treat every gap as serious.

1. **RLS on every table the section touches.** List the policies (`select * from pg_policies where tablename in (…)`). `using (true)` is acceptable only on shared reference tables (`club_codes`, `qualifying_times`, `competitions`, `conversion_factors`, `standing_times` and similar).
2. **Tenancy.** Each table has `club_id uuid not null references public.clubs`, or a row in `app_private.tenancy_scope` with a sensible scope and reason.
3. **Role impersonation on staging.** Inside `begin; … rollback;`, set `request.jwt.claims` in turn to each of these users, then count the rows each can see in the section's tables:
   - a user with no role
   - a helper (own squads only)
   - a coach
   - a parent (own child only)
   - a swimmer
   - a club admin from a **different** club

   Compare each result with the access row in `01-section-map.md`.
4. **Writes as well as reads.** Try an insert, update and delete for each role. A read-only role must be refused by the database, not just by the UI.
5. **SECURITY DEFINER functions.** Each checks the caller's role and club inside the function, sets `search_path = ''`, and has execute granted only to the roles that need it. 29 are currently executable by `authenticated` (advisor 0029); A-178 tracks the review.
6. **Special-category data.** Medical, emergency contacts and Monthly log Q9 (welfare) never appear in parent views, PDFs, CSV exports, AI prompts or `app_events` payloads.
7. **AI calls.** All go through an edge function using `_redact.ts`. No key appears in the browser bundle (`grep -r "sk-\|ANTHROPIC\|api_key" web/dist`).
8. **Storage buckets.** Feedback media and `app-suggestions` are private, and their policies scope access to club or developer.
9. **Cross-club.** A club sees race results only for its own swimmers. Every other cross-club figure is grouped, with a minimum group size so individuals can't be picked out.
10. **Advisors.** Run `get_advisors` for security and performance on both projects. Report anything new compared with `03-known-issues.md`.

## B. Simon's rules (from CLAUDE.md)

- [ ] UK English. On screen it says "AI", never "Claude" (`grep -rn "Claude" web/src --include=*.tsx`).
- [ ] Buttons, dropdowns and date pickers are tightly padded, with no wide gaps or overlaps.
- [ ] No hard deletes. Delete sets `is_active = false` / `disabled_at` (`grep -rn "\.delete()" web/src apps`).
- [ ] Deactivated swimmers are excluded from every search, list and picker except Admin → Deactivate.
- [ ] Attendance: attended = 1, partial = fraction, length from the timetable, one shared implementation (`lib/attendance.ts`). No second copy of the maths.
- [ ] Stroke labels come from one lookup. Dropdowns use the long form; compact spaces use Fr / Bk / Brs / Fly / IM / DLK.
- [ ] Test-set comparisons never say "above" or "below" about squads.
- [ ] Test scoring uses age at year end.
- [ ] Outputs show year of birth only, never a full date of birth.
- [ ] Records stay with the club where they were recorded.
- [ ] The roadmap and suggestions are developer only.

## C. Correctness

1. Trace each figure on screen back to its query and check it by hand against SQL on production (select only) for one squad and one swimmer.
2. Dates and time zones. Europe/London, including the BST changes in late March and late October. Month boundaries in monthly roll-ups. "Rolling 90 days" boundaries.
3. Empty data. A new club, a squad with no swimmers, a swimmer with no results, a season with no windows.
4. Large data. `swim_results` (~16k rows), `swimmers` (~1.8k), `attendance_records` (~2.8k). Watch the PostgREST 1,000-row default cap: any `.select()` that could pass 1,000 rows without `.range()` paging or an RPC is a bug.
5. Concurrent edits. Two coaches marking the same register or award.
6. Offline. The register is queued and replayed once, without duplicates.
7. Database types. `web/src/lib/database.types.ts` matches production. Any code that uses a column or RPC missing from production is a P0.

## D. Phone and desktop layout

Take screenshots at 390×844 and 1366×900 against staging (see `design-reviewer`).

- [ ] The main job is done in two or three taps, one-handed, poolside.
- [ ] There is one obvious primary action, and a clear way back.
- [ ] Desktop uses the space (panes, tables). It isn't the phone layout stretched.
- [ ] Wide tables become cards or scroll on a phone.
- [ ] Every query has a loading state, an empty state and an error state.
- [ ] Sections a role can't use are hidden, and read-only screens show the `LEVEL_NOTE` text.

## E. Accessibility

- [ ] axe has no serious or critical issues (`@axe-core/playwright` on staging).
- [ ] Contrast is at least 4.5:1 for text. Charts don't rely on colour alone (awards red/amber/green, standing labels).
- [ ] Every control has a label. Focus is visible. Modals and drawers trap and return focus.
- [ ] Tap targets are at least 44×44 px on a phone, without breaking the tight-padding rule. Use padding inside the target, not gaps between targets.

## F. Performance and PWA

- [ ] Run `npm run build` and record the size of each chunk. Chart.js and jsPDF load only on the pages that need them.
- [ ] First load on a phone over 4G throttling. Season desktop paints in 1 s or less (A-142).
- [ ] TanStack Query keys include the club id, so switching club never shows another club's cached data.
- [ ] After a deploy, the service worker updates to the new version and doesn't serve the old shell indefinitely.
- [ ] iOS Add to Home Screen works, and icons and `manifest` are correct.

## G. Code health

- [ ] `npm run typecheck` is clean. Count the `any` types and `// @ts-ignore` in the section.
- [ ] Dead code. For example `pages/tests/*` beyond `RunTest`, and `coach-tools-deploy/` (retired).
- [ ] Very large files: `lib/cqt.ts` (1,010 lines), `pages/Attendance.tsx` (591), `pages/admin/Admin.tsx` (572), `pages/awards/Awards.tsx` (567). Suggest splits only where they help a real change.
- [ ] No automated tests exist (no test script in `web/package.json`). For each section, propose the two or three most valuable unit tests (for example the attendance fraction, test scoring, standing points, award points) and one Playwright smoke path.
- [ ] Logic duplicated between `web/` and `apps/*` (awards, attendance, the session writer) gives the same results.
- [ ] `RELEASE_NOTES.md` has an entry for each user-facing change, and `package.json` version is bumped when a release goes out.
