// lib/priceAccess.js — server only (uses the service role key).
//
// Why this exists
// ---------------
// Until 13 Dec 2026 every signed-in account could read the whole vet_prices
// table straight from Supabase ("Authenticated can view vet_prices", using
// true). The pages asked for everything too: Home and the vet page pulled the
// full table with select("*"), which also sent internal_notes, sheet_value and
// conflict_key to the browser. One free account plus one request copied a
// year of price gathering.
//
// Now the browser never reads vet_prices directly (only admins can; see
// supabase/sql/2026-12-13-price-access-2-lock.sql). Pages ask /api/prices,
// which hands out only what each screen shows:
//
//   directory  Home and Find a Vet: per active clinic, the cheapest Exam,
//              Dental, Spay and Neuter row (the four chips a card shows), the
//              newest price date, and whether the clinic has any price.
//   clinic     A vet page: that clinic's own rows, public columns only, plus
//              the regional averages its comparison chart needs.
//   clinics    Saved Vets: the rows for up to MAX_IDS clinics.
//   teaser     Signed out, a vet page: how many services are priced, their
//              names and the newest date. No numbers.
//
// Every signed-in request except teaser is logged in price_access_log, and a
// non-admin account is stopped once it opens more distinct clinics in 24
// hours than any person browsing would. Admins (admin_users) are never
// limited or logged, because Susan re-checks clinics all day.

import { createClient } from "@supabase/supabase-js";
import { getRegion } from "./priceRegions";

// ── Limits ────────────────────────────────────────────────────────────────
// Distinct clinics whose full price list one account may open. A person
// comparing vets opens 5–30 in a sitting; a script tries all ~670 as fast as
// it can. The hourly cap stops a script within minutes; the daily cap stops
// a slow one. Reopening a clinic already opened today never counts. Raise
// these if real people in the beta get close.
export const CLINIC_LIMIT_PER_HOUR = 40;
export const CLINIC_LIMIT_PER_DAY = 100;
// Account statuses (set in Admin → Users) that lose access to prices.
export const BLOCKED_STATUSES = ["suspended", "banned"];
// price_access_log rows are deleted after this many days (Privacy Policy §6).
export const LOG_RETENTION_DAYS = 90;
// Directory loads (Home, Find a Vet) counted per account per 24 hours. A load
// within DIRECTORY_REPEAT_MINUTES of the last one is free, so tab switching
// and token refreshes never count twice.
export const DIRECTORY_LIMIT_PER_DAY = 60;
export const DIRECTORY_REPEAT_MINUTES = 10;
// Saved Vets asks for its clinics in one request.
export const MAX_IDS = 60;

// The columns a page may see. Never internal_notes, sheet_value,
// conflict_key or source: those are for Admin.
export const PUBLIC_PRICE_COLUMNS =
  "id, created_at, vet_id, service_id, price_low, price_high, price_type, " +
  "is_verified, species, call_for_quote, notes, in_conflict, applies_to, " +
  "applies_min_lbs, applies_max_lbs, services(id,name,category,sort_order)";

// Card chips. Same names Find a Vet has always matched on.
const EXAM = ["Doctor Exam"];
const DENTAL = ["Dental Cleaning"];
const SPAY = ["Spay", "Spay (~40lb dog)"];
const NEUTER = ["Neuter", "Neuter (~40lb dog)"];

export function adminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
}

// The signed-in user behind the request, or null.
export async function userFromRequest(request) {
  const header = request.headers.get("authorization") || "";
  if (!header.startsWith("Bearer ")) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { auth: { persistSession: false } },
  );
  const { data, error } = await client.auth.getUser(token);
  if (error || !data?.user) return null;
  return data.user;
}

export async function isActiveAdmin(db, email) {
  if (!email) return false;
  const { data } = await db
    .from("admin_users")
    .select("status")
    .eq("email", email)
    .eq("status", "active")
    .maybeSingle();
  return !!data;
}

// ── Rate limiting ─────────────────────────────────────────────────────────
// Returns { ok: true } or { ok: false }. Fails OPEN on a database error, the
// same choice the symptom checker makes: a blip in the log table must never
// blank the prices for everyone. The error is logged so it can't fail open
// silently for weeks, which is what happened to the guest limiter.
export async function allowClinics(db, userId, vetIds) {
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data, error } = await db
    .from("price_access_log")
    .select("vet_id, created_at")
    .eq("user_id", userId)
    .eq("kind", "clinic")
    .gte("created_at", since)
    .limit(5000);
  if (error) {
    console.error("[price-access] clinic count failed, failing open:", error.message);
    return { ok: true };
  }
  const seen = new Set((data || []).map((r) => r.vet_id));
  // Opening a clinic you already opened today is free.
  const fresh = [...new Set(vetIds)].filter((id) => !seen.has(id));
  if (fresh.length === 0) return { ok: true };
  const hourAgo = Date.now() - 3600 * 1000;
  const seenThisHour = new Set(
    (data || [])
      .filter((r) => new Date(r.created_at).getTime() >= hourAgo)
      .map((r) => r.vet_id),
  );
  if (
    seen.size + fresh.length > CLINIC_LIMIT_PER_DAY ||
    seenThisHour.size + fresh.length > CLINIC_LIMIT_PER_HOUR
  ) {
    await logBlocked(db, userId, "clinic");
    return { ok: false };
  }
  const { error: insertError } = await db
    .from("price_access_log")
    .insert(fresh.map((vet_id) => ({ user_id: userId, kind: "clinic", vet_id })));
  if (insertError) console.error("[price-access] clinic log failed:", insertError.message);
  return { ok: true };
}

export async function allowDirectory(db, userId) {
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data, error } = await db
    .from("price_access_log")
    .select("created_at")
    .eq("user_id", userId)
    .eq("kind", "directory")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) {
    console.error("[price-access] directory count failed, failing open:", error.message);
    return { ok: true };
  }
  const rows = data || [];
  const last = rows[0] ? new Date(rows[0].created_at).getTime() : 0;
  if (Date.now() - last < DIRECTORY_REPEAT_MINUTES * 60 * 1000) return { ok: true };
  if (rows.length >= DIRECTORY_LIMIT_PER_DAY) {
    await logBlocked(db, userId, "directory");
    return { ok: false };
  }
  const { error: insertError } = await db
    .from("price_access_log")
    .insert({ user_id: userId, kind: "directory" });
  if (insertError) console.error("[price-access] directory log failed:", insertError.message);
  return { ok: true };
}

// Suspended or banned in Admin → Users. Fails open on a database error, like
// the limits.
export async function isBlockedAccount(db, userId) {
  const { data, error } = await db
    .from("profiles")
    .select("status")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    console.error("[price-access] status check failed, failing open:", error.message);
    return false;
  }
  return BLOCKED_STATUSES.includes(data?.status);
}

// Deletes log rows past LOG_RETENTION_DAYS. There's no scheduler on this
// database (no pg_cron), so the route calls this as it goes; it runs at most
// once every six hours per server instance and never holds up a response.
let lastCleanup = 0;
export function cleanupOldLogs(db) {
  if (Date.now() - lastCleanup < 6 * 3600 * 1000) return;
  lastCleanup = Date.now();
  const cutoff = new Date(
    Date.now() - LOG_RETENTION_DAYS * 24 * 3600 * 1000,
  ).toISOString();
  db.from("price_access_log")
    .delete()
    .lt("created_at", cutoff)
    .then(({ error }) => {
      if (error) console.error("[price-access] cleanup failed:", error.message);
    });
}

async function logBlocked(db, userId, what) {
  console.warn(`[price-access] limit reached (${what}) for user ${userId}`);
  const { error } = await db
    .from("price_access_log")
    .insert({ user_id: userId, kind: "blocked" });
  if (error) console.error("[price-access] blocked log failed:", error.message);
}

// ── Snapshot of the whole price table, for the directory and the averages ──
// Built at most once every SNAPSHOT_MS per server instance. A clinic's own
// page never uses it (it reads that clinic's rows live), so a price changed
// in Admin shows on the clinic page at once and on the cards within minutes.
const SNAPSHOT_MS = 5 * 60 * 1000;
let snapshot = null;
let snapshotAt = 0;
let snapshotPromise = null;

export async function getSnapshot(db) {
  if (snapshot && Date.now() - snapshotAt < SNAPSHOT_MS) return snapshot;
  if (snapshotPromise) return snapshotPromise;
  snapshotPromise = buildSnapshot(db)
    .then((s) => {
      snapshot = s;
      snapshotAt = Date.now();
      return s;
    })
    .finally(() => {
      snapshotPromise = null;
    });
  return snapshotPromise;
}

async function buildSnapshot(db) {
  const cols =
    "id, vet_id, pending_vet_id, service_id, price_low, price_high, price_type, " +
    "in_conflict, created_at, services(id,name,sort_order), vets(city,status)";
  const { count, error: countError } = await db
    .from("vet_prices")
    .select("id", { count: "exact", head: true });
  if (countError) throw countError;
  const PAGE = 1000;
  const pages = [];
  for (let from = 0; from < (count || 0); from += PAGE) {
    pages.push(
      db
        .from("vet_prices")
        .select(cols)
        .order("id")
        .range(from, from + PAGE - 1),
    );
  }
  const results = await Promise.all(pages);
  const rows = [];
  for (const r of results) {
    if (r.error) throw r.error;
    rows.push(...(r.data || []));
  }
  return {
    directory: buildDirectory(rows),
    regionAverages: buildRegionAverages(rows),
    teasers: buildTeasers(rows),
  };
}

// Same rule as pickLowest on Find a Vet: the cheapest row with a price, and
// _tiered when the clinic quotes more than one row for it (weight bands), so
// the card can say "from".
function pickLowest(rows, names) {
  const hits = rows.filter((p) => names.includes(p.services?.name) && p.price_low);
  if (hits.length === 0) return null;
  const row = hits.reduce((a, b) => (b.price_low < a.price_low ? b : a));
  return hits.length > 1 ? { ...row, _tiered: true } : row;
}

function chip(row) {
  if (!row) return null;
  const out = {
    vet_id: row.vet_id,
    price_low: row.price_low,
    price_high: row.price_high,
    price_type: row.price_type,
    created_at: row.created_at,
    services: { name: row.services?.name },
  };
  if (row._tiered) out._tiered = true;
  return out;
}

export function buildDirectory(rows) {
  const byVet = new Map();
  for (const p of rows) {
    // Contested prices never reach a card (Find a Vet already skipped them).
    if (!p.vet_id || p.in_conflict) continue;
    if (p.vets?.status !== "active") continue;
    if (!byVet.has(p.vet_id)) byVet.set(p.vet_id, []);
    byVet.get(p.vet_id).push(p);
  }
  const out = {};
  for (const [vetId, vp] of byVet) {
    const chips = [
      pickLowest(vp, EXAM),
      pickLowest(vp, DENTAL),
      pickLowest(vp, SPAY),
      pickLowest(vp, NEUTER),
    ]
      .map(chip)
      .filter(Boolean);
    const dates = vp
      .filter((p) => p.created_at)
      .map((p) => new Date(p.created_at).getTime());
    out[vetId] = {
      rows: chips,
      newest: dates.length ? new Date(Math.max(...dates)).toISOString() : null,
      priced: vp.some((p) => p.price_low),
    };
  }
  return out;
}

// The vet page's "compared to the regional average" numbers, worked out the
// way the page did: one row per clinic (its cheapest band), no "starting at"
// prices, never service 8, grouped by region. The page used to do this in the
// browser from a query that only ever returned the first 1,000 of ~16,000
// price rows, so its averages covered a random sixteenth of the data. This
// covers all of it, so some averages will move.
export function buildRegionAverages(rows) {
  const groups = new Map(); // region|service -> Map(clinicKey -> lowest price)
  for (const p of rows) {
    if (!p.price_low) continue;
    if (p.services?.id === 8) continue;
    if (p.price_type === "starting") continue;
    const name = p.services?.name;
    if (!name) continue;
    const key = `${getRegion(p.vets?.city)}|${name}`;
    const clinic = p.vet_id ?? p.pending_vet_id ?? p.id;
    if (!groups.has(key)) groups.set(key, new Map());
    const g = groups.get(key);
    const cur = g.get(clinic);
    if (cur === undefined || p.price_low < cur) g.set(clinic, p.price_low);
  }
  const out = {}; // region -> { serviceName: avg }
  for (const [key, g] of groups) {
    const [region, name] = [key.slice(0, key.indexOf("|")), key.slice(key.indexOf("|") + 1)];
    const vals = [...g.values()];
    if (!out[region]) out[region] = {};
    out[region][name] = Math.round(vals.reduce((s, v) => s + v, 0) / vals.length);
  }
  return out;
}

// Signed-out vet page: which services this clinic has prices for, no numbers.
export function buildTeasers(rows) {
  const byVet = new Map();
  for (const p of rows) {
    if (!p.vet_id || p.in_conflict || !p.price_low) continue;
    if (p.vets?.status !== "active") continue;
    if (!byVet.has(p.vet_id)) byVet.set(p.vet_id, { names: new Map(), newest: 0 });
    const t = byVet.get(p.vet_id);
    if (p.services?.name) t.names.set(p.services.name, p.services.sort_order ?? 900);
    const d = p.created_at ? new Date(p.created_at).getTime() : 0;
    if (d > t.newest) t.newest = d;
  }
  const out = {};
  for (const [vetId, t] of byVet) {
    out[vetId] = {
      count: t.names.size,
      // In the same order the signed-in list uses (services.sort_order).
      services: [...t.names]
        .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
        .map(([name]) => name),
      newest: t.newest ? new Date(t.newest).toISOString() : null,
    };
  }
  return out;
}
