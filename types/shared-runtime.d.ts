// Runtime contract of shared/domain (Phase 7.2b): the only host API the shared domain code may use besides
// ECMAScript itself. Available identically in browsers, Deno (Supabase Edge Functions) and Node >= 19.
// tsconfig.shared.json type-checks shared/ against this file instead of the DOM library, so a DOM, Deno or
// Node API in shared code fails the build.
declare const crypto: { randomUUID(): `${string}-${string}-${string}-${string}-${string}` };
