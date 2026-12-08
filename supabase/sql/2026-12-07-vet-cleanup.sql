-- 2026-12-07-vet-cleanup.sql
--
-- Admin "Delete" and "Merge into…" for clinics, plus a duplicate check used
-- when approving a pending clinic.
--
-- What it adds:
--   • admin_vet_cleanup_log        a record of every delete / merge (who, what, when)
--   • admin_vet_refs(kind, id)     counts everything that points at a clinic
--   • admin_vet_cleanup(...)       delete or merge one clinic, in ONE transaction
--   • admin_find_vet_duplicates()  clinics with the same name or phone
--
-- Safety:
--   • Only the service role (the Admin API route) can run these. Browsers
--     (anon / signed-in users) cannot.
--   • An ACTIVE clinic can never be deleted or merged away: deactivate first.
--   • Delete only works when nothing points at the clinic (no prices, saves,
--     notes, reports...). Otherwise you must Merge into the real clinic, which
--     moves everything across first.
--   • References are found automatically from the database's foreign keys, so
--     a table added later is handled too. call_notes.vet_id (not a foreign key)
--     is handled by name.
--   • Each call is all-or-nothing: if any step fails, nothing changes.
--
-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- Undo: 2026-12-07-vet-cleanup.undo.sql

-- ── Log table ───────────────────────────────────────────────────────────────
create table if not exists public.admin_vet_cleanup_log (
  id            bigserial primary key,
  created_at    timestamptz not null default now(),
  actor         text,
  action        text not null,          -- 'delete' | 'merge'
  source_kind   text not null,          -- 'vet' | 'pending'
  source_id     text not null,
  source_name   text,
  source_phone  text,
  source_status text,
  target_kind   text,
  target_id     text,
  target_name   text,
  moved         jsonb
);
-- RLS on with no policies: only the service role can read or write it.
alter table public.admin_vet_cleanup_log enable row level security;

-- ── Helpers ─────────────────────────────────────────────────────────────────
create or replace function public._vet_table(p_kind text)
returns regclass language sql immutable as $$
  select case p_kind when 'vet' then 'public.vets'::regclass
                     when 'pending' then 'public.pending_vets'::regclass end
$$;

-- Every place that points at a clinic of this kind:
--   tbl, col          the referencing table/column
--   sibling_col       on the same table, a column pointing at the OTHER kind
--                     (e.g. vet_prices.vet_id for vet_prices.pending_vet_id),
--                     used when merging a pending clinic into a live one
create or replace function public._vet_ref_columns(p_kind text)
returns table (tbl regclass, col text, sibling_col text)
language sql stable as $$
  with fk as (
    select c.conrelid as tbl, a.attname::text as col, c.confrelid as ref
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and array_length(c.conkey, 1) = 1
      and c.confrelid in ('public.vets'::regclass, 'public.pending_vets'::regclass)
  )
  select f.tbl, f.col,
         (select f2.col from fk f2
           where f2.tbl = f.tbl and f2.ref <> f.ref limit 1) as sibling_col
  from fk f
  where f.ref = public._vet_table(p_kind)
  union all
  -- call_notes.vet_id holds either kind of id as text and is not a foreign key
  select 'public.call_notes'::regclass, 'vet_id', 'vet_id'
  where to_regclass('public.call_notes') is not null
    and exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'call_notes'
                  and column_name = 'vet_id')
    and not exists (select 1 from fk where fk.tbl = 'public.call_notes'::regclass
                    and fk.col = 'vet_id')
$$;

-- ── admin_vet_refs: what points at this clinic ──────────────────────────────
create or replace function public.admin_vet_refs(p_kind text, p_id text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  r record; n bigint; out jsonb := '{}'::jsonb;
begin
  if public._vet_table(p_kind) is null then
    raise exception 'kind must be vet or pending';
  end if;
  for r in select * from public._vet_ref_columns(p_kind) loop
    execute format('select count(*) from %s where %I::text = $1', r.tbl, r.col)
      into n using p_id;
    if n > 0 then
      out := out || jsonb_build_object(r.tbl::text || '.' || r.col, n);
    end if;
  end loop;
  return out;
end $$;

-- ── admin_vet_cleanup: delete or merge one clinic ───────────────────────────
-- p_target_kind / p_target_id null  -> DELETE (only if nothing points at it)
-- p_target_kind / p_target_id given -> MERGE: move everything to the target.
--                                      p_keep_source false: then delete the source
--                                      p_keep_source true:  keep it, hidden
--                                      (clinic -> inactive, pending -> rejected)
-- p_dry_run true                    -> report what would happen, change nothing
drop function if exists public.admin_vet_cleanup(text, text, text, text, boolean, text);
create or replace function public.admin_vet_cleanup(
  p_kind text, p_id text,
  p_target_kind text default null, p_target_id text default null,
  p_dry_run boolean default true, p_actor text default null,
  p_keep_source boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  src record; tgt record; r record; refs jsonb; moved jsonb := '{}'::jsonb;
  n bigint; merging boolean := p_target_id is not null; row_ctid tid;
  set_col text; clear_col text; dropped bigint; same_svc bigint;
  tgt_id text := null; tgt_name text := null; blocked text := null;
begin
  if public._vet_table(p_kind) is null then
    raise exception 'kind must be vet or pending';
  end if;

  execute format('select id::text as id, name, phone, status from %s where id::text = $1',
                 public._vet_table(p_kind)) into src using p_id;
  if src.id is null then raise exception 'Clinic not found (% %)', p_kind, p_id; end if;
  if p_kind = 'vet' and src.status = 'active' then
    blocked := format('"%s" is active. Deactivate it before deleting or merging it.', src.name);
  end if;

  refs := public.admin_vet_refs(p_kind, p_id);

  if merging then
    if public._vet_table(p_target_kind) is null then
      raise exception 'target kind must be vet or pending';
    end if;
    if p_target_kind = p_kind and p_target_id = p_id then
      raise exception 'A clinic cannot be merged into itself.';
    end if;
    execute format('select id::text as id, name, phone, status from %s where id::text = $1',
                   public._vet_table(p_target_kind)) into tgt using p_target_id;
    if tgt.id is null then raise exception 'Target clinic not found'; end if;
    tgt_id := tgt.id; tgt_name := tgt.name;
    -- Every reference must have somewhere to go.
    for r in select * from public._vet_ref_columns(p_kind) loop
      if p_target_kind <> p_kind and r.sibling_col is null then
        execute format('select count(*) from %s where %I::text = $1', r.tbl, r.col)
          into n using p_id;
        if n > 0 and blocked is null then
          blocked := format('%s row(s) in %s point at this clinic and cannot be moved to a %s clinic.',
            n, r.tbl, p_target_kind);
        end if;
      end if;
    end loop;
  elsif refs <> '{}'::jsonb and blocked is null then
    blocked := format('Cannot delete "%s": other records still point at it. Use Merge into… instead.', src.name);
  end if;

  -- A preview reports why it can't go ahead; a real run refuses.
  if p_dry_run then
    return jsonb_build_object('dry_run', true,
      'action', case when merging then 'merge' else 'delete' end,
      'source', to_jsonb(src), 'target', case when merging then to_jsonb(tgt) end,
      'references', refs, 'blocked', blocked);
  end if;
  if blocked is not null then
    raise exception '%', blocked;
  end if;

  -- MERGE: move every reference to the target. Row by row, so a duplicate
  -- (e.g. a user who saved both clinics) is dropped instead of failing.
  if merging then
    for r in select * from public._vet_ref_columns(p_kind) loop
      if p_target_kind = p_kind or r.tbl = 'public.call_notes'::regclass then
        set_col := r.col; clear_col := null;
      else
        set_col := r.sibling_col; clear_col := r.col;
      end if;
      n := 0; dropped := 0; same_svc := 0;
      -- Prices: the real clinic's own price wins. Drop the copy's price for any
      -- service the target already has, so nothing shows twice.
      if r.tbl = 'public.vet_prices'::regclass then
        execute format('delete from vet_prices s where s.%I::text = $1 and exists '
                       '(select 1 from vet_prices t where t.%I::text = $2 and t.service_id = s.service_id)',
                       r.col, set_col)
          using p_id, p_target_id;
        get diagnostics same_svc = row_count;
      end if;
      for row_ctid in execute format('select ctid from %s where %I::text = $1', r.tbl, r.col)
        using p_id loop
        begin
          if clear_col is null then
            execute format('update %s set %I = %L where ctid = $1', r.tbl, set_col, p_target_id)
              using row_ctid;
          else
            execute format('update %s set %I = %L, %I = null where ctid = $1',
                           r.tbl, set_col, p_target_id, clear_col)
              using row_ctid;
          end if;
          n := n + 1;
        exception when unique_violation then
          execute format('delete from %s where ctid = $1', r.tbl) using row_ctid;
          dropped := dropped + 1;
        end;
      end loop;
      if n + dropped + same_svc > 0 then
        moved := moved || jsonb_build_object(r.tbl::text || '.' || r.col,
                   jsonb_build_object('moved', n, 'dropped_duplicates', dropped)
                   || case when r.tbl = 'public.vet_prices'::regclass
                           then jsonb_build_object('dropped_target_already_has_service', same_svc)
                           else '{}'::jsonb end);
      end if;
    end loop;
  end if;

  if merging and p_keep_source then
    -- Keep the copy, hidden: a clinic goes inactive, a pending entry is rejected.
    if p_kind = 'vet' then
      update vets set status = 'inactive' where id::text = p_id;
    else
      update pending_vets set status = 'rejected' where id::text = p_id;
    end if;
  else
    execute format('delete from %s where id::text = $1', public._vet_table(p_kind)) using p_id;
  end if;

  insert into public.admin_vet_cleanup_log
    (actor, action, source_kind, source_id, source_name, source_phone, source_status,
     target_kind, target_id, target_name, moved)
  values (p_actor, case when not merging then 'delete'
                       when p_keep_source then 'merge (copy kept)' else 'merge (copy deleted)' end, p_kind, src.id,
          src.name, src.phone, src.status, p_target_kind, tgt_id, tgt_name, moved);

  return jsonb_build_object('dry_run', false, 'kept_source', merging and p_keep_source,
    'action', case when merging then 'merge' else 'delete' end,
    'source', to_jsonb(src), 'target', case when merging then to_jsonb(tgt) end,
    'moved', moved);
end $$;

-- ── admin_find_vet_duplicates: same name or same phone ─────────────────────
create or replace function public.admin_find_vet_duplicates(
  p_name text, p_phone text, p_exclude_kind text default null, p_exclude_id text default null)
returns jsonb language sql stable security definer set search_path = public as $$
  with q as (
    select lower(regexp_replace(coalesce(p_name, ''), '[^a-zA-Z0-9]', '', 'g')) as n,
           right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10) as d
  ), c as (
    select 'vet' as kind, id::text as id, name, phone, status, city from vets
    union all
    select 'pending', id::text, name, phone, status, city from pending_vets
      where status = 'pending'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', c.kind, 'id', c.id, 'name', c.name, 'phone', c.phone,
           'status', c.status, 'city', c.city,
           'match', case when lower(regexp_replace(coalesce(c.name, ''), '[^a-zA-Z0-9]', '', 'g')) = q.n
                         then 'name' else 'phone' end)
         order by c.kind desc, c.status), '[]'::jsonb)
  from c, q
  where not (c.kind = coalesce(p_exclude_kind, '') and c.id = coalesce(p_exclude_id, ''))
    and ((q.n <> '' and lower(regexp_replace(coalesce(c.name, ''), '[^a-zA-Z0-9]', '', 'g')) = q.n)
      or (length(q.d) = 10 and right(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g'), 10) = q.d))
$$;

-- ── Only the Admin API (service role) may run these ────────────────────────
revoke all on function public.admin_vet_refs(text, text) from public, anon, authenticated;
revoke all on function public.admin_vet_cleanup(text, text, text, text, boolean, text, boolean) from public, anon, authenticated;
revoke all on function public.admin_find_vet_duplicates(text, text, text, text) from public, anon, authenticated;
revoke all on function public._vet_table(text) from public, anon, authenticated;
revoke all on function public._vet_ref_columns(text) from public, anon, authenticated;
grant execute on function public.admin_vet_refs(text, text) to service_role;
grant execute on function public.admin_vet_cleanup(text, text, text, text, boolean, text, boolean) to service_role;
grant execute on function public.admin_find_vet_duplicates(text, text, text, text) to service_role;
grant execute on function public._vet_table(text) to service_role;
grant execute on function public._vet_ref_columns(text) to service_role;
