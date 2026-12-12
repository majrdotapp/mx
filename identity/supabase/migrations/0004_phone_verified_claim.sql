-- Add an explicit top-level `phone_verified` claim beside `email_verified`
-- (0002) in every access token, read from auth.users.phone_confirmed_at.
--
-- WHY: the majr cutover authenticates the music
-- product's users by phone OTP. majr's backend gates account resolution and
-- first-sight FAN provisioning on "the caller PROVED this phone" — an
-- explicit, service-controlled claim, not an inference from the presence of a
-- `phone` claim.
--
-- SCOPE. phone_confirmed_at is service-controlled: GoTrue sets it when an OTP
-- verifies the number, or when an admin call passes phone_confirm=true. The
-- closed service's user import (a script that is not in this repository) used
-- phone_confirm=true DELIBERATELY — those numbers were verified historically by
-- SuperTokens OTP login, and the import carried that proof over. The phone
-- edition of the email invariant applies: live sms_autoconfirm must stay OFF
-- (the default), or GoTrue would stamp phone_confirmed_at on unproven numbers
-- and this claim would overstate. The closed service checked this, and
-- mailer_autoconfirm, in deploy and monitor workflows that are not in this
-- repository.
--
-- user_metadata.phone_verified is NOT usable instead — user_metadata is
-- attacker-controlled via updateUser; phone_confirmed_at is set only by
-- GoTrue.
--
-- Hook rules unchanged from 0002: runs on EVERY mint (sign-in AND refresh, so
-- the claim is always fresh — no stored column to drift), and must NEVER
-- raise — an exception here is an all-products auth outage. A missing/unknown
-- user_id simply yields false claims, never an error.

create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
as $$
declare
  claims jsonb := event -> 'claims';
  email_confirmed timestamptz;
  phone_confirmed timestamptz;
begin
  select email_confirmed_at, phone_confirmed_at
    into email_confirmed, phone_confirmed
    from auth.users
    where id = (event ->> 'user_id')::uuid;

  -- to_jsonb(boolean) yields JSON true/false literals (not strings).
  claims := jsonb_set(claims, '{email_verified}', to_jsonb(email_confirmed is not null));
  claims := jsonb_set(claims, '{phone_verified}', to_jsonb(phone_confirmed is not null));
  return jsonb_set(event, '{claims}', claims);
end;
$$;

-- create-or-replace preserves the ACLs granted in 0002; re-assert them so this
-- migration also stands alone on a fresh database.
grant  usage   on schema   public                                 to supabase_auth_admin;
grant  execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook(jsonb) from authenticated, anon, public;
