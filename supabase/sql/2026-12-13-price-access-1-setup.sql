-- 2026-12-13  Price access, part 1 of 2: setup (safe to run any time)
--
-- Adds what the new code needs. Changes nothing anyone can see, so it can run
-- before or after the code is deployed.
--
--   price_access_log   one row per clinic price list opened, per directory
--                      load, and per refusal. /api/prices reads it to enforce
--                      the hourly and daily limits and deletes rows after 90
--                      days (Privacy Policy §6). Rows go with the account when
--                      it's deleted. Only the server writes it; admins can
--                      read it, for the flags in Admin → Users.
--   profiles.signup_source
--                      where a new account came from, e.g. "vet-price-gate".

create table if not exists public.price_access_log (
  id         bigint generated always as identity primary key,
  user_id    uuid        not null references auth.users (id) on delete cascade,
  kind       text        not null check (kind in ('clinic', 'directory', 'blocked')),
  vet_id     bigint,
  created_at timestamptz not null default now()
);

create index if not exists price_access_log_user_time
  on public.price_access_log (user_id, kind, created_at desc);

alter table public.price_access_log enable row level security;
revoke all on public.price_access_log from anon;
revoke insert, update, delete on public.price_access_log from authenticated;
drop policy if exists "Admins can read price access log" on public.price_access_log;
create policy "Admins can read price access log"
  on public.price_access_log for select to authenticated
  using (is_admin_with('any'));

alter table public.profiles add column if not exists signup_source text;

-- Admins read and edit prices in Admin directly. Today they can only because
-- every signed-in user can; part 2 removes that, so admins get their own read
-- policy first. Harmless on its own: admins can already read everything.
drop policy if exists "Admins can view vet prices" on public.vet_prices;
create policy "Admins can view vet prices"
  on public.vet_prices for select to authenticated
  using (is_admin_with('any'));
