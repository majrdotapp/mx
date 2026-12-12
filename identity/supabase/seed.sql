-- The demo sign-in identity for a local copy of MX.
--
-- `supabase start` runs this file once, on a new local database. It makes the
-- user for the test phone number +1 201 555 0123 (code 123456, in config.toml)
-- with a fixed id. The MX demo data (server/api/db/seed/demo.ts, DEMO_USER_ID)
-- uses the same id, so this sign-in opens the demo artist account.
--
-- Do not use this file on a hosted project.

insert into auth.users (
  instance_id, id, aud, role, phone, phone_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token
) values (
  '00000000-0000-0000-0000-000000000000',
  '10000000-0000-4000-8000-000000000001',
  'authenticated', 'authenticated', '12015550123', now(),
  '{"provider": "phone", "providers": ["phone"]}', '{}', now(), now(),
  '', '', '', '', '', '', '', ''
) on conflict do nothing;

insert into auth.identities (
  provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at
) values (
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  '{"sub": "10000000-0000-4000-8000-000000000001", "phone": "12015550123", "phone_verified": true}',
  'phone', now(), now(), now()
) on conflict do nothing;
