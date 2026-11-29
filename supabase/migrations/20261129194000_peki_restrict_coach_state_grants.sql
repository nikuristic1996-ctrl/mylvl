-- Narrow the direct table ACLs after the original PEKI migration.
-- RLS remains the row-level boundary; these grants only permit required operations.
revoke all privileges on table public.peki_coach_state from public, anon, authenticated;
grant select, insert, update on table public.peki_coach_state to authenticated;

revoke all privileges on table public.peki_activity_links from public, anon, authenticated;
grant select on table public.peki_activity_links to authenticated;
