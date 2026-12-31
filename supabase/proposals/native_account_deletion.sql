-- PROPOSAL, NOT APPLIED (docs/MOBILE_NATIVE.md, "Konto löschen"). Needed before the Edge Function delete-account is enabled.
--
-- Deleting the row in auth.users already removes every MYLVL row of the account through the existing foreign keys
-- (tests/native/account-deletion-assertions.sql proves it for every table with a user id). One table has no foreign key: the approval
-- log of the scientific mode keeps the user id. The log entry stays as proof of the approval, without the person.
begin;
update public.peki_scientific_access_log l set user_id = null
  where user_id is not null and not exists (select 1 from auth.users u where u.id = l.user_id);
alter table public.peki_scientific_access_log
  add constraint peki_scientific_access_log_user_id_fkey foreign key (user_id) references auth.users(id) on delete set null;
commit;

-- Rollback: alter table public.peki_scientific_access_log drop constraint peki_scientific_access_log_user_id_fkey;
