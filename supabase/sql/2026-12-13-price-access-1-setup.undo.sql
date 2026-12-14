-- Undo part 1. Run 2026-12-13-price-access-2-lock.undo.sql FIRST if part 2
-- was applied, or admins and users both lose read access to prices.
drop policy if exists "Admins can view vet prices" on public.vet_prices;
alter table public.profiles drop column if exists signup_source;
drop table if exists public.price_access_log;  -- also drops its policy
