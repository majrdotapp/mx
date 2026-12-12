-- custom_access_token_hook: stamp an explicit top-level `email_verified` claim
-- into every access token GoTrue mints, read from auth.users.email_confirmed_at.
--
-- WHY: a product can gate email-linked capabilities on the token. Without this
-- claim, each product must infer "verified" from the PRESENCE of an `email`
-- claim. This puts that definition in identity: one explicit,
-- service-controlled claim that every product reads instead of guessing.
--
-- SCOPE — what this does and does NOT do. email_confirmed_at is a true inbox
-- proof ONLY while this project runs enable_confirmations=true. With
-- confirmations DISABLED, GoTrue autoconfirms — it stamps email_confirmed_at with
-- no inbox proof (and applies updateUser email changes instantly, see
-- config.toml), so the hook would emit email_verified=true for unproven
-- addresses. This claim therefore does NOT remove the dependency on
-- enable_confirmations=true — no DB signal survives that setting flip, because
-- when confirmations are off the proof is never collected. It makes the signal
-- explicit and centralized; enable_confirmations=true stays a LOAD-BEARING
-- invariant (version-controlled in config.toml with a MUST-stay-true note, and
-- should be monitored/guarded). The claim is the consumable seam for that
-- guarantee, not a substitute for enforcing the setting.
--
-- Note: user_metadata.email_verified is NOT usable instead — users can set their
-- own user_metadata via updateUser, so it is attacker-controlled. email_confirmed_at
-- is service-controlled (only GoTrue sets it), which is why the hook reads it.
--
-- The hook runs on EVERY token mint (sign-in AND refresh), so the claim is always
-- fresh — no stored column to drift. It must never raise: a hook error makes
-- GoTrue fail to issue tokens for EVERY product (all-products auth outage). A
-- missing/unknown user_id simply yields email_verified=false (confirmed IS NULL),
-- never an exception.

create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
as $$
declare
  claims jsonb := event -> 'claims';
  confirmed timestamptz;
begin
  select email_confirmed_at into confirmed
    from auth.users
    where id = (event ->> 'user_id')::uuid;

  -- to_jsonb(boolean) yields a JSON true/false literal (not a string).
  claims := jsonb_set(claims, '{email_verified}', to_jsonb(confirmed is not null));
  return jsonb_set(event, '{claims}', claims);
end;
$$;

-- GoTrue invokes the hook as supabase_auth_admin; no other role may execute it,
-- and the function reads auth.users which only that role can see. Mirrors the
-- grant pattern in Supabase's custom-access-token-hook docs.
grant  usage   on schema   public                                to supabase_auth_admin;
grant  execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook(jsonb) from authenticated, anon, public;
