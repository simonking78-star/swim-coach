-- Swimmer profile: Results tab (A-188, A-189). Spec: claude/specs/swimmer-profile-results.md
-- Rules from the rrsc-swimmer-feedback skill (references/queries.md).
--
-- One read per profile: public.swimmer_results_summary(swimmer, today). Coach-only parts (the
-- attendance register check) are removed on the server before a parent's browser gets the result.
-- Never returns another swimmer's name, a full date of birth, or any age-based test wording
-- (mm_results.age / age_level / vs_age / points_per_age stay in the database).
--
-- Squad consideration times reuse the Squad Standing tables (migration 20261209140000):
--   standing_times  level 'County CT' = the Surrey County Consideration Time (RRSC_Squad_Consideration_Times_2027.xlsx)
--   standing_levels ct_margin          = each squad's percentage (Bronze 0.40 ... Platinum 0.05)
-- Squad times are always worked out here as County CT x (1 + margin), rounded to the hundredth, so a
-- change of margin updates every page. (The spec's separate qualifying_times / squad_standard_pcts load
-- is not needed: the same figures already live in these two tables.)
--
-- The helpers below are shared with the coach's monthly log snapshot (next migration). They sit in
-- app_private (not reachable through the API) and are only called from the checked public functions.

-- Attendance for one swimmer between two dates, with squad comparison and the register check.
create or replace function app_private.results_attendance(p_swimmer uuid, p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.swimmers%rowtype;
  out jsonb;
begin
  select * into s from public.swimmers where id = p_swimmer;
  if not found then return null; end if;

  with mates as (
    select id from public.swimmers where squad_id = s.squad_id and coalesce(active, true)
    union select p_swimmer
  ), w as (
    select a.swimmer_id, a.session_date, a.session_time,
           public.attendance_weight(coalesce(a.status, case when a.present then 'in' when a.present = false then 'out' end),
                                    a.minutes_attended, a.session_minutes) as w
      from public.attendance_records a
     where a.swimmer_id in (select id from mates) and a.session_date between p_from and p_to
  ), per as (
    select swimmer_id, sum(w) as attended, count(w) as recorded from w group by swimmer_id
  ), ranked as (
    select per.*, attended / nullif(recorded, 0) as rate,
           rank() over (order by attended / nullif(recorded, 0) desc nulls last) as pos,
           count(*) over () as n
      from per where recorded > 0
  ), slots as (
    select dd::date as d, ts.start_time
      from public.timetables t
      join public.timetable_sessions ts on ts.timetable_id = t.id and ts.is_active
      cross join generate_series(p_from, p_to, interval '1 day') dd
     where t.squad_id = s.squad_id and t.is_active and t.disabled_at is null
       and extract(isodow from dd) = ts.day_of_week and dd::date between t.season_start and t.season_end
       and not exists (select 1 from public.timetable_session_overrides o
                        where o.timetable_session_id = ts.id and o.session_date = dd::date and o.cancelled)
       and not exists (select 1 from public.season_breaks b
                        where b.is_active and b.season_id = t.season_id and dd::date between b.break_start and b.break_end)
  ), regs as (
    -- a register = a session date and time with at least one swimmer of the squad marked
    select distinct a.session_date as d, a.session_time
      from public.attendance_records a
      join public.swimmers m on m.id = a.swimmer_id and m.squad_id = s.squad_id
     where a.session_date between p_from and p_to
  ), weeks as (
    select wk, sum(expected) as expected, sum(recorded) as recorded from (
      select date_trunc('week', d)::date as wk, count(*) as expected, 0 as recorded from slots group by 1
      union all
      select date_trunc('week', d)::date, 0, count(*) from regs group by 1) x
    group by wk
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to,
    'attended', coalesce((select round(attended, 1) from per where swimmer_id = p_swimmer), 0),
    'recorded', coalesce((select recorded from per where swimmer_id = p_swimmer), 0),
    'pct', (select round(100 * attended / nullif(recorded, 0)) from per where swimmer_id = p_swimmer),
    'squad_pct', (select round(100 * sum(attended) / nullif(sum(recorded), 0)) from per),
    'squad_pos', (select pos from ranked where swimmer_id = p_swimmer),
    'squad_ties', (select count(*) from ranked r where r.rate = (select rate from ranked where swimmer_id = p_swimmer)),
    'squad_n', (select max(n) from ranked),
    -- coach-only register check (stripped for parents by the callers)
    'register', jsonb_build_object(
      'has_timetable', exists (select 1 from public.timetables t where t.squad_id = s.squad_id and t.is_active and t.disabled_at is null
                                  and t.season_start <= p_to and t.season_end >= p_from),
      'expected', (select count(*) from slots),
      'registers', (select count(*) from regs),
      'missing', greatest((select count(*) from slots) - (select count(*) from regs), 0),
      'short_weeks', coalesce((select jsonb_agg(jsonb_build_object('week', wk, 'expected', expected, 'recorded', recorded) order by wk)
                                 from weeks where recorded < expected), '[]'))
  ) into out;
  return out;
end $$;

-- Latest recorded Metrics & Measures result per test for one swimmer, ranked in the squad (the squad
-- when tested) and the club. Results as of p_to; p_from limits which of the swimmer's tests are returned.
create or replace function app_private.results_tests(p_swimmer uuid, p_from date, p_to date)
returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (select club_id from public.swimmers where id = p_swimmer),
  latest as (
    select distinct on (r.swimmer_id, r.protocol_id)
           r.swimmer_id, r.protocol_id, r.version_id, r.level_key, r.session_date, r.squad_id,
           r.value, r.points, r.set_completed, r.raw, r.variant_times, p.code, p.name, p.better, p.kind
      from public.mm_results r join public.mm_protocols p on p.id = r.protocol_id
     where r.club_id = (select club_id from me) and r.status = 'recorded' and r.session_date <= p_to
     order by r.swimmer_id, r.protocol_id, r.session_date desc, r.created_at desc
  ), ranked as (
    select l.*, case when l.points is not null then -l.points when l.better = 'higher' then -l.value else l.value end as k
      from latest l
  ), pos as (
    select r.*,
           rank()   over (partition by protocol_id order by k) as club_pos,
           count(*) over (partition by protocol_id) as club_n,
           count(*) over (partition by protocol_id, k) as club_ties,
           rank()   over (partition by protocol_id, squad_id order by k) as squad_pos,
           count(*) over (partition by protocol_id, squad_id) as squad_n,
           count(*) over (partition by protocol_id, squad_id, k) as squad_ties
      from ranked r
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'code', p.code, 'name', p.name, 'kind', p.kind, 'date', p.session_date,
           'level_no', (lvl.x ->> 'level_no')::int,
           'max_level', (select max((y ->> 'level_no')::int) from jsonb_array_elements(v.levels) y),
           'value', p.value, 'points', p.points, 'set_completed', p.set_completed,
           'parts', case when p.kind = 'reps' then (
               select jsonb_agg(jsonb_build_object('name', rd ->> 'name',
                                                   'done', (p.raw -> (rd ->> 'key') ->> 'done')::int,
                                                   'reps', coalesce((p.raw -> (rd ->> 'key') ->> 'reps')::int, (rd ->> 'reps')::int)) order by o)
                 from jsonb_array_elements(lvl.x -> 'rounds') with ordinality as rr(rd, o)) end,
           'level_reps', (select sum((rd ->> 'reps')::int) from jsonb_array_elements(lvl.x -> 'rounds') rd),
           'variant_times', p.variant_times,
           'squad', q.name, 'squad_pos', p.squad_pos, 'squad_n', p.squad_n, 'squad_ties', p.squad_ties,
           'club_pos', p.club_pos, 'club_n', p.club_n, 'club_ties', p.club_ties,
           'bands', (select jsonb_agg(jsonb_build_object('squad', b.squad, 'from', b.lo, 'to', b.hi, 'sort_order', sq.sort_order) order by sq.sort_order desc nulls last)
                       from (select st.squad, min((y ->> 'level_no')::int) lo, max((y ->> 'level_no')::int) hi
                               from jsonb_array_elements(v.levels) y, jsonb_array_elements_text(coalesce(y -> 'streams', '[]')) st(squad)
                              group by st.squad) b
                       left join public.squads sq on sq.club_id = (select club_id from me) and sq.name = b.squad)
         ) order by p.code), '[]'::jsonb)
    from pos p
    left join public.mm_protocol_versions v on v.id = p.version_id
    left join public.squads q on q.id = p.squad_id
    left join lateral (select y as x from jsonb_array_elements(v.levels) y where y ->> 'key' = p.level_key limit 1) lvl on true
   where p.swimmer_id = p_swimmer and (p_from is null or p.session_date >= p_from);
$$;

-- Best time per event and course (as of p_asof) against the County CT and each squad's time,
-- for the swimmer's sex and age on 31 December of the latest standards year.
create or replace function app_private.results_squad_times(p_swimmer uuid, p_asof date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.swimmers%rowtype;
  v_year int; v_yob int; v_age int; v_ag text; v_own text; v_sort int;
  out jsonb;
begin
  select * into s from public.swimmers where id = p_swimmer;
  if not found then return null; end if;
  select max(standard_year) into v_year from public.standing_times where club_id = s.club_id;
  v_yob := coalesce(s.year_of_birth, extract(year from s.date_of_birth)::int);
  if v_year is null then return jsonb_build_object('available', false, 'reason', 'no_standards'); end if;
  if v_yob is null or s.gender not in ('Male', 'Female') then
    return jsonb_build_object('available', false, 'reason', 'no_sex_or_year', 'year', v_year);
  end if;
  v_age := v_year - v_yob;
  v_ag := case when v_age < 10 then '10' when v_age >= 18 then '18+' else v_age::text end;

  -- The swimmer's own squad line: a squad with criteria; younger squads use the lowest (Bronze),
  -- older ones (Platinum Plus) the highest (Platinum).
  select q.sort_order into v_sort from public.squads q where q.id = s.squad_id;
  select l.level into v_own from public.standing_levels l where l.club_id = s.club_id and l.squad_id = s.squad_id;
  if v_own is null and v_sort is not null then
    select l.level into v_own from public.standing_levels l join public.squads q on q.id = l.squad_id
     where l.club_id = s.club_id
       and ((v_sort > q.sort_order and l.sort_order = (select min(sort_order) from public.standing_levels where club_id = s.club_id))
         or (v_sort < q.sort_order and l.sort_order = (select max(sort_order) from public.standing_levels where club_id = s.club_id)))
     limit 1;
  end if;

  with best as (
    select distinct on (r.event, r.course) r.event, r.course, extract(epoch from r.swim_time)::numeric(8,2) as t,
           r.swim_time_display, r.meet_date
      from public.swim_results r
     where r.swimmer_id = p_swimmer and r.swim_time is not null and r.meet_date <= p_asof and r.course in ('SC', 'LC')
     order by r.event, r.course, r.swim_time, r.meet_date
  )
  select jsonb_build_object(
    'available', true, 'year', v_year, 'age', v_age, 'age_group', v_ag, 'gender', s.gender, 'own_level', v_own,
    'levels', coalesce((select jsonb_agg(jsonb_build_object('level', l.level, 'pct', round(l.ct_margin * 100, 1)) order by l.sort_order)
                          from public.standing_levels l where l.club_id = s.club_id), '[]'),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
               'event', b.event, 'course', b.course, 'time_s', b.t, 'time', b.swim_time_display, 'date', b.meet_date,
               'ct_s', ct.time_s,
               'squads', (select jsonb_object_agg(l.level, round(ct.time_s * (1 + l.ct_margin), 2)) from public.standing_levels l where l.club_id = s.club_id))
             order by b.course desc, b.event)
             from best b
             left join public.standing_times ct on ct.club_id = s.club_id and ct.standard_year = v_year and ct.level = 'County CT'
                   and ct.course = b.course and ct.event = b.event and ct.gender = s.gender and ct.age_group = v_ag and ct.has_standard), '[]'),
    'events', coalesce((select jsonb_agg(distinct ct.event) from public.standing_times ct
                         where ct.club_id = s.club_id and ct.standard_year = v_year and ct.level = 'County CT'
                           and ct.gender = s.gender and ct.age_group = v_ag and ct.has_standard), '[]')
  ) into out;
  return out;
end $$;

-- The Results tab: one read. Coaches of the swimmer (anyone who can write their feedback) also get
-- the register check; everyone else who can see the swimmer gets the rest.
create or replace function public.swimmer_results_summary(p_swimmer uuid, p_today date default current_date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.swimmers%rowtype;
  v_coach boolean;
  v_to date; v_from date;
  v_att jsonb;
  out jsonb;
begin
  if p_swimmer is null or p_swimmer not in (select app_private.swimmer_ids('roster', false)) then
    raise exception 'You can''t see this swimmer' using errcode = '42501';
  end if;
  select * into s from public.swimmers where id = p_swimmer;
  v_coach := p_swimmer in (select app_private.swimmer_ids('feedback', true));
  -- "Last 90 days" = the 13 whole weeks (Monday to Sunday) before this week, so registers count by week.
  v_to := p_today - extract(isodow from p_today)::int;
  v_from := v_to - 90;
  v_att := app_private.results_attendance(p_swimmer, v_from, v_to);
  if not v_coach then v_att := v_att - 'register'; end if;

  select jsonb_build_object(
    'as_of', p_today,
    'is_coach', v_coach,
    'swimmer', jsonb_build_object(
      'id', s.id, 'full_name', s.full_name, 'first_name', split_part(trim(s.full_name), ' ', 1),
      'year_of_birth', coalesce(s.year_of_birth, extract(year from s.date_of_birth)::int),
      'gender', s.gender, 'squad_id', s.squad_id,
      'squad', (select name from public.squads where id = s.squad_id)),
    'pathway', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'name', q.name) order by q.sort_order desc)
                           from public.squads q where q.club_id = s.club_id and q.name not ilike 'masters%'), '[]'),
    'attendance', v_att,
    'ranking', (
      with mates as (select id from public.swimmers where squad_id = s.squad_id and coalesce(active, true) union select p_swimmer),
      best as (select r.swimmer_id, max(r.fina_points) as pts from public.swim_results r
                where r.swimmer_id in (select id from mates) and r.meet_date > p_today - 365 and r.meet_date <= p_today and r.fina_points is not null
                group by 1),
      ranked as (select b.*, rank() over (order by pts desc) as pos, count(*) over () as n from best b)
      select jsonb_build_object(
        'points', (select pts from ranked where swimmer_id = p_swimmer),
        'event', (select r.event || ' ' || r.course from public.swim_results r
                   where r.swimmer_id = p_swimmer and r.meet_date > p_today - 365 and r.meet_date <= p_today
                   order by r.fina_points desc nulls last, r.meet_date desc limit 1),
        'pos', (select pos from ranked where swimmer_id = p_swimmer),
        'ties', (select count(*) from ranked where pts = (select pts from ranked where swimmer_id = p_swimmer)),
        'n', (select max(n) from ranked))),
    'pbs', coalesce((select jsonb_agg(jsonb_build_object('event', r.event, 'course', r.course, 'time', r.swim_time_display,
                                                         'time_s', extract(epoch from r.swim_time)::numeric(8,2),
                                                         'meet', r.meet_name, 'date', r.meet_date, 'points', r.fina_points))
                       from public.swim_results r where r.swimmer_id = p_swimmer and r.is_pb), '[]'),
    'tests', app_private.results_tests(p_swimmer, null, p_today),
    'untested', coalesce((select jsonb_agg(jsonb_build_object('code', p.code, 'name', p.name) order by p.code)
                            from public.mm_protocols p
                           where p.club_id = s.club_id and p.status in ('live', 'pilot')
                             and not exists (select 1 from public.mm_results r where r.protocol_id = p.id and r.swimmer_id = p_swimmer
                                               and r.status = 'recorded')), '[]'),
    'squad_times', app_private.results_squad_times(p_swimmer, p_today),
    'logs', jsonb_build_object(
      'published', (select count(*) from public.swimmer_monthly_logs l where l.swimmer_id = p_swimmer and l.status = 'published'),
      'latest', (select max(month) from public.swimmer_monthly_logs l where l.swimmer_id = p_swimmer and l.status = 'published'))
  ) into out;
  return out;
end $$;

revoke all on function app_private.results_attendance(uuid, date, date) from public, anon, authenticated;
revoke all on function app_private.results_tests(uuid, date, date) from public, anon, authenticated;
revoke all on function app_private.results_squad_times(uuid, date) from public, anon, authenticated;
revoke all on function public.swimmer_results_summary(uuid, date) from public, anon;
grant execute on function public.swimmer_results_summary(uuid, date) to authenticated;
