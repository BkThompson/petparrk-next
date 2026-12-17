// app/api/prices/route.js
//
// The only way the public site reads vet prices. See lib/priceAccess.js for
// why, and for what each mode returns.
//
//   GET /api/prices?mode=teaser&vetId=12        no account needed, no numbers
//   GET /api/prices?mode=directory              signed in
//   GET /api/prices?mode=clinic&vetId=12        signed in
//   GET /api/prices?mode=clinics&ids=1,2,3      signed in (Saved Vets)
//
// Signed-in modes need "Authorization: Bearer <access token>"; lib/priceClient
// adds it.

import { NextResponse } from "next/server";
import {
  adminClient,
  userFromRequest,
  isActiveAdmin,
  allowClinics,
  allowDirectory,
  getSnapshot,
  isBlockedAccount,
  cleanupOldLogs,
  PUBLIC_PRICE_COLUMNS,
  MAX_IDS,
} from "@/lib/priceAccess";
import { getRegion } from "@/lib/priceRegions";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

function json(body, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

function limitReached() {
  return json(
    {
      error: "limit",
      message:
        "You've looked at a lot of clinics in a short time. Prices will be back a little later. If you think this is a mistake, contact support.",
    },
    429,
  );
}

function toId(v) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode");
  const db = adminClient();

  try {
    // ── Signed out: names and a count, never a number ───────────────────
    if (mode === "teaser") {
      const vetId = toId(searchParams.get("vetId"));
      if (!vetId) return json({ error: "vetId required" }, 400);
      const snap = await getSnapshot(db);
      const t = snap.teasers[vetId] || { count: 0, services: [], newest: null };
      // Public and identical for everyone, so a short shared cache is fine.
      return NextResponse.json(t, {
        headers: { "Cache-Control": "public, max-age=60, s-maxage=300" },
      });
    }

    const user = await userFromRequest(request);
    if (!user) return json({ error: "Sign in to see prices" }, 401);
    const admin = await isActiveAdmin(db, user.email);
    if (!admin) {
      if (await isBlockedAccount(db, user.id)) {
        return json(
          {
            error: "suspended",
            message:
              "Prices aren't available on this account. If you think this is a mistake, contact support.",
          },
          403,
        );
      }
      cleanupOldLogs(db);
    }

    if (mode === "directory") {
      if (!admin) {
        const ok = await allowDirectory(db, user.id);
        if (!ok.ok) return limitReached();
      }
      const snap = await getSnapshot(db);
      return json({ vets: snap.directory });
    }

    if (mode === "clinic") {
      const vetId = toId(searchParams.get("vetId"));
      if (!vetId) return json({ error: "vetId required" }, 400);
      if (!admin) {
        const ok = await allowClinics(db, user.id, [vetId]);
        if (!ok.ok) return limitReached();
      }
      // Live, not from the snapshot, so a correction made in Admin shows the
      // next time the page loads or the tab comes back to the front.
      const [{ data: rows, error }, { data: vet }] = await Promise.all([
        db.from("vet_prices").select(PUBLIC_PRICE_COLUMNS).eq("vet_id", vetId),
        db.from("vets").select("city").eq("id", vetId).maybeSingle(),
      ]);
      if (error) throw error;
      // The chart only needs this clinic's region.
      let regionAvg = {};
      if (searchParams.get("averages") !== "0") {
        const snap = await getSnapshot(db);
        regionAvg = snap.regionAverages[getRegion(vet?.city)] || {};
      }
      return json({ rows: rows || [], regionAvg });
    }

    if (mode === "clinics") {
      const ids = [
        ...new Set(
          (searchParams.get("ids") || "")
            .split(",")
            .map(toId)
            .filter(Boolean),
        ),
      ];
      if (ids.length === 0) return json({ rows: [] });
      if (ids.length > MAX_IDS) return json({ error: "Too many clinics" }, 400);
      if (!admin) {
        const ok = await allowClinics(db, user.id, ids);
        if (!ok.ok) return limitReached();
      }
      // paging-ok: at most MAX_IDS (60) clinics, so far under the cap
      const { data: rows, error } = await db
        .from("vet_prices")
        .select(PUBLIC_PRICE_COLUMNS)
        .in("vet_id", ids);
      if (error) throw error;
      return json({ rows: rows || [] });
    }

    return json({ error: "Unknown mode" }, 400);
  } catch (err) {
    console.error("[api/prices] failed:", err?.message || err);
    return json({ error: "Prices are unavailable right now" }, 500);
  }
}
