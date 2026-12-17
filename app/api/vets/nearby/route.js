// app/api/vets/nearby/route.js
//
// POST { lat, lng }   or   { zip }
//      + triage, differentials, species (all optional)
// → { primary, specialists, covered, matched_specialties }
//
// The one place that decides which vets are "near you". The symptom checker
// and the home page both call it, so they can't disagree.
//
// Open to guests on purpose: a worried owner shouldn't need an account to find
// the nearest emergency vet. The ranking itself lives in lib/vetRanking.js.

import { createClient } from "@supabase/supabase-js";
import { rankVets } from "../../../../lib/vetRanking";
import { fetchAll } from "../../../../lib/fetchAll";
import { coordsForZip } from "../../../../lib/zipCoords";

// ZIP → coordinates used to be a paid Google Geocoding call here. It was the
// only Google request on the visitor path, so it was also the only Google cost
// that grew with traffic — and the Map that cached it was per server instance,
// so Vercel's cold starts re-billed the same popular ZIPs all day.
//
// It is now a lookup in a table shipped with the app (lib/zipCoords.js): free
// at any volume, faster, and it cannot fail. "Use my location" still sends
// coordinates straight from the browser and skips this entirely.

export async function POST(req) {
  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid_body" }, { status: 400 });
  }

  const { zip, triage, differentials, species } = body || {};
  let { lat, lng } = body || {};

  if (typeof lat !== "number" || typeof lng !== "number") {
    const z = String(zip || "").trim();
    if (!/^\d{5}$/.test(z)) {
      return Response.json({ error: "zip_invalid" }, { status: 400 });
    }
    // The table is California-only, which is also the product's coverage. A
    // ZIP outside it has no useful answer — there are no clinics to rank — so
    // say so plainly rather than returning an empty list.
    const coords = coordsForZip(z);
    if (!coords) {
      return Response.json(
        { error: "zip_outside_california" },
        { status: 404 },
      );
    }
    ({ lat, lng } = coords);
  }

  // Public vet data, so the anon client is enough — no reason to reach for
  // the service role here.
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { auth: { persistSession: false } },
  );
  // Paged. Supabase returns at most 1,000 rows per request, and there are
  // 1,802 active clinics with coordinates — so this silently ranked an
  // arbitrary 1,000 of them and ignored the other 802. The nearest clinic to
  // the visitor was often in the half that was never fetched, which is why
  // "near you" returned places that looked random. No error was raised,
  // because a capped read is a successful read.
  let vets;
  try {
    vets = await fetchAll(() =>
      db
        .from("vets")
        .select(
          "id, slug, name, phone, address, city, hours, vet_type, specialties, dogs_cats_only, latitude, longitude, accepting_new_patients, carecredit",
        )
        .eq("status", "active")
        .not("latitude", "is", null),
    );
  } catch (error) {
    console.error("[nearby] vet query failed:", error?.message);
    return Response.json({ error: "lookup_failed" }, { status: 500 });
  }

  const result = rankVets({
    vets,
    lat,
    lng,
    triage: typeof triage === "string" ? triage : null,
    differentials: Array.isArray(differentials) ? differentials : [],
    species: typeof species === "string" ? species : "",
  });

  // Echo the resolved point so the page can remember it without a second
  // lookup next time.
  return Response.json({ ...result, lat, lng });
}
