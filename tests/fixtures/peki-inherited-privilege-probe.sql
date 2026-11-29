-- Prove effective allowlist checks see privileges inherited through role membership.
create role peki_acl_inherited_probe nologin;
grant maintain on table public.peki_coach_state to peki_acl_inherited_probe;
grant peki_acl_inherited_probe to authenticated;
do $$
begin
  if not has_table_privilege('authenticated','public.peki_coach_state','MAINTAIN') then
    raise exception 'has_table_privilege failed to see an inherited grant';
  end if;
end $$;
revoke peki_acl_inherited_probe from authenticated;
revoke maintain on table public.peki_coach_state from peki_acl_inherited_probe;
drop role peki_acl_inherited_probe;
