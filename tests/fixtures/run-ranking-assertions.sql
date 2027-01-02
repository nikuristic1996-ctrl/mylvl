-- Synthetic disposable database only, in one transaction with run-ranking-before.sql and the migration (order 83625).
create function pg_temp.person(n integer) returns uuid language sql immutable as $$ select ('c0000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.check(what text, ok boolean) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAILED: %', what; end if; raise notice 'ok - %', what; end $$;
-- One synthetic run.
create function pg_temp.run(n integer, started timestamptz, km numeric, minutes numeric, source text default 'screenshot',
  status text default null, type text default 'running', meta jsonb default '{}') returns uuid language sql as $$
  insert into public.activities(user_id, activity_type, activity_date, duration, duration_minutes, distance, distance_km, source, source_key, validation_status, metadata)
  values (pg_temp.person(n), type, started, ceil(minutes), minutes, km, km, source, gen_random_uuid()::text,
    coalesce(status, case source when 'manual' then 'unverified' when 'garmin' then 'provider_verified' else 'user_confirmed' end), meta) returning id $$;
create function pg_temp.import(n integer, started timestamptz, km numeric, minutes numeric, link uuid default null, status text default 'history_only',
  type text default 'running', quality text default 'complete', similar_to uuid[] default '{}') returns void language sql as $$
  insert into public.garmin_activity_imports(user_id, provider_activity_id, activity_type, started_at, duration_seconds, distance_meters, data_quality,
    linked_activity_id, exp_award_status, possible_duplicate_activity_ids, possible_duplicate_count)
  values (pg_temp.person(n), gen_random_uuid()::text, type, started, minutes * 60, km * 1000, quality, link, status, similar_to, cardinality(similar_to)) $$;
create function pg_temp.board(period text, moment timestamptz, caller integer default 1) returns text language sql as $$
  select coalesce(string_agg(concat_ws(' ', e->>'rank', e->>'name', e->>'distanceKm'), ', ' order by i), '')
  from jsonb_array_elements(public.run_ranking_at(pg_temp.person(caller), period, moment)->'entries') with ordinality x(e, i) $$;
create function pg_temp.km(n integer, period text default 'global', moment timestamptz default '2026-12-31 12:00+01') returns numeric language sql as $$
  select (e->>'distanceKm')::numeric from jsonb_array_elements(public.run_ranking_at(pg_temp.person(n), period, moment)->'entries') e where (e->>'me')::boolean $$;

-- 1. Rights: exactly one new column right, nothing else; no policy and no existing function changed.
select pg_temp.check('only the own consent may be written', (
  select array_agg(role || ' ' || privilege || ' ' || object order by role, privilege, object) from (
    select r.role, 'profiles.ranking_visible' as object, p.privilege from (values ('anon'), ('authenticated')) r(role)
      cross join (values ('INSERT'), ('UPDATE'), ('REFERENCES')) p(privilege)
      where has_column_privilege(r.role, 'public.profiles', 'ranking_visible', p.privilege)
  ) rights) = array['authenticated UPDATE profiles.ranking_visible']);
select pg_temp.check('anon cannot read the consent', not has_column_privilege('anon', 'public.profiles', 'ranking_visible', 'SELECT'));
select pg_temp.check('all other rights of the API roles are as before', not exists (
  (select * from rights_before except
    (select r.role, c.oid::regclass::text || '.' || a.attname, p.privilege from (values ('anon'), ('authenticated'), ('service_role')) r(role)
      cross join pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('REFERENCES')) p(privilege)
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_column_privilege(r.role, c.oid, a.attnum, p.privilege)
    union all select r.role, c.oid::regclass::text, p.privilege from (values ('anon'), ('authenticated'), ('service_role')) r(role) cross join pg_class c
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')) p(privilege)
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_table_privilege(r.role, c.oid, p.privilege)))
  union all
  ((select r.role, c.oid::regclass::text || '.' || a.attname, p.privilege from (values ('anon'), ('authenticated'), ('service_role')) r(role)
      cross join pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('REFERENCES')) p(privilege)
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and a.attname <> 'ranking_visible' and has_column_privilege(r.role, c.oid, a.attnum, p.privilege)
    union all select r.role, c.oid::regclass::text, p.privilege from (values ('anon'), ('authenticated'), ('service_role')) r(role) cross join pg_class c
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')) p(privilege)
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_table_privilege(r.role, c.oid, p.privilege)) except select * from rights_before)));
select pg_temp.check('policies unchanged', not exists ((table policies_before except select * from pg_policies where schemaname = 'public')
  union all (select * from pg_policies where schemaname = 'public' except table policies_before)));
select pg_temp.check('existing functions unchanged', not exists (select * from functions_before except
  select oid, proacl::text, md5(prosrc) from pg_proc where pronamespace = 'public'::regnamespace));
select pg_temp.check('exactly two new functions', (select array_agg(oid::regprocedure::text order by proname) from pg_proc
  where pronamespace = 'public'::regnamespace and oid not in (select oid from functions_before))
  = array['run_ranking(text)', 'run_ranking_at(uuid,text,timestamp with time zone)']);
select pg_temp.check('only signed-in users may call the ranking, nobody the inner calculation', (
  select array_agg(role || ' ' || fn) from unnest(array['anon', 'authenticated', 'service_role', 'authenticator', 'garmin_privilege_parent']) role
    cross join unnest(array['public.run_ranking(text)', 'public.run_ranking_at(uuid,text,timestamptz)']) fn
  where has_function_privilege(role, fn, 'EXECUTE')) = array['authenticated public.run_ranking(text)']);
select pg_temp.check('no right for PUBLIC', not exists (select 1 from pg_proc p cross join aclexplode(p.proacl) a
  where p.proname like 'run\_ranking%' and a.grantee = 0));
select pg_temp.check('fixed search path', (select bool_and(prosecdef and 'search_path=""' = any(proconfig)) from pg_proc where proname like 'run\_ranking%'));
select pg_temp.check('nobody is visible without asking', (select count(*) from public.profiles where ranking_visible) = 0
  and pg_temp.board('global', now()) = '');

-- 2. People. 9 never agrees.
insert into auth.users(id) select pg_temp.person(n) from generate_series(1, 40) n;
insert into public.profiles(id, username, ranking_visible)
  select pg_temp.person(n), 'P' || n, n <> 9 from generate_series(1, 40) n
  on conflict (id) do update set username = excluded.username, ranking_visible = excluded.ranking_visible;
insert into public.user_progress(user_id, total_exp, current_level) values (pg_temp.person(1), 1150, public.permanent_level_for_exp(1150)), (pg_temp.person(2), 99999, public.permanent_level_for_exp(99999))
  on conflict (user_id) do update set total_exp = excluded.total_exp, current_level = excluded.current_level;
create temp table untouched as select (select count(*) from public.experience_transactions) as tx, (select sum(total_exp) from public.user_progress) as xp;

-- 3. Calendar. 2026-12-28 is a Monday; the week runs over the turn of the year.
select pg_temp.run(1, '2026-12-27 23:59+01', 1, 6);    -- Sunday before
select pg_temp.run(1, '2026-12-28 00:00+01', 2, 12);   -- Monday 00:00 (still Sunday in UTC)
select pg_temp.run(1, '2026-12-31 23:59+01', 4, 24);   -- last minute of the month
select pg_temp.run(1, '2027-01-01 00:00+01', 8, 48);   -- first minute of the year (still December in UTC)
select pg_temp.run(1, '2027-01-03 23:59+01', 16, 96);  -- Sunday
select pg_temp.run(1, '2027-01-04 00:00+01', 32, 200); -- next Monday
select pg_temp.check('week, last second', pg_temp.km(1, 'week', '2027-01-03 23:59:59+01') = 30);
select pg_temp.check('week, new one starts at zero', pg_temp.km(1, 'week', '2027-01-04 00:00+01') = 32);
select pg_temp.check('week, before the turn of the year', pg_temp.km(1, 'week', '2026-12-31 23:59:59+01') = 6);
select pg_temp.check('month, last second', pg_temp.km(1, 'month', '2026-12-31 23:59:59+01') = 7);
select pg_temp.check('month, new one starts at zero', pg_temp.km(1, 'month', '2027-01-01 00:00+01') = 8);
select pg_temp.check('global: everything up to today, nothing planned for later', pg_temp.km(1, 'global', '2027-01-03 12:00+01') = 31 and pg_temp.km(1, 'global', '2028-01-01 12:00+01') = 63);
select pg_temp.check('borders of the periods', (select string_agg(concat_ws(' ', r->>'from', r->>'to'), ', ' order by p) from unnest(array['a week', 'b month', 'c global']) p
  cross join lateral public.run_ranking_at(pg_temp.person(1), substr(p, 3), '2027-02-10 12:00+01') r) = '2027-02-08 2027-02-14, 2027-02-01 2027-02-28, ');
select pg_temp.run(2, '2027-03-28 23:30+02', 5, 30);   -- day of the change to summer time
select pg_temp.run(2, '2027-03-29 00:10+02', 7, 42);
select pg_temp.check('week in the night of summer time', pg_temp.km(2, 'week', '2027-03-28 23:59+02') = 5 and pg_temp.km(2, 'week', '2027-03-29 00:30+02') = 7);

-- 4. What counts as a run.
select pg_temp.run(3, '2026-12-01 08:00+01', 5, 30, 'garmin');
select pg_temp.run(3, '2026-12-02 08:00+01', 6, 36, 'screenshot');
select pg_temp.run(3, '2026-12-03 08:00+01', 7, 42, 'manual');
select pg_temp.run(3, '2026-12-04 08:00+01', 8, 48, 'manual', 'legacy_unreviewed', 'Running');
select pg_temp.import(3, '2026-12-05 08:00+01', 9, 54);
select pg_temp.check('watch, screenshot, own entry, older entry, Garmin history', pg_temp.km(3) = 35);
select pg_temp.run(3, '2026-12-06 08:00+01', 50, 120, 'garmin', null, 'cycling'), pg_temp.run(3, '2026-12-06 09:00+01', 5, 60, 'manual', null, 'walking');
select pg_temp.import(3, '2026-12-06 08:00+01', 50, 120, null, 'history_only', 'cycling');
select pg_temp.run(3, '2026-12-07 08:00+01', 5, 30, 'screenshot', s) from unnest(array['rejected', 'demo', 'pending_review']) s;
select pg_temp.run(3, '2026-12-08 08:00+01', 5, 30, 'screenshot', null, 'running', '{"demo":true}');
select pg_temp.run(3, '2026-12-09 08:00+01', 40, 30, 'manual'), pg_temp.run(3, '2026-12-09 09:00+01', 300, 2000, 'manual'), pg_temp.run(3, '2026-12-09 10:00+01', 0, 30, 'manual');
select pg_temp.import(3, '2026-12-10 08:00+01', 5, 30, null, s) from unnest(array['duplicate_suppressed', 'duplicate_review', 'requires_review']) s;
select pg_temp.import(3, '2026-12-11 08:00+01', 5, 30, null, 'awaiting_data', 'running', 'partial');
select pg_temp.check('no other sport, nothing rejected, disputed, demo, implausible or incomplete', pg_temp.km(3) = 35);

-- 5. Every run once.
select pg_temp.import(4, '2026-12-01 08:00+01', 10, 60, pg_temp.run(4, '2026-12-01 08:00+01', 10, 60, 'garmin'), 'awarded');
select pg_temp.check('booked Garmin run and its import', pg_temp.km(4) = 10);
select pg_temp.import(5, '2026-12-01 08:00+01', 10.02, 60, pg_temp.run(5, '2026-12-01 11:00+01', 10, 60), 'duplicate_suppressed');
select pg_temp.check('screenshot linked to its import', pg_temp.km(5) = 10);
select pg_temp.run(6, '2026-12-01 12:00+01', 10, 60), pg_temp.import(6, '2026-12-01 08:00+01', 10.1, 61);
select pg_temp.check('screenshot and unlinked import of the same day', pg_temp.km(6) = 10.1);
select pg_temp.run(6, '2026-12-01 12:00+01', 10.05, 60, 'manual');
select pg_temp.check('and the own entry of it', pg_temp.km(6) = 10.1);
select pg_temp.run(7, '2026-12-01 08:00+01', 5, 30), pg_temp.import(7, '2026-12-01 08:00+01', 5, 30), pg_temp.import(7, '2026-12-01 18:00+01', 5, 30);
select pg_temp.check('two real runs of one day, one of them also as a screenshot', pg_temp.km(7) = 10);
select pg_temp.run(8, '2026-12-01 08:00+01', 5, 30), pg_temp.run(8, '2026-12-01 18:00+01', 5, 30), pg_temp.import(8, '2026-12-01 08:00+01', 5, 30);
select pg_temp.check('two screenshots, one watch run', pg_temp.km(8) = 10);
select pg_temp.run(10, '2026-12-01 08:00+01', 5, 30, 'manual'), pg_temp.run(10, '2026-12-01 09:00+01', 5, 31, 'manual'), pg_temp.run(10, '2026-12-01 18:00+01', 8, 48, 'manual');
select pg_temp.check('the same own entry twice, another one counts', pg_temp.km(10) = 13);
select pg_temp.run(11, '2026-12-02 00:03+01', 10, 60), pg_temp.import(11, '2026-12-01 23:55+01', 10, 60);
select pg_temp.check('same run around midnight', pg_temp.km(11) = 10);
select pg_temp.import(12, '2026-12-01 08:00+01', 10, 60, null, 'history_only', 'running', 'complete', array[pg_temp.run(12, '2026-12-01 12:00+01', 10, 70)]);
select pg_temp.check('possible duplicate noted by the import', pg_temp.km(12) = 10);
select pg_temp.run(13, '2026-12-01 08:00+01', 10, 60, 'garmin'), pg_temp.run(13, '2026-12-01 12:00+01', 10, 60), pg_temp.run(13, '2026-12-02 12:00+01', 10, 60);
select pg_temp.check('booked Garmin run and later screenshot; the same route next day counts', pg_temp.km(13) = 20);

-- 6. Order, ties, consent, level and EXP.
update public.profiles set ranking_visible = id in (pg_temp.person(20), pg_temp.person(21), pg_temp.person(22), pg_temp.person(23)) where true;
update public.profiles set username = 'anna@example.test' where id = pg_temp.person(21);
update public.profiles set username = 'Zoe' where id = pg_temp.person(20);
update public.profiles set username = 'Ben' where id = pg_temp.person(22);
insert into public.user_progress(user_id, total_exp, current_level) values (pg_temp.person(21), 1150, public.permanent_level_for_exp(1150))
  on conflict (user_id) do update set total_exp = excluded.total_exp, current_level = excluded.current_level;
select pg_temp.run(20, '2026-12-30 08:00+01', 12.345, 70), pg_temp.run(21, '2026-12-30 08:00+01', 12.35, 70), pg_temp.run(22, '2026-12-30 08:00+01', 5, 30);
select pg_temp.run(9, '2026-12-30 08:00+01', 99, 600);
select pg_temp.check('equal distances share a rank, in a fixed order', pg_temp.board('week', '2026-12-31 12:00+01') = '1 anna 12.35, 1 Zoe 12.35, 3 Ben 5.00');
select pg_temp.check('the same order for everyone', pg_temp.board('week', '2026-12-31 12:00+01', 22) = pg_temp.board('week', '2026-12-31 12:00+01', 9));
select pg_temp.check('level from the stored progress, EXP only in the global ranking', (select (r->'entries'->0) = jsonb_build_object('rank', 1, 'name', 'anna',
    'level', public.permanent_level_for_exp(1150), 'distanceKm', 12.35, 'me', true, 'totalExp', 1150) from public.run_ranking_at(pg_temp.person(21), 'global', '2026-12-31 12:00+01') r)
  and not exists (select 1 from unnest(array['week', 'month']) p where public.run_ranking_at(pg_temp.person(21), p, '2026-12-31 12:00+01')::text ~ 'totalExp'));
select pg_temp.check('only the agreed fields leave the database', (select array_agg(distinct k order by k) from unnest(array['global', 'week', 'month']) p
  cross join jsonb_array_elements(public.run_ranking_at(pg_temp.person(20), p, '2026-12-31 12:00+01')->'entries') e cross join jsonb_object_keys(e) k)
  = array['distanceKm', 'level', 'me', 'name', 'rank', 'totalExp']);
select pg_temp.check('empty period', public.run_ranking_at(pg_temp.person(20), 'week', '2027-06-01 12:00+02')->'entries' = '[]'::jsonb);

-- 7. Through the API roles.
create function pg_temp.refused(command text) returns text language plpgsql as $$
begin execute command; return 'allowed'; exception when others then return sqlstate; end $$;
select set_config('request.jwt.claim.sub', pg_temp.person(20)::text, true);
set local role authenticated;
select pg_temp.check('signed in: ranking with own row', (select count(*) = 1 from jsonb_array_elements(public.run_ranking('global')->'entries') e where (e->>'me')::boolean and e->>'name' = 'Zoe'));
select pg_temp.check('unknown period', pg_temp.refused($$select public.run_ranking('day')$$) = '22023');
select pg_temp.check('inner calculation refused', pg_temp.refused($$select public.run_ranking_at('c0000000-0000-4000-8000-000000000021', 'global', now())$$) = '42501');
select pg_temp.check('profiles and runs of others stay invisible', (select count(*) from public.profiles) = 1 and not exists (select 1 from public.activities where user_id <> pg_temp.person(20)));
with other as (update public.profiles set ranking_visible = true where id <> pg_temp.person(20) returning 1)
select pg_temp.check('the consent of others cannot be changed', (select count(*) from other) = 0);
update public.profiles set ranking_visible = false where id = pg_temp.person(20);
select pg_temp.check('withdrawn: gone at once', public.run_ranking('global')->>'participating' = 'false' and public.run_ranking('global')::text !~ 'Zoe');
reset role;
select pg_temp.check('gone for the others as well', pg_temp.board('global', '2026-12-31 12:00+01', 22) !~ 'Zoe');
select set_config('request.jwt.claim.sub', '', true);
set local role authenticated;
select pg_temp.check('without an account', pg_temp.refused($$select public.run_ranking('global')$$) = '42501');
reset role;
set local role anon;
select pg_temp.check('not signed in', pg_temp.refused($$select public.run_ranking('global')$$) = '42501');
reset role;
select pg_temp.check('no EXP booked or changed', (select tx from untouched) = (select count(*) from public.experience_transactions)
  and (select xp from untouched) + 1150 = (select sum(total_exp) from public.user_progress));
