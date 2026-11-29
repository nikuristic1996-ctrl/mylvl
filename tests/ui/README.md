# Authenticated UI smoke test

This workflow runs a browser against a **disposable Supabase local stack** on a GitHub-hosted runner. It creates one unique local email-auth user by submitting the actual MYLVL magic-link form; the sign-in email is read from the local Inbucket mailbox. The browser uses the local publishable/anon key and the normal authenticated session. No production URL, account, database, credential, or service-role key is used.

The current smoke flow checks:
- email magic-link sign-in and account/profile loading;
- dashboard, progression empty state, and screenshot-import entry;
- PEKI onboarding, preview, saved plan, weekly navigation, replacement, history, and persistence after a full page reload;
- a signed-in mobile viewport and horizontal overflow;
- uncaught browser runtime errors.

Only progression tables/functions unavailable in the focused PEKI fixture are stubbed at the browser network boundary with empty responses. Profile, authentication, PEKI state, RLS, and PEKI writes use the disposable database. The test does not award EXP or create an activity. The complete production migration/privilege integration remains covered by existing CI jobs.

Camera hardware, OCR engines, external OAuth providers, real production data, and physical-device PWA behavior are not exercised. Those remain separate manual acceptance checks. Keep CI logs and artifacts free of secrets; never add production credentials to this workflow.

The test runs only on pull requests and shuts down the local stack when the job exits.
