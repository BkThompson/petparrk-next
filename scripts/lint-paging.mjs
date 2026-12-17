#!/usr/bin/env node
/* ══════════════════════════════════════════════════════════════════════════
   lint:paging — catch Supabase reads that silently return only 1,000 rows.

   WHY THIS EXISTS

   Supabase caps a single request at 1,000 rows. It does not error, warn, or
   set a flag: a capped read is a successful read, and `data.length === 1000`
   is the only hint. Every time this has bitten Nehalyn, it looked like a
   different bug:

     16 Dec  Admin Call Sheet reported 1,375 unpriced clinics instead of 544
     16 Dec  Six admin lists stopped short
     17 Dec  "Vets near you" ranked an arbitrary 1,000 of 1,802 clinics
     17 Dec  The home page only knew about clinics A–M
     17 Dec  discover-vets re-added clinics it already had, paying Google twice
     17 Dec  scrape-prices re-scraped clinics that already had prices

   Six symptoms, one cause. A table passes 1,000 rows months after the code
   that reads it was written, so nothing is "broken" at the time and no test
   catches it. This check is the only thing that scales.

   WHAT IT DOES

   Flags any `.from("<table>")` + `.select(` on a table that can grow past
   1,000 rows, unless the read is bounded by one of:

       fetchAll(...)   .range(...)   .limit(...)
       .single()       .maybeSingle()
       count: "exact" / head: true

   HOW TO SILENCE ONE

   If a read is genuinely bounded — scoped to one user, one clinic, or a
   short id list — say so on the line above and the check moves on:

       // paging-ok: one clinic's prices, capped by MAX_IDS upstream

   The comment is required to carry a reason. "paging-ok" alone is rejected,
   because the point is to make someone think about the bound, not to have a
   magic word that turns the check off.

   ADDING A TABLE

   Put it in GROWABLE below the moment it can pass 1,000 rows. Cheaper to add
   early than to find out from a user.
   ══════════════════════════════════════════════════════════════════════════ */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const SCAN = ["app", "lib", "components", "scripts"];
const SKIP = new Set(["node_modules", ".next", ".git", "out", "dist", "build"]);

// Tables that can pass 1,000 rows. Counts are from 17 Dec 2026.
const GROWABLE = new Set([
  "vets", //          1,828
  "pending_vets", //  2,392
  "vet_prices", //   16,382
  "price_submissions",
  "call_notes",
  "profiles",
  "pets",
  "saved_vets",
  "waitlist",
  "guest_check_usage",
  "price_reports",
]);

const WRITES = [".update(", ".insert(", ".upsert(", ".delete("];

const BOUNDED = [
  "fetchAll",
  ".range(",
  ".limit(",
  ".single()",
  ".maybeSingle()",
  'count: "exact"',
  "count: 'exact'",
  "head: true",
];

// A read's bound can sit a few lines either side of .from(), because the
// query is usually chained across several lines.
const LOOK_BACK = 4;
const LOOK_FORWARD = 8;

const FROM_RE = /\.from\(\s*["']([a-z_]+)["']\s*\)/;
const OK_RE = /\/\/\s*paging-ok:\s*\S+/;

function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(js|mjs|cjs|jsx)$/.test(name) && name !== "lint-paging.mjs")
      out.push(p);
  }
  return out;
}

const findings = [];

for (const dir of SCAN) {
  for (const file of walk(join(ROOT, dir))) {
    const lines = readFileSync(file, "utf8").split("\n");
    for (let i = 0; i < lines.length; i++) {
      const m = FROM_RE.exec(lines[i]);
      if (!m || !GROWABLE.has(m[1])) continue;

      const from = Math.max(0, i - LOOK_BACK);
      const to = Math.min(lines.length, i + LOOK_FORWARD);
      const window = lines.slice(from, to).join("\n");

      if (!window.includes(".select(")) continue; // nothing is being read
      // A write that returns the row it changed. `.update(...).select()` is
      // not a read of the table, it is an echo of one row, so the 1,000-row
      // cap cannot apply. Skipping these is better than asking someone to
      // write a paging-ok comment on every save handler.
      if (WRITES.some((w) => window.includes(w))) continue;
      if (BOUNDED.some((b) => window.includes(b))) continue;
      if (OK_RE.test(window)) continue;

      findings.push({
        file: relative(ROOT, file),
        line: i + 1,
        table: m[1],
      });
    }
  }
}

if (findings.length === 0) {
  console.log("lint:paging — no unbounded reads of growable tables.");
  process.exit(0);
}

console.error(
  `\nlint:paging — ${findings.length} read${findings.length === 1 ? "" : "s"} that can silently stop at 1,000 rows:\n`,
);
for (const f of findings) {
  console.error(`  ${f.file}:${f.line}  ${f.table}`);
}
console.error(
  [
    "",
    "Each one either needs paging:",
    "",
    "    const rows = await fetchAll(() =>",
    '      supabase.from("vets").select("*").eq("status", "active").order("id"),',
    "    );",
    "",
    "or a reason on the line above saying why it is already bounded:",
    "",
    "    // paging-ok: one user's own pets, never more than a handful",
    "",
  ].join("\n"),
);
process.exit(1);
