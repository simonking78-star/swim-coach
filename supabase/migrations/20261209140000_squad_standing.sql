-- Squad Standing (9 Dec 2026). Spec: claude/specs/squad-standing.md, rules from the
-- rrsc-squad-standing skill. The head coach reviews where each Bronze / Silver / Gold / Platinum
-- swimmer stands in their squad and in the club, from app data only.
--
-- * standing_levels  - the squads that carry criteria, per club: age band and the margin added to
--                      the County Consideration Time to give that squad's consideration time.
-- * standing_times   - County Consideration Time and each squad's consideration time, per standards
--                      year / course / event / gender / age (age at 31 December of standard_year).
--                      Loaded from RRSC_Squad_Consideration_Times_{year}.xlsx (seed below).
-- * squad_standing_inputs(club, today) - one read for the page: current squad listing, 12-month PBs,
--                      90-day attendance, latest test-set points per age year, standards and levels.
--                      Head coach, club admin or development admin at the club only.
-- Scoring stays in the app (web/src/lib/standing.ts) so it matches the skill line for line.

create table if not exists public.standing_levels (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id),
  level text not null,                        -- Bronze / Silver / Gold / Platinum
  squad_id uuid references public.squads(id), -- the club squad shown under this level
  sort_order smallint not null,               -- 1 = lowest (Bronze)
  min_age smallint not null,
  max_age smallint not null,
  ct_margin numeric(5,3) not null,            -- 0.40 = County CT + 40%
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (club_id, level)
);
comment on table public.standing_levels is 'Squad Standing: squads that carry criteria (age band, consideration-time margin over the County CT). Rules from the rrsc-squad-standing skill.';

create table if not exists public.standing_times (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs(id),
  standard_year smallint not null,            -- age at 31 December of this year
  level text not null,                        -- 'County CT' or a standing_levels.level
  course text not null check (course in ('LC', 'SC')),
  event text not null,
  gender text not null check (gender in ('Female', 'Male')),
  age_group text not null,                    -- '10' .. '17', '18+'
  has_standard boolean not null default true, -- false = NO EVENT at that age
  time_s numeric(8,2),
  source text,
  created_at timestamptz not null default now(),
  unique (club_id, standard_year, level, course, event, gender, age_group)
);
comment on table public.standing_times is 'Squad Standing: County Consideration Time and squad consideration times per year/course/event/gender/age. County CT rows are recovered exactly from the four squad times (CT x (1 + margin), rounded to the hundredth).';

alter table public.standing_levels enable row level security;
alter table public.standing_times enable row level security;

create policy rbac_select on public.standing_levels for select to authenticated
  using (app_private.can_c('stats', false, club_id));
create policy rbac_insert on public.standing_levels for insert to authenticated
  with check (app_private.head_coach_up(club_id));
create policy rbac_update on public.standing_levels for update to authenticated
  using (app_private.head_coach_up(club_id)) with check (app_private.head_coach_up(club_id));
create policy rbac_delete on public.standing_levels for delete to authenticated
  using (app_private.head_coach_up(club_id));

create policy rbac_select on public.standing_times for select to authenticated
  using (app_private.can_c('stats', false, club_id));
create policy rbac_insert on public.standing_times for insert to authenticated
  with check (app_private.head_coach_up(club_id));
create policy rbac_update on public.standing_times for update to authenticated
  using (app_private.head_coach_up(club_id)) with check (app_private.head_coach_up(club_id));
create policy rbac_delete on public.standing_times for delete to authenticated
  using (app_private.head_coach_up(club_id));

revoke all on public.standing_levels from anon;
revoke all on public.standing_times from anon;

-- One read for the Squad Standing page.
--   listing    : every swimmer's current squad (of the memberships not yet ended, the latest
--                joined_squad_on, then created_at - moves dated ahead included), with
--                swimmers.squad_id so disagreements can be flagged
--   pbs        : fastest swim per event and course, meets in the 12 months to p_today
--   last_race  : latest meet date in the same 12 months
--   attendance : rolling 90 days to p_today, the app's one rule: In 1, Partial minutes / length,
--                Out 0, Excused (and unmarked old rows) left out of both
--   tests      : latest test-set result with points per age year
create or replace function public.squad_standing_inputs(p_club uuid, p_today date default current_date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare out jsonb;
begin
  if p_club is null or not app_private.head_coach_up(p_club) then
    raise exception 'Squad Standing is for a head coach or club admin' using errcode = '42501';
  end if;
  with cur as (
    select distinct on (m.swimmer_id) m.swimmer_id, m.squad_id, m.joined_squad_on
      from public.squad_memberships m join public.squads q on q.id = m.squad_id
     where q.club_id = p_club and (m.ended_on is null or m.ended_on > p_today)
     order by m.swimmer_id, m.joined_squad_on desc nulls last, m.created_at desc
  ), listing as (
    select s.id as swimmer_id, s.full_name, coalesce(s.year_of_birth, extract(year from s.date_of_birth)::int) as year_of_birth,
           s.gender, q.id as squad_id, q.name as squad, cur.joined_squad_on, s.squad_id as swimmer_squad_id
      from cur join public.swimmers s on s.id = cur.swimmer_id join public.squads q on q.id = cur.squad_id
     where coalesce(s.active, true)
  ), swims as (
    select r.swimmer_id, r.event, r.course, r.meet_date, extract(epoch from r.swim_time)::numeric as t
      from public.swim_results r join listing l on l.swimmer_id = r.swimmer_id
     where r.meet_date > p_today - 365 and r.meet_date <= p_today and r.swim_time is not null
  ), att as (
    select a.swimmer_id, a.session_date,
           case when a.status = 'in' then 1::numeric
                when a.status = 'out' then 0::numeric
                when a.status = 'partial' then least(1, greatest(0, coalesce(a.minutes_attended, 0)::numeric / coalesce(nullif(a.session_minutes, 0), 60)))
                when a.status is null and a.present is not null then case when a.present then 1 else 0 end
                else null end as w
      from public.attendance_records a join listing l on l.swimmer_id = a.swimmer_id
     where a.club_id = p_club and a.session_date > p_today - 90 and a.session_date <= p_today
  ), tests as (
    select distinct on (r.swimmer_id) r.swimmer_id, r.points_per_age, r.session_date, p.code
      from public.mm_results r join public.mm_protocols p on p.id = r.protocol_id
     where r.club_id = p_club and r.points_per_age is not null and r.session_date <= p_today
     order by r.swimmer_id, r.session_date desc, r.created_at desc
  )
  select jsonb_build_object(
    'today', p_today,
    'listing', coalesce((select jsonb_agg(to_jsonb(l) order by l.squad, l.full_name) from listing l), '[]'),
    'pbs', coalesce((select jsonb_agg(jsonb_build_object('swimmer_id', swimmer_id, 'event', event, 'course', course, 't', round(mt, 2)))
                       from (select swimmer_id, event, course, min(t) mt from swims group by 1, 2, 3) x), '[]'),
    'last_race', coalesce((select jsonb_object_agg(swimmer_id, d) from (select swimmer_id, max(meet_date) d from swims group by 1) x), '{}'),
    'attendance', coalesce((select jsonb_object_agg(swimmer_id, jsonb_build_object('attended', a, 'counted', c))
                              from (select swimmer_id, sum(w) a, count(w) c from att group by 1) x), '{}'),
    'att_period', (select jsonb_build_object('from', min(a.session_date), 'to', max(a.session_date), 'from_limit', p_today - 89)
                     from public.attendance_records a where a.club_id = p_club and a.session_date > p_today - 90 and a.session_date <= p_today),
    'tests', coalesce((select jsonb_object_agg(swimmer_id, jsonb_build_object('ppa', points_per_age, 'date', session_date, 'code', code)) from tests), '{}'),
    'levels', coalesce((select jsonb_agg(to_jsonb(v) order by v.sort_order) from public.standing_levels v where v.club_id = p_club), '[]'),
    'years', coalesce((select jsonb_agg(distinct standard_year) from public.standing_times where club_id = p_club), '[]')
  ) into out;
  return out;
end $$;

-- Standards for one year, as one array (about 3,000 rows: more than a single PostgREST page).
create or replace function public.squad_standing_times(p_club uuid, p_year int)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when app_private.head_coach_up(p_club) then
    coalesce(jsonb_agg(jsonb_build_array(level, course, event, gender, age_group, case when has_standard then time_s end)), '[]')
  else null end
    from public.standing_times where club_id = p_club and standard_year = p_year;
$$;

revoke all on function public.squad_standing_inputs(uuid, date) from public, anon;
revoke all on function public.squad_standing_times(uuid, int) from public, anon;
grant execute on function public.squad_standing_inputs(uuid, date) to authenticated;
grant execute on function public.squad_standing_times(uuid, int) to authenticated;

-- RRSC levels (skill: Bronze 8-11, Silver 9-12, Gold 10-13, Platinum 11-14; Platinum 5%, Gold 10%,
-- Silver 20%, Bronze 40% over the County CT).
insert into public.standing_levels (club_id, level, squad_id, sort_order, min_age, max_age, ct_margin)
select c.id, v.level, (select q.id from public.squads q where q.club_id = c.id and q.name = v.level), v.so, v.lo, v.hi, v.m
  from public.clubs c,
       (values ('Bronze', 1, 8, 11, 0.40), ('Silver', 2, 9, 12, 0.20), ('Gold', 3, 10, 13, 0.10), ('Platinum', 4, 11, 14, 0.05))
         as v(level, so, lo, hi, m)
 where c.club_code = 'RERS'
on conflict (club_id, level) do nothing;
