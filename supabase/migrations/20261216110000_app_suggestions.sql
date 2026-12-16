-- Suggestions box (16 Dec 2026): app_feedback becomes the suggestions inbox.
-- Anyone signed in can send a suggestion (with an optional document) from any page,
-- see their own suggestions and what happened to them. Only the superadmin sees all
-- suggestions and reviews them into the App dev roadmap (app_dev_tasks).

alter table public.app_feedback
  add column if not exists kind text not null default 'suggestion',
  add column if not exists status text not null default 'new',
  add column if not exists task_id text,
  add column if not exists review_note text,
  add column if not exists reviewed_at timestamptz,
  add column if not exists attachment_path text,
  add column if not exists attachment_name text;

alter table public.app_feedback drop constraint if exists app_feedback_kind_check;
alter table public.app_feedback add constraint app_feedback_kind_check check (kind in ('suggestion','problem','other'));
alter table public.app_feedback drop constraint if exists app_feedback_status_check;
alter table public.app_feedback add constraint app_feedback_status_check check (status in ('new','added','merged','declined','done'));

comment on table public.app_feedback is 'Suggestions box: sent from any page. Submitter sees own rows; superadmin reviews into app_dev_tasks (status new/added/merged/declined/done, task_id links the roadmap item).';

-- Submitters can see their own suggestions and the outcome.
drop policy if exists own_select on public.app_feedback;
create policy own_select on public.app_feedback for select to authenticated
  using (user_id = (select auth.uid()));

-- Only the superadmin reviews (status, task link, note).
drop policy if exists rbac_update on public.app_feedback;
create policy rbac_update on public.app_feedback for update to authenticated
  using (public.is_superadmin()) with check (public.is_superadmin());

-- Private store for documents attached to suggestions: <user id>/<file>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('app-suggestions','app-suggestions', false, 10485760,
  array['application/pdf','image/jpeg','image/png','image/webp','image/heic',
        'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'text/plain','text/csv'])
on conflict (id) do nothing;

drop policy if exists sugg_insert_own on storage.objects;
create policy sugg_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'app-suggestions' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists sugg_select on storage.objects;
create policy sugg_select on storage.objects for select to authenticated
  using (bucket_id = 'app-suggestions' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_superadmin()));

-- Everyone signed in sees only two numbers about app development: jobs queued and jobs completed.
-- The roadmap itself (app_dev_tasks) stays developer-only.
create or replace function public.app_dev_progress()
returns table (queued integer, completed integer)
language sql stable security definer set search_path = ''
as $$
  select count(*) filter (where status in ('todo','doing','blocked'))::int,
         count(*) filter (where status = 'done')::int
  from public.app_dev_tasks
  where (select auth.uid()) is not null;
$$;
revoke all on function public.app_dev_progress() from public, anon;
grant execute on function public.app_dev_progress() to authenticated;
