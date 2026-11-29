-- PEKI coach state: additive, user-private JSON document with plan history.
-- Creates only PEKI objects. It does not alter activities, EXP, profiles, seasons, or existing rows.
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
revoke all on function public.peki_touch_updated_at() from public, anon, authenticated;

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

-- Do not trust a browser-supplied replacement plan. This RPC accepts only a
-- compact reflection, locks the owned activity and plan row, then changes the
-- status/link/feedback keys for exactly one already-planned workout.
drop function if exists public.peki_complete_linked_workout(jsonb, uuid, text);
create function public.peki_complete_linked_workout(
  p_activity_id uuid,
  p_workout_id text,
  p_feedback jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_locked_activity uuid;
  v_state jsonb;
  v_weeks jsonb;
  v_new_weeks jsonb;
  v_new_state jsonb;
  v_matches integer;
  v_feedback jsonb;
  v_workout_id text;
  v_recovery text;
  v_pain text;
begin
  if v_user_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if p_activity_id is null or coalesce(length(p_workout_id), 0) < 1 or length(p_workout_id) > 180 then
    raise exception 'invalid activity or workout id' using errcode = '22023';
  end if;
  if p_feedback is null
     or jsonb_typeof(p_feedback) is distinct from 'object'
     or not coalesce(p_feedback ?& array['rpe','recovery','pain'], false)
     or (p_feedback - array['rpe','recovery','pain']::text[]) is distinct from '{}'::jsonb
     or jsonb_typeof(p_feedback->'rpe') is distinct from 'number'
     or coalesce(p_feedback->>'rpe','') !~ '^(10|[1-9])
    raise exception 'feedback contains unsupported or invalid fields' using errcode = '22023';
  end if;
  v_recovery := p_feedback->>'recovery';
  v_pain := p_feedback->>'pain';

  -- Lock in a consistent order (activity, then the per-user plan) so concurrent
  -- submissions serialize before eligibility checks and link insertion.
  select a.id into v_locked_activity
    from public.activities as a
   where a.id = p_activity_id
     and a.user_id = v_user_id
     and lower(a.activity_type) = 'running'
     and a.validation_status not in ('rejected','demo')
   for update;
  if not found then
    raise exception 'activity is not an eligible run belonging to this user' using errcode = '42501';
  end if;

  select s.state into v_state
    from public.peki_coach_state as s
   where s.user_id = v_user_id
   for update;
  if not found then
    raise exception 'PEKI plan not found for this user' using errcode = 'P0002';
  end if;

  v_weeks := case
    when jsonb_typeof(v_state #> '{plan,weeks}') = 'array' then v_state #> '{plan,weeks}'
    else '[]'::jsonb
  end;
  select count(*) into v_matches
    from jsonb_array_elements(v_weeks) as w(value)
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(w.value->'workouts') = 'array' then w.value->'workouts' else '[]'::jsonb end
    ) as x(value)
   where x.value->>'id' = p_workout_id
     and x.value->>'status' = 'planned';
  if v_matches <> 1 then
    raise exception 'workout is missing, ambiguous, or no longer planned' using errcode = '23514';
  end if;

  if exists (select 1 from public.peki_activity_links l where l.user_id = v_user_id and l.activity_id = p_activity_id)
     or exists (select 1 from public.peki_activity_links l where l.user_id = v_user_id and l.workout_id = p_workout_id) then
    raise exception 'activity or workout is already linked' using errcode = '23505';
  end if;

  v_feedback := jsonb_build_object(
    'rpe', (p_feedback->>'rpe')::integer,
    'recovery', v_recovery,
    'pain', v_pain,
    'savedAt', clock_timestamp()
  );

  select jsonb_agg(
    case
      when exists (
        select 1 from jsonb_array_elements(
          case when jsonb_typeof(w.value->'workouts') = 'array' then w.value->'workouts' else '[]'::jsonb end
        ) as x(value)
        where x.value->>'id' = p_workout_id and x.value->>'status' = 'planned'
      )
      then jsonb_set(
        w.value,
        '{workouts}',
        (
          select jsonb_agg(
            case when x.value->>'id' = p_workout_id and x.value->>'status' = 'planned'
              then (x.value - 'linkedActivityId' - 'feedback')
                   || jsonb_build_object(
                     'status','completed',
                     'linkedActivityId',p_activity_id::text,
                     'feedback',v_feedback
                   )
              else x.value
            end
            order by x.ordinality
          )
          from jsonb_array_elements(
            case when jsonb_typeof(w.value->'workouts') = 'array' then w.value->'workouts' else '[]'::jsonb end
          ) with ordinality as x(value, ordinality)
        ),
        false
      )
      else w.value
    end
    order by w.ordinality
  ) into v_new_weeks
  from jsonb_array_elements(v_weeks) with ordinality as w(value, ordinality);

  v_new_state := jsonb_set(v_state, '{plan,weeks}', coalesce(v_new_weeks, '[]'::jsonb), false);

  insert into public.peki_activity_links(user_id, activity_id, workout_id)
  values (v_user_id, p_activity_id, p_workout_id);
  update public.peki_coach_state
     set state = v_new_state, updated_at = now()
   where user_id = v_user_id;

  return v_new_state;
end;
$$;

revoke all on function public.peki_complete_linked_workout(uuid, text, jsonb) from public, anon;
grant execute on function public.peki_complete_linked_workout(uuid, text, jsonb) to authenticated;

     or coalesce(p_feedback->>'recovery','') not in ('fresh','normal','tired','very_tired')
     or coalesce(p_feedback->>'pain','') not in ('none','mild','affects_workout') then
    raise exception 'feedback contains unsupported or invalid fields' using errcode = '22023';
  end if;
  v_recovery := p_feedback->>'recovery';
  v_pain := p_feedback->>'pain';

  -- Lock in a consistent order (activity, then the per-user plan) so concurrent
  -- submissions serialize before eligibility checks and link insertion.
  select a.id into v_locked_activity
    from public.activities as a
   where a.id = p_activity_id
     and a.user_id = v_user_id
     and lower(a.activity_type) = 'running'
     and a.validation_status not in ('rejected','demo')
   for update;
  if not found then
    raise exception 'activity is not an eligible run belonging to this user' using errcode = '42501';
  end if;

  select s.state into v_state
    from public.peki_coach_state as s
   where s.user_id = v_user_id
   for update;
  if not found then
    raise exception 'PEKI plan not found for this user' using errcode = 'P0002';
  end if;

  v_weeks := case
    when jsonb_typeof(v_state #> '{plan,weeks}') = 'array' then v_state #> '{plan,weeks}'
    else '[]'::jsonb
  end;
  select count(*) into v_matches
    from jsonb_array_elements(v_weeks) as w(value)
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(w.value->'workouts') = 'array' then w.value->'workouts' else '[]'::jsonb end
    ) as x(value)
   where x.value->>'id' = p_workout_id
     and x.value->>'status' = 'planned';
  if v_matches <> 1 then
    raise exception 'workout is missing, ambiguous, or no longer planned' using errcode = '23514';
  end if;

  if exists (select 1 from public.peki_activity_links l where l.user_id = v_user_id and l.activity_id = p_activity_id)
     or exists (select 1 from public.peki_activity_links l where l.user_id = v_user_id and l.workout_id = p_workout_id) then
    raise exception 'activity or workout is already linked' using errcode = '23505';
  end if;

  v_feedback := jsonb_build_object(
    'rpe', (p_feedback->>'rpe')::integer,
    'recovery', v_recovery,
    'pain', v_pain,
    'savedAt', clock_timestamp()
  );

  select jsonb_agg(
    case
      when exists (
        select 1 from jsonb_array_elements(
          case when jsonb_typeof(w.value->'workouts') = 'array' then w.value->'workouts' else '[]'::jsonb end
        ) as x(value)
        where x.value->>'id' = p_workout_id and x.value->>'status' = 'planned'
      )
      then jsonb_set(
        w.value,
        '{workouts}',
        (
          select jsonb_agg(
            case when x.value->>'id' = p_workout_id and x.value->>'status' = 'planned'
              then (x.value - 'linkedActivityId' - 'feedback')
                   || jsonb_build_object(
                     'status','completed',
                     'linkedActivityId',p_activity_id::text,
                     'feedback',v_feedback
                   )
              else x.value
            end
            order by x.ordinality
          )
          from jsonb_array_elements(
            case when jsonb_typeof(w.value->'workouts') = 'array' then w.value->'workouts' else '[]'::jsonb end
          ) with ordinality as x(value, ordinality)
        ),
        false
      )
      else w.value
    end
    order by w.ordinality
  ) into v_new_weeks
  from jsonb_array_elements(v_weeks) with ordinality as w(value, ordinality);

  v_new_state := jsonb_set(v_state, '{plan,weeks}', coalesce(v_new_weeks, '[]'::jsonb), false);

  insert into public.peki_activity_links(user_id, activity_id, workout_id)
  values (v_user_id, p_activity_id, p_workout_id);
  update public.peki_coach_state
     set state = v_new_state, updated_at = now()
   where user_id = v_user_id;

  return v_new_state;
end;
$$;

revoke all on function public.peki_complete_linked_workout(uuid, text, jsonb) from public, anon;
grant execute on function public.peki_complete_linked_workout(uuid, text, jsonb) to authenticated;
