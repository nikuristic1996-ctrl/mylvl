-- PEKI coach state: additive, user-private JSON document with versioned immutable plan history.
-- Safe to apply to an existing installation: creates a new table only; never changes activities or EXP.
create table if not exists public.peki_coach_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null default '{}'::jsonb check (jsonb_typeof(state) = 'object'),
  updated_at timestamptz not null default now()
);

alter table public.peki_coach_state enable row level security;
revoke all on public.peki_coach_state from anon, public;
grant select, insert, update on public.peki_coach_state to authenticated;

drop policy if exists peki_coach_state_select_own on public.peki_coach_state;
create policy peki_coach_state_select_own
  on public.peki_coach_state for select
  to authenticated using (auth.uid() = user_id);

drop policy if exists peki_coach_state_insert_own on public.peki_coach_state;
create policy peki_coach_state_insert_own
  on public.peki_coach_state for insert
  to authenticated with check (auth.uid() = user_id);

drop policy if exists peki_coach_state_update_own on public.peki_coach_state;
create policy peki_coach_state_update_own
  on public.peki_coach_state for update
  to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create or replace function public.peki_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists peki_coach_state_touch_updated_at on public.peki_coach_state;
create trigger peki_coach_state_touch_updated_at
before update on public.peki_coach_state
for each row execute function public.peki_touch_updated_at();


create table if not exists public.peki_activity_links (
 user_id uuid not null references auth.users(id) on delete cascade,
 activity_id uuid not null references public.activities(id) on delete cascade,
 workout_id text not null,
 linked_at timestamptz not null default now(),
 primary key (user_id, activity_id),
 unique (user_id, workout_id)
);
alter table public.peki_activity_links enable row level security;
revoke all on public.peki_activity_links from anon, public, authenticated;
grant select on public.peki_activity_links to authenticated;
drop policy if exists peki_activity_links_select_own on public.peki_activity_links;
create policy peki_activity_links_select_own on public.peki_activity_links
 for select to authenticated using (auth.uid() = user_id);

create or replace function public.peki_complete_linked_workout(p_state jsonb,p_activity_id uuid,p_workout_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user_id uuid := auth.uid(); v_current boolean; v_completed boolean;
begin
 if v_user_id is null then raise exception 'authentication required' using errcode='42501'; end if;
 if jsonb_typeof(p_state)<>'object' or coalesce(length(p_workout_id),0)=0 then raise exception 'invalid payload' using errcode='22023'; end if;
 if not exists(select 1 from public.activities a where a.id=p_activity_id and a.user_id=v_user_id and lower(a.activity_type)='running' and a.validation_status not in ('rejected','demo')) then
  raise exception 'activity is not an eligible run belonging to this user' using errcode='42501';
 end if;
 select exists(select 1 from public.peki_coach_state s,jsonb_array_elements(coalesce(s.state #> '{plan,weeks}','[]'::jsonb)) w,jsonb_array_elements(coalesce(w.value->'workouts','[]'::jsonb)) x where s.user_id=v_user_id and x.value->>'id'=p_workout_id and x.value->>'status'='planned') into v_current;
 if not v_current then raise exception 'workout is not currently planned' using errcode='23514'; end if;
 select exists(select 1 from jsonb_array_elements(coalesce(p_state #> '{plan,weeks}','[]'::jsonb)) w,jsonb_array_elements(coalesce(w.value->'workouts','[]'::jsonb)) x where x.value->>'id'=p_workout_id and x.value->>'status'='completed' and x.value->>'linkedActivityId'=p_activity_id::text) into v_completed;
 if not v_completed then raise exception 'new state does not complete the selected workout with this activity' using errcode='22023'; end if;
 insert into public.peki_activity_links(user_id,activity_id,workout_id) values(v_user_id,p_activity_id,p_workout_id);
 update public.peki_coach_state set state=p_state,updated_at=now() where user_id=v_user_id;
end; $$;
revoke all on function public.peki_complete_linked_workout(jsonb,uuid,text) from public,anon;
grant execute on function public.peki_complete_linked_workout(jsonb,uuid,text) to authenticated;
