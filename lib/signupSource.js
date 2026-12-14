// lib/signupSource.js
//
// Records where a new account came from, so after launch you can see which
// page and which button actually turn visitors into accounts (the price gate
// on a clinic page, the Find a Vet cards, the receipt prompt, the navbar...).
//
// How it works, in three steps:
//   1. SignupSourceTracker (in the root layout) remembers the last page a
//      visitor saw before /auth, in sessionStorage.
//   2. Buttons that send people to sign up add ?from=<button name>, via
//      authHref(). The auth page combines the two into one label, such as
//      "vet-price-gate" or "page:/blog/dog-vaccine-costs", and keeps it in
//      localStorage when the visitor signs up (email or Google). Email
//      sign-ups also carry it in their user metadata, in case they confirm
//      on a different device.
//   3. The first time a brand-new account is signed in, the tracker writes
//      that label to profiles.signup_source, once. Existing accounts are never
//      touched.
//
// Query it in Supabase:
//   select signup_source, count(*) from profiles
//   group by 1 order by 2 desc;

const LAST_PAGE_KEY = "nh_last_page";
const PENDING_KEY = "nh_signup_source";

// A link to /auth that brings the visitor back to this page afterwards and
// says which button sent them.
export function authHref({ from, tab, redirect } = {}) {
  const params = new URLSearchParams();
  if (tab) params.set("tab", tab);
  if (from) params.set("from", from);
  const back =
    redirect ??
    (typeof window !== "undefined"
      ? window.location.pathname + window.location.search
      : null);
  if (back && back !== "/" && back.startsWith("/") && !back.startsWith("/auth"))
    params.set("redirect", back);
  const q = params.toString();
  return q ? `/auth?${q}` : "/auth";
}

export function rememberPage(path) {
  if (!path || path.startsWith("/auth")) return;
  try {
    sessionStorage.setItem(LAST_PAGE_KEY, path);
  } catch {}
}

// Called on the auth page. "from" wins because it names the button; the last
// page is the fallback for plain links like the navbar's.
export function signupSourceLabel(searchParams) {
  const from = (searchParams?.get?.("from") || "").replace(/[^a-z0-9-]/gi, "").slice(0, 40);
  if (from) return from;
  let last = null;
  try {
    last = sessionStorage.getItem(LAST_PAGE_KEY);
  } catch {}
  if (!last) return "direct";
  // Clinic and profile pages carry a name in the path; keep the kind of page
  // only, so the table groups cleanly and holds no one's username.
  const path = last.split("?")[0];
  if (path.startsWith("/vet/")) return "page:/vet/*";
  if (path.startsWith("/profile/")) return "page:/profile/*";
  if (path.startsWith("/pet-card/")) return "page:/pet-card/*";
  return `page:${path}`.slice(0, 80);
}

export function savePendingSource(label) {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify({ label, at: Date.now() }));
  } catch {}
}

function readPendingSource() {
  try {
    const raw = JSON.parse(localStorage.getItem(PENDING_KEY) || "null");
    // A week is plenty for someone to click the confirmation email.
    if (raw?.label && Date.now() - (raw.at || 0) < 7 * 24 * 3600 * 1000) return raw.label;
  } catch {}
  return null;
}

function clearPendingSource() {
  try {
    localStorage.removeItem(PENDING_KEY);
  } catch {}
}

// Writes the label onto a brand-new profile, once. "Brand-new" means the
// account is under two days old and has no label yet, so signing in to an old
// account never rewrites anything.
export async function applySignupSource(supabase, session) {
  if (!session?.user) return;
  const doneKey = `nh_signup_source_done_${session.user.id}`;
  try {
    if (sessionStorage.getItem(doneKey)) return;
  } catch {}
  const markDone = () => {
    try {
      sessionStorage.setItem(doneKey, "1");
    } catch {}
  };
  const label =
    readPendingSource() || session.user.user_metadata?.signup_source || null;
  if (!label) return markDone();
  const created = new Date(session.user.created_at || 0).getTime();
  if (Date.now() - created > 2 * 24 * 3600 * 1000) {
    clearPendingSource();
    return markDone();
  }
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("signup_source")
    .eq("id", session.user.id)
    .maybeSingle();
  // No column yet (SQL not run) or no profile row yet: try again next load.
  if (error || !profile) return;
  if (!profile.signup_source) {
    const { error: updateError } = await supabase
      .from("profiles")
      .update({ signup_source: label })
      .eq("id", session.user.id);
    if (updateError) return;
  }
  clearPendingSource();
  markDone();
}
