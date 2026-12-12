-- product_access: which products each identity user has touched.
-- COLLECT-ONLY: a product backend writes it with a secret key at provisioning
-- time. It has no read surfaces, no client policies, and no Data API grants.
-- The MX API does not write it.
create table public.product_access (
  user_id    uuid not null references auth.users (id) on delete cascade,
  product    text not null check (product in ('majr')),
  granted_at timestamptz not null default now(),
  source     text not null default 'provision',   -- 'provision' | 'admin' | future campaign tags
  metadata   jsonb not null default '{}',
  primary key (user_id, product)
);

-- RLS on with ZERO policies: deny-all for anon/authenticated. Service-role
-- (sb_secret) writes bypass RLS. Do not add grants here until a read surface
-- is designed.
alter table public.product_access enable row level security;
