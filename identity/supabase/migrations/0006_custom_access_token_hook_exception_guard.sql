-- Enforce the hook's "must NEVER raise" contract with an exception guard.
-- 0002/0004 assert the contract in comments — an exception here is
-- an all-products auth outage, the worst failure mode this repo has — but the
-- body never coded it: a malformed user_id would throw on the ::uuid cast, and
-- any future edit that raises turns into a token-mint outage for every user. The
-- quickstart contract defines missing claims as "unverified", so degrading to
-- claims-absent is strictly safer than refusing to mint: products fail closed
-- (no email_verified/phone_verified → no gated capability), the user stays
-- signed in.
--
-- Changes vs the 0004 body, all serving the same never-break-minting contract:
--   * begin/exception/end guard: any error returns the event unchanged
--     (claims absent → every consumer treats the user as unverified), after a
--     `raise warning` so the degradation is visible in Postgres logs rather
--     than silent. RAISE WARNING cannot itself abort the transaction.
--   * `claims` is initialized inside BEGIN, not in DECLARE — a DECLARE
--     initializer runs BEFORE the exception scope opens, so a throw there
--     would escape the guard.
--   * `coalesce(event -> 'claims', '{}')`: jsonb_set is strict, so a missing
--     claims key made the old body return NULL (NULL propagates through both
--     jsonb_set calls) — handing GoTrue a null hook result. GoTrue always
--     sends claims today; this closes the theoretical path.
--
-- CREATE OR REPLACE resets proconfig from THIS definition, which would
-- silently drop 0005's `search_path = ''` hardening — so it is re-declared
-- inline here (the body references only schema-qualified auth.users and
-- pg_catalog builtins, exactly as 0005 verified).
--
-- Hook rules otherwise unchanged from 0002/0004: runs on EVERY mint (sign-in
-- AND refresh, so claims are always fresh — no stored column to drift);
-- email_verified/phone_verified are minted from the service-controlled
-- *_confirmed_at columns, contingent on live autoconfirm staying OFF (the
-- closed service checked this in workflows that are not in this repository).

create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  claims jsonb;
  email_confirmed timestamptz;
  phone_confirmed timestamptz;
begin
  claims := coalesce(event -> 'claims', '{}'::jsonb);

  select email_confirmed_at, phone_confirmed_at
    into email_confirmed, phone_confirmed
    from auth.users
    where id = (event ->> 'user_id')::uuid;

  -- to_jsonb(boolean) yields JSON true/false literals (not strings).
  claims := jsonb_set(claims, '{email_verified}', to_jsonb(email_confirmed is not null));
  claims := jsonb_set(claims, '{phone_verified}', to_jsonb(phone_confirmed is not null));
  return jsonb_set(event, '{claims}', claims);
exception when others then
  -- The never-raise contract, now enforced: log and mint the token without
  -- our claims (consumers fail closed to "unverified") instead of turning a
  -- hook bug into a sign-in outage for every user.
  raise warning 'custom_access_token_hook: suppressed % — minting without verified claims (user_id=%)',
    sqlerrm, event ->> 'user_id';
  return event;
end;
$$;

-- create-or-replace preserves the ACLs granted in 0002; re-assert them so this
-- migration also stands alone on a fresh database.
grant  usage   on schema   public                                 to supabase_auth_admin;
grant  execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook(jsonb) from authenticated, anon, public;
