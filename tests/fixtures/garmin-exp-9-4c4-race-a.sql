-- Phase 9.4c.4 race: session A books one Garmin run on the re-dated Zurich day (see garmin-exp-9-4c4-assertions.sql).
select set_config('request.jwt.claim.role','service_role',false);
select public.ci944_finalize('c9440000-0000-4000-8000-000000000002',
  public.reserve_garmin_activity_award('c9440000-0000-4000-8000-000000000002', 'ci944-race-a', 'confirmed'));
