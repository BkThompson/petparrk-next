// lib/priceClient.js — browser side of /api/prices.
//
// Pages used to query vet_prices directly. That table is now admin-only, so
// every public page goes through these instead. Each returns
// { ok, status, ...body } and never throws, so a failed request reads the
// same as "no prices" rather than breaking the page.

import { supabase } from "./supabase";

async function call(params, { auth = true } = {}) {
  try {
    const headers = {};
    if (auth) {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) return { ok: false, status: 401 };
      headers.Authorization = `Bearer ${session.access_token}`;
    }
    const res = await fetch(`/api/prices?${new URLSearchParams(params)}`, {
      headers,
      cache: "no-store",
    });
    const body = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, ...body };
  } catch (err) {
    console.error("price request failed:", err);
    return { ok: false, status: 0 };
  }
}

// Home and Find a Vet: { vets: { [vetId]: { rows, newest, priced } } }
export function fetchPriceDirectory() {
  return call({ mode: "directory" });
}

// A vet page: { rows, regionAvg }. averages: false skips the chart numbers
// (used by the refresh when the tab comes back).
export function fetchClinicPrices(vetId, { averages = true } = {}) {
  const params = { mode: "clinic", vetId: String(vetId) };
  if (!averages) params.averages = "0";
  return call(params);
}

// Saved Vets: { rows }
export function fetchPricesForClinics(vetIds) {
  return call({ mode: "clinics", ids: vetIds.join(",") });
}

// Signed out, a vet page: { count, services, newest }. No numbers.
export function fetchPriceTeaser(vetId) {
  return call({ mode: "teaser", vetId: String(vetId) }, { auth: false });
}
