// lib/zipCoords.js
//
// ZIP -> coordinates, from a table shipped with the app instead of a paid API
// call.
//
// This used to be a Google Geocoding request on every "find vets near this
// ZIP". That was the ONLY Google call on the visitor path — everything else
// Google does for Nehalyn happens once per clinic, in Admin, and is written to
// the database. So it was also the only Google cost that grew with traffic:
// Geocoding bills past 10,000 calls a month, which a successful launch reaches.
// Worse, the route's cache lived in a module-level Map, and on Vercel every
// cold start gets a fresh one, so the same popular ZIPs were re-billed all day.
//
// A table removes all of that. It is also faster (no network round trip before
// clinics can be ranked) and it cannot fail, so a Google outage or an expired
// key can no longer break "vets near you".
//
// DATA: centroids for all 2,654 California ZIP codes, taken from the `zipcodes`
// npm package (BSD), which derives them from US Census data. Coordinates are
// rounded to four decimal places — about 11 metres, far finer than needed to
// rank clinics by distance. Verified against the 740 distinct ZIPs on the
// clinic records: every one is present.
//
// CALIFORNIA ONLY, on purpose. Nehalyn covers California, so a Texas ZIP has
// no useful answer — there are no clinics to rank. Returning null lets the
// caller say "we only cover California" instead of silently geocoding and
// showing an empty list. When the product expands (Phase E), add that state's
// ZIPs to the JSON rather than reaching for the API again.
//
// TO REGENERATE:
//   npm i zipcodes
//   node -e "const z=require('zipcodes'),f=require('fs');const t={};
//     for(const e of Object.values(z.codes))
//       if(e&&e.state==='CA'&&typeof e.latitude==='number')
//         t[e.zip]=[Math.round(e.latitude*1e4)/1e4,
//                   Math.round(e.longitude*1e4)/1e4];
//     f.writeFileSync('lib/caZipCentroids.json',JSON.stringify(t));"

import CENTROIDS from "./caZipCentroids.json";

/**
 * Look up the centre of a California ZIP code.
 *
 * @param {string} zip - anything; only the first five digits are read, so
 *                       ZIP+4 ("94110-1234") works.
 * @returns {{lat: number, lng: number} | null} null when the ZIP is not a
 *          five-digit California code.
 */
export function coordsForZip(zip) {
  const zip5 = String(zip || "").trim().slice(0, 5);
  if (!/^\d{5}$/.test(zip5)) return null;
  const hit = CENTROIDS[zip5];
  if (!hit) return null;
  return { lat: hit[0], lng: hit[1] };
}

/** True when this is a five-digit ZIP we have a California centroid for. */
export function isCaliforniaZip(zip) {
  return coordsForZip(zip) !== null;
}
