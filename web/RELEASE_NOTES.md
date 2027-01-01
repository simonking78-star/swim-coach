# Release notes

The version shown in the app footer comes from `package.json`. Bump it when a release goes out and add a line here.

## Unreleased — Desktop attendance (A-130 part 2)
- A-130 part 2: with a mouse, Attendance opens on the Tick list; on wide screens big registers show in two columns with a summary beside them; keys I, O, E and P mark In, Out, Excused and Part session, and the arrow keys or J/K move through the register (switch off in Settings).

## Unreleased — Statistics filters in a left column on a computer (A-128 part 2)
- **A-128 part 2: on screens 1280px and wider, Swimmer comparison, Regression analysis and Monthly squad review show their filters in a left column that stays in view while you scroll.** The charts and tables sit beside it. On Monthly squad review the Download CSV and Print / PDF summary buttons move into that column too.
- Phones and smaller screens look as before. Printing is unchanged.

## Unreleased — Home panels in 3 columns, with sizes (A-129)
- A-129: Home shows 3 columns at 1440px and wider and 2 from 1100px. On screens 1100px and wider, panels can be set to S, M or L with the Customise button on Home; Reset clears the sizes.

## Unreleased — Club Awards asks before losing unsaved marks (A-215)
- **On the two Club Awards marking screens (one criterion across the squad, and one swimmer's criteria), unsaved marks are now protected.** With marks not yet saved, the back link at the top, a menu link, signing out or choosing another club asks "Discard N unsaved marks?" first. Cancel keeps the marks; OK leaves as before. Reloading or closing the tab shows the browser's own "Leave site?" warning.
- Nothing asks when there are no unsaved marks. Leaving while a save is still going through asks "Marks are still saving. Leave anyway?" instead. The existing questions when changing session or award still appear once.
- Save and Cancel on a marking screen opened directly (a bookmark or new tab) now return to the award or squad screen instead of staying put on "Saving…".
- Not covered: the browser Back button or phone back gesture, as elsewhere. The club picker only shows on these screens on a computer.
## Unreleased — Squad feedback asks before losing an unsaved entry (A-214)
- **With a half-written squad Feedback entry, moving away now asks "Discard the unsaved squad entry for <squad>?"** first: the Squad or History step, another squad or a "Recently logged" row, "Start new instead", the Swimmers button, a menu link, signing out or choosing another club. Cancel keeps everything as you typed it; OK carries on as before. Reloading or closing the tab shows the browser's own "Leave site?" warning.
- Nothing asks when nothing has changed, including when you open "Update" on a string and leave the pre-filled stroke, drills and weeks as they were. Saving never asks.
## Unreleased — One stroke list for every screen (A-212)
- **Stroke names now come from one list, so every screen spells them the same way.** Dropdowns show the long form (Freestyle, Backstroke, Breaststroke, Butterfly, Individual Medley, and Dolphin where offered); small spaces show Fr, Bk, Brs, Fly, IM and DLK.
- **What you'll notice:** session plan stroke tick boxes, plan tags and the plan PDF show "Fr" and "Bk" instead of "FR" and "BK"; test rounds read "8 × 100 Fr @ 2:00" instead of "8 × 100 Freestyle @ 2:00"; the micro-cycle "by day" summary and the "Stroke focus" lines (session plans, Session writer, Season plan, season board, timetables) show "Fr", "Bk" and "Brs" instead of "Free", "Back" and "Brs" as stored; quick-measure titles name the stroke in full for any stroke code.
- Nothing saved changes: plans, stopwatch times, tests, micro-cycles and feedback store exactly what they did before, and existing entries show as before. The stopwatch still offers Kick, Drill and Pull.

## Unreleased — Changing club asks before losing an unsaved Feedback entry (A-211)
- **With a half-written swimmer Feedback entry or an unsaved AI parent update, choosing another club in the top bar now asks "Discard the unsaved entry for <name>?"** first. Cancel keeps the club, the swimmer and what you've written; OK changes club as before. (On a phone the club picker is on the Swimmer step, and moving there already asks.)
- Nothing asks when there is nothing unsaved. App dev drafts aren't tied to a club, so changing club there doesn't ask and doesn't lose them. Only people with more than one club see a club picker.

## Unreleased — Linking a parent or swimmer account finds active swimmers only (A-210)
- **Admin → Users & roles: the swimmer search used to link a parent or swimmer account now lists active swimmers only.** Deactivated ("Archived swimmer …") swimmers no longer appear, so an account can't be linked to one. Admin → Deactivate still lists them, as before.

## Unreleased — App dev action list beside the editor on a computer (A-123 part 7)
*Developer-only screen (App dev); nobody else sees a change.*
- **On screens 1280px and wider, opening an action (or a Roadmap card) keeps the milestone-grouped list on the left** and shows the editor on the right. ↑ and ↓ move through the list in the order shown; "Close ✕" returns to the full page. The open action is kept in the address as `?task=<id>`.
- **Save keeps the action open** and says "Saved" beside it; the list refreshes. "+ Add action" opens in the same right-hand pane.
- **Unsaved changes are protected:** moving to another action, closing, Cancel, a Roadmap card, "+ Add action" or choosing Done without evidence asks "Discard your unsaved changes…?" first (on phones too). On phones a half-written new action isn't affected by opening another action, so that doesn't ask. Unsaved text also survives the screen crossing 1280px (e.g. a resized window). While an action is open beside the list, its own status dropdown in the list is locked; on phones, changing the open action's status in its row now updates the editor too, so a later Save no longer puts the old status back.
- A Roadmap card on a computer no longer narrows the search to that one action; filters only widen if they would hide it. Phones and smaller screens otherwise work as before.

## Unreleased — Competitions list and meet side by side on a computer (A-123 part 6)
- **On screens 1280px and wider, choosing a meet keeps the list on the left** (search, course and level filters, with each meet's dates and its level, course and "In macro" labels) and shows the meet on the right: venue, licence, website, files, your club's macros, notes and documents, and the buttons. "Close ✕" returns to the full list.
- **↑ and ↓ move to the next or previous meet** in the filtered list, including straight from the search box.
- **"Add to macro" and QTs work from the right-hand side**, and the message after saving shows there too.
- **Links from Season planner still open the meet**, now selected beside the list. A meet that has dropped off the upcoming list still says so.
- When no meets match the filters, the page now suggests trying another search, course or level. Phones and smaller screens are unchanged.

## Unreleased — Drills list and drill side by side on a computer (A-123 part 5)
- **On screens 1280px and wider, clicking a drill on Drills & skills keeps a compact list on the left** (tick box, name and stroke) and shows the drill on the right: type and stroke, the detail rows, what it develops, how much it's used in plans, and Edit and Export. With no drill open the page looks as before.
- **↑ and ↓ move to the next or previous drill** in the list as it's filtered. Changing the search or stroke filter no longer closes the drill you have open. "Close ✕" returns to the full grid.
- **Links to a drill work:** the address includes the drill, so reloading or sharing the link opens it again (as the pop-up on smaller screens). Changing club closes the drill and clears any ticked drills.
- **A ticked drill (for "Attach to plan") now looks different from the open one.** Ticking still never opens a drill, and "Attach to plan" stays at the foot of the list.
- Phones, smaller screens, Club terms and the drill pop-up in session plans are unchanged.

## Unreleased — Feedback asks before you leave with unsaved work (A-123 part 4)
- **Leaving Feedback with a half-written entry or an unsaved AI parent update now asks "Discard the unsaved entry for <name>?"** first. This covers the menu (including "Feedback" itself on a computer, which would close the open swimmer), links to other pages, switching to Squads, signing out, and closing or reloading the tab (the browser asks there). Choose Cancel to stay and keep what you've written; on a phone the menu closes so you're straight back at the form.
- **On phones, moving to another step** (History, Swimmer, Parent update) **or tapping "Change"** with something unsaved now asks too. Before, the text was lost without a word.
- Nothing asks when there is nothing unsaved or straight after a save.
- **Still not covered:** the browser's Back button and a tablet turned so the screen crosses 1280px. Some phone browsers (notably iPhone Safari) may not show the close-or-reload prompt.

## Unreleased — "/" reaches more search boxes (A-209)
- **Pressing / now goes to the swimmer search** on Compare swimmers, on a swimmer's profile ("Find another swimmer…"), and in Admin and Data protection where you pick a swimmer by name. On Compare it goes to whichever swimmer box is still empty. Nothing else changes, and shortcuts still never fire while you're typing.

## Unreleased — Register redesign
- **Tick list has separate Out and In buttons** for each swimmer, so one tap sets the mark. Excused, part session, lane, distance and note are behind the three dots.
- **Finish session stays at the bottom of the screen**, with "Mark all … in" beside it. It now says how many swimmers aren't marked and that finishing will mark them out.
- **Card swipe shows the last swimmer marked** with a Change button, in place of "Previous".
- **Hours trained and distance swum are on the Session complete screen only.** They're still recorded in the same way.
- **Fix:** reloading the page part-way through a register now brings the register back, instead of returning to set-up.

## Unreleased — Feedback list and swimmer side by side on a computer (A-123 part 3)
- **On screens 1280px and wider, Feedback → Swimmers keeps the swimmer list on the left** (search, squad filter, name and squad) and shows the chosen swimmer's History, Stroke / skill and Parent update tabs on the right. With nobody chosen, the right-hand side shows "Recently logged".
- **↑ and ↓ move to the next or previous swimmer** and keep the tab you're on, so you can write up a squad one swimmer after another. Changing the squad filter or search no longer closes the swimmer you have open.
- **Less risk of losing a half-written entry.** Looking at History doesn't clear the form. Moving to another swimmer, closing, or starting an update from History asks "Discard the unsaved entry…?" first, including when you have only changed the status of a string. An unsaved AI parent update is protected the same way. (Part 4 below adds leaving the page and switching to Squads.)
- **Links still work:** "Feedback" from a swimmer's profile opens with that swimmer selected, and links from a register still pick the session plan. Phones, smaller screens, parents and Squads mode are unchanged.

## Unreleased — Session plans list and plan side by side on a computer (A-123 part 2)
- **On screens 1280px and wider, opening a session plan keeps the list on the left** and shows the plan on the right. ↑ and ↓ move through the plans; "Close ✕" returns to the full list.
- **Links to a plan still work**, including older plans (the list switches to all dates to show them). Phones, and plans opened from Timetables, Season or the archive, still open as a full page.

## Unreleased — Edit forms open at the side on a computer (A-124 part 1)
- **From 900px wide, the drill, club term and season board editors open as a panel on the right** instead of a box in the middle, so the page behind stays visible. Closing with unsaved changes asks "Discard changes?" first.

## Unreleased — Keyboard shortcuts (A-130 part 1)
- **On a computer:** "/" jumps to the page's search box, "n" starts a new item where the page has a New button you're allowed to use, Esc leaves the search box, and "?" lists the shortcuts. Nothing fires while you're typing. Turn them off in Settings if you prefer.

## Unreleased — Swimmers list and profile side by side on a computer (A-123 part 1)
- **On screens 1280px and wider, opening a swimmer keeps the list on the left** (name, squad and age) and shows their profile on the right. Your search and filters stay as they were, and the list isn't reloaded each time.
- **↑ and ↓ move to the next or previous swimmer** in the list (not while typing, except in the search box, and not while a dialog is open or you're working inside the profile). "Close ✕" returns to the full table with your chosen columns.
- **Links to a swimmer still work** and open with that swimmer selected and scrolled into view. Phones, smaller screens and parents see the profile as its own page, as before.
- **Fix:** an AI parent summary written for one swimmer could still be showing if you switched swimmer and opened the PDF report again. Switching swimmer now starts the report afresh.

## Unreleased — Long lists no longer cut short (A-206)
- **Counts and lists past 1,000 rows are now complete.** The database sends at most 1,000 rows at a time, and some screens stopped there without saying so. Membership PB counts (which could be short for busy squads), the Competitions "standards" flag and QT tables, the swimmer report PDF, Regression, the Swimmers list's sessions and last-feedback columns, the session writer's feedback list, quick measures and glossary usage now fetch everything in pages.

## Unreleased — T30 test and testing from a register
- **New test: T30 (timed 30-minute swim).** Metrics & Measures → Run a test → T30. Each swimmer has one box: total metres swum in 30 minutes. Further is better; the first result is the baseline and later ones show "x m further" or "x m shorter".
- **Run a test from a register.** Under Who, "From a register" lists the club's registers from the last three weeks. Pick one and the test is set up for everyone marked In or Partial, saved against that register's date. Works for every test, not just the T30. Phones show the four choices two by two; computers show them in one row.
- **T30 in the Monthly testing window** (Metrics & Measures and Statistics): metres for each swimmer grouped by age, the average line, squad and age-group averages, and how many went further than last time.
- **Protocol library:** a timed test can now be set to "Distance swum in the time", with the length of the swim in minutes, so other fixed-time swims (T20 and so on) can be built the same way.

## Unreleased — Timetables week grid on desktop (A-125)
- **Week plan as a grid on a computer.** At 1024px and wider, Timetables → Week plan shows every squad down the side and Monday to Sunday across, in the club's squad order. Each session shows its time and either "Written" (opens the plan) or "No plan" with "+ Write", which opens the session writer for that squad and date. Hover a session for its location and coaches; "Show details" switches back to the full cards with "Edit this date". Phones are unchanged.
- **"+ Write" only for squads you can write plans for**, on phones and computers. Coaches see it for their own squads.
- **Cancelled sessions no longer count as missing a plan**, and no longer offer "+ Write".
- **The week you're looking at is kept** when you go to a plan and come back.

## Unreleased — Feedback coverage on Home (A-163)
- **New Home panel: Feedback coverage.** For each squad you can see, how many swimmers have had feedback in the last 30 days, as a count and a percentage. Tap "x without" to list the swimmers who haven't, longest first, with the date of their last feedback (or "Never"); each name opens the swimmer. Coaches see only their own squads. It shows squads, never individual coaches. Hide or move it in Customise.

## Unreleased — Interface tidy-up
- **Choice buttons are full width again.** Pool length, marking method, feedback mode and similar button groups had shrunk to narrow buttons; they are back to equal widths across the card.
- **Easier to see and tap on a phone.** Text boxes and dropdowns have a darker outline, the keyboard focus ring is stronger, and controls on touch screens are 44px tall (small chips 38px). Padding is unchanged.
- **Expandable sections show an arrow** (▸ closed, ▾ open), so it is clear they can be tapped.
- **Page titles no longer get squeezed** by the club name or buttons on a phone; these drop to their own line. "Sign out" stays on one line.
- **Clearer badges and banners.** The "saves queued" badge, the role-test banner and other amber or light-blue badges now have readable text.
- **Home panels line up** on desktop, and bottom save bars clear the iPhone home bar.
- **Wording.** "PLAN" is now "Plan season"; the Season planner title matches the menu; Statistics titles use sentence case; stroke dropdowns in Stopwatch and the micro-cycle week use the long names (Individual Medley, Freestyle and so on).

## Unreleased — Suggestions box and roadmap
- **Suggestions button** (developer level only): a 💡 Suggestions button sits on every page, on phone and desktop. Write a suggestion, say what kind it is, and optionally attach a document (PDF, Word, Excel, image or text, up to 10 MB). Documents are stored privately.
- **Roadmap** (App dev, developer level only): the development list as three columns, To develop, In development and Completed, filterable by area. Tap a card to open it in the action list.
- **Suggestions inbox** (App dev): every suggestion with its document, and buttons to add it to the roadmap or decline it. Whoever sent it is never shown to other coaches.
- **Everyone else** sees only two numbers in the page footer: app development jobs queued and jobs completed. Other users can still send feedback from the menu.

## Unreleased — Print-friendly session plan PDF
- Session plan and drill PDFs (Coach Tools and the standalone Session Planner) no longer print a solid navy band at the top. The title and details are now plain text with a 3px line underneath, to save ink.

## Unreleased — Swimmer Results tab and Coach monthly log
- **Swimmer profile → Results** (A-188–A-194, spec `claude/specs/swimmer-profile-results.md`): where the swimmer sits (squad pathway and a summary table), attendance over the last 13 whole weeks, personal bests, Metrics & Measures test set positions (squad and club, ties shown with =, levels only, never ages) with a level graphic, swims against the squad consideration times (County CT × (1 + squad %), from the Squad Standing tables) with a chart and table, and the coach's monthly log. Coaches also see the register check: expected sessions from the timetable, registers missing, and attendance as a range when registers are missing. Download PDF in RRSC branding; coaches can add the feedback form questions.
- **Monthly log** (A-195–A-202, spec `claude/specs/coach-monthly-log.md`), new in the Daily menu for coaches, head coaches and club admins: pick a squad and month, see Not started / Draft / Published per swimmer and "x of y published". The form is the Coach Feedback Form (questions 1–9, technique table), saves as you type, keeps a frozen data snapshot (Refresh data to retake it), shows last month's focus and that month's session feedback, and keeps every change in a history. Question 9 is coaches-only, under the welfare banner. Published entries appear on the Results tab for parents without question 9.
- Phone: stacked sections and full-page forms. Desktop: Results in two columns; Monthly log as list + form side by side; history shows months side by side.
- Needs database migrations `swimmer_results` and `coach_monthly_log`.

## Unreleased — Squad Standing (Statistics)
- New Statistics tool **Squad Standing** for the head coach, club admins and the development admin: every Bronze, Silver, Gold and Platinum swimmer in the squad they are listed in, with points out of 100, club rank and a criteria label (Above / Meets / Not meeting / Not assessed), using the rrsc-squad-standing rules.
- Points = 25% best events (4/5/6 by age) + 25% other races + 25% test set + 25% training. Everything comes from the app: race PBs from the last 12 months against the county and squad consideration times, Metrics & Measures test set points per age year, and attendance over the rolling 90 days (In, Partial fraction, Out).
- **By squad**: four columns on a desktop (two on a tablet, one on a phone), each with its median and label counts. **Ranked list**: 1st to last with a squad colour token; a wide table on a desktop, cards on a phone. Tap a swimmer for the event points behind their score.
- Flags: Needs to compete, Test needed, squads over 20, moves dated ahead, and swimmers whose squad listing disagrees with their record.
- Needs database migration `squad_standing` and the 2027 squad consideration times (`supabase/seed/standing_times_rrsc_2027.sql`).

## Unreleased — Club Awards progression (Statistics)
- New Statistics tool **Club Awards progression** (head coach, club admin, coaches; not parents or swimmers).
- **Ranking**: every active swimmer in the club ranked by Club Awards points (award number × % complete, added up; 2,100 max, as Club Standing part 4). Squad filter shows squad rank with club rank alongside. Per-award bars, achieved tokens, the award being worked on.
- **Skill segments**: the 80 criteria regrouped into six skills (Water skills, Stroke technique, Starts/relays/finishes, Turns, Training & pace, Athlete preparation), each a ladder of stages (one per award it appears in). Squad % per stage, swimmers by highest stage secured, criteria per stage, and a swimmer-by-skill grid; pick one skill to see every stage per swimmer. ⚠ flags an earlier stage left incomplete.
- **Hide completed levels** drops awards / stages every listed swimmer has finished and blanks finished cells.
- Phones: cards per swimmer; from 760px wide: tables.

## Unreleased — Test sets linked to the Season Plan
- One list of test windows for both sections: test windows are set on the Season Plan (**Test windows**) with the tests in them, the kind of window (baseline, mid, end…) and the squads on the plan they cover. Metrics & Measures → Testing windows now shows that list (A-146, A-148).
- Each test run is linked to the test window that covers it automatically, including runs done before the window was added (A-146).
- The cycle week (Quality / Endurance / Sprint) for a test now comes from the squad's season plan, so squads on a plan but not on a macro get one too; tests outside the protocol's intended week show as off-cycle (A-145).
- Run a test: if no test window covers the date, the coach is asked to add it to the season plan (a one-day window, linking the squad to the plan if needed), or can start without adding (A-149).
- Season calendar: test runs show as green diamonds (hollow when off-cycle); test window pop-ups list the tests and how many swimmers have been tested in the window (A-150).
- Metrics panel: test set results from Metrics & Measures, grouped by test set title, median at each level per squad with the number of swimmers (all group sizes shown), change beyond noise once retests come in, and swimmers still without a baseline before the next window (A-147, A-151).
- Window editor warns when no week in the window is the test's intended cycle week for a squad, or when two windows for the same test are closer than its minimum gap.

## Unreleased — Squads on season plans
- Each season plan now lists the squads it covers (Planning → "Squads on this plan"). A club can run several plans at once, e.g. Masters alongside the competitive squads; a squad can be in only one plan on any date (squads already in an overlapping plan are greyed out).
- Planning and the desktop Season Plan page have a season plan picker, including "+ New season plan"; the macro, competition and week editors follow the plan you picked.
- The desktop Season Plan page shows only the chosen plan's squads; "last season" comparisons use the previous plan for the same squads.
- Existing plans start with no squads linked: choose them on the Planning page.
- Phones: a **Squads** button on the Season planner picks which squads to show (All / My squads / None or tick each); remembered on the device, defaulting to the coach's own squads. Each squad shows its own season plan.

## Unreleased — Season Plan page (desktop)
- On a laptop or desktop the Season planner opens as a landscape calendar: Annual (52 weeks, each split Mon–Fri / Sat–Sun), Month, Macro, Meso and Micro (weekly timetable) views. Zoom with − / +, Ctrl + scroll or pinch; Shift + scroll moves along (A-131, A-135).
- Three rows per squad: hover the name row to see the macro-cycle over its meso-cycles; events row with team / target blocks, qualifying / train-through dots, test set and squad movement windows, and club events; training row shaded light to deep blue by planned weekly metres, per squad (A-132 to A-134, A-136).
- Hover any block for its details; click to open it. Toolbar buttons open the season editors; new editors for test windows, squad moves, club events and competition registrations (A-137, A-141).
- Training, Metrics and Competition panels under the calendar: attendance and sessions run vs the same weeks last season, metres and hours per swimmer per week, test set medians by squad, swimmers and events by CQT / CCT bands, next-meet registrations and non-competitors (A-138 to A-140).
- Club admins confirm the club's county standard (which times are CQT and CCT) per season; no default (A-143).
- Micro-cycles: optional planned volume (metres) per week. Phones keep the existing squad panels.

## Unreleased — Membership administration
- New Membership section (club admin edit, head coach read): Accounts, Athletes and Registration tabs, each a live table with chosen/reordered columns, search, per-column filters, sorting and CSV export.
- Account profile: contact, home address, status (Pending new / Live / Suspended / Resigned), club roles, app access, guardians, linked athletes, fees and paid status. Save / Close.
- Athlete profile: Details (age and year of birth from date of birth, squad registration and history, England number, total PBs, Swim England registration, fees, medical and emergency contacts, make inactive), Attendance (date range, 90-day default), Personal bests with history chart, Test sets.
- Users & roles: "Superadmin" is now called "Development admin"; People with access is split into one section per role, showing names only (no email addresses or clubs).
- Medical and emergency contacts also show (read only) on the Swimmers profile for the athlete's squad coaches.

## Earlier — Metrics & Measures
- Test & Assess becomes Metrics & Measures: fixed, versioned test protocols graded by level; coaches choose only the level (A-120, A-121).
- Protocol library: draft → pilot → live → retired; publishing locks a version; reliability values (TE, CV%, ICC, SWC) per level (A-121, A-123).
- Run a test on any date; each swimmer's first result is their baseline; closing a test links results to the swimmer's own baseline and previous result, flagged against 2 × TE (A-132).
- Timed trials with approach / wall / out splits and legality; "not tested" with a reason (A-122).
- Results listed by name with a squad picture of counts; no ranks anywhere. Old Test & Assess results kept as Statistics → Legacy test sets (A-131).
- Work tags: each session-plan set line gets suggested work types (kick, turns, speed, drill…) from its text and heading; coaches confirm them (A-126).
- Training before each result: sessions, hours, metres and work types since the previous result, since the baseline and over 90 days, plus time at the club and in the squad, stored when a test is closed (A-127).
- Quick measures in Feedback: stroke count, turn legality, underwater kicks after the dive; trends in Results (A-125).
- Testing windows, including fixed-date tests such as the T15–T30 day.

## 0.2.0 (2 Nov 2026)
- Attendance register: lane, distance swum and a note per swimmer; session total distance (A-094).
- Add a swimmer from another squad to a register (A-095).
- Weekly sessions: course, location, coaches and note; change or cancel a single date (A-096).
- Settings: how to add the app to an iPhone or Android home screen (A-041).
- Footer shows the app version and build (A-021).

## 0.1.0
- Club and squad ids replace names throughout (Phases 1–5b).
