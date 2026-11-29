-- Club Awards marks linked to a register (29 Nov 2026). Spec: claude/specs/club-awards.md
-- A coach can mark Club Awards for the swimmers at one session (a register) instead of the whole
-- squad. The mark then records which session it was assessed at, and assessed_on is that session's
-- date. All three columns are optional: marks made for "All swimmers" leave them empty, and every
-- existing mark is unchanged. No change to scoring, the points views or RLS.

alter table public.swimmer_award_outcomes
  add column if not exists session_date         date,
  add column if not exists session_time         time,
  add column if not exists timetable_session_id uuid references public.timetable_sessions(id) on delete set null;

comment on column public.swimmer_award_outcomes.session_date is
  'Date of the register this mark was assessed at (null = marked for all swimmers, not tied to a session).';
comment on column public.swimmer_award_outcomes.session_time is
  'Start time of that register (matches attendance_records.session_time).';
comment on column public.swimmer_award_outcomes.timetable_session_id is
  'Timetable slot of that register, when it was a timetabled session.';

-- Both or neither of date and time.
alter table public.swimmer_award_outcomes drop constraint if exists swimmer_award_outcomes_session_pair;
alter table public.swimmer_award_outcomes add constraint swimmer_award_outcomes_session_pair
  check ((session_date is null) = (session_time is null));

create index if not exists swimmer_award_outcomes_session
  on public.swimmer_award_outcomes (club_id, session_date, session_time) where session_date is not null;
