-- email_suppressions: identity's deliverability ledger for the auth mail that
-- IT sends through Resend. Only a Resend webhook handler (service role) writes
-- it, from bounce, complaint, and suppression events for identity's own
-- senders. That handler is not part of this repository, and MX sends sign-in
-- codes by SMS, so MX leaves this table empty. Identity is NOT a generalized
-- email service.
--
-- Resend's account-level suppression list is the ENFORCEMENT layer: it blocks
-- delivery to a dead address (later sends fire email.suppressed instead of
-- delivering). This table is the durable, queryable record of it — "why does
-- this user never get their sign-in code?" is answered here. No read surfaces
-- and deliberately NO send-gating: auth mail keeps ATTEMPTING sends (Resend
-- blocks delivery; a stale local block would lock a recovered address out of
-- login).
create table public.email_suppressions (
  email             text not null,                -- recipient the event is about
  reason            text not null check (reason in ('bounce_hard', 'complaint', 'suppressed')),
  sender            text not null,                -- identity from-address that sent the mail (the
                                                  -- writer's allowlist guarantees it is never empty)
  resend_event_type text,                         -- e.g. email.bounced
  resend_event_id   text,                         -- Resend email id (stable per message)
  event_at          timestamptz,                  -- the EVENT's own timestamp (payload created_at)
  first_seen        timestamptz not null default now(),
  last_seen         timestamptz not null default now(),
  -- sender is part of the key: the same address can bounce mail from two
  -- senders, and those are separate facts. A two-column key would let the later
  -- sender's replay overwrite which sender's mail actually failed. Webhook replays of the SAME sender still
  -- upsert rather than duplicate.
  primary key (email, reason, sender)
);

-- RLS on with ZERO policies: deny-all for anon/authenticated (same posture as
-- product_access). The service-role writer bypasses RLS. Do not add grants
-- without deciding a read surface first.
alter table public.email_suppressions enable row level security;
