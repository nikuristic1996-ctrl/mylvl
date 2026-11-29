-- Verify broad project defaults are reproduced before the correction is applied.
do $$
begin
  if not has_table_privilege('authenticated','public.peki_coach_state','TRUNCATE')
     or not has_table_privilege('authenticated','public.peki_coach_state','REFERENCES')
     or not has_table_privilege('authenticated','public.peki_coach_state','TRIGGER')
     or not has_table_privilege('authenticated','public.peki_coach_state','DELETE')
     or not has_table_privilege('authenticated','public.peki_coach_state','MAINTAIN') then
    raise exception 'fixture does not reproduce the complete broad authenticated defaults on peki_coach_state';
  end if;
  if has_table_privilege('anon','public.peki_coach_state','TRUNCATE')
     or has_table_privilege('anon','public.peki_coach_state','DELETE')
     or has_table_privilege('anon','public.peki_coach_state','MAINTAIN') then
    raise exception 'original migration failed to revoke anon defaults';
  end if;
  if not has_table_privilege('authenticated','public.peki_activity_links','SELECT')
     or has_table_privilege('authenticated','public.peki_activity_links','TRUNCATE') then
    raise exception 'activity links baseline differs from expected explicit grants';
  end if;
end $$;
