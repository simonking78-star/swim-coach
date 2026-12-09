-- Coach monthly log (A-195, A-196, A-197; snapshot for A-199). Spec: claude/specs/coach-monthly-log.md
-- The Coach Feedback Form from the rrsc-swimmer-feedback skill, completed once a month per swimmer.
--
-- Who can do what (enforced here, not in the UI):
--   coach of the swimmer's squad, head coach, club admin, development admin
--     = anyone who can WRITE the swimmer's feedback (app_private.swimmer_ids('feedback', true)):
--       create, edit, read drafts and the coach-only question 9, move back to draft.
--   publish: the entry's author, or a head coach / club admin / development admin.
--   parents (and anyone else who can see the swimmer): published entries only, without question 9,
--     through public.swimmer_monthly_logs_public. The base table returns them no rows.
-- Nothing is deleted from the app; rows go with the swimmer on erasure (on delete cascade).

create table if not exists public.swimmer_monthly_logs (
  id                     uuid primary key default gen_random_uuid(),
  club_id                uuid not null references public.clubs(id),
  swimmer_id             uuid not null references public.swimmers(id) on delete cascade,
  month                  date not null check (extract(day from month) = 1),
  squad_id               uuid references public.squads(id) on delete set null,   -- squad at the time
  coach_user_id          uuid default auth.uid(),                                 -- author (first saver)
  coach_name             text,
  status                 text not null default 'draft' check (status in ('draft', 'published')),
  attendance_consistency text,
  technique              jsonb not null default '{}'::jsonb check (jsonb_typeof(technique) = 'object'),
  effort_focus           text,
  response_to_feedback   text,
  goals_competition      text,
  readiness_to_move_up   text,
  next_focus             text,
  parents_help           text,
  anything_else          text,                                                    -- coaches only, always
  snapshot               jsonb,                                                   -- frozen data snapshot
  snapshot_at            timestamptz,
  published_at           timestamptz,
  published_by           uuid,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  updated_by             uuid,
  unique (swimmer_id, month)
);
create index if not exists swimmer_monthly_logs_month on public.swimmer_monthly_logs (club_id, month);
comment on table public.swimmer_monthly_logs is 'Coach monthly log (Coach Feedback Form), one per swimmer per month. anything_else is coach-only; parents read swimmer_monthly_logs_public.';

-- Child of swimmer_monthly_logs: the club comes through log_id (tenancy guardrail, 20261119180000).
insert into app_private.tenancy_scope (relname, scope, via, note) values
  ('swimmer_monthly_log_history', 'child', 'swimmer_monthly_logs.log_id', 'Edit history of a coach monthly log')
on conflict (relname) do nothing;

create table if not exists public.swimmer_monthly_log_history (
  id          bigint generated always as identity primary key,
  log_id      uuid not null references public.swimmer_monthly_logs(id) on delete cascade,
  changed_by  uuid,
  changed_at  timestamptz not null default now(),
  field       text not null,
  old_value   text,
  new_value   text
);
create index if not exists swimmer_monthly_log_history_log on public.swimmer_monthly_log_history (log_id, changed_at desc);
comment on table public.swimmer_monthly_log_history is 'Who changed what on a monthly log. Written by trigger only; autosaves by the same person on the same field within 10 minutes are merged into one row.';

-- Data snapshot for a swimmer and month: attendance, PBs swum, test results, squad-time gaps.
-- Same rules as the Results tab (shared helpers in 20261209170000_swimmer_results.sql). Levels only, never ages.
create or replace function app_private.monthly_log_snapshot(p_swimmer uuid, p_month date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_from date := date_trunc('month', p_month)::date;
  v_to date := least((date_trunc('month', p_month) + interval '1 month - 1 day')::date, current_date);
  v_att jsonb; v_st jsonb;
begin
  v_att := app_private.results_attendance(p_swimmer, v_from, v_to);
  v_st := app_private.results_squad_times(p_swimmer, v_to);
  return jsonb_build_object(
    'from', v_from, 'to', v_to,
    'attendance', jsonb_build_object(
      'attended', v_att -> 'attended', 'recorded', v_att -> 'recorded', 'pct', v_att -> 'pct',
      'expected', case when (v_att -> 'register' ->> 'has_timetable')::boolean then v_att -> 'register' -> 'expected' end),
    -- a swim that was a PB when swum: faster than every earlier swim in that event and course
    'pbs', coalesce((select jsonb_agg(jsonb_build_object('event', r.event, 'course', r.course, 'time', r.swim_time_display,
                                                         'meet', r.meet_name, 'date', r.meet_date) order by r.meet_date, r.event)
                       from public.swim_results r
                      where r.swimmer_id = p_swimmer and r.meet_date between v_from and v_to and r.swim_time is not null
                        and not exists (select 1 from public.swim_results e
                                         where e.swimmer_id = r.swimmer_id and e.event = r.event and e.course = r.course
                                           and e.swim_time is not null and e.swim_time <= r.swim_time
                                           and (e.meet_date < r.meet_date or (e.meet_date = r.meet_date and e.id < r.id)))), '[]'),
    'tests', app_private.results_tests(p_swimmer, v_from, v_to),
    'squad_times', v_st
  );
end $$;
revoke all on function app_private.monthly_log_snapshot(uuid, date) from public, anon, authenticated;

-- Stamps the row; fixes club, swimmer, month and author; checks who may publish; freezes the snapshot.
create or replace function app_private.monthly_logs_stamp() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s public.swimmers%rowtype; v_name text;
begin
  if tg_op = 'INSERT' then
    select * into s from public.swimmers where id = new.swimmer_id;
    if not found then raise exception 'Swimmer not found'; end if;
    new.club_id := s.club_id;
    new.month := date_trunc('month', new.month)::date;
    new.squad_id := coalesce(new.squad_id, s.squad_id);
    new.coach_user_id := coalesce(auth.uid(), new.coach_user_id);
    select coalesce(nullif(trim(u.full_name), ''), u.email) into v_name from public.app_users u where u.user_id = new.coach_user_id;
    new.coach_name := coalesce(nullif(trim(new.coach_name), ''), v_name);
    new.created_at := now();
    new.snapshot := app_private.monthly_log_snapshot(new.swimmer_id, new.month);
    new.snapshot_at := now();
    if new.status = 'published' then
      if not (new.coach_user_id = auth.uid() or app_private.head_coach_up(new.club_id)) then
        raise exception 'Only the entry''s author or a head coach can publish it' using errcode = '42501';
      end if;
      new.published_at := now(); new.published_by := auth.uid();
    else
      new.published_at := null; new.published_by := null;
    end if;
  else
    new.id := old.id; new.club_id := old.club_id; new.swimmer_id := old.swimmer_id; new.month := old.month;
    new.coach_user_id := old.coach_user_id; new.created_at := old.created_at;
    -- The snapshot only changes through monthly_log_refresh_snapshot().
    if coalesce(current_setting('app.monthly_log_refresh', true), '') <> 'on' then
      new.snapshot := old.snapshot; new.snapshot_at := old.snapshot_at;
    end if;
    if new.status = 'published' and old.status = 'draft' then
      if not (old.coach_user_id = auth.uid() or app_private.head_coach_up(old.club_id)) then
        raise exception 'Only the entry''s author or a head coach can publish it' using errcode = '42501';
      end if;
      new.published_at := now(); new.published_by := auth.uid();
    elsif new.status = 'draft' then
      new.published_at := old.published_at; new.published_by := old.published_by;  -- kept as "last published"
    else
      new.published_at := old.published_at; new.published_by := old.published_by;
    end if;
  end if;
  new.updated_at := now(); new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists monthly_logs_stamp on public.swimmer_monthly_logs;
create trigger monthly_logs_stamp before insert or update on public.swimmer_monthly_logs
  for each row execute function app_private.monthly_logs_stamp();

-- Edit history: one row per changed field.
create or replace function app_private.monthly_logs_history() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  f text; o text; n text; recent bigint;
  fields text[] := array['status', 'coach_name', 'squad_id', 'attendance_consistency', 'technique', 'effort_focus',
                         'response_to_feedback', 'goals_competition', 'readiness_to_move_up', 'next_focus',
                         'parents_help', 'anything_else', 'snapshot_at'];
begin
  if tg_op = 'INSERT' then
    insert into public.swimmer_monthly_log_history (log_id, changed_by, field, old_value, new_value)
    values (new.id, auth.uid(), 'created', null, new.status);
    return null;
  end if;
  foreach f in array fields loop
    o := to_jsonb(old) ->> f; n := to_jsonb(new) ->> f;
    if o is distinct from n then
      select h.id into recent from public.swimmer_monthly_log_history h
       where h.log_id = new.id and h.field = f and h.changed_by is not distinct from auth.uid()
         and h.changed_at > now() - interval '10 minutes' and f not in ('status', 'snapshot_at')
       order by h.changed_at desc limit 1;
      if recent is not null then
        update public.swimmer_monthly_log_history set new_value = n, changed_at = now() where id = recent;
      else
        insert into public.swimmer_monthly_log_history (log_id, changed_by, field, old_value, new_value)
        values (new.id, auth.uid(), f, o, n);
      end if;
    end if;
  end loop;
  return null;
end $$;
drop trigger if exists monthly_logs_history on public.swimmer_monthly_logs;
create trigger monthly_logs_history after insert or update on public.swimmer_monthly_logs
  for each row execute function app_private.monthly_logs_history();

alter table public.swimmer_monthly_logs enable row level security;
alter table public.swimmer_monthly_log_history enable row level security;

create policy rbac_select on public.swimmer_monthly_logs for select to authenticated
  using (swimmer_id in (select app_private.swimmer_ids('feedback', true)) and club_id in (select app_private.my_club_ids()));
create policy rbac_insert on public.swimmer_monthly_logs for insert to authenticated
  with check (swimmer_id in (select app_private.swimmer_ids('feedback', true)));
create policy rbac_update on public.swimmer_monthly_logs for update to authenticated
  using (swimmer_id in (select app_private.swimmer_ids('feedback', true)) and club_id in (select app_private.my_club_ids()))
  with check (swimmer_id in (select app_private.swimmer_ids('feedback', true)) and club_id in (select app_private.my_club_ids()));
-- No delete policy.

-- History: readable by whoever can read the entry; written only by the trigger.
create policy rbac_select on public.swimmer_monthly_log_history for select to authenticated
  using (log_id in (select id from public.swimmer_monthly_logs));

revoke all on public.swimmer_monthly_logs from anon;
revoke all on public.swimmer_monthly_log_history from anon;
revoke insert, update, delete on public.swimmer_monthly_log_history from authenticated;
revoke delete on public.swimmer_monthly_logs from authenticated;

-- Parent / profile view: published entries of swimmers the user can see, without question 9.
create or replace function app_private.monthly_logs_published()
returns table (
  id uuid, club_id uuid, swimmer_id uuid, month date, squad_id uuid, squad text, coach_name text,
  attendance_consistency text, technique jsonb, effort_focus text, response_to_feedback text,
  goals_competition text, readiness_to_move_up text, next_focus text, parents_help text,
  published_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select l.id, l.club_id, l.swimmer_id, l.month, l.squad_id, q.name, l.coach_name,
         l.attendance_consistency, l.technique, l.effort_focus, l.response_to_feedback,
         l.goals_competition, l.readiness_to_move_up, l.next_focus, l.parents_help,
         l.published_at, l.updated_at
    from public.swimmer_monthly_logs l
    left join public.squads q on q.id = l.squad_id
   where l.status = 'published'
     and l.swimmer_id in (select app_private.swimmer_ids('roster', false));
$$;
revoke all on function app_private.monthly_logs_published() from public, anon;
grant execute on function app_private.monthly_logs_published() to authenticated;

create or replace view public.swimmer_monthly_logs_public with (security_invoker = true, security_barrier = true) as
  select * from app_private.monthly_logs_published();
revoke all on public.swimmer_monthly_logs_public from anon, public;
grant select on public.swimmer_monthly_logs_public to authenticated;
comment on view public.swimmer_monthly_logs_public is 'Published monthly logs without the coach-only question 9, for every role that can see the swimmer (parents read only this).';

-- "Refresh data": retake the snapshot (coach of the swimmer only).
create or replace function public.monthly_log_refresh_snapshot(p_log uuid)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare out jsonb;
begin
  if not exists (select 1 from public.swimmer_monthly_logs l
                  where l.id = p_log and l.swimmer_id in (select app_private.swimmer_ids('feedback', true))) then
    raise exception 'Entry not found, or you can''t edit it' using errcode = '42501';
  end if;
  perform set_config('app.monthly_log_refresh', 'on', true);
  update public.swimmer_monthly_logs l
     set snapshot = app_private.monthly_log_snapshot(l.swimmer_id, l.month), snapshot_at = now()
   where l.id = p_log
  returning l.snapshot into out;
  perform set_config('app.monthly_log_refresh', 'off', true);
  if out is null then raise exception 'Entry not found, or you can''t edit it' using errcode = '42501'; end if;
  return out;
end $$;
revoke all on function public.monthly_log_refresh_snapshot(uuid) from public, anon;
grant execute on function public.monthly_log_refresh_snapshot(uuid) to authenticated;
