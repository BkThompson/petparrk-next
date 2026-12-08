-- Undo 2026-12-07-vet-cleanup.sql
-- Removes the functions. The log table is kept (it is a record of what was
-- deleted); drop it too by uncommenting the last line.
drop function if exists public.admin_vet_cleanup(text, text, text, text, boolean, text, boolean);
drop function if exists public.admin_vet_cleanup(text, text, text, text, boolean, text);
drop function if exists public.admin_find_vet_duplicates(text, text, text, text);
drop function if exists public.admin_vet_refs(text, text);
drop function if exists public._vet_ref_columns(text);
drop function if exists public._vet_table(text);
-- drop table if exists public.admin_vet_cleanup_log;
