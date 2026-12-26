-- PROPOSAL ONLY (Coach Peki 2.0 safety corrections E10–E12) – NOT A MIGRATION, NOT APPLIED. Lives outside
-- supabase/migrations on purpose. Needs explicit user approval (CLAUDE.md: migrations only individually after approval).
-- After approval: copy to supabase/migrations/<timestamp>_peki_health_events.sql, apply that single file, record the
-- production version in supabase/production-migrations.json, THEN deploy `peki-adaptive` and `peki-scientific` (separate
-- approval), THEN merge (the merge publishes the frontend). Steps and failure cases: docs/scientific-training/CP_HEALTH_ROLLOUT.md. Requires 20261220184835_peki_scientific_server_9_5d5.sql. Changes no existing row, function or policy and
-- activates nothing.
--
-- Purpose: a medical stop outlives the check-in it was reported in.
--   * peki_health_events keeps ONLY the kind and timestamps (no symptoms, no diagnosis, no free text). At most one open
--     and one closed entry per kind and user; an older closed entry is removed when a newer one closes.
--   * Opening: peki_health_record (service_role; called by the Edge Function with the verified user id).
--   * Closing: ONLY peki_health_confirm (service_role), for exactly the entry the user saw (kind + reported_at). For
--     warning_signs and medical_advice it documents the user's statement that the assessment took place; it is no
--     medical clearance by the app. No check-in, plan write, activity or device import closes an entry.
--   * Previews: a trigger on peki_scientific_previews refuses (MP409 medical_stop) to store or to commit a preview while
--     a stop is open, and to commit any preview that is older than the newest report or confirmation. Reports,
--     confirmations, storing and committing of one user are serialised by one advisory lock, so a stop reported in
--     parallel is either seen by the commit or was reported after it.
--   * The errors use SQLSTATE MP4xx, never class 40 (PostgREST retries those endlessly).
--   * Repeated delivery: a report may carry a client-generated report id. The same id again changes nothing, also after the
--     entry was closed, so a client can repeat an unanswered report safely.
--   * Legacy plans (engine 1.x): a trigger on peki_coach_state refuses (MP409 medical_stop) every write that changes the
--     training of a legacy plan (new plan, other weeks or workouts) while ANY entry is open. It covers all write paths:
--     peki_apply_adaptation, peki_revert_adaptation, peki_save_coach_state and a direct table write of a client. Reading,
--     completing, linking, feedback, missed marks and the automation setting stay possible. Without an open entry nothing
--     changes: no rule, setting, plan or history of the legacy engine is touched. Scientific plans change their training
--     only through peki_scientific_commit, which the preview trigger covers.
--   * Lock order everywhere: preview row, plan row, health advisory lock. Reports take only the advisory lock.
-- New objects: 1 table (RLS on, no grants), 6 functions, 2 triggers. New permissions: EXECUTE for authenticated on
-- peki_health_status() (own rows only); EXECUTE for service_role on peki_health_record and peki_health_confirm.
-- Rollback: drop trigger peki_health_guard_legacy on public.peki_coach_state;
--   drop trigger peki_health_guard_preview on public.peki_scientific_previews;
--   drop function public.peki_health_guard_legacy(), public.peki_health_guard_preview(), public.peki_health_confirm(uuid, text, timestamptz),
--   public.peki_health_record(uuid, text[], uuid), public.peki_health_status(), public.peki_health_status_of(uuid);
--   drop table public.peki_health_events;  -- deletes the saved stops: needs a separate approval

create table if not exists public.peki_health_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('warning_signs', 'medical_advice', 'illness', 'pain')),
  opened_at timestamptz not null,
  reported_at timestamptz not null,
  closed_at timestamptz,
  report_id uuid,
  check (reported_at >= opened_at and (closed_at is null or closed_at >= reported_at))
);
create unique index if not exists peki_health_events_open on public.peki_health_events (user_id, kind) where closed_at is null;
create index if not exists peki_health_events_user on public.peki_health_events (user_id);
alter table public.peki_health_events enable row level security;
revoke all on public.peki_health_events from public, anon, authenticated, service_role;

create or replace function public.peki_health_status_of(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'open', coalesce((select jsonb_agg(jsonb_build_object('kind', e.kind, 'reportedAt', e.reported_at) order by e.kind)
                        from public.peki_health_events e where e.user_id = p_user_id and e.closed_at is null), '[]'::jsonb),
    'closed', coalesce((select jsonb_object_agg(c.kind, c.closed_at)
                          from (select e.kind, max(e.closed_at) as closed_at from public.peki_health_events e
                                 where e.user_id = p_user_id and e.closed_at is not null group by e.kind) c), '{}'::jsonb))
$$;

create or replace function public.peki_health_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  return public.peki_health_status_of(auth.uid());
end;
$$;

create or replace function public.peki_health_record(p_user_id uuid, p_kinds text[], p_report_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz;
begin
  perform public.peki_scientific_require_service();
  if p_user_id is null or p_kinds is null or cardinality(p_kinds) not between 1 and 4
     or not p_kinds <@ array['warning_signs', 'medical_advice', 'illness', 'pain'] then
    raise exception 'invalid health report' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('peki_health:' || p_user_id::text, 0));
  -- The same report delivered again (lost answer, retry after reopening the app): already recorded, nothing changes.
  if p_report_id is not null and exists (select 1 from public.peki_health_events e where e.user_id = p_user_id and e.report_id = p_report_id) then
    return public.peki_health_status_of(p_user_id);
  end if;
  v_now := clock_timestamp();
  -- A stop reported again gets a new report time, so a confirmation for the earlier report no longer matches.
  insert into public.peki_health_events(user_id, kind, opened_at, reported_at, report_id)
  select distinct p_user_id, k, v_now, v_now, p_report_id from unnest(p_kinds) k
  on conflict (user_id, kind) where closed_at is null
  do update set reported_at = excluded.reported_at, report_id = coalesce(excluded.report_id, public.peki_health_events.report_id)
   where public.peki_health_events.kind in ('warning_signs', 'medical_advice');
  return public.peki_health_status_of(p_user_id);
end;
$$;

create or replace function public.peki_health_confirm(p_user_id uuid, p_kind text, p_reported_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event public.peki_health_events%rowtype;
begin
  perform public.peki_scientific_require_service();
  if p_user_id is null or p_kind is null or p_reported_at is null then
    raise exception 'invalid health confirmation' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('peki_health:' || p_user_id::text, 0));
  select * into v_event from public.peki_health_events where user_id = p_user_id and kind = p_kind and closed_at is null for update;
  if not found then
    raise exception 'not_found' using errcode = 'MP404';
  end if;
  if v_event.reported_at is distinct from p_reported_at then
    raise exception 'stale_health' using errcode = 'MP409';
  end if;
  delete from public.peki_health_events where user_id = p_user_id and kind = p_kind and closed_at is not null;
  update public.peki_health_events set closed_at = clock_timestamp() where id = v_event.id;
  return public.peki_health_status_of(p_user_id);
end;
$$;

-- Runs when a preview is stored and when peki_scientific_commit sets its commit token (before the plan is written).
create or replace function public.peki_health_guard_preview()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('peki_health:' || new.user_id::text, 0));
  if exists (select 1 from public.peki_health_events e where e.user_id = new.user_id and e.closed_at is null
              and e.kind in ('warning_signs', 'medical_advice')) then
    raise exception 'medical_stop' using errcode = 'MP409';
  end if;
  if tg_op = 'UPDATE' and exists (select 1 from public.peki_health_events e where e.user_id = new.user_id
                                   and (e.reported_at >= new.created_at or e.closed_at >= new.created_at)) then
    raise exception 'medical_stop' using errcode = 'MP409';
  end if;
  return new;
end;
$$;
drop trigger if exists peki_health_guard_preview on public.peki_scientific_previews;
create trigger peki_health_guard_preview
before insert or update of commit_token on public.peki_scientific_previews
for each row when (new.consumed_at is null)
execute function public.peki_health_guard_preview();

-- Legacy plans (engine 1.x): no new or changed training while an entry is open, whatever wrote it. The document is compared
-- without workout status, link and feedback (peki_scientific_mask), so recording what happened stays possible.
create or replace function public.peki_health_guard_legacy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_old_mask jsonb;
  v_new_mask jsonb;
begin
  if public.peki_scientific_is_plan(new.state->'plan') then
    return new;  -- peki_guard_scientific_state admits training changes only through peki_scientific_commit
  end if;
  perform pg_advisory_xact_lock(hashtextextended('peki_health:' || new.user_id::text, 0));
  if not exists (select 1 from public.peki_health_events e where e.user_id = new.user_id and e.closed_at is null) then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    v_old := old.state;
  else
    select s.state into v_old from public.peki_coach_state s where s.user_id = new.user_id;
  end if;
  if jsonb_typeof(v_old->'plan'->'weeks') = 'array' and jsonb_typeof(new.state->'plan'->'weeks') = 'array' then
    v_old_mask := public.peki_scientific_mask(v_old)->'plan';
    v_new_mask := public.peki_scientific_mask(new.state)->'plan';
    if (v_old_mask->'weeks') is not distinct from (v_new_mask->'weeks')
       and (v_old_mask->'planId') is not distinct from (v_new_mask->'planId')
       and (v_old_mask->'createdAt') is not distinct from (v_new_mask->'createdAt') then
      return new;
    end if;
  end if;
  raise exception 'medical_stop' using errcode = 'MP409';
end;
$$;
drop trigger if exists peki_health_guard_legacy on public.peki_coach_state;
create trigger peki_health_guard_legacy
before insert or update on public.peki_coach_state
for each row execute function public.peki_health_guard_legacy();

alter function public.peki_health_guard_legacy() owner to postgres;
alter function public.peki_health_status_of(uuid) owner to postgres;
alter function public.peki_health_status() owner to postgres;
alter function public.peki_health_record(uuid, text[], uuid) owner to postgres;
alter function public.peki_health_confirm(uuid, text, timestamptz) owner to postgres;
alter function public.peki_health_guard_preview() owner to postgres;
revoke all on function public.peki_health_status_of(uuid), public.peki_health_status(), public.peki_health_record(uuid, text[], uuid),
  public.peki_health_confirm(uuid, text, timestamptz), public.peki_health_guard_preview(), public.peki_health_guard_legacy() from public, anon, authenticated, service_role;
grant execute on function public.peki_health_status() to authenticated;
grant execute on function public.peki_health_record(uuid, text[], uuid), public.peki_health_confirm(uuid, text, timestamptz) to service_role;
