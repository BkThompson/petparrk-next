-- 2026-12-13  Users can't change their own status or flags (safe any time)
--
-- "Users can update their own profile" lets a signed-in user write ANY column
-- of their own profiles row. That includes status (Admin → Users sets it to
-- suspended or banned) and is_flagged / flag_reason. So a banned user could
-- un-ban themselves with one request, and the price route's ban check would
-- mean nothing.
--
-- This trigger keeps those three columns as they were whenever an ordinary
-- signed-in user writes the row. Nothing else changes: users still save their
-- name, bio, photo, banner, privacy toggles, ZIP, welcome flag and the cached
-- profile stats exactly as before, and a save that happens to include these
-- columns still succeeds (they're just left alone).
--
-- Not affected: admins in Admin (is_admin_with), the server's service role,
-- and the Supabase SQL editor.

create or replace function public.protect_profile_admin_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Only end users coming through the API are restricted.
  if coalesce(auth.role(), '') not in ('authenticated', 'anon') then
    return new;
  end if;
  if is_admin_with('any') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.status      := 'active';
    new.is_flagged  := false;
    new.flag_reason := null;
  else
    new.status      := old.status;
    new.is_flagged  := old.is_flagged;
    new.flag_reason := old.flag_reason;
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_admin_fields on public.profiles;
create trigger protect_profile_admin_fields
  before insert or update on public.profiles
  for each row execute function public.protect_profile_admin_fields();
