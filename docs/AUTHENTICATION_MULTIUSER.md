# MYLVL authentication and multi-user access

## App behavior

The app requires a Supabase Auth session before rendering the private app shell. A visitor without a session is sent to `/auth`; a requested internal route is retained in router state and restored after sign-in. External return URLs are rejected. The startup session check finishes before any profile or activity UI is rendered, so the old anonymous `Alex` fixture cannot appear during session restoration.

Authentication is handled by the existing Supabase client. Email/password registration and login, password recovery, the existing email magic link, and Google OAuth all use Supabase Auth. Google is started with the configured `google` provider and the current site origin as `redirectTo`, matching the existing implementation. The app does not create an OAuth client, hold provider credentials, link identities itself, or change account IDs. Supabase remains responsible for verified-email identity linking and creating one `auth.users` identity; the existing database trigger creates that identity's profile and zeroed progress row.

For password recovery, reset email links reuse the existing site-origin redirect allowlist. After Supabase returns to that origin, the `PASSWORD_RECOVERY` event opens the update form. The UI can only show that form when Supabase has returned a valid session or the user is already authenticated. `updateUser` remains server-authorized. Reset requests use the same completion message for known and unknown email addresses. Client errors are mapped to generic messages rather than displaying raw provider responses.

On logout, Supabase clears its persisted session. The app changes session scope before rendering the signed-out screen and removes the old browser-only `mylvl-v1` cache. Per-user requests remain pinned to the Supabase bearer token and existing session-scope checks; RLS remains the server-side isolation boundary. Pending safety-stop records remain keyed to their owning user so a pending report is not silently discarded.

## Database and security boundary

This feature adds no database migration and does not change RLS, RPCs, Edge Functions, Storage policies, the Scientific mode, account grants, or training code. New accounts rely on the existing `public.create_profile_for_user()` trigger in `supabase/schema.sql`; the trigger inserts `profiles` and the initial `user_progress` row. Existing accounts keep their Supabase user ID and rows.

The client is configured only with the existing public Supabase URL and publishable key. No service-role key or OAuth secret is needed in the browser. Private data requests continue to include the authenticated user ID and authorization token; Postgres RLS checks ownership independently. Authentication UI does not add an alternate test identity or production bypass.

## Safe test workflow

The E2E harness (`npm run test:e2e`) builds with a local dummy Supabase URL and a non-secret test key, starts a local HTTP Supabase double, and blocks all browser traffic to external hosts. Synthetic users, passwords, and tokens exist only in that test process. The tests cover anonymous route/API denial, registration without a session until email verification, one profile per new user, password login, reset request, recovery-session password update, Google OAuth request construction, logout, session restoration, user isolation and existing app regressions. The OAuth and email verification tests exercise the app-to-Supabase protocol locally; they do not authenticate against Google or Supabase production.

For database/RLS integration, use the existing `npm run test:integration` suite only against a disposable local Supabase stack started by the repository's Supabase test workflow. Never point it at the production URL. CI runs that job on its isolated stack. No persistent test account or long-lived user token is required. Claude and Codex can use this repository workflow independently; neither is granted a production login by this change.

### Personal Coach Peki preview (read-only)

Repository and CI access are not Supabase, Vercel, or personal-app access. A project owner's authorization to analyze personal training data does not itself create a technical session. Personal runs are not copied into CI fixtures, prompts, environment variables, or logs. CI uses synthetic identities and isolated data only.

To reproduce a personal simulation, first deploy the reviewed preview-capable code through the separately authorized release process, with the global Scientific mode still off. The owner signs in to the app in a controlled, temporary browser session using the same existing identity/provider that owns the account. The server must report `previewOnly: true` for that identity. The agent may then use only the read-only new-plan preview/simulation; it must not call confirm, revision, upgrade, undo, package, or write APIs. Do not copy or export the browser's access token, refresh token, local storage, or password. The owner signs out and closes the temporary session after the review. Each agent/environment needs its own explicitly authorized browser handoff; GitHub or CI credentials do not substitute for it.

If a controlled authenticated browser session or the preview-only server marker is unavailable, personal simulation results are not independently reproducible. Do not create a service-role shortcut, impersonation endpoint, persistent test account, or CI secret to work around that limit.

## External provider configuration

The repository already starts Google OAuth through Supabase's `google` provider and currently redirects back to `window.location.origin`. This PR keeps that behavior and does not rotate, print, or replace the existing Google client ID or secret. The expected Supabase OAuth provider callback follows the Supabase project URL shown in the existing project documentation (`https://frkkkzzippiaklonpkuw.supabase.co/auth/v1/callback`); the app redirect allowlist must include the deployed MYLVL origin and the exact development/preview origins that are actually used.

This workspace has no authenticated Supabase or Google Cloud administration access, so the live provider's enabled state, exact redirect allowlist, email-confirmation setting, and real Google round trip could not be read or tested. No configuration defect was observed in the code, and no provider setting was changed. Before relying on password signup in a deployed environment, confirm that Supabase email confirmation is enabled; the client handles the confirmation-required response and does not treat a sessionless signup as signed in. A real Google OAuth smoke test still requires the existing configured provider and a browser account in a controlled environment.

## Merge and release boundary

The PR is a code-only draft. It does not deploy, migrate, modify user records, enable the Scientific Engine, change Garmin or PEKI settings, or grant preview access. Before production publication, verify the existing Supabase auth provider and redirect allowlist, confirm email verification policy, and perform one controlled sign-in/registration check with an explicitly authorized test identity. This review does not grant Claude or Codex access to personal account data; those tools must use the owner's existing, separately authorized access workflow.
