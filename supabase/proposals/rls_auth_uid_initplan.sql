-- PROPOSAL ONLY (Phase 7.2d) – NOT A MIGRATION, NOT APPLIED. Lives outside supabase/migrations on purpose.
-- Apply only after explicit user approval; then copy it to supabase/migrations/<timestamp>_rls_auth_uid_initplan.sql,
-- record the production version in supabase/production-migrations.json and add it to CI.
--
-- Why: Supabase performance advisor `auth_rls_initplan` (lint 0003, WARN) for 7 policies that call auth.uid()
-- directly. Postgres then evaluates auth.uid() once per row instead of once per statement. Wrapping it in
-- `(select auth.uid())` turns it into an initPlan (official guidance:
-- https://supabase.com/docs/guides/database/postgres/row-level-security#call-functions-with-select).
-- All other policies of the project already use this form.
-- Effect: identical access rules (same roles, commands and comparison), only the evaluation plan changes.
-- Benefit today is small (tables hold few rows per user); it removes the last advisor warnings and keeps the
-- policies consistent. Risk: low – ALTER POLICY keeps name, command, roles and permissiveness; no data,
-- grant or function changes. Rollback: the same statements with bare auth.uid().
alter policy peki_coach_state_select_own on public.peki_coach_state using ((select auth.uid()) = user_id);
alter policy peki_coach_state_insert_own on public.peki_coach_state with check ((select auth.uid()) = user_id);
alter policy peki_coach_state_update_own on public.peki_coach_state
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy peki_activity_links_select_own on public.peki_activity_links using ((select auth.uid()) = user_id);
alter policy peki_adaptation_events_select_own on public.peki_adaptation_events using ((select auth.uid()) = user_id);
alter policy garmin_activity_imports_select_own on public.garmin_activity_imports using ((select auth.uid()) = user_id);
alter policy garmin_sync_state_select_own on public.garmin_sync_state using ((select auth.uid()) = user_id);
