"use client";

import { ArtNoPricing, ArtSubmitPrice } from "../../../components/BrandArt";
import { useEffect, useState, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "../../../lib/supabase";
import Link from "next/link";
import {
  X,
  Check,
  Frown,
  Share2,
  Heart,
  ArrowLeft,
  ArrowUp,
  Ban,
  RefreshCw,
  Lock,
} from "lucide-react";
import PageLoader from "../../../components/PageLoader";
import { C } from "../../../lib/petTileHelpers";
import InlineSubmitPriceForm from "../../../components/InlineSubmitPriceForm";
import ReportPriceModal from "../../../components/ReportPriceModal";
import { VET_HERO_ART } from "../../../lib/palettes";
import { useDialog, smoothScroll } from "../../../lib/a11y";
import HeroBanner from "../../../components/HeroBanner";
import { heroArt } from "../../../lib/heroArt";
import { getRegion, getRegionFull } from "../../../lib/priceRegions";
import { fetchClinicPrices, fetchPriceTeaser } from "../../../lib/priceClient";
import { authHref } from "../../../lib/signupSource";

const ACCORDION_COPY = {
  4: {
    heading: "About dental pricing",
    body: "Dental pricing depends on your dog's size, age and dental health, including whether x-rays or extractions are needed.",
  },
  8: {
    heading: "About non-anesthesia dental",
    body: "Non-anesthesia dental cleaning is a surface-level cleaning performed without sedation. It does not replace a full dental procedure under anesthesia. Ask your vet whether this option is appropriate for your pet.",
  },
  5: {
    heading: "About spay pricing",
    body: "Final pricing depends on your dog's weight, age and overall health, and on any additional care needed, such as pre-anesthetic bloodwork, pain medication, or surgery for a dog that is in heat.",
  },
  6: {
    heading: "About neuter pricing",
    body: "Final pricing depends on your dog's weight, age and overall health, and on any additional care needed, such as pre-anesthetic bloodwork, pain medication, or a retained testicle.",
  },
  7: {
    heading: "About emergency fees",
    body: "This is the initial visit or urgent care fee only. It does not include treatment, diagnostics, medications, or procedures, which are billed separately based on your pet's needs.",
  },
};

const MAZE_SVG = encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80">` +
    `<line x1="0" y1="0" x2="30" y2="0" stroke="${VET_HERO_ART.blue150_a09}" stroke-width="1"/>` +
    `<line x1="50" y1="40" x2="80" y2="40" stroke="${VET_HERO_ART.blue150_a09}" stroke-width="1"/>` +
    `<line x1="0" y1="80" x2="20" y2="80" stroke="${VET_HERO_ART.blue150_a09}" stroke-width="1"/>` +
    `<line x1="60" y1="80" x2="80" y2="80" stroke="${VET_HERO_ART.blue150_a09}" stroke-width="1"/>` +
    `<line x1="0" y1="0" x2="0" y2="30" stroke="${VET_HERO_ART.blue150_a09}" stroke-width="1"/>` +
    `<line x1="30" y1="0" x2="30" y2="40" stroke="${VET_HERO_ART.blue150_a09}" stroke-width="1"/>` +
    `<line x1="80" y1="40" x2="80" y2="80" stroke="${VET_HERO_ART.blue150_a09}" stroke-width="1"/>` +
    `<line x1="20" y1="60" x2="20" y2="80" stroke="${VET_HERO_ART.blue150_a09}" stroke-width="1"/>` +
    `<line x1="60" y1="20" x2="60" y2="80" stroke="${VET_HERO_ART.blue150_a09}" stroke-width="1"/>` +
    `</svg>`,
);
const MAZE_BG = `url("data:image/svg+xml,${MAZE_SVG}")`;

// Auto-grow textarea — fits its content height as the user types AND when
// the value is set programmatically. The useEffect on [value] fixes the
// "content cut off after save / on reopen" issue, especially on mobile where
// the CSS resize handle does nothing. Forwards all other textarea props.
function formatPhone(p) {
  if (!p) return null;
  const d = p.replace(/\D/g, "");
  if (d.length === 10)
    return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.length === 11 && d[0] === "1")
    return `+1 (${d.slice(1, 4)}) ${d.slice(4, 7)}-${d.slice(7)}`;
  return p;
}
function formatPrice(low, high, type) {
  if (!low && low !== 0) return "Call for quote";
  function fmt(n) {
    const num = Number(n);
    return num % 1 === 0
      ? `$${num.toLocaleString()}`
      : `$${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (type === "starting") return `${fmt(low)}+`;
  if (type === "range" && low !== high) return `${fmt(low)}–${fmt(high)}`;
  return fmt(low);
}
function formatVerifiedDate(d) {
  if (!d) return null;
  return new Date(d).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}

// ── Region helper — determines which regional average to compare against ──────
// SOCAL_CITIES, CENTRAL_CA_CITIES, getRegion and getRegionFull live in
// lib/priceRegions.js, shared with /api/prices.
function parseHours(s) {
  if (!s) return [];
  // First try splitting by newline — handles multi-day formats
  const byNewline = s
    .split(/[\r\n]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (byNewline.length > 1) return byNewline;
  // Single line — try comma-based day splitting
  if (s.includes(",")) {
    const DAY =
      /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon-Fri|Sat-Sun|Weekday|Weekend|Emergency|Daily)/i;
    const parts = s
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    const lines = [];
    parts.forEach((part) => {
      if (DAY.test(part) || lines.length === 0) lines.push(part);
      else lines[lines.length - 1] += ", " + part;
    });
    if (lines.length > 1) return lines;
  }
  const split = s.split(
    /(?=\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b)/,
  );
  if (split.length > 1) return split.map((p) => p.trim()).filter(Boolean);
  return [s.trim()];
}
// True only when a rich-text value has words in it. The editor saves
// "<p></p>" or "<p><br></p>" when a field is cleared, and both are non-empty
// strings — so a plain truthiness check leaves an empty panel, its heading and
// its margin sitting in the pricing section with nothing in them.
// The weight band a price covers, as a reader-facing label. Prefers the
// free-text override (for tiers that aren't about weight at all — dental
// disease stages, say) and otherwise builds one from the numbers, so the
// label can never drift from what the matching actually uses.
// Returns null when the price isn't tiered, which is every price today.
// Mirrors the admin's list and order so the pills read the same on both sides.
// CareCredit lives in its own column because the sheet sync writes it; the rest
// live in two text[] columns. planRows flattens all three stores into one list,
// and a plan nobody has asked about is simply absent — a null is not a refusal
// and must never be printed as one.
const PAYMENT_PLANS = [
  "CareCredit",
  "ScratchPay",
  "Cherry",
  "Wisetack",
  "Varidi",
  "Sunbit",
];

function planRows(vet) {
  const yes = Array.isArray(vet?.payment_plans) ? vet.payment_plans : [];
  const no = Array.isArray(vet?.payment_plans_declined)
    ? vet.payment_plans_declined
    : [];
  const rows = [];
  PAYMENT_PLANS.forEach((plan) => {
    if (plan === "CareCredit") {
      if (vet?.carecredit === true) rows.push({ plan, ok: true });
      else if (vet?.carecredit === false) rows.push({ plan, ok: false });
      return;
    }
    if (yes.includes(plan)) rows.push({ plan, ok: true });
    else if (no.includes(plan)) rows.push({ plan, ok: false });
  });
  // A provider the list above has not learned yet still shows, so a value put
  // straight into the database is never silently dropped.
  yes
    .filter((p) => !PAYMENT_PLANS.includes(p))
    .forEach((plan) => rows.push({ plan, ok: true }));
  no.filter((p) => !PAYMENT_PLANS.includes(p)).forEach((plan) =>
    rows.push({ plan, ok: false }),
  );
  return rows;
}

function tierLabel(p) {
  if (p?.applies_to && String(p.applies_to).trim())
    return String(p.applies_to).trim();
  const min = p?.applies_min_lbs;
  const max = p?.applies_max_lbs;
  if (min == null && max == null) return null;
  if (min != null && max != null) return `${+min}–${+max} lbs`;
  if (min != null) return `Over ${+min} lbs`;
  return `Under ${+max} lbs`;
}

// Does this price's species cover this pet? Both sides are loose strings —
// vet_prices.species is a short admin value ("dog"), pets.species is whatever
// the owner typed ("Dog", "Dogs"). A price with no species set covers
// anything, which is how most rows are stored.
function speciesMatches(priceSpecies, petSpecies) {
  if (!priceSpecies) return true;
  const a = String(priceSpecies).toLowerCase().trim().replace(/s$/, "");
  const b = String(petSpecies || "")
    .toLowerCase()
    .trim()
    .replace(/s$/, "");
  if (!a || !b) return false;
  return a === b || a.startsWith(b) || b.startsWith(a);
}

// Is this weight inside the band? An open top band has no max. Pet weights are
// stored canonically in lbs and bands are entered in lbs, so no conversion.
function weightInBand(row, lbs) {
  if (lbs == null) return false;
  const min = row.applies_min_lbs;
  const max = row.applies_max_lbs;
  if (min == null && max == null) return false;
  if (min != null && lbs < min) return false;
  if (max != null && lbs > max) return false;
  return true;
}

// A pet that has already been spayed or neutered will never need that
// surgery again, so marking its price as "theirs" is wrong. The row itself
// stays — someone researching for another animal still wants to see it — but
// it carries no name. altered_status is "Spayed" | "Neutered" | "Intact" |
// "Unknown"; only the first two suppress, so an unknown history still matches.
function isAlreadyAltered(pet) {
  const st = pet?.altered_status;
  return st === "Spayed" || st === "Neutered";
}
function isAlterationService(row) {
  return /\b(spay|neuter)\b/i.test(row?.services?.name || "");
}

// The single test for "does this band belong to this pet", used both for
// deciding who appears in the picker and for which row gets marked. One
// function, so the two can never disagree.
function rowMatchesPet(row, pet) {
  if (!speciesMatches(row.species, pet.species)) return false;
  if (!weightInBand(row, pet.weight_value)) return false;
  if (isAlterationService(row) && isAlreadyAltered(pet)) return false;
  return true;
}

// Collapse rows to one per key, keeping the cheapest. A clinic quoting a spay
// in five weight bands holds five rows for one service; without this it would
// appear five times on the comparison chart and count five times towards its
// own regional average. Untiered services have one row and are unaffected.
function lowestBy(rows, keyFn) {
  const best = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    const cur = best.get(k);
    if (!cur || (r.price_low ?? Infinity) < (cur.price_low ?? Infinity))
      best.set(k, r);
  }
  return [...best.values()];
}

function hasText(html) {
  if (!html) return false;
  return (
    String(html)
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/g, " ")
      .trim().length > 0
  );
}

// The closing line every clinic note ends with gets its own paragraph. Notes
// edited in Admin are already split into <p> paragraphs; a note that arrives
// as plain text from the call-sheet sync is one run-on block, so split the
// closing line off here too. Line breaks in plain text become paragraphs.
const NOTE_CLOSING =
  "Prices are estimates provided by the clinic and can vary by pet, so we recommend confirming with the clinic before you book.";
function clinicNoteHtml(note) {
  const s = String(note || "").trim();
  const closingP = `<p class="vs-clinicnote-closing">${NOTE_CLOSING}</p>`;
  if (/<[a-z][^>]*>/i.test(s))
    return s.split(`<p>${NOTE_CLOSING}</p>`).join(closingP);
  const paras = [];
  let body = s;
  if (body.endsWith(NOTE_CLOSING)) {
    body = body.slice(0, -NOTE_CLOSING.length).trim();
  }
  body
    .split(/\n+/)
    .map((x) => x.trim())
    .filter(Boolean)
    .forEach((x) => paras.push(x));
  if (s.endsWith(NOTE_CLOSING)) paras.push(NOTE_CLOSING);
  return paras
    .map((x) => (x === NOTE_CLOSING ? closingP : `<p>${x}</p>`))
    .join("");
}

// True when a clinic note holds nothing but the closing line. The page then
// shows the line without the "About pricing here" heading.
function closingOnly(note) {
  const t = String(note || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return t === NOTE_CLOSING;
}

// Turns the raw vet_prices rows into what the page shows. Pulled out of the
// fetch so the initial load and the refresh-on-return below can't drift apart
// — two copies of this is two sets of rules about which prices are visible.
function derivePrices(rows) {
  // Prices flagged in_conflict have competing values under review — never
  // show a contested number publicly. Filter them out of the displayed
  // prices, and collect the affected service names to show a neutral
  // "pricing under review" note instead.
  const conflicted = rows.filter((p) => p.in_conflict);
  // Two sources can hold the same price — Susan types it in Admin and it
  // also comes through the call sheet. That's agreement, not a duplicate
  // worth printing twice, so collapse identical rows for a service.
  const seenPrice = new Set();
  const clean = rows
    .filter((p) => !p.in_conflict)
    // Sort before collapsing, so which of two identical rows survives is
    // decided rather than left to whatever order Postgres returned. A row
    // carrying a note wins: the note is the only thing that differs
    // between them, so dropping that row loses real information while
    // dropping the other loses nothing. This is why a note written in
    // Admin could vanish — the number still showed, because the row that
    // happened to win was the one without it.
    .sort((a, b) => (hasText(b.notes) ? 1 : 0) - (hasText(a.notes) ? 1 : 0))
    .filter((p) => {
      // Species is deliberately not part of this key. It used to be, and it
      // was why the same price printed twice: the sync writes sheet prices
      // with no species at all, while Admin requires one, so a $50 exam from
      // the call sheet and the same $50 exam typed in Admin had different
      // keys and both got through. This page never displays species, so two
      // rows that differ only by it are the same row as far as a reader is
      // concerned, and the second one is noise.
      const key = [
        p.service_id,
        p.price_low,
        p.price_high,
        p.price_type,
        p.call_for_quote,
      ].join("|");
      if (seenPrice.has(key)) return false;
      seenPrice.add(key);
      return true;
    });
  const reviewServiceNames = Array.from(
    new Set(conflicted.map((p) => p.services?.name).filter(Boolean)),
  );
  return { clean, reviewServiceNames };
}

// Per-price notes used to be split on " / " and printed as plain text. That
// was for the call sheet's old price-notes column, which packed several notes
// into one cell — the sync no longer reads it, and nothing writes that shape
// any more. Every note now comes from the "Public note" field on a price in
// Admin, which is the same rich-text editor as the clinic note below, so a
// note is HTML and is rendered as HTML. Printed as text it showed its own
// <p> tags the moment anyone bolded a word or pressed Enter, and showed a
// blank line when the field was cleared (hence hasText above).

// Fix #8 — renders a single hours line, handles split hours without comma
function HoursLine({ line }) {
  const splitMatch = line.match(/^([A-Za-z][^:]*:\s*)(.+?),\s*(\d.+)$/);
  if (splitMatch) {
    const day = splitMatch[1].replace(/:\s*$/, "").trim();
    const firstTime = splitMatch[2];
    const secondTime = splitMatch[3];
    return (
      <div
        style={{
          display: "flex",
          fontSize: "15px",
          fontWeight: "500",
          lineHeight: "1.7",
        }}
      >
        <span
          className="hours-day"
          style={{
            flexShrink: 0,
            fontWeight: "600",
            color: C.navyDark,
          }}
        >
          {day}:
        </span>
        <span
          style={{ display: "flex", flexDirection: "column", color: C.slate }}
        >
          <span style={{ whiteSpace: "nowrap" }}>{firstTime}</span>
          <span style={{ whiteSpace: "nowrap" }}>{secondTime}</span>
        </span>
      </div>
    );
  }
  const colonIdx = line.indexOf(":");
  if (colonIdx > -1) {
    const day = line.slice(0, colonIdx).trim();
    const time = line.slice(colonIdx + 1).trim();
    return (
      <div
        style={{
          display: "flex",
          fontSize: "15px",
          fontWeight: "500",
          lineHeight: "1.7",
        }}
      >
        <span
          className="hours-day"
          style={{
            flexShrink: 0,
            fontWeight: "600",
            color: C.navyDark,
          }}
        >
          {day}:
        </span>
        <span
          style={{ color: C.slate, whiteSpace: "nowrap", fontWeight: "500" }}
        >
          {time}
        </span>
      </div>
    );
  }
  return (
    <span
      style={{
        fontSize: "14px",
        fontWeight: 500,
        color: C.slate,
        lineHeight: "1.7",
        display: "block",
      }}
    >
      {line}
    </span>
  );
}

function HoursDisplay({ lines }) {
  if (lines.length === 0)
    return (
      <p
        style={{ fontSize: "14px", fontWeight: 500, color: C.muted, margin: 0 }}
      >
        Call for hours
      </p>
    );
  if (lines.length >= 4) {
    const mid = Math.ceil(lines.length / 2);
    return (
      <>
        {/* Desktop — two side-by-side columns */}
        <div className="hours-2col" style={{ display: "flex", gap: "0" }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "2px",
              flex: 1,
              paddingRight: "12px",
            }}
          >
            {lines.slice(0, mid).map((l, i) => (
              <HoursLine key={i} line={l} />
            ))}
          </div>
          <div
            className="hours-col-2"
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "2px",
              flex: 1,
              // No border here on purpose. The main divider between Location
              // and Hours separates two different kinds of information; this
              // one only marked where the day list happened to break, which
              // isn't a real distinction — and a second parallel vertical a
              // few hundred pixels away read as structure the card doesn't
              // have. The gap groups them well enough, and dropping the rule
              // gives the column back the width it was short of.
              paddingLeft: "20px",
            }}
          >
            {lines.slice(mid).map((l, i) => (
              <HoursLine key={i} line={l} />
            ))}
          </div>
        </div>
        {/* Mobile — single column */}
        <div
          className="hours-1col"
          style={{ display: "none", flexDirection: "column", gap: "2px" }}
        >
          {lines.map((l, i) => (
            <HoursLine key={i} line={l} />
          ))}
        </div>
      </>
    );
  }
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "2px",
      }}
    >
      {lines.map((l, i) => (
        <HoursLine key={i} line={l} />
      ))}
    </div>
  );
}

function InfoLabel({ children }) {
  return (
    <p
      style={{
        fontSize: "13px",
        fontWeight: "700",
        textTransform: "uppercase",
        letterSpacing: "0.10em",
        color: C.muted,
        margin: "0 0 10px",
      }}
    >
      {children}
    </p>
  );
}

export default function VetPage() {
  const { slug } = useParams();
  const router = useRouter();
  const [session, setSession] = useState(undefined);
  // The owner's pets, for matching a weight band to the pet in front of them.
  // Empty for signed-out visitors, and empty on any failure, which falls back
  // to showing every band unmarked.
  const [pets, setPets] = useState([]);
  const [matchPetId, setMatchPetId] = useState(null);
  const [isSaved, setIsSaved] = useState(false);
  const [saveAnimating, setSaveAnimating] = useState(false);
  const [vet, setVet] = useState(null);
  const [prices, setPrices] = useState([]);
  const [reviewServices, setReviewServices] = useState([]);
  const [loading, setLoading] = useState(true);
  // Regional average per service name, for the comparison chart. Worked out
  // on the server now (/api/prices); the page used to download the whole
  // price table to compute it.
  const [regionAvg, setRegionAvg] = useState({});
  // Signed out: how many services this clinic has prices for, their names
  // and the newest date. No numbers. null until it arrives.
  const [teaser, setTeaser] = useState(null);
  // Why prices were refused, if they were: "limit" (too many clinics in a
  // short time) or "suspended" (account suspended or banned in Admin).
  const [priceBlock, setPriceBlock] = useState(null);
  const [expandedRows, setExpandedRows] = useState({});
  const [showPricingModal, setShowPricingModal] = useState(false);
  const pricingDialogRef = useDialog(showPricingModal, () =>
    setShowPricingModal(false),
  );

  // Background scroll-lock while the pricing modal is open. Same pattern as
  // ReportPriceModal and the Profile modals. Safe here because .modal-box is
  // its own scroll container (max-height 86vh, overflow-y auto), so locking
  // the body can't trap tall modal content the way it did on CareEditor.
  useEffect(() => {
    if (!showPricingModal) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [showPricingModal]);
  const [shareConfirmed, setShareConfirmed] = useState(false);
  const [chartVisible, setChartVisible] = useState(false);
  const [showInlineSubmit, setShowInlineSubmit] = useState(false);
  // True once a price has been submitted through the form. Collapses the
  // "Visited X? / Close form" header so the form's own success card stands
  // alone instead of sitting under a stale toggle.
  const [priceSubmitted, setPriceSubmitted] = useState(false);
  const [reportingPrice, setReportingPrice] = useState(null); // {id, serviceName, serviceId, display}
  const [vetName, setVetName] = useState("");
  const [vetId, setVetId] = useState(null);
  const chartRef = useRef(null);
  const inlineSubmitRef = useRef(null);
  const submitCtaRef = useRef(null);
  const sbWidthRef = useRef(0);
  // Timestamp of the last price fetch, for throttling the refresh below.
  const lastFetchRef = useRef(Date.now());

  // Close the inline submit-price form and restore scroll to the trigger,
  // so the user isn't left stranded at the bottom of the page.
  function closeSubmitForm() {
    setShowInlineSubmit(false);
    setPriceSubmitted(false);
    setTimeout(() => {
      if (!submitCtaRef.current) return;
      const top =
        submitCtaRef.current.getBoundingClientRect().top + window.scrollY - 120;
      window.scrollTo({ top, behavior: smoothScroll() });
    }, 50);
  }

  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid) {
      setPets([]);
      setMatchPetId(null);
      return;
    }
    let cancelled = false;
    const load = () => {
      supabase
        .from("pets")
        .select("id, name, species, weight_value, altered_status")
        .eq("owner_id", uid)
        .then(({ data }) => {
          if (!cancelled && data) setPets(data);
        });
    };
    load();
    // A weight changed on the profile and then navigated back to here would
    // otherwise sit stale until a hard reload, because this page's copy of the
    // pets was fetched once. Reloading on return keeps it honest.
    const onFocus = () => {
      if (document.visibilityState === "visible") load();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [session?.user?.id]);

  useEffect(() => {
    sbWidthRef.current =
      window.innerWidth - document.documentElement.clientWidth;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => subscription.unsubscribe();
  }, []);

  // The clinic record is public — anon can read active vets — so this runs
  // for everyone. It does not end the loading state; the price effect below
  // does, on every path. Ending it here would render the Pricing card before
  // the prices arrive, where it would say "No prices yet for this clinic" and
  // then correct itself.
  useEffect(() => {
    async function fetchVet() {
      const { data: vetData } = await supabase
        .from("vets")
        .select("*")
        .eq("slug", slug)
        .single();
      setVet(vetData);
      if (vetData) {
        setVetName(vetData.name);
        setVetId(vetData.id);
      } else {
        // No such clinic. Nothing left to wait for — show the not-found card.
        setLoading(false);
      }
    }
    fetchVet();
  }, [slug]);

  // Prices are account-only. Two separate reasons this waits:
  //   1. session === undefined means the session check hasn't returned yet.
  //      Firing now races the auth token restore, so a signed-in visitor on a
  //      hard refresh could send it unauthenticated and get an empty set back
  //      — which reads on screen as "this clinic has no prices". That used to
  //      be harmless because anon could read prices. It isn't any more.
  //   2. A signed-out visitor never sends it at all. RLS returns nothing
  //      either way, but not asking is what makes the gate real: before this,
  //      every price on the page was in the DOM under a CSS blur.
  useEffect(() => {
    if (session === undefined || !vetId) return;
    if (!session) {
      setPrices([]);
      setReviewServices([]);
      setRegionAvg({});
      setLoading(false);
      // What a signed-out visitor may know: that prices exist, for which
      // services, and how recent. Fetched after the page shows, so it never
      // holds the page up; until it lands the gate looks as it always did.
      let cancelled = false;
      fetchPriceTeaser(vetId).then((t) => {
        if (!cancelled && t.ok) setTeaser(t);
      });
      return () => {
        cancelled = true;
      };
    }
    let cancelled = false;
    async function fetchPrices() {
      // Through /api/prices. vet_prices is admin-only now, and this page used
      // to read the entire table (every clinic, every column, internal notes
      // included) just to work out the regional averages. The route returns
      // this clinic's rows with public columns only, plus the averages for
      // its region, and counts the clinic against the account's daily limit.
      const res = await fetchClinicPrices(vetId);
      if (cancelled) return;
      if (res.status === 429) setPriceBlock("limit");
      else if (res.status === 403) setPriceBlock("suspended");
      else if (!res.ok)
        console.error("clinic prices failed:", res.status, res.error);
      const { clean, reviewServiceNames } = derivePrices(res.rows || []);
      setPrices(clean);
      setReviewServices(reviewServiceNames);
      setRegionAvg(res.regionAvg || {});
      setLoading(false);
    }
    fetchPrices();
    return () => {
      cancelled = true;
    };
    // Keyed on the account, not the session object, which changes on every
    // token refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session === undefined ? undefined : (session?.user?.id ?? null), vetId]);

  // Prices change in Admin while this page is already open — a note gets
  // added, a number gets corrected — and the fetch above only ever runs once
  // per visit, so the page kept showing what it loaded with until someone
  // thought to reload it. Refetch when the tab comes back to the front.
  //
  // visibilitychange rather than focus: focus also fires when devtools opens
  // or a dialog closes, which is what made the Admin page jump around.
  //
  // Only this vet's record and its own prices. The all-prices query behind
  // the regional averages reads the whole table, and an average over
  // thousands of rows doesn't move enough to be worth repeating.
  //
  // No setLoading here on purpose — flipping it would replace the page with
  // the loader every time you came back to the tab.
  useEffect(() => {
    if (!slug) return;
    // Signed out there are no prices on the page to refresh, and the query
    // would come back empty now that anon can't read vet_prices — so don't
    // even attach the listener.
    if (!session) return;
    async function refresh() {
      const { data: vetData } = await supabase
        .from("vets")
        .select("*")
        .eq("slug", slug)
        .single();
      if (!vetData) return;
      // Averages aren't refetched: they barely move between visits. Opening
      // the same clinic again doesn't count against the daily limit.
      const res = await fetchClinicPrices(vetData.id, { averages: false });
      setVet(vetData);
      if (!res.ok) return;
      const { clean, reviewServiceNames } = derivePrices(res.rows || []);
      setPrices(clean);
      setReviewServices(reviewServiceNames);
    }
    function onVisible() {
      if (document.visibilityState !== "visible") return;
      // Throttled, so flicking between tabs doesn't re-query on every switch.
      // Short, because the point is that a save in Admin shows up when you
      // come back here, not a minute later.
      if (Date.now() - lastFetchRef.current < 3000) return;
      lastFetchRef.current = Date.now();
      refresh();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [slug, session]);

  useEffect(() => {
    if (!session || !vet) return;
    supabase
      .from("saved_vets")
      .select("id")
      .eq("user_id", session.user.id)
      .eq("vet_id", vet.id)
      .maybeSingle()
      .then(({ data }) => setIsSaved(!!data));
  }, [session, vet]);

  useEffect(() => {
    if (!chartRef.current || loading) return;
    const obs = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setChartVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    obs.observe(chartRef.current);
    return () => obs.disconnect();
  }, [loading]);

  async function toggleSave() {
    if (!session) {
      router.push(authHref({ from: "vet-save" }));
      return;
    }
    setSaveAnimating(true);
    setTimeout(() => setSaveAnimating(false), 400);
    if (isSaved) {
      await supabase
        .from("saved_vets")
        .delete()
        .eq("user_id", session.user.id)
        .eq("vet_id", vet.id);
      setIsSaved(false);
    } else {
      await supabase
        .from("saved_vets")
        .insert({ user_id: session.user.id, vet_id: vet.id });
      setIsSaved(true);
    }
  }
  async function handleShare() {
    const url = window.location.href;
    if (navigator.share) {
      await navigator.share({
        title: vet.name,
        text: `Check out ${vet.name} on Nehalyn`,
        url,
      });
    } else {
      await navigator.clipboard.writeText(url);
      setShareConfirmed(true);
      setTimeout(() => setShareConfirmed(false), 2000);
    }
  }
  function toggleRow(id) {
    setExpandedRows((prev) => ({ [id]: !prev[id] }));
  }

  const lastVerified =
    prices.length > 0
      ? prices
          .filter((p) => p.created_at)
          .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0]
          ?.created_at
      : null;
  const returnUrl =
    typeof window !== "undefined" ? window.location.pathname : `/vet/${slug}`;
  // The chart compares one number per service against the regional average,
  // so a tiered service contributes its cheapest band and nothing else.
  const chartSourcePrices = lowestBy(
    prices,
    (p) => p.services?.name || `svc:${p.service_id}`,
  );
  const visibleChartPrices = chartSourcePrices.filter((price) => {
    if (price.price_type === "starting") return false;
    const vp = price.price_low || price.price_paid;
    // regionAvg already leaves out service 8 and "starting at" prices, and
    // counts each clinic once (see buildRegionAverages in lib/priceAccess).
    return vp && regionAvg[price.services?.name] != null;
  });
  const pricedRows = prices.filter((p) => p.price_low !== null);
  // Signed out, blur the list only when there is something behind it. Until
  // the teaser answers we don't know, so keep the gate as it always looked;
  // a clinic with no prices then gets the honest "No prices yet" card rather
  // than a blurred list implying numbers we don't have.
  const showGate = !session && (teaser ? teaser.count > 0 : true);

  // Grouped for reading, not in whatever order they came back. Order comes
  // from services.sort_order in the database, so Susan can reorganise without
  // a deploy. Anything without a category falls to the end under "Other
  // services" rather than disappearing.
  const pricedGroups = (() => {
    const map = new Map();
    for (const row of pricedRows) {
      const cat = row.services?.category || "Other services";
      if (!map.has(cat)) {
        map.set(cat, {
          name: cat,
          order: row.services?.sort_order ?? 900,
          rows: [],
        });
      }
      map.get(cat).rows.push(row);
    }
    return [...map.values()]
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
      .map((g) => ({
        ...g,
        rows: g.rows.sort(
          (a, b) =>
            (a.services?.name || "").localeCompare(b.services?.name || "") ||
            (a.applies_min_lbs ?? -1) - (b.applies_min_lbs ?? -1),
        ),
      }));
  })();

  // ── Matching a weight band to the owner's pet ────────────────────────
  // Only tiered rows can be matched, and only against a pet whose weight is
  // on file. Everything here resolves to an empty set for signed-out
  // visitors, for pets with no weight, and for clinics with no tiers — in
  // which case the page renders exactly as it does without any of this.
  const tieredRows = pricedRows.filter(
    (p) => p.applies_min_lbs != null || p.applies_max_lbs != null,
  );
  const matchablePets = pets.filter(
    (pet) =>
      pet.weight_value != null &&
      tieredRows.some((row) => rowMatchesPet(row, pet)),
  );
  // One qualifying pet is unambiguous, so it's used without asking. More than
  // one has no right answer — a cat and a Great Dane want different rows — so
  // nothing is marked until the owner picks, rather than guessing silently.
  const activePet =
    matchablePets.length === 1
      ? matchablePets[0]
      : matchablePets.find((p) => p.id === matchPetId) || null;

  const matchedIds = new Set();
  if (activePet) {
    const byService = new Map();
    for (const row of tieredRows) {
      if (!rowMatchesPet(row, activePet)) continue;
      const key = row.services?.name || `svc:${row.service_id}`;
      const cur = byService.get(key);
      // Clinic bands usually share their edges — 0–25 then 25–45 — so a 25 lb
      // dog sits in two. Take the higher band: quoting above the real price is
      // a smaller failure than quoting below it.
      if (!cur || (row.applies_min_lbs ?? -1) > (cur.applies_min_lbs ?? -1))
        byService.set(key, row);
    }
    for (const r of byService.values()) matchedIds.add(r.id);
  }

  if (loading) return <PageLoader message="Loading vet profile…" />;
  if (!vet)
    return (
      <div
        style={{
          minHeight: "calc(100vh - 64px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div style={{ textAlign: "center" }}>
          <div
            style={{
              marginBottom: "12px",
              color: C.muted,
              display: "flex",
              justifyContent: "center",
            }}
          >
            <Frown size={32} strokeWidth={2} />
          </div>
          <h1
            style={{
              color: C.muted,
              fontSize: "15px",
              fontWeight: 500,
              margin: "0 0 1em",
            }}
          >
            Vet not found.
          </h1>
          <Link
            href="/vets"
            className="nav-link-dark"
            style={{
              color: C.terracotta700,
              fontSize: "14px",
              fontWeight: "700",
            }}
          >
            <ArrowLeft
              size={14}
              strokeWidth={2.4}
              style={{ marginRight: "4px", verticalAlign: "middle" }}
            />
            Back to all vets
          </Link>
        </div>
      </div>
    );

  const hoursLines = parseHours(vet?.hours || "");
  const locationLine = [
    vet?.neighborhood &&
    vet?.neighborhood.trim().toLowerCase() !==
      (vet?.city || "").trim().toLowerCase()
      ? vet?.neighborhood
      : null,
    vet?.city,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <style>{`
        @keyframes heartPop{0%{transform:scale(1)}40%{transform:scale(1.5)}70%{transform:scale(0.85)}100%{transform:scale(1)}}
        .price-gate-wrap{position:relative}
        .price-gate-wrap.gated{padding:10px 0 20px}
        .price-gate-wrap.gated .price-gate-inner{filter:blur(6px);pointer-events:none;user-select:none}
        .price-gate-overlay{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;z-index:2;padding:0 16px}
        .price-gate-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;background:var(--color-navy-dark);color:var(--color-white);border:2px solid var(--color-navy-dark);border-radius:12px;padding:11px 22px;font-size:15px;font-weight:700;font-family:var(--font-urbanist,'Urbanist',sans-serif);cursor:pointer;text-decoration:none;box-shadow:0 4px 16px rgb(var(--color-navy-dark-rgb) / 0.22);transition:background 0.15s,color 0.15s}
        @media (hover: hover) { .price-gate-btn:hover {background:var(--color-white);color:var(--color-navy-dark);border:2px solid var(--color-navy-dark)} }
        @media(max-width:768px){.price-gate-btn{width:100%}}
        .save-btn{background:none;border:none;cursor:pointer;padding:0;line-height:1;transition:transform 0.1s;display:inline-flex;align-items:center;position:relative;}
        .save-btn::after{content:"";position:absolute;inset:-12px;}
        @media (hover: hover) { .save-btn:hover {transform:scale(1.15);} }
        .save-animating{animation:heartPop 0.4s ease forwards;}
        .acc-wrap{display:grid;grid-template-rows:0fr;opacity:0;transition:grid-template-rows 0.38s cubic-bezier(0.4,0,0.2,1),opacity 0.3s ease;}
        .acc-wrap.open{grid-template-rows:1fr;opacity:1;}
        .acc-inner{overflow:hidden; margin-top: 15px;}
        .expand-btn{position:relative;width:28px;height:28px;border-radius:50%;border:2px solid ${C.terracotta};background:transparent;color:${C.terracotta};cursor:pointer;padding:0;display:flex;align-items:center;justify-content:center;flex-shrink:0;transition:background 0.2s,color 0.2s;outline:none;}
        .expand-btn.is-open {background:${C.terracotta700};color:var(--color-white);}
        @media (hover: hover) { .expand-btn:hover {background:${C.terracotta700};color:var(--color-white);} }
        @media (hover: hover) { .expand-btn.is-open:hover {background:var(--color-terracotta-700);border-color:var(--color-terracotta-700);} }
        .expand-btn::after{content:"";position:absolute;inset:-8px;}
        .expand-icon{width:10px;height:10px;display:block;flex-shrink:0;transition:transform 0.3s cubic-bezier(0.4,0,0.2,1);user-select:none;}
        .expand-icon.open{transform:rotate(45deg);}
        /* Pills in the Details section. Shape, size and border thickness live
           here so they can be targeted in one place; only the state colours
           stay inline, since they depend on the vet's data. */
        .vs-detail-pill{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;font-size:13px;font-weight:700;border:var(--pill-border-w,2px) solid transparent;width:fit-content;}
        .vs-detail-div{flex:0 0 100%;height:1px;background:${C.border};margin:3px 0;}
        .report-price-btn{background:none;border:none;color:${C.muted};font-size:13px;font-weight:600;cursor:pointer;padding:14px 0px 14px 10px;text-decoration:underline;font-family:inherit;transition:color 0.15s;}
        @media (hover: hover) { .report-price-btn:hover {color:${C.terracotta700};} }
        .price-row{padding:16px 0 0;}
        /* Canonical modal backdrop: navy 55% + 4px blur. Same treatment as
           pp-modal-backdrop (Profile), pce-modal-overlay (Care) and
           ucm-backdrop (UnsavedChanges). This one was still on plain black. */
        .modal-overlay{position:fixed;inset:0;background:rgb(var(--color-navy-dark-rgb) / 0.55);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;z-index:1000;padding:20px;}
        .modal-box{background:var(--color-white);border-radius:18px;padding:30px 20px;max-width:440px;width:100%;max-height:86vh;overflow-y:auto;box-shadow:0 30px 60px rgb(var(--color-black-rgb) / 0.4);position:relative;}
        .modal-close{position:absolute;top:14px;right:14px;width:36px;height:36px;border:none;background:transparent;color:${C.muted};cursor:pointer;border-radius:8px;display:flex;align-items:center;justify-content:center;transition:background 0.15s,color 0.15s;z-index:10;}
        @media (hover: hover) { .modal-close:hover {background:${C.cream};color:${C.navyDark};} }
        .share-btn{background:none;border:none;cursor:pointer;color:${C.muted};font-size:13px;font-weight:600;display:inline-flex;align-items:center;gap:5px;padding:0;transition:color 0.15s;position:relative;}
        /* Hit areas extended with pseudo-elements so the 44px target is
           met without changing any spacing. */
        .share-btn::after{content:"";position:absolute;inset:-14px -10px;}
        @media (hover: hover) { .share-btn:hover {color:${C.slate};} }
        .submit-cta-btn{padding:0 20px;height:42px;background:${C.terracotta600};color:var(--color-white);border-radius:12px;font-size:15px;font-weight:700;cursor:pointer;white-space:nowrap;flex-shrink:0;transition:background 0.2s,color 0.2s;border:2px solid ${C.terracotta600};font-family:var(--font-urbanist,'Urbanist',sans-serif);display:inline-flex;align-items:center;justify-content:center;}
        @media (hover: hover) { .submit-cta-btn:hover {background:var(--color-white);color:${C.terracotta700};} }
        /* No prices yet, and the near-empty case. Tiled icon on the page's
           own cream, copy that says why rather than just what. */
        .vs-teaser{margin:0 0 12px;font-size:15px;font-weight:500;color:${C.slate};line-height:1.5;}
        .vs-teaser strong{display:block;color:${C.navyDark};font-weight:700;}
        .vs-teaser-date{display:block;}
        .vs-noprice{text-align:center;padding:28px 20px 32px;max-width:460px;margin:0 auto;}
        .vs-noprice-title{margin:0 0 8px;font-size:18px;font-weight:800;color:${C.navyDark};line-height:1.35;}
        .vs-noprice-body{margin:0;font-size:15px;font-weight:500;color:${C.muted};line-height:1.6;}
        /* Set apart, because it addresses a different reader. The two lines
           above answer someone who wants a price now; this speaks to someone
           who has already been and could add one. Run together they read as a
           deflection — a favour asked right after saying no. */
        .vs-noprice-invite{margin:20px auto 0;padding-top:16px;border-top:1px solid ${C.border};max-width:340px;font-size:14px;font-weight:500;color:${C.muted};line-height:1.6;}
        /* Group headings. Quiet — they organise the list rather than
           competing with the service names and prices under them. */
        .vs-pricegroup{margin-top:22px;}
        .vs-pricegroup:first-of-type{margin-top:4px;}
        /* Navy, and bigger than the service names beneath it. The colour was
           never the problem — at 14px against 16px service names, the heading
           read as weaker body text however it was coloured. */
        .vs-pricegroup-h{margin:0 0 4px;font-size:18px;font-weight:800;letter-spacing:0.02em;text-transform:uppercase;color:${C.navyDark};}
        .vs-section-h{margin:0 0 4px;font-size:22px;font-weight:800;color:${C.navyDark};font-family:var(--font-urbanist,system-ui);}
        .vs-service-name{font-size:16px;font-weight:600;color:${C.navyDark};overflow-wrap:break-word;}
        /* The note a clinic gave for one price — "exam fee waived on a first
           visit", "includes the take-home medication". Sits under the service
           name it belongs to, quieter than it, and no panel: it reads as part
           of the row rather than an aside attached to it. Rich text from
           Admin, so its paragraphs and lists need sizing explicitly to be
           targetable at all. */
        .vs-pricenote{margin:2px 0 0;max-width:710px;font-size:15px;font-weight:500;color:${C.muted};line-height:1.55;overflow-wrap:break-word;}
        .vs-pricenote p{margin:0 0 6px;font-size:15px;line-height:1.55;}
        .vs-pricenote p:last-child{margin:0;}
        .vs-pricenote ul,.vs-pricenote ol{margin:4px 0 0;padding-left:20px;}
        .vs-pricenote li{font-size:15px;line-height:1.55;}
        .vs-pricenote strong{font-weight:700;color:${C.slate};}
        .vs-pricenote a{color:${C.terracotta};text-decoration:underline;}
        /* Matches the per-service note panels — same surface, radius, padding
           and label treatment — so it belongs to the page rather than sitting
           on it. Separated by a rule and more space above, because it's about
           the whole list rather than the price it happens to follow. */
        .vs-clinicnote{margin:0 0 18px;padding:0 0 20px;background:var(--color-white);border-radius:10px;}
        .vs-clinicnote-h{margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:0.10em;text-transform:uppercase;color:${C.muted};}
        .vs-clinicnote-body {
          margin:0;
          font-size:15px;
          font-weight:500;
          color:${C.navyDark};
          line-height:1.6;
          max-width:85ch;
        }
        /* The note is rich text from Admin, so its paragraphs are real <p>
           elements — they need the size set explicitly to be targetable. */
        .vs-clinicnote-body p{margin:0 0 8px;font-size:15px;line-height:1.6;}
        .vs-clinicnote-body p:last-child{margin:0;}
        .vs-clinicnote-body p.vs-clinicnote-closing{margin-top:0px;font-style:italic;font-weight:400;color:${C.slate};}
        /* The weight band beside a tiered service name. Muted and smaller, so
           a repeated "Spay" reads as one service in bands rather than five
           unrelated rows. Inline, so it wraps under a long name on a phone. */
        .vs-tier-band{display:inline-block;margin-left:8px;font-size:14px;font-weight:700;color:${C.muted};white-space:nowrap;}
        /* Pet picker above the price list. Only rendered when the owner has
           more than one pet that could match a band here. */
        .vs-petmatch{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;margin:0 0 20px;}
        .vs-petmatch-label{font-size:14px;font-weight:600;color:${C.muted};}
        .vs-petmatch-single{margin:0 0 20px;font-size:14px;font-weight:600;color:${C.muted};}
        .vs-petmatch-single strong{font-weight:700;color:${C.navyDark};}
        .vs-petmatch-opts{display:flex;flex-wrap:wrap;gap:8px;}
        .vs-petmatch-btn{display:inline-flex;align-items:center;padding:7px 14px;border-radius:999px;border:var(--pill-border-w,2px) solid var(--color-border-strong);background:var(--color-white);font-size:14px;font-weight:700;color:${C.navyDark};cursor:pointer;font-family:inherit;line-height:initial;transition:background 0.18s,color 0.18s,border-color 0.18s;}
        @media (hover: hover) { .vs-petmatch-btn:hover{border-color:${C.navyDark};} }
        .vs-petmatch-btn.is-on{background:${C.navyDark};color:var(--color-white);border-color:${C.navyDark};}
        /* The pet's name on the band that fits them. A chip rather than a row
           tint: the rows have no horizontal padding of their own, so a
           background would need negative margins and would fight the dividers. */
        .vs-petmatch-tag{display:inline-flex;align-items:center;margin:8px 0 0;padding:4px 10px;border-radius:999px;font-size:13px;font-weight:700;line-height:initial;background:#fef8ec;color:#8b6914;border:var(--pill-border-w,2px) solid rgba(139,105,20,0.22);white-space:nowrap;}
        .vs-check-link{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:0 20px;height:42px;border-radius:12px;border:2px solid ${C.terracotta};background:var(--color-white);color:${C.terracotta700};font-size:15px;font-weight:700;text-decoration:none;font-family:var(--font-urbanist,'Urbanist',sans-serif);transition:background 0.2s,color 0.2s;}
        @media (hover: hover) { .vs-check-link:hover {background:${C.terracotta700};color:var(--color-white);} }
        .toaster-create-btn{display:block;padding:14px;background:${C.terracotta600};color:var(--color-white);border:2px solid ${C.terracotta600};border-radius:12px;font-size:15px;font-weight:700;text-decoration:none;text-align:center;transition:background 0.18s,color 0.18s;}
        @media (hover: hover) { .toaster-create-btn:hover {background:var(--color-white);color:${C.terracotta700};} }
        .toaster-signin-btn{display:block;padding:14px;background:transparent;color:${C.navyDark};border:2px solid ${C.navyDark};border-radius:12px;font-size:15px;font-weight:700;text-decoration:none;text-align:center;transition:background 0.18s,color 0.18s;}
        @media (hover: hover) { .toaster-signin-btn:hover {background:${C.navyDark};color:var(--color-white);} }
        .chart-row-header{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;gap:8px;}

        /* Header */
        .vet-header{background:${C.navyDark};min-height:393px;padding:80px 0 88px;position:relative;overflow:hidden;box-sizing:border-box;border-bottom:1px solid rgb(var(--color-white-rgb) / 0.07);}

        /* Info strip */
        /* Two things here.
           minmax(0,…) rather than plain 0.85fr: a bare fraction resolves to
           minmax(auto,…), whose auto minimum lets a column outgrow its share
           when its content is wide. The Hours column did exactly that and
           dragged the divider left of centre while the narrow Call/Details row
           kept its line at 50% — that mismatch is why the two verticals didn't
           line up.
           And the split is 0.85/1.15, not even: Hours holds two sub-columns of
           day plus time and genuinely needs more room than an address does.
           Giving it that room is better than shrinking the type to fit. Both
           rows use the identical template, so the dividers still land on the
           same line. */
        .info-2col{display:grid;grid-template-columns:minmax(0,0.85fr) minmax(0,1.15fr);}
        /* Vertical divider — absolute, doesn't span full cell height */
        /* Day label width. 83/88 everywhere by default — the first column holds
           Wednesday, the longest day name, and needs the room.
           The second column only ever holds Friday, Saturday and Sunday, so on
           desktop it can run narrower and give those pixels back to the times
           beside it. Scoped to that column rather than to the breakpoint alone:
           applying it to both columns clipped Wednesday. */
        .hours-day{width:83px;min-width:88px;}
        @media(min-width:769px){
          .hours-col-2 .hours-day{width:73px;min-width:71px;}
        }
        .v-div{position:absolute;right:0;top:20px;bottom:20px;width:1px;background:${C.border};}
        /* Divider row — two floating lines on desktop, one on mobile */
        .info-div-row{display:grid;grid-template-columns:minmax(0,0.85fr) minmax(0,1.15fr);padding:0;}
        .info-div-left{padding:0 20px;}
        .info-div-right{padding:0 20px;}
        /* Mobile-only divider — shown only when stacked */
        .info-mob-div{display:none;height:1px;background:${C.border};margin:0 20px;}
        .vs-call-col{padding-bottom:20px!important;}

        @media(max-width:768px){
          /* Back to an even split. Hours switches to its single-column list at
             this width, so it no longer needs the extra room the desktop ratio
             gives it, and an even split keeps the two sides balanced. Both rows
             change together so the dividers stay on the same line. */
          .info-2col{grid-template-columns:minmax(0,1fr) minmax(0,1fr);}
          .info-div-row{grid-template-columns:minmax(0,1fr) minmax(0,1fr);}
          .vet-header{min-height:338px;padding:80px 0 88px;}
          /* .info-2col, .v-div, .info-div-row and .info-div-right stay
             two-column here — see the 640 block below. A tablet has room for
             the 2x2 and stacking it wasted most of the width. */
          /* Mobile-only dividers stay hidden until the grid actually stacks,
             at 640 below — showing them here would draw a divider across a
             layout that still has two columns. */
          /* Hours columns */
          .hours-2col{display:none!important;}
          .hours-1col{display:flex!important;}
          /* Price badge */
          .chart-row-header{flex-direction:column;align-items:flex-start;gap:6px;}
          /* Submit */
          .submit-cta-btn{width:100%;box-sizing:border-box;padding:14px;}
          .vs-check-link{width:100%;box-sizing:border-box;}
          .submit-cta-wrap{flex-direction:column!important;}
          .form-2col{grid-template-columns:1fr!important;}
          .seg-group{flex-wrap:wrap!important;}
        }
        /* The info card stacks here rather than at 768. A tablet has the width
           for the 2x2 — address top-left, call bottom-left, hours top-right,
           details bottom-right — and collapsing it at 768 left a single narrow
           column with most of the screen empty. Hours switches to its own
           single column at 768 above, so the two sides stay balanced in the
           640–768 band where the columns are narrower. */
        @media(max-width:640px){
          .info-2col{grid-template-columns:1fr;}
          /* Stacked: the divider under Call does the spacing; Details follows. */
          .vs-call-col{padding-bottom:0!important;}
          .v-div{display:none;}
          .info-div-row{grid-template-columns:1fr;}
          .info-div-right{display:none;}
          .info-mob-div{display:block;}
        }

        @media(max-width:375px){}
      
   
        /* Both pricing links: terracotta with an underline, going navy on
           hover. These are buttons, not anchors, so the global link rules
           don't reach them — the colour has to be stated here. */
        .vs-price-link {
          color: ${C.terracotta700};
          text-decoration: underline;
          transition: color 0.15s;
        }
        @media (hover: hover) { .vs-price-link:hover { color: ${C.navyDark}; text-decoration: underline; } }
      `}</style>

      {/* Pricing modal */}
      {showPricingModal && (
        <div
          className="modal-overlay"
          onClick={() => setShowPricingModal(false)}
        >
          <div
            className="modal-box"
            ref={pricingDialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="How pricing works"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close"
              onClick={() => setShowPricingModal(false)}
              aria-label="Close"
              type="button"
            >
              <X size={22} strokeWidth={2.2} />
            </button>
            <h2
              style={{
                margin: "0 0 16px",
                fontSize: "17px",
                fontWeight: "800",
                color: C.navyDark,
                fontFamily: "var(--font-urbanist,system-ui)",
                paddingRight: "40px",
                textWrap: "balance",
              }}
            >
              About our pricing data
            </h2>
            <p
              style={{
                margin: 0,
                fontSize: "15px",
                fontWeight: 500,
                color: C.slate,
                lineHeight: "1.7",
                textWrap: "pretty",
              }}
            >
              {/* &nbsp; keeps "before you book." together so the last line is
                  never a single word. */}
              These are verified prices and estimates to help you plan with
              confidence. They aren&apos;t formal quotes. Costs can vary by pet
              and visit, so we recommend confirming with the clinic
              before&nbsp;you&nbsp;book.
            </p>
          </div>
        </div>
      )}

      {/* Illustrated banner once vet-page art exists (lib/heroArt.js);
          until then the current maze header below. */}
      {heroArt("listing") ? (
        <HeroBanner art={heroArt("listing")} variant="listing">
          {/* The other banners have a small label above the headline. This
              page has none, so its headline sat about 30px higher than theirs.
              An invisible label of the same size keeps the headline on the
              same line as every other page, at every screen size. */}
          <p
            className="hb-eyebrow"
            aria-hidden="true"
            style={{ visibility: "hidden" }}
          >
            &nbsp;
          </p>
          <h1
            className="hb-h1"
            style={{ overflowWrap: "break-word", marginBottom: "10px" }}
          >
            {vet.name.replace(/ (\S+)$/, "\u00A0$1")}
          </h1>
          {locationLine && (
            <p className="hb-lede" style={{ marginBottom: "10px" }}>
              {locationLine}
            </p>
          )}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              flexWrap: "wrap",
            }}
          >
            {(typeof vet.vet_type === "string"
              ? vet.vet_type
                  .replace(/[\[\]"']/g, "")
                  .split(",")
                  .map((t) => t.trim())
              : Array.isArray(vet.vet_type)
                ? vet.vet_type.map((t) =>
                    String(t)
                      .replace(/[\[\]"']/g, "")
                      .trim(),
                  )
                : []
            )
              .filter(Boolean)
              .map((t) => (
                <span
                  key={t}
                  style={{
                    fontSize: "13px",
                    fontWeight: "700",
                    background: "rgb(var(--color-navy-dark-rgb) / 0.7)",
                    color: C.gold,
                    padding: "4px 11px",
                    borderRadius: "20px",
                    border: "2px solid rgb(var(--color-gold-rgb) / 0.35)",
                  }}
                >
                  {t}
                </span>
              ))}
          </div>
        </HeroBanner>
      ) : (
        <div className="vet-header">
          <div
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              zIndex: 0,
              backgroundImage: MAZE_BG,
              backgroundSize: "80px 80px",
              backgroundRepeat: "repeat",
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              zIndex: 1,
              background:
                "radial-gradient(ellipse 72% 80% at 50% 50%, rgb(var(--color-navy-dark-rgb) / 0.2) 0%, rgb(var(--color-navy-deeper-rgb) / 0.78) 100%)",
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              zIndex: 1,
              background:
                "linear-gradient(to right, rgb(var(--color-navy-deeper-rgb) / 0.68) 0%, transparent 28%, transparent 72%, rgb(var(--color-navy-deeper-rgb) / 0.68) 100%)",
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              zIndex: 1,
              background:
                "linear-gradient(to bottom, rgb(var(--color-navy-deeper-rgb) / 0.55) 0%, transparent 30%)",
            }}
          />
          {/* HIW/Contact style dark vignette — no gold */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              zIndex: 2,
              background:
                "radial-gradient(ellipse 75% 85% at 50% 50%, rgb(var(--color-navy-mid-rgb) / 0.5) 0%, rgb(var(--color-navy-dark-rgb) / 0) 45%, rgb(var(--color-navy-deeper-rgb) / 0.6) 80%, rgb(var(--color-navy-deeper-rgb) / 0.85) 100%)",
            }}
          />

          <div
            className="pp-container"
            style={{ position: "relative", zIndex: 3 }}
          >
            {/* Same 900px measure as the body below, so the page keeps one
             content edge at every width. Without it the hero title sits at
             24px while the content card starts at 62px (1024) or 190px
             (1280). */}
            <div className="pp-container-text">
              <div style={{ height: "31px" }} />
              <h1
                style={{
                  margin: "0 0 10px",
                  fontSize: "clamp(30px,5.5vw,56px)",
                  fontWeight: "800",
                  color: "var(--color-white)",
                  fontFamily: "var(--font-urbanist,'Urbanist',sans-serif)",
                  letterSpacing: "-0.025em",
                  lineHeight: "1.05",
                  overflowWrap: "break-word",
                  wordBreak: "break-word",
                }}
              >
                {vet.name}
              </h1>
              {locationLine && (
                <p
                  style={{
                    margin: "0 0 16px",
                    fontSize: "17px",
                    fontWeight: 500,
                    color: "rgb(var(--color-white-rgb) / 0.6)",
                    overflowWrap: "break-word",
                  }}
                >
                  {locationLine}
                </p>
              )}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  flexWrap: "wrap",
                }}
              >
                {(typeof vet.vet_type === "string"
                  ? vet.vet_type
                      .replace(/[\[\]"']/g, "")
                      .split(",")
                      .map((t) => t.trim())
                  : Array.isArray(vet.vet_type)
                    ? vet.vet_type.map((t) =>
                        String(t)
                          .replace(/[\[\]"']/g, "")
                          .trim(),
                      )
                    : []
                )
                  .filter(Boolean)
                  .map((t) => (
                    <span
                      key={t}
                      style={{
                        fontSize: "13px",
                        fontWeight: "700",
                        background: "rgb(var(--color-gold-rgb) / 0.16)",
                        color: C.gold,
                        padding: "4px 11px",
                        borderRadius: "20px",
                        border: "2px solid rgb(var(--color-gold-rgb) / 0.28)",
                      }}
                    >
                      {t}
                    </span>
                  ))}
                {vet.ownership && (
                  <span
                    style={{
                      fontSize: "13px",
                      fontWeight: "700",
                      background: "rgb(var(--color-white-rgb) / 0.07)",
                      color: "rgb(var(--color-white-rgb) / 0.5)",
                      padding: "4px 11px",
                      borderRadius: "20px",
                      border: "2px solid rgb(var(--color-white-rgb) / 0.12)",
                    }}
                  >
                    {vet.ownership?.startsWith("Other:")
                      ? vet.ownership.replace("Other: ", "")
                      : vet.ownership}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── CONTENT ── */}
      <div style={{ background: C.cream }}>
        <div
          className="pp-container"
          style={{
            paddingTop: "24px",
            paddingBottom: "80px",
            boxSizing: "border-box",
          }}
        >
          <div className="pp-container-text">
            <div style={{ marginBottom: "20px" }}>
              <Link
                href="/vets"
                className="nav-link-dark"
                style={{
                  fontSize: "13px",
                  fontWeight: "600",
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                <ArrowLeft
                  size={14}
                  strokeWidth={2.4}
                  style={{ marginRight: "4px", verticalAlign: "middle" }}
                />
                Back to all vets
              </Link>
            </div>

            {/* ── INFO STRIP ──
               Desktop: 2-col grid
               - Vertical divider: absolute, top/bottom inset so it floats
               - Horizontal divider: separate row with TWO padded lines (one per column)
               Mobile: single-col stacked
               - .info-div-row collapses to 1-col, right column hidden
               - .info-mob-div shown under Address and Call
          ── */}
            <div
              style={{
                background: C.white,
                borderRadius: "16px",
                marginBottom: "24px",
                border: `1px solid ${C.border}`,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  alignItems: "center",
                  gap: "14px",
                  padding: "14px 24px 0",
                }}
              >
                <button onClick={handleShare} className="share-btn">
                  <Share2
                    size={16}
                    strokeWidth={2.2}
                    style={{ marginRight: "4px", verticalAlign: "middle" }}
                  />
                  {shareConfirmed ? "Copied!" : "Share"}
                </button>
                <button
                  onClick={toggleSave}
                  className={`save-btn${saveAnimating ? " save-animating" : ""}`}
                  title={isSaved ? "Remove from saved" : "Save this vet"}
                >
                  <Heart
                    size={22}
                    strokeWidth={2}
                    fill={isSaved ? "var(--color-terracotta)" : "none"}
                    color={isSaved ? "var(--color-terracotta)" : C.muted}
                  />
                </button>
              </div>

              {/* Row 1 */}
              <div className="info-2col">
                {/* Address */}
                <div style={{ padding: "20px 20px 0", position: "relative" }}>
                  <div className="v-div" />
                  {/* A mobile vet travels to the client, so the address is
                      where they are based, not somewhere to drive to. Linking
                      it to Google Maps invites exactly the wrong trip. */}
                  <InfoLabel>
                    {(Array.isArray(vet.vet_type)
                      ? vet.vet_type
                      : [vet.vet_type]
                    ).includes("Mobile Vet / House Call")
                      ? "Based in"
                      : "Location"}
                  </InfoLabel>
                  {vet.address &&
                    ((Array.isArray(vet.vet_type)
                      ? vet.vet_type
                      : [vet.vet_type]
                    ).includes("Mobile Vet / House Call") ? (
                      <div
                        style={{
                          fontSize: "15px",
                          color: C.ink,
                          fontWeight: "600",
                          lineHeight: "1.6",
                        }}
                      >
                        {vet.city}, CA {vet.zip_code}
                        <div
                          style={{
                            fontSize: "14px",
                            color: C.muted,
                            fontWeight: "500",
                            marginTop: "4px",
                          }}
                        >
                          Mobile vet &mdash; travels to you
                        </div>
                      </div>
                    ) : (
                      <a
                        href={`https://maps.google.com/?q=${encodeURIComponent(vet.address + " " + (vet.city || "") + " CA " + (vet.zip_code || ""))}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          fontSize: "15px",
                          color: C.terracotta700,
                          textDecoration: "none",
                          fontWeight: "600",
                          display: "block",
                          lineHeight: "1.6",
                          overflowWrap: "break-word",
                          wordBreak: "break-word",
                        }}
                      >
                        {vet.address}
                        <br />
                        {vet.city}, CA {vet.zip_code} ↗
                      </a>
                    ))}
                  {vet.website && (
                    <a
                      href={`https://${vet.website}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        fontSize: "15px",
                        fontWeight: "600",
                        color: C.terracotta700,
                        textDecoration: "none",
                        display: "block",
                        overflowWrap: "break-word",
                        wordBreak: "break-all",
                      }}
                    >
                      {vet.website} ↗
                    </a>
                  )}
                  {/* Mobile-only divider under Address */}
                  <div
                    className="info-mob-div"
                    style={{ margin: "20px 0 0" }}
                  />
                </div>
                {/* Hours */}
                <div style={{ padding: "20px 20px" }}>
                  <InfoLabel>Hours</InfoLabel>
                  <HoursDisplay lines={hoursLines} />
                  {/* Notes the day-by-day hours can't hold, such as
                      "Friday: by appointment only". Plain text from Admin. */}
                  {vet.hours_note?.trim() && (
                    <p
                      style={{
                        margin: "10px 0 0",
                        fontSize: "14px",
                        fontWeight: 500,
                        color: C.slate,
                        lineHeight: "1.6",
                        overflowWrap: "break-word",
                      }}
                    >
                      <span style={{ whiteSpace: "pre-line" }}>
                        {vet.hours_note.trim()}
                      </span>
                    </p>
                  )}
                </div>
              </div>

              {/* Divider row — TWO floating lines on desktop, ONE on mobile */}
              <div className="info-div-row">
                <div className="info-div-left">
                  <div style={{ height: "1px", background: C.border }} />
                </div>
                <div className="info-div-right">
                  <div style={{ height: "1px", background: C.border }} />
                </div>
              </div>

              {/* Row 2 */}
              <div className="info-2col">
                {/* Call + Website. vs-call-col restores the bottom padding
                    beside Details: when a clinic has no details, this is the
                    taller column and the card ended flush under the phone. */}
                <div
                  className="vs-call-col"
                  style={{ padding: "20px 20px 0", position: "relative" }}
                >
                  <div className="v-div" />
                  <InfoLabel>Call</InfoLabel>
                  {vet.phone && (
                    <a
                      href={`tel:${vet.phone}`}
                      style={{
                        fontSize: "15px",
                        fontWeight: "600",
                        color: C.navyDark,
                        textDecoration: "none",
                        display: "block",
                        marginBottom: "6px",
                        overflowWrap: "break-word",
                      }}
                    >
                      {formatPhone(vet.phone)}
                    </a>
                  )}
                  {/* Mobile-only divider under Call */}
                  <div
                    className="info-mob-div"
                    style={{ margin: "20px 0 0" }}
                  />
                </div>
                {/* Details — last section, no divider after */}
                <div style={{ padding: "20px 20px" }}>
                  <InfoLabel>Details</InfoLabel>
                  {/* Wraps rather than stacking. These pills are short and
                      this is the wider of the two columns, so a column layout
                      left most of the room to the right of them empty and made
                      the card taller than it needed to be. */}
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      gap: "8px",
                    }}
                  >
                    {/* Financing, in one list. Accepted shows green, a
                        refusal somebody actually recorded shows red, and a
                        plan nobody has asked about shows nothing. CareCredit
                        used to be rendered on its own above this, which is why
                        it reads first — same pill, same loop now. */}
                    {planRows(vet).map(({ plan, ok }) => (
                      <span
                        key={plan}
                        className="vs-detail-pill"
                        style={{
                          background: ok
                            ? "var(--color-success-light)"
                            : "var(--color-error-light)",
                          color: ok ? C.successText : C.errorText,
                          // Border in the pill's own colour, so yes and no
                          // stay visually distinct rather than sharing a
                          // grey outline.
                          borderColor: ok
                            ? "rgb(var(--color-success-text-rgb) / 0.22)"
                            : "rgb(var(--color-error-rgb) / 0.24)",
                        }}
                      >
                        {ok ? (
                          <Check size={12} strokeWidth={2.6} />
                        ) : (
                          <X size={12} strokeWidth={2.6} />
                        )}{" "}
                        {plan} {ok ? "accepted" : "not accepted"}
                      </span>
                    ))}
                    {/* Financing and whether the clinic is taking anyone new
                        are two different kinds of fact, and side by side in one
                        wrapped row they read as one list. The rule only appears
                        when there is something on both sides of it. */}
                    {planRows(vet).length > 0 &&
                      vet.accepting_new_patients !== null && (
                        <div className="vs-detail-div" />
                      )}
                    {vet.accepting_new_patients !== null && (
                      <span
                        className="vs-detail-pill"
                        style={{
                          background: vet.accepting_new_patients
                            ? "var(--color-success-light)"
                            : "var(--color-error-light)",
                          color: vet.accepting_new_patients
                            ? C.successText
                            : C.errorText,
                          borderColor: vet.accepting_new_patients
                            ? "rgb(var(--color-success-text-rgb) / 0.22)"
                            : "rgb(var(--color-error-rgb) / 0.24)",
                        }}
                      >
                        {vet.accepting_new_patients ? (
                          <Check size={12} strokeWidth={2.6} />
                        ) : (
                          <X size={12} strokeWidth={2.6} />
                        )}{" "}
                        {vet.accepting_new_patients
                          ? "Accepting"
                          : "Not accepting"}{" "}
                        new patients
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* ── PRICE COMPARISON ── */}
            {visibleChartPrices.length > 0 && (
              <div
                ref={chartRef}
                style={{
                  background: C.white,
                  borderRadius: "16px",
                  padding: "24px 20px",
                  marginBottom: "24px",
                  border: `1px solid ${C.border}`,
                }}
              >
                <h2 className="vs-section-h">Price Comparison</h2>
                <p
                  style={{
                    margin: "0 0 20px",
                    fontSize: "15px",
                    fontWeight: "500",
                    color: C.muted,
                    lineHeight: "1.6",
                    textWrap: "pretty",
                    maxWidth: "98%",
                  }}
                >
                  How this vet compares to the {getRegionFull(vet?.city)}{" "}
                  average
                </p>
                <div className={`price-gate-wrap${!session ? " gated" : ""}`}>
                  {!session && (
                    <div className="price-gate-overlay">
                      <Link
                        href={authHref({
                          tab: "signup",
                          from: "vet-compare-gate",
                          redirect: `/vet/${slug}`,
                        })}
                        className="price-gate-btn"
                      >
                        <Lock size={14} strokeWidth={2.5} />
                        Sign up to see pricing
                      </Link>
                    </div>
                  )}
                  <div className="price-gate-inner">
                    {/* Same order as the price list above — grouped order
                        from services.sort_order, then by name. Two lists of
                        the same services in different orders is hard to read
                        against each other. */}
                    {[...chartSourcePrices]
                      .sort(
                        (a, b) =>
                          (a.services?.sort_order ?? 900) -
                            (b.services?.sort_order ?? 900) ||
                          (a.services?.name || "").localeCompare(
                            b.services?.name || "",
                          ),
                      )
                      .map((price) => {
                        if (price.price_type === "starting") return null;
                        const serviceName = price.services?.name;
                        const vetPrice = price.price_low || price.price_paid;
                        // Worked out on the server, one row per clinic (its
                        // cheapest band) so a clinic quoting five weight
                        // bands still counts once. See buildRegionAverages.
                        const avg = regionAvg[serviceName] ?? null;
                        // Short region name for the bar label ("NorCal avg").
                        const vetRegion = getRegion(vet?.city);
                        if (!vetPrice || !avg) return null;
                        const isEqual = vetPrice === avg;
                        const isCheaper = vetPrice < avg;
                        const max = Math.max(vetPrice, avg) * 1.2;
                        const isLast =
                          visibleChartPrices[visibleChartPrices.length - 1]
                            ?.id === price.id;
                        const badgeBg = isEqual
                          ? "var(--color-cream)"
                          : isCheaper
                            ? "var(--color-success-light)"
                            : "var(--color-error-light)";
                        const badgeColor = isEqual
                          ? C.slate
                          : isCheaper
                            ? C.successText
                            : C.errorText;
                        // Border derived from the same three states, so below,
                        // at, and above average each keep their own outline.
                        const badgeBorder = isEqual
                          ? "var(--color-border)"
                          : isCheaper
                            ? "rgb(var(--color-success-text-rgb) / 0.22)"
                            : "rgb(var(--color-error-rgb) / 0.24)";
                        const badgeLabel = isEqual ? (
                          "≈ At average"
                        ) : isCheaper ? (
                          <>
                            <Check size={12} strokeWidth={2.6} /> Below average
                          </>
                        ) : (
                          <>
                            <ArrowUp size={12} strokeWidth={2.6} /> Above
                            average
                          </>
                        );
                        const barColor = isEqual
                          ? C.muted
                          : isCheaper
                            ? C.successText
                            : C.error;
                        return (
                          <div key={price.id}>
                            <div style={{ marginBottom: "20px" }}>
                              <div className="chart-row-header">
                                <span
                                  style={{
                                    fontSize: "16px",
                                    fontWeight: "700",
                                    color: C.navyDark,
                                    overflowWrap: "break-word",
                                  }}
                                >
                                  {serviceName}
                                </span>
                                <span
                                  style={{
                                    fontSize: "13px",
                                    fontWeight: "700",
                                    padding: "3px 10px",
                                    borderRadius: "20px",
                                    background: badgeBg,
                                    color: badgeColor,
                                    border: `2px solid ${badgeBorder}`,
                                    whiteSpace: "nowrap",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "4px",
                                  }}
                                >
                                  {badgeLabel}
                                </span>
                              </div>
                              {[
                                {
                                  label: "This vet",
                                  width: Math.round((vetPrice / max) * 100),
                                  value: vetPrice,
                                  barColor,
                                },
                                {
                                  label: `${vetRegion} avg`,
                                  width: Math.round((avg / max) * 100),
                                  value: avg,
                                  barColor: C.muted,
                                },
                              ].map((bar) => (
                                <div
                                  key={bar.label}
                                  style={{ marginBottom: "8px" }}
                                >
                                  <div
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: "10px",
                                    }}
                                  >
                                    <span
                                      style={{
                                        fontSize: "15px",
                                        color: C.muted,
                                        width: "84px",
                                        flexShrink: 0,
                                        fontWeight: "600",
                                      }}
                                    >
                                      {bar.label}
                                    </span>
                                    <div
                                      style={{
                                        flex: 1,
                                        background: "var(--color-cream)",
                                        borderRadius: "5px",
                                        height: "30px",
                                        overflow: "visible",
                                        position: "relative",
                                      }}
                                    >
                                      <div
                                        style={{
                                          width: chartVisible
                                            ? `${bar.width}%`
                                            : "0%",
                                          height: "100%",
                                          background: bar.barColor,
                                          borderRadius: "5px",
                                          transition:
                                            "width 0.9s cubic-bezier(0.4,0,0.2,1)",
                                          display: "flex",
                                          alignItems: "center",
                                          justifyContent: "flex-end",
                                          paddingRight:
                                            bar.width >= 15 ? "10px" : "0",
                                          boxSizing: "border-box",
                                          position: "relative",
                                        }}
                                      >
                                        {bar.width >= 15 ? (
                                          <span
                                            style={{
                                              fontSize: "13px",
                                              color: "var(--color-white)",
                                              fontWeight: "700",
                                              whiteSpace: "nowrap",
                                            }}
                                          >
                                            $
                                            {Number(bar.value) % 1 === 0
                                              ? bar.value.toLocaleString()
                                              : bar.value.toLocaleString(
                                                  "en-US",
                                                  {
                                                    minimumFractionDigits: 2,
                                                    maximumFractionDigits: 2,
                                                  },
                                                )}
                                          </span>
                                        ) : (
                                          <span
                                            style={{
                                              fontSize: "13px",
                                              color: C.navyDark,
                                              fontWeight: "700",
                                              whiteSpace: "nowrap",
                                              position: "absolute",
                                              left: "calc(100% + 6px)",
                                            }}
                                          >
                                            $
                                            {Number(bar.value) % 1 === 0
                                              ? bar.value.toLocaleString()
                                              : bar.value.toLocaleString(
                                                  "en-US",
                                                  {
                                                    minimumFractionDigits: 2,
                                                    maximumFractionDigits: 2,
                                                  },
                                                )}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                            {!isLast && (
                              <div
                                style={{
                                  height: "1px",
                                  background: C.border,
                                  marginBottom: "20px",
                                }}
                              />
                            )}
                          </div>
                        );
                      })}
                  </div>
                </div>
              </div>
            )}

            {/* ── PRICING ── */}
            <div
              style={{
                background: C.white,
                borderRadius: "16px",
                padding: "24px 20px",
                marginBottom: "8px",
                border: `1px solid ${C.border}`,
              }}
            >
              {vet.accepting_new_patients === false &&
              !prices.some((p) => p.is_verified && p.price_low) ? (
                <div style={{ textAlign: "center", padding: "24px 0" }}>
                  <div
                    style={{
                      marginBottom: "12px",
                      color: C.error,
                      display: "flex",
                      justifyContent: "center",
                    }}
                  >
                    <Ban size={32} strokeWidth={2} />
                  </div>
                  <h2
                    style={{
                      margin: "0 0 8px",
                      fontSize: "18px",
                      fontWeight: "800",
                      color: C.navyDark,
                      fontFamily: "var(--font-urbanist,system-ui)",
                    }}
                  >
                    Not currently accepting new patients
                  </h2>
                  <p
                    style={{
                      margin: "0 0 20px",
                      fontSize: "15px",
                      fontWeight: 500,
                      color: C.slate,
                      lineHeight: "1.7",
                      maxWidth: "320px",
                      marginLeft: "auto",
                      marginRight: "auto",
                    }}
                  >
                    Call ahead to check availability.
                  </p>
                  {vet.phone && (
                    <a
                      href={`tel:${vet.phone}`}
                      style={{
                        display: "inline-block",
                        padding: "12px 20px",
                        background: C.terracotta600,
                        color: "var(--color-white)",
                        borderRadius: "12px",
                        fontSize: "15px",
                        textDecoration: "none",
                        fontWeight: "700",
                      }}
                    >
                      Call to check availability
                    </a>
                  )}
                </div>
              ) : (
                <>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: "4px",
                    }}
                  >
                    <h2 className="vs-section-h">Pricing</h2>
                    <button
                      onClick={() => setShowPricingModal(true)}
                      className="vs-price-link"
                      style={{
                        background: "none",
                        border: "none",
                        padding: 0,
                        fontSize: "14px",
                        cursor: "pointer",
                        fontWeight: "600",
                      }}
                    >
                      About these prices
                    </button>
                  </div>
                  {/* The gate no longer depends on pricedRows. Signed out
                      we never fetch, so pricedRows is always 0 and the gate
                      stopped rendering entirely — the page fell through to
                      "No prices yet for this clinic" with no way to sign up
                      from it. */}
                  {/* Signed out, the one thing shown in the clear: that
                      this clinic has prices, for how many services, and how
                      recently they were checked. Numbers stay behind the
                      sign-up. Comes from /api/prices?mode=teaser, which
                      never returns a price. */}
                  {!session && teaser?.count > 0 && (
                    <p className="vs-teaser">
                      <strong>
                        Prices for {teaser.count}{" "}
                        {teaser.count === 1 ? "service" : "services"}
                      </strong>
                      {(vet.last_verified || teaser.newest) && (
                        <span className="vs-teaser-date">
                          Last verified{" "}
                          {formatVerifiedDate(
                            vet.last_verified
                              ? vet.last_verified + "T12:00:00"
                              : teaser.newest,
                          )}
                        </span>
                      )}
                    </p>
                  )}
                  <div className={`price-gate-wrap${showGate ? " gated" : ""}`}>
                    {showGate && (
                      <div className="price-gate-overlay">
                        <Link
                          href={authHref({
                            tab: "signup",
                            from: "vet-price-gate",
                            redirect: `/vet/${slug}`,
                          })}
                          className="price-gate-btn"
                        >
                          <Lock size={14} strokeWidth={2.5} />
                          Sign up to see pricing
                        </Link>
                      </div>
                    )}
                    <div className="price-gate-inner">
                      {lastVerified && (
                        <p
                          style={{
                            margin: "0 0 20px",
                            fontSize: "14px",
                            fontWeight: "500",
                            color: C.muted,
                          }}
                        >
                          Last verified {formatVerifiedDate(lastVerified)}
                        </p>
                      )}
                      {/* Shown only when two or more of the owner's pets could
                          match a band on this page. With one, the match is
                          unambiguous and happens without asking; with none,
                          there is nothing to pick between. */}
                      {/* One qualifying pet needs no choice, but the gold tag
                          below still has to say where it came from. Without
                          this line a name appears on a price with nothing on
                          the page accounting for it. */}
                      {matchablePets.length === 1 && activePet && (
                        <p className="vs-petmatch-single">
                          Showing prices for <strong>{activePet.name}</strong>
                        </p>
                      )}
                      {matchablePets.length > 1 && (
                        <div className="vs-petmatch">
                          <span className="vs-petmatch-label">
                            Show prices for
                          </span>
                          <div className="vs-petmatch-opts">
                            {matchablePets.map((pet) => (
                              <button
                                key={pet.id}
                                type="button"
                                className={`vs-petmatch-btn${
                                  activePet?.id === pet.id ? " is-on" : ""
                                }`}
                                onClick={() =>
                                  setMatchPetId(
                                    activePet?.id === pet.id ? null : pet.id,
                                  )
                                }
                              >
                                {pet.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      {/* The "being updated" notice is pricing state, so it
                         sits inside the gate with everything else. */}
                      {reviewServices.length > 0 && (
                        <div
                          style={{
                            display: "flex",
                            gap: "10px",
                            alignItems: "flex-start",
                            padding: "12px 14px",
                            marginBottom: "20px",
                            background: "var(--color-cream)",
                            border: `1px solid ${C.border}`,
                            borderRadius: "12px",
                          }}
                        >
                          <RefreshCw
                            size={16}
                            strokeWidth={2.2}
                            color={C.slate}
                            style={{ flexShrink: 0, marginTop: "2px" }}
                          />
                          <p
                            style={{
                              margin: 0,
                              fontSize: "14px",
                              fontWeight: 500,
                              color: C.slate,
                              lineHeight: 1.5,
                            }}
                          >
                            Pricing for{" "}
                            <strong
                              style={{ fontWeight: 700, color: C.navyDark }}
                            >
                              {reviewServices.length === 1
                                ? reviewServices[0]
                                : reviewServices.length === 2
                                  ? `${reviewServices[0]} and ${reviewServices[1]}`
                                  : `${reviewServices.slice(0, -1).join(", ")}, and ${reviewServices[reviewServices.length - 1]}`}
                            </strong>{" "}
                            {reviewServices.length === 1 ? "is" : "are"} being
                            updated and will be back shortly.
                          </p>
                        </div>
                      )}
                      {/* The clinic's own note about its pricing — why a price
                          needs an exam first, what a range assumes. Admin has
                          had this field ("Public pricing note") all along and
                          it was never displayed anywhere. Below the list,
                          because it explains what's above it; shown even with
                          no prices, since a clinic with none often has the
                          best reason. */}
                      {hasText(vet.pricing_note) && (
                        <div className="vs-clinicnote">
                          {!closingOnly(vet.pricing_note) && (
                            <p className="vs-clinicnote-h">About pricing here</p>
                          )}
                          <div
                            className="vs-clinicnote-body"
                            dangerouslySetInnerHTML={{
                              __html: clinicNoteHtml(vet.pricing_note),
                            }}
                          />
                        </div>
                      )}
                      {/* When money is owed. Sits with the prices because it
                          is the same question someone budgeting a $900
                          surgery is already asking — the estimate above is
                          only half of what they need to plan for. */}
                      {hasText(vet.deposit_policy) && (
                        <div className="vs-clinicnote">
                          <p className="vs-clinicnote-h">
                            Payment &amp; deposits
                          </p>
                          <div
                            className="vs-clinicnote-body"
                            dangerouslySetInnerHTML={{
                              __html: vet.deposit_policy,
                            }}
                          />
                        </div>
                      )}
                      {/* Drop-off, pickup and fasting, in the clinic's own
                          words. Anyone reading a spay or dental price here is
                          exactly the person who needs these. */}
                      {hasText(vet.surgery_instructions) && (
                        <div className="vs-clinicnote">
                          <p className="vs-clinicnote-h">Surgery day</p>
                          <div
                            className="vs-clinicnote-body"
                            dangerouslySetInnerHTML={{
                              __html: vet.surgery_instructions,
                            }}
                          />
                        </div>
                      )}
                      {showGate ? (
                        // Signed out there is nothing in state to blur, and
                        // the card used to fall through to "No prices yet for
                        // this clinic" — a statement about a real business
                        // that we have no basis for. Redacted rows instead:
                        // real service names, withheld numbers, no invented
                        // prices even behind a blur. aria-hidden, because the
                        // sign-up link above is the actual content.
                        <div className="vs-pricegroup" aria-hidden="true">
                          <p className="vs-pricegroup-h">Pricing</p>
                          {/* This clinic's own priced services once the
                              teaser arrives (names only, never numbers);
                              the generic five until then. */}
                          {(teaser?.services?.length
                            ? teaser.services.slice(0, 6)
                            : [
                                "Doctor Exam",
                                "Dental Cleaning",
                                "Spay (~40lb dog)",
                                "Neuter (~40lb dog)",
                                "Rabies Vaccine",
                              ]
                          ).map((name) => (
                            <div key={name}>
                              <div className="price-row">
                                <div
                                  style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                  }}
                                >
                                  <div style={{ flex: 1, minWidth: 0 }}>
                                    <span className="vs-service-name">
                                      {name}
                                    </span>
                                  </div>
                                  <span
                                    style={{
                                      fontSize: "16px",
                                      fontWeight: "800",
                                      color: C.navyDark,
                                      whiteSpace: "nowrap",
                                      marginLeft: "16px",
                                    }}
                                  >
                                    $•••
                                  </span>
                                </div>
                              </div>
                              <div
                                style={{
                                  height: "1px",
                                  background: C.border,
                                  margin: "0",
                                }}
                              />
                            </div>
                          ))}
                        </div>
                      ) : priceBlock ? (
                        // Refused by /api/prices (lib/priceAccess). Saying
                        // "No prices yet" here would be false.
                        <div className="vs-noprice">
                          <p className="vs-noprice-title">
                            {priceBlock === "limit"
                              ? "You\u2019ve looked at a lot of clinics in a short time"
                              : "Prices aren\u2019t available on this account"}
                          </p>
                          <p className="vs-noprice-body">
                            {priceBlock === "limit"
                              ? "Prices will be back a little later. "
                              : ""}
                            If you think this is a mistake, let us know through
                            the contact page.
                          </p>
                        </div>
                      ) : pricedRows.length === 0 ? (
                        // A plus-sign illustration read as "add a price" — an
                        // invitation to do something, on a page where there is
                        // nothing to do. A clock says the same thing the copy
                        // says: not yet, come back.
                        // No icon. A clock meant "later", which is a promise
                        // we can't make — some clinics will never share
                        // pricing. The heading carries it.
                        <div className="vs-noprice">
                          <p className="vs-noprice-title">
                            No prices yet for this clinic
                          </p>
                          <p className="vs-noprice-body">
                            Calling ahead is the best way to get an estimate
                            before you go.
                          </p>
                          <p className="vs-noprice-invite">
                            Been here in the past year? Your receipt could put
                            the first prices on this page.
                          </p>
                        </div>
                      ) : (
                        pricedGroups.map((group) => (
                          <div key={group.name} className="vs-pricegroup">
                            <p className="vs-pricegroup-h">{group.name}</p>
                            {group.rows.map((p, i, arr) => {
                              const accordionCopy =
                                ACCORDION_COPY[p.services?.id];
                              const isExpanded = !!expandedRows[p.id];
                              // Every row keeps its divider now. Without it the
                              // last row of a group ran straight into the next
                              // group's heading with nothing between them.
                              const isLast = false;
                              return (
                                <div key={p.id}>
                                  <div className="price-row">
                                    <div
                                      style={{
                                        display: "flex",
                                        justifyContent: "space-between",
                                        alignItems: "center",
                                      }}
                                    >
                                      <div style={{ flex: 1, minWidth: 0 }}>
                                        <span className="vs-service-name">
                                          {p.services?.name}
                                        </span>
                                        {/* Only present on tiered prices, so
                                            an ordinary row is unchanged. */}
                                        {tierLabel(p) && (
                                          <span className="vs-tier-band">
                                            {tierLabel(p)}
                                          </span>
                                        )}
                                        {matchedIds.has(p.id) && activePet && (
                                          <div>
                                            <span className="vs-petmatch-tag">
                                              {activePet.name}
                                            </span>
                                          </div>
                                        )}
                                        {hasText(p.notes) && (
                                          <div
                                            className="vs-pricenote"
                                            dangerouslySetInnerHTML={{
                                              __html: p.notes,
                                            }}
                                          />
                                        )}
                                      </div>
                                      <div
                                        style={{
                                          display: "flex",
                                          alignItems: "center",
                                          gap: "12px",
                                          marginLeft: "16px",
                                          flexShrink: 0,
                                        }}
                                      >
                                        <span
                                          style={{
                                            fontSize: "16px",
                                            fontWeight: "800",
                                            color: C.navyDark,
                                            whiteSpace: "nowrap",
                                          }}
                                        >
                                          {formatPrice(
                                            p.price_low,
                                            p.price_high,
                                            p.price_type,
                                          )}
                                        </span>
                                        {accordionCopy && (
                                          <button
                                            className={`expand-btn${isExpanded ? " is-open" : ""}`}
                                            onClick={() => toggleRow(p.id)}
                                            aria-label={
                                              isExpanded ? "Collapse" : "Expand"
                                            }
                                          >
                                            <svg
                                              className={`expand-icon${isExpanded ? " open" : ""}`}
                                              width="12"
                                              height="12"
                                              viewBox="0 0 12 12"
                                              fill="none"
                                              aria-hidden="true"
                                            >
                                              <line
                                                x1="6"
                                                y1="0"
                                                x2="6"
                                                y2="12"
                                                stroke="currentColor"
                                                strokeWidth="1.8"
                                                strokeLinecap="round"
                                              />
                                              <line
                                                x1="0"
                                                y1="6"
                                                x2="12"
                                                y2="6"
                                                stroke="currentColor"
                                                strokeWidth="1.8"
                                                strokeLinecap="round"
                                              />
                                            </svg>
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                  {accordionCopy && (
                                    <div
                                      className={`acc-wrap${isExpanded ? " open" : ""}`}
                                    >
                                      <div className="acc-inner">
                                        <div
                                          style={{
                                            background: "var(--color-white)",
                                            borderRadius: "10px",
                                            // padding: "20px",
                                            // marginBottom: "8px",
                                          }}
                                        >
                                          {/* Body copy capped near 70ch. At 1024
                                          the full 900px track ran 117. */}
                                          <p
                                            style={{
                                              margin: "0 0 6px",
                                              fontSize: "11px",
                                              fontWeight: "700",
                                              color: C.muted,
                                              textTransform: "uppercase",
                                              letterSpacing: "0.10em",
                                            }}
                                          >
                                            {accordionCopy.heading}
                                          </p>
                                          <p
                                            style={{
                                              margin: 0,
                                              fontSize: "14px",
                                              fontWeight: 500,
                                              color: C.slate,
                                              lineHeight: "1.6",
                                            }}
                                          >
                                            {accordionCopy.body}
                                          </p>
                                        </div>
                                      </div>
                                    </div>
                                  )}
                                  <div
                                    style={{
                                      display: "flex",
                                      justifyContent: "flex-end",
                                      // marginTop: "4px",
                                    }}
                                  >
                                    <button
                                      type="button"
                                      className="report-price-btn"
                                      onClick={() =>
                                        setReportingPrice({
                                          id: p.id,
                                          serviceName: p.services?.name || "",
                                          serviceId: p.service_id,
                                          display: formatPrice(
                                            p.price_low,
                                            p.price_high,
                                            p.price_type,
                                          ),
                                        })
                                      }
                                    >
                                      Report incorrect price
                                    </button>
                                  </div>
                                  {!isLast && (
                                    <div
                                      style={{
                                        height: "1px",
                                        background: C.border,
                                        margin: "0",
                                      }}
                                    />
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            {!(
              vet.accepting_new_patients === false &&
              !prices.some((p) => p.is_verified && p.price_low)
            ) && (
              <p
                style={{
                  fontSize: "13px",
                  fontWeight: "500",
                  color: C.muted,
                  textAlign: "center",
                  margin: "24px 0 20px",
                }}
              >
                Prices are estimates and may have changed.{" "}
                <button
                  onClick={() => setShowPricingModal(true)}
                  className="vs-price-link"
                  style={{
                    background: "none",
                    border: "none",
                    padding: 0,
                    fontSize: "13px",
                    fontWeight: "600",
                    cursor: "pointer",
                    fontFamily: "var(--font-urbanist,system-ui)",
                  }}
                >
                  Learn more.
                </button>
              </p>
            )}

            {/* ── SYMPTOM CHECK BRIDGE ──
                Sits between the prices and the submit CTA because that is
                where the question forms: someone reading a price is often
                wondering whether the visit is needed at all, and until now
                that dead-ended here.

                Two variants. Signed in: prices are visible, so the question is
                genuinely "do we need this". Signed out: the prices above are
                blurred, so instead of stacking a second ask on top of the
                sign-up wall, this offers something they can actually do right
                now without an account. It deliberately does not repeat the
                "sign up" call — one wall per screen.

                The vet slug rides along as `from` so the result screen can
                offer a way back. It is navigation only and must never feed
                the triage ranking: which vet is right depends on the pet's
                condition, not on which page someone happened to be reading. */}
            <div
              style={{
                background: C.white,
                borderRadius: "16px",
                padding: "24px 20px",
                border: `1px solid ${C.border}`,
                marginBottom: "16px",
              }}
            >
              {/* Same layout as the submit-price card below — text left,
                  button right, stacking to a column on mobile — so the two
                  read as a pair rather than two unrelated blocks. */}
              <div
                className="submit-cta-wrap"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: "16px",
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <p
                    style={{
                      margin: "0 0 4px",
                      fontSize: "17px",
                      fontWeight: 800,
                      color: C.navyDark,
                    }}
                  >
                    Not sure a visit is needed?
                  </p>
                  <p
                    style={{
                      margin: 0,
                      fontSize: "15px",
                      fontWeight: 500,
                      color: C.slate,
                      lineHeight: 1.55,
                      maxWidth: "62ch",
                    }}
                  >
                    {session
                      ? "Describe what you're seeing and get a sense of how urgent it is before you book."
                      : "Check your pet's symptoms first — it's free, and you don't need an account to try it."}
                  </p>
                </div>
                <Link
                  href={`/symptom-checker?from=${slug}`}
                  className="vs-check-link"
                >
                  Check symptoms
                </Link>
              </div>
            </div>

            {/* ── SUBMIT CTA ── */}
            <div
              style={{
                background: C.white,
                borderRadius: "16px",
                padding: "24px 20px",
                border: `1px solid ${C.border}`,
                display: priceSubmitted ? "none" : "block",
              }}
            >
              <div
                className="submit-cta-wrap"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: "16px",
                  flexWrap: "wrap",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    gap: "14px",
                    alignItems: "flex-start",
                  }}
                >
                  <div
                    aria-hidden="true"
                    style={{
                      flexShrink: 0,
                      width: "68px",
                      height: "68px",
                      borderRadius: "18px",
                      background: "rgb(var(--color-terracotta-rgb) / 0.1)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <ArtSubmitPrice size={44} />
                  </div>
                  <div>
                    <p
                      style={{
                        margin: "0 0 4px",
                        fontSize: "16px",
                        fontWeight: "700",
                        color: C.navyDark,
                        fontFamily: "var(--font-urbanist,system-ui)",
                        overflowWrap: "break-word",
                      }}
                    >
                      Been to {vet.name} in the past year?
                    </p>
                    <p
                      style={{
                        margin: 0,
                        fontSize: "15px",
                        fontWeight: 500,
                        color: C.slate,
                      }}
                    >
                      Upload a photo of your bill and we&rsquo;ll pull out the
                      prices. It helps the next pet owner know what to expect.
                    </p>
                  </div>
                </div>
                <button
                  ref={submitCtaRef}
                  onClick={() => {
                    // Contributing prices requires an account — send logged-out
                    // users to sign up instead of opening a form that would fail
                    // at the database (RLS requires auth.uid()).
                    if (!session) {
                      router.push(
                        authHref({
                          tab: "signup",
                          from: "vet-receipt-cta",
                          redirect: `/vet/${slug}`,
                        }),
                      );
                      return;
                    }
                    if (showInlineSubmit) {
                      closeSubmitForm();
                    } else {
                      setShowInlineSubmit(true);
                      setTimeout(() => {
                        if (!inlineSubmitRef.current) return;
                        const top =
                          inlineSubmitRef.current.getBoundingClientRect().top +
                          window.scrollY -
                          80;
                        window.scrollTo({ top, behavior: smoothScroll() });
                      }, 150);
                    }
                  }}
                  className="submit-cta-btn"
                >
                  {!session
                    ? "Sign up to add your bill"
                    : showInlineSubmit
                      ? "Close form"
                      : "Add your vet bill"}
                </button>
              </div>
            </div>

            {/* ── INLINE SUBMIT FORM ── */}
            <div ref={inlineSubmitRef}>
              {showInlineSubmit && (
                <InlineSubmitPriceForm
                  C={C}
                  session={session}
                  vetId={vetId}
                  vetName={vetName}
                  onClose={closeSubmitForm}
                  onSubmitted={() => setPriceSubmitted(true)}
                />
              )}
            </div>
          </div>
        </div>
      </div>
      <ReportPriceModal
        open={!!reportingPrice}
        onClose={() => setReportingPrice(null)}
        vetId={vetId}
        vetName={vetName}
        serviceName={reportingPrice?.serviceName}
        serviceId={reportingPrice?.serviceId}
        vetPriceId={reportingPrice?.id}
        currentPrice={reportingPrice?.display}
      />
    </>
  );
}
