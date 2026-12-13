// app/api/geocode/route.js
//
// Moves the neighbourhood lookup off the browser. Admin previously called
// Google's Geocoding API directly with NEXT_PUBLIC_GOOGLE_PLACES_API_KEY —
// and anything prefixed NEXT_PUBLIC_ is compiled into the JavaScript bundle,
// so that key was readable by anyone who viewed source. Marking it Secret in
// Vercel did nothing, because a second public copy was shipping to the client.
//
// Here the key stays on the server. The browser asks this route for a
// neighbourhood and never sees a credential.
//
// Admin-only: geocoding is billable, so an open proxy would let anyone spend
// your Google quota. The session check is what stops that.

import { createClient } from "@supabase/supabase-js";

export async function POST(req) {
  // Identify the caller. Same pattern the symptom-checker route uses: read the
  // bearer token and verify it with Supabase.
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const sb = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { auth: { persistSession: false } },
  );
  const { data: userData, error: userErr } = await sb.auth.getUser(token);
  if (userErr || !userData?.user) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  // Same authorisation the admin page itself uses: the hardcoded list first as
  // a lockout-proof fallback, then the SECURITY DEFINER is_admin_with('any')
  // helper. Mirroring it matters — a different rule here would let someone
  // into the admin UI and then refuse their neighbourhood lookups.
  const ADMIN_EMAILS = ["bkalthompson@gmail.com", "maggie.tursi@gmail.com"];
  const email = (userData.user.email || "").trim().toLowerCase();
  let authorized = ADMIN_EMAILS.map((e) => e.toLowerCase()).includes(email);

  if (!authorized) {
    // Called as the user, not the service role, so the helper sees their
    // identity and can answer for them.
    const asUser = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      {
        auth: { persistSession: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
      },
    );
    const { data: isAdmin } = await asUser.rpc("is_admin_with", {
      permission: "any",
    });
    authorized = isAdmin === true;
  }

  if (!authorized) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }

  const { address, city, zipCode } = await req.json();
  if (!address) {
    return Response.json({ error: "address_required" }, { status: 400 });
  }

  // NEXT_PUBLIC_GOOGLE_PLACES_API_KEY dropped as a fallback. This is a
    // server route, and anything prefixed NEXT_PUBLIC_ is compiled into the
    // browser bundle, so setting it would have published a Google API key to
    // every visitor. It was never set, so nothing changes functionally — this
    // removes the possibility of someone setting it in good faith.
    const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) {
    return Response.json({ neighborhood: null });
  }

  try {
    const fullAddress = `${address}, ${city || ""}, CA ${zipCode || ""}`;
    const res = await fetch(
      "https://maps.googleapis.com/maps/api/geocode/json?address=" +
        encodeURIComponent(fullAddress) +
        "&key=" +
        key,
    );
    const data = await res.json();
    const components = data.results?.[0]?.address_components;
    if (!components) return Response.json({ neighborhood: null });
    // Coordinates come back in the same answer, so return them too. Admin
    // already expects lat/lng here, and "vets near you" can only rank clinics
    // that have them. One lookup, no extra charge.
    const loc = data.results[0].geometry?.location;
    const lat = typeof loc?.lat === "number" ? loc.lat : null;
    const lng = typeof loc?.lng === "number" ? loc.lng : null;

    let neighborhood = components.find(
      (c) =>
        c.types.includes("neighborhood") ||
        c.types.includes("sublocality_level_1"),
    );

    // A street address usually comes back without a neighborhood (Google
    // gives street, city, county, state and zip only). Owner rule (13 Dec
    // 2026): every clinic gets a neighborhood, because Find a Vet filters by
    // it. Sources, best first:
    //   1. Google: which neighborhood contains this map pin?
    //   2. OpenStreetMap (free): neighbourhood / quarter / suburb at the pin.
    //   3. The clinic's city, for places that have no named neighborhood.
    let source = neighborhood ? "google" : null;
    let name = neighborhood?.long_name || null;
    if (!name && lat !== null && lng !== null) {
      for (const type of ["neighborhood", "sublocality_level_1"]) {
        const r2 = await fetch(
          "https://maps.googleapis.com/maps/api/geocode/json?latlng=" +
            lat + "," + lng + "&result_type=" + type + "&key=" + key,
        );
        const d2 = await r2.json();
        const hit = d2.results?.[0]?.address_components?.find((c) =>
          c.types.includes(type),
        );
        if (hit) {
          name = hit.long_name;
          source = "google";
          break;
        }
      }
    }
    // Google's place search knows many more named neighborhoods than its
    // drawn boundaries ("neighborhoods in Fresno, CA" returns Tower District,
    // Lowell, Fulton Village...). Take the closest one within about 1.5 miles.
    if (!name && lat !== null && lng !== null && city) {
      name = await googleNearestNeighborhood(lat, lng, city, key);
      if (name) source = "google-search";
    }
    if (!name && lat !== null && lng !== null) {
      name = await osmNeighborhood(lat, lng, city);
      if (name) source = "openstreetmap";
    }
    if (!name && city) {
      name = city;
      source = "city";
    }
    if (name) neighborhood = { long_name: name };

    // When nothing matches, log what Google actually returned. The two types
    // above are the usual ones, but Google labels the same place differently
    // by region — so a null here may mean the answer is present under a type
    // we aren't looking for, rather than absent.
    if (!neighborhood) {
      console.log(
        "[geocode] no neighborhood match for",
        fullAddress,
        "— types returned:",
        JSON.stringify(components.map((c) => c.types.join("|"))),
      );
    }
    return Response.json({
      neighborhood: neighborhood?.long_name || null,
      neighborhood_source: source,
      lat,
      lng,
    });
  } catch (err) {
    // Never block a vet from being saved because a lookup failed.
    console.error("[geocode] lookup failed:", err?.message);
    return Response.json({ neighborhood: null });
  }
}

// OpenStreetMap's free lookup allows one request per second and asks callers
// to identify themselves (OSM_CONTACT in .env.local, optional). Requests are
// queued so Fill's parallel workers never go faster than that.
let osmQueue = Promise.resolve();
function osmNeighborhood(lat, lng, city) {
  const run = async () => {
    await new Promise((r) => setTimeout(r, 1100));
    try {
      const contact = process.env.OSM_CONTACT ? " (" + process.env.OSM_CONTACT + ")" : "";
      const res = await fetch(
        "https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&addressdetails=1&lat=" +
          lat + "&lon=" + lng,
        { headers: { "User-Agent": "PetParrk-admin/1.0" + contact } },
      );
      const d = await res.json();
      const a = d?.address || {};
      const cityName = (city || "").trim().toLowerCase();
      for (const k of ["neighbourhood", "quarter", "suburb", "hamlet"]) {
        const v = (a[k] || "").trim();
        if (v && v.toLowerCase() !== cityName) return v;
      }
      return null;
    } catch (err) {
      console.error("[geocode] openstreetmap lookup failed:", err?.message);
      return null;
    }
  };
  const p = osmQueue.then(run, run);
  osmQueue = p.catch(() => null);
  return p;
}

function kmBetween(aLat, aLng, bLat, bLng) {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) *
      Math.cos((bLat * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

// Places API (New) text search, Pro fields only (name, types, location):
// 5,000 free searches a month.
async function googleNearestNeighborhood(lat, lng, city, key) {
  try {
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "places.displayName,places.types,places.location",
      },
      body: JSON.stringify({
        textQuery: "neighborhoods in " + city + ", CA",
        pageSize: 20,
        locationBias: {
          circle: { center: { latitude: lat, longitude: lng }, radius: 6000 },
        },
      }),
    });
    const d = await res.json();
    const cityName = city.trim().toLowerCase();
    let best = null;
    for (const p of d.places || []) {
      const types = p.types || [];
      if (!types.some((t) => t === "neighborhood" || t.startsWith("sublocality"))) continue;
      const n = (p.displayName?.text || "").trim();
      if (!n || n.toLowerCase() === cityName) continue;
      if (!p.location) continue;
      const km = kmBetween(lat, lng, p.location.latitude, p.location.longitude);
      if (km <= 4 && (!best || km < best.km)) best = { n, km };
    }
    return best ? best.n : null;
  } catch (err) {
    console.error("[geocode] google neighborhood search failed:", err?.message);
    return null;
  }
}
