-- Phase 9.4c.8: CI only (disposable databases without open reservations). Moves the EXP maintenance state to 'frozen'
-- through the regular transitions, so supabase/proposals/garmin_exp_awards_9_4c2.sql accepts to run.
select public.set_exp_award_maintenance('draining', 'ci: disposable database before the time-zone migration');
select public.set_exp_award_maintenance('frozen', 'ci: disposable database before the time-zone migration');
