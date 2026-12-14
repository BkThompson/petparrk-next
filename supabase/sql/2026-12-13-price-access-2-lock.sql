-- 2026-12-13  Price access, part 2 of 2: lock (run AFTER the new code is live)
--
-- Signed-in accounts can no longer read vet_prices directly. Before this,
-- "Authenticated can view vet_prices" (using true) let any free account pull
-- all ~16,000 prices, internal_notes and sheet values included, with one
-- request to the Supabase API. The website no longer needs it: every public
-- page reads prices through /api/prices, which returns only what the screen
-- shows and enforces daily limits.
--
-- Run this only after the code from the scrape-guard patch is deployed. If
-- the old code is still live, signed-in users will see no prices.
--
-- Admins keep full access through "Admins can view vet prices" (part 1).
-- The server routes use the service role and are unaffected.

drop policy if exists "Authenticated can view vet_prices" on public.vet_prices;
