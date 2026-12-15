-- After two parallel sessions (automatic sync + owner confirmation) booked the same Garmin activity.
do $$
declare v_user uuid := 'c9400000-0000-4000-8000-000000000001';
begin
  if (select count(*) from public.garmin_activity_award_ledger where user_id=v_user and provider_activity_id='ci94-race') <> 1
     or (select count(*) from public.activities where user_id=v_user and source_key='garmin:ci94-race') <> 1
     or (select count(*) from public.experience_transactions et join public.activities a on a.id=et.activity_id
         where a.user_id=v_user and a.source_key='garmin:ci94-race') <> 1
     or (select status from public.garmin_activity_award_ledger where user_id=v_user and provider_activity_id='ci94-race') <> 'awarded' then
    raise exception 'Parallel automatic and confirmed bookings must result in exactly one award';
  end if;
end $$;
drop function public.ci94_book(uuid,text,text);
drop function public.ci94_row(text,text,timestamptz,integer,numeric,text,integer);
drop function public.ci94_sync(uuid,jsonb);
