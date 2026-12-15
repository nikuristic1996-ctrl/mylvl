-- Phase 9.4c.8: CI only. Releases EXP bookings after the time-zone migration on a disposable database.
select public.set_exp_award_maintenance('open', 'ci: disposable database after the time-zone migration');
