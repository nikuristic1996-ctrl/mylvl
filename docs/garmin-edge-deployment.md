# Garmin Edge Function deployment

## Current safety state

Supabase currently reports `garmin-personal` version 4 as ACTIVE with JWT verification enabled. Its metadata reports the entry point as `source/source/index.ts`, while the associated file list uses `source/index.ts` and `_shared/*.ts`. That is evidence of an entry-point/layout mismatch in the uploaded package metadata, but it does not prove that imports fail at runtime. The available invocation logs contain no post-v4 startup evidence, so whether version 4 loads successfully remains unverified.

No Garmin request was made during this review. Do not start a Garmin sync until a later approved deployment has passed the startup, CORS, authentication, owner-restriction, and status checks.

## Supported deployment route

The manual GitHub Actions workflow `.github/workflows/garmin-edge-deploy.yml` uses the official Supabase CLI. It deploys just `garmin-personal` with `--use-api`, which asks Supabase to bundle the function and its relative `../_shared/` imports server-side; Docker is not needed. It does not use `--no-verify-jwt`, `--prune`, migrations, or Garmin API calls. The repository config keeps `verify_jwt = true`.

The PR-triggered job only runs Deno type checking and safety assertions. It cannot deploy. The production job is available only through GitHub Actions' **Run workflow** on `main`. It requires both a checked explicit production-approval input and the full 40-character expected `main` commit SHA. The job condition requires that SHA to equal GitHub's dispatch commit SHA; checkout is pinned to that exact SHA and an explicit shell check verifies it before installing the Supabase CLI or running a deploy command. A stale, mistyped, or different SHA skips the deployment job.

It uses the `production` GitHub Environment and the existing `SUPABASE_ACCESS_TOKEN` Actions secret if configured. The workflow checks only whether the secret is present; it never prints its value. The GitHub connector cannot inspect secret presence or contents. If the existing secret is absent, the job stops before deployment. No new secret is created or requested here.

## Later production acceptance checklist

After a separate explicit deployment approval, run the workflow once with the exact approved `main` commit SHA, then verify:

1. Supabase reports a new active version and the entry point resolves to the packaged function.
2. The function starts and imports all shared modules.
3. OPTIONS from the production origin receives the expected CORS response.
4. An unauthenticated POST is rejected; JWT verification is still enabled.
5. The authenticated configured owner can read status; a different user is denied.
6. No Garmin sync is run during these checks; no activity, EXP, or PEKI data is changed.

A successful deploy alone does not prove Garmin API connectivity. Automated Garmin sync and Garmin EXP awards remain disabled.
