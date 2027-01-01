-- Disposable baseline reproduction of manual followed by confirmed screenshot.
do $$
declare
  u uuid := 'a5000000-0000-4000-8000-000000000001';
  a jsonb := '{"activity_type":"running","activity_date":"2025-02-01T10:00:00Z","duration_minutes":30,"distance_km":5,"source":"manual"}';
  r jsonb;
begin
  insert into auth.users(id) values (u);
  insert into public.profiles(id,username,timezone) values (u,'QA baseline','Europe/Zurich') on conflict(id) do nothing;
  perform public.reserve_screenshot_activity_award(u,'a5000000-0000-4000-8000-000000000002',a);
  r := public.reserve_screenshot_activity_award(u,'a5000000-0000-4000-8000-000000000003',
    a || '{"source":"screenshot","screenshot_confirmed":true}');
  if r->>'status' <> 'ineligible' or coalesce((r->>'xp')::integer,0) <> 0 then
    raise exception 'Expected original manual validation defect, got %',r;
  end if;
  raise notice 'Baseline manual activity remains unawarded after valid proof';
end $$;
