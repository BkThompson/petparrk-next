"use client";

import { ArtNoResults } from "../../components/BrandArt";
import React, {
  useEffect,
  useRef,
  useState,
  useCallback,
  Suspense,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "../../lib/supabase";
import { fetchAll } from "../../lib/fetchAll";
import Link from "next/link";
import {
  Heart,
  Check,
  X,
  ChevronDown,
  ArrowRight,
  ArrowUp,
  Lock,
} from "lucide-react";
import { svgHex } from "../../lib/tokens";
import { VETS_HERO_ART } from "../../lib/palettes";
import { onActivate, smoothScroll } from "../../lib/a11y";
import HeroBanner from "../../components/HeroBanner";
import { heroArt } from "../../lib/heroArt";
import { fetchPriceDirectory } from "../../lib/priceClient";
import { authHref } from "../../lib/signupSource";

function formatPrice(low, high, type) {
  if (!low) return null;
  if (type === "starting") return `$${Number(low).toLocaleString()}+`;
  if (type === "range")
    return `$${Number(low).toLocaleString()}–$${Number(high).toLocaleString()}`;
  if (!high || low === high) return `$${Number(low).toLocaleString()}`;
  return `$${Number(low).toLocaleString()}–$${Number(high).toLocaleString()}`;
}
// The row to show for a service, when a clinic may hold several. Clinics that
// quote a procedure by weight have one row per band, so a plain .find() would
// return whichever happened to come back first — a 90 lb dog's price on a card
// read by someone with a terrier. Takes the cheapest and marks it, so the card
// can say "from $530" rather than stating one band's number as the price.
// A clinic with a single row gets that row back untouched and unmarked.
function pickLowest(rows, matchFn) {
  const hits = (rows || []).filter((p) => matchFn(p) && p.price_low);
  if (hits.length === 0) return null;
  const row = hits.reduce((a, b) => (b.price_low < a.price_low ? b : a));
  // /api/prices sends one row per chip, already marked _tiered when the
  // clinic quotes several bands, so a single row can still be tiered.
  return hits.length > 1 ? { ...row, _tiered: true } : row;
}
function formatPhone(phone) {
  if (!phone) return null;
  const d = phone.replace(/\D/g, "");
  if (d.length === 10)
    return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.length === 11 && d[0] === "1")
    return `+1 (${d.slice(1, 4)}) ${d.slice(4, 7)}-${d.slice(7)}`;
  return phone;
}
// Exam fee filter ranges: see EXAM_FEE_RANGES.

// Payment plans filter. CareCredit is its own yes/no column on vets; the
// rest live in vets.payment_plans (an array, set in Admin). Plans offered by
// only a handful of clinics (Sunbit, Varidi, Wisetack: 0–2 each on 13 Dec
// 2026) are left out so the filter never finds next to nothing; "Any
// payment plan" still counts them. A clinic with no answer recorded is
// "not listed", never "no".
const PAYMENT_PLAN_OPTIONS = [
  { value: "All", label: "All" },
  { value: "any", label: "Any payment plan" },
  { value: "CareCredit", label: "CareCredit" },
  { value: "Cherry", label: "Cherry" },
  { value: "ScratchPay", label: "ScratchPay" },
];

function vetPlans(v) {
  const plans = Array.isArray(v.payment_plans) ? [...v.payment_plans] : [];
  if (v.carecredit === true && !plans.includes("CareCredit"))
    plans.push("CareCredit");
  return plans;
}

// The names the services table actually uses for the two surgery chips below.
// The card used to look for "Spay (~40lb dog)" and "Neuter (~40lb dog)", which
// exist nowhere — the sync writes "Spay" and "Neuter", and SERVICE_MAP in
// sync-sheets/route.js matches on those. So both chips never rendered, and a
// clinic whose only prices were a spay and a neuter showed "No pricing
// available" with the prices sitting in the database. Both spellings are
// accepted in case an older row survives somewhere.
const SPAY_NAMES = ["Spay", "Spay (~40lb dog)"];
const NEUTER_NAMES = ["Neuter", "Neuter (~40lb dog)"];

// The four services a card shows a price for, each one a "Lowest ..." sort.
const PRICE_SERVICES = {
  exam: { label: "Exam", names: ["Doctor Exam"] },
  dental: { label: "Dental", names: ["Dental Cleaning"] },
  spay: { label: "Spay", names: SPAY_NAMES },
  neuter: { label: "Neuter", names: NEUTER_NAMES },
};

const SORT_OPTIONS = [
  {
    group: "Price",
    items: Object.entries(PRICE_SERVICES).map(([key, s]) => ({
      value: `price:${key}`,
      label: `Lowest ${s.label}`,
    })),
  },
  {
    group: "Other",
    items: [
      { value: "near", label: "Nearest to me" },
      { value: "recent", label: "Recently verified" },
      { value: "az", label: "Name (A–Z)" },
    ],
  },
];

function sortLabel(sortBy) {
  if (sortBy.startsWith("price:"))
    return `Lowest ${PRICE_SERVICES[sortBy.slice(6)]?.label || "Price"}`;
  if (sortBy === "near") return "Nearest";
  if (sortBy === "recent") return "Recently Verified";
  return "Name (A–Z)";
}

// Straight-line miles between two points.
function milesBetween(lat1, lng1, lat2, lng2) {
  const R = 3959;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// The Exam fee filter. Always the exam price, whatever the sort: a clinic's
// exam fee is the one price nearly every clinic lists, and the cost of
// walking in the door. Ranges chosen with the owner on 13 Dec 2026 from the
// spread of exam fees across active clinics (roughly 130 / 360 / 530 / 480 /
// 140 clinics per range); "Under $50" is mostly low-cost and nonprofit
// clinics. Each range includes its upper end: $70 is in $50–$70.
const EXAM_FEE_RANGES = [
  { value: "all", label: "All prices" },
  { value: "u50", label: "Under $50", below: 50 },
  { value: "50to70", label: "$50–$70", from: 50, upTo: 70 },
  { value: "70to85", label: "$70–$85", above: 70, upTo: 85 },
  { value: "85to120", label: "$85–$120", above: 85, upTo: 120 },
  { value: "o120", label: "Over $120", above: 120 },
  { value: "noprice", label: "No Pricing Available" },
];

function StarField() {
  const dots = React.useMemo(() => {
    const arr = [];
    let s = 42;
    const rand = () => {
      s = (s * 1664525 + 1013904223) & 0xffffffff;
      return (s >>> 0) / 0xffffffff;
    };
    for (let i = 0; i < 200; i++) {
      arr.push({
        x: rand() * 100,
        y: rand() * 100,
        r: rand() < 0.2 ? 1.4 : rand() < 0.5 ? 0.9 : 0.5,
        o: 0.05 + rand() * 0.1,
      });
    }
    return arr;
  }, []);
  return (
    <svg
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: 3,
      }}
    >
      {dots.map((d, i) => (
        <circle
          key={i}
          cx={`${d.x}%`}
          cy={`${d.y}%`}
          r={d.r}
          fill={VETS_HERO_ART.blue200_a100}
          opacity={d.o}
        />
      ))}
    </svg>
  );
}

const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN;

// Warm the connection to Mapbox before the map asks for tiles.
//
// This is now a function MapHeader calls, rather than two blocks that ran the
// moment this module was imported. MapHeader only renders when there is no
// Find a Vet hero art, so with Andika's illustration in place the browser no
// longer opens a connection to Mapbox for a map it is never going to draw.
// Nothing is removed: put the map hero back and this behaves exactly as it
// did before.
//
// It was also written twice — once guarding on `document`, once on `window` —
// doing the same thing both times.
function preconnectMapbox() {
  if (typeof document === "undefined") return;
  if (document.getElementById("mbgl-preconnect")) return;
  const link = document.createElement("link");
  link.id = "mbgl-preconnect";
  link.rel = "preconnect";
  link.href = "https://api.mapbox.com";
  document.head.appendChild(link);
}

// Decorative pins, not vet locations. They sketch the areas Nehalyn covers
// while the map settles; nothing here comes from the database, and no pin
// corresponds to a real clinic. Delays run to roughly 11.6s, so a new pin
// should take an existing slot rather than being appended, or the sequence
// gets longer.
const CA_PINS = [
  { lng: -122.416, lat: 37.774, color: "var(--color-terracotta)", delay: 400 },
  { lng: -122.255, lat: 37.878, color: "var(--color-gold)", delay: 703 },
  { lng: -122.434, lat: 37.591, color: "var(--color-terracotta)", delay: 1005 },
  { lng: -122.065, lat: 37.905, color: "var(--color-gold)", delay: 1308 },
  { lng: -121.988, lat: 37.51, color: "var(--color-terracotta)", delay: 1611 },
  { lng: -121.494, lat: 38.581, color: "var(--color-gold)", delay: 1914 },
  { lng: -121.352, lat: 38.756, color: "var(--color-terracotta)", delay: 2216 },
  { lng: -122.499, lat: 38.441, color: "var(--color-gold)", delay: 2519 },
  { lng: -122.267, lat: 38.298, color: "var(--color-terracotta)", delay: 2822 },
  { lng: -119.787, lat: 36.737, color: "var(--color-terracotta)", delay: 3124 },
  { lng: -118.762, lat: 35.841, color: "var(--color-gold)", delay: 3427 },
  { lng: -120.997, lat: 37.638, color: "var(--color-terracotta)", delay: 3730 },
  { lng: -121.334, lat: 36.988, color: "var(--color-gold)", delay: 4032 },
  { lng: -119.082, lat: 36.412, color: "var(--color-terracotta)", delay: 4335 },
  { lng: -120.423, lat: 37.302, color: "var(--color-gold)", delay: 4638 },
  { lng: -118.201, lat: 35.214, color: "var(--color-terracotta)", delay: 4941 },
  { lng: -121.837, lat: 39.728, color: "var(--color-terracotta)", delay: 5243 },
  { lng: -122.391, lat: 40.586, color: "var(--color-gold)", delay: 5546 },
  { lng: -118.243, lat: 34.052, color: "var(--color-terracotta)", delay: 5849 },
  { lng: -118.445, lat: 34.064, color: "var(--color-gold)", delay: 6151 },
  { lng: -118.127, lat: 34.095, color: "var(--color-terracotta)", delay: 6454 },
  { lng: -117.826, lat: 33.675, color: "var(--color-gold)", delay: 6757 },
  { lng: -117.924, lat: 33.812, color: "var(--color-terracotta)", delay: 7059 },
  { lng: -117.161, lat: 32.716, color: "var(--color-gold)", delay: 7362 },
  { lng: -117.074, lat: 32.602, color: "var(--color-terracotta)", delay: 7665 },
  { lng: -116.971, lat: 33.498, color: "var(--color-terracotta)", delay: 7968 },
  { lng: -117.375, lat: 33.953, color: "var(--color-gold)", delay: 8270 },
  { lng: -116.999, lat: 34.055, color: "var(--color-terracotta)", delay: 8573 },
  { lng: -117.588, lat: 34.106, color: "var(--color-gold)", delay: 8876 },
  { lng: -119.698, lat: 34.42, color: "var(--color-gold)", delay: 9178 },
  { lng: -119.177, lat: 34.274, color: "var(--color-terracotta)", delay: 9481 },
  { lng: -122.025, lat: 37.354, color: "var(--color-terracotta)", delay: 9784 },
  { lng: -122.057, lat: 37.175, color: "var(--color-gold)", delay: 10086 },
  { lng: -121.29, lat: 37.958, color: "var(--color-terracotta)", delay: 10389 },
  { lng: -120.997, lat: 37.639, color: "var(--color-gold)", delay: 10692 },
  { lng: -119.292, lat: 36.33, color: "var(--color-terracotta)", delay: 10995 },
  // Central Coast — San Luis Obispo
  { lng: -120.659, lat: 35.283, color: "var(--color-gold)", delay: 11297 },
  // Central Coast — Los Osos
  { lng: -120.854, lat: 35.37, color: "var(--color-terracotta)", delay: 11600 },
];

function MapHeader({ isMobile, onReady }) {
  const mapDivRef = useRef(null);
  const pinDivRef = useRef(null);

  useEffect(() => {
    if (!mapDivRef.current) return;

    // Only now, with a map about to be drawn.
    preconnectMapbox();

    if (!document.getElementById("mbgl-css")) {
      const link = document.createElement("link");
      link.id = "mbgl-css";
      link.rel = "stylesheet";
      link.href = "https://api.mapbox.com/mapbox-gl-js/v3.3.0/mapbox-gl.css";
      document.head.appendChild(link);
    }

    let map;
    let destroyed = false;
    import("mapbox-gl")
      .then((mod) => {
        const mbgl = mod.default || mod;
        mbgl.accessToken = MAPBOX_TOKEN;

        map = new mbgl.Map({
          container: mapDivRef.current,
          style: "mapbox://styles/mapbox/dark-v11",
          center: [-98.0, 39.5],
          zoom: 3.0,
          pitch: 0,
          bearing: 0,
          interactive: false,
          // Off because the built-in control renders *inside* this map
          // container, which carries a CSS filter. A filter creates a
          // stacking context, so the control could never rise above the
          // hero's gradient overlays, and the filter would recolour the
          // Mapbox logo — which their terms don't allow. The attribution is
          // rendered as a sibling below instead, outside the filter.
          attributionControl: false,
          fadeDuration: 0,
        });

        const FLY_DELAY = 600;
        const FLY_DUR = 4200;

        map.on("load", () => {
          setTimeout(() => {
            map.flyTo({
              center: [-119.5, 35.7],
              zoom: 5.4,
              pitch: 20,
              bearing: -8,
              duration: FLY_DUR,
              essential: true,
              easing: (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
            });

            const placedPins = [];

            map.on("resize", () => {
              placedPins.forEach(({ lng, lat, el }) => {
                const pt = map.project([lng, lat]);
                el.style.left = `${pt.x}px`;
                el.style.top = `${pt.y}px`;
              });
            });

            map.once("moveend", () => {
              if (!pinDivRef.current || !map || destroyed) return;
              pinDivRef.current.innerHTML = "";
              placedPins.length = 0;

              const W = pinDivRef.current.clientWidth;
              const H = pinDivRef.current.clientHeight;
              const mb = map.getBounds();

              const visiblePins = CA_PINS.filter((pin) => {
                const pt = map.project([pin.lng, pin.lat]);
                return (
                  pt.x > 20 &&
                  pt.x < W - 20 &&
                  pt.y > 20 &&
                  pt.y < H - 20 &&
                  pin.lng > mb.getWest() &&
                  pin.lng < mb.getEast() &&
                  pin.lat > mb.getSouth() &&
                  pin.lat < mb.getNorth()
                );
              });

              // Pre-filter tooClose pins so every timeout fires a real pin drop
              const pinsToShow = [];
              visiblePins.forEach((pin) => {
                const pt = map.project([pin.lng, pin.lat]);
                const tooClose = pinsToShow.some((p) => {
                  const pp = map.project([p.lng, p.lat]);
                  return Math.hypot(pp.x - pt.x, pp.y - pt.y) < 20;
                });
                if (!tooClose) pinsToShow.push(pin);
              });

              pinsToShow.forEach((pin, idx) => {
                setTimeout(() => {
                  if (!pinDivRef.current || !map || destroyed) return;
                  const pt = map.project([pin.lng, pin.lat]);

                  const el = document.createElement("div");
                  el.style.cssText = `
                  position:absolute;
                  left:${pt.x}px;
                  top:${pt.y}px;
                  transform:translate(-50%,-50%);
                  width:11px; height:11px;
                  border-radius:50%;
                  background:${pin.color};
                  box-shadow:0 0 0 2px rgb(var(--color-white-rgb) / 0.8),
                             0 0 10px ${pin.color},
                             0 0 22px color-mix(in srgb, ${pin.color} 60%, transparent);
                  animation:mapPinDrop 0.55s cubic-bezier(0.34,1.56,0.64,1) forwards;
                  opacity:0;
                  pointer-events:none;
                `;
                  pinDivRef.current.appendChild(el);
                  placedPins.push({ lng: pin.lng, lat: pin.lat, el });
                }, idx * 350);
              });

              setTimeout(
                () => {
                  onReady?.();
                },
                pinsToShow.length * 350 + 600,
              );
            });
          }, FLY_DELAY);
        });
      })
      .catch((e) =>
        console.error("mapbox-gl failed. Run: npm install mapbox-gl", e),
      );

    return () => {
      destroyed = true;
      if (map) {
        map.remove();
        map = null;
      }
      if (pinDivRef.current) pinDivRef.current.innerHTML = "";
    };
  }, []);

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <div
        style={{
          position: "absolute",
          inset: 0,
          overflow: "hidden",
          display: isMobile ? "block" : "none",
        }}
      >
        <img
          src={`https://api.mapbox.com/styles/v1/mapbox/dark-v11/static/-124.0,36.9.2,4.2,0/1200x340@2x?access_token=${MAPBOX_TOKEN}`}
          alt=""
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: 0.3,
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: "rgb(var(--color-slate-blue-rgb) / 0.2)",
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(to right, rgb(var(--color-navy-deeper-rgb) / 0.97) 0%, rgb(var(--color-navy-deeper-rgb) / 0.85) 25%, rgb(var(--color-navy-deeper-rgb) / 0.5) 65%, transparent 100%)",
          }}
        />
      </div>
      <div
        ref={mapDivRef}
        style={{
          position: "absolute",
          inset: 0,
          display: isMobile ? "none" : "block",
          filter: "brightness(1.05) contrast(1.15) saturate(1.2)",
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "rgb(var(--color-slate-blue-rgb) / 0.18)",
          zIndex: 1,
          pointerEvents: "none",
          display: isMobile ? "none" : "block",
        }}
      />
      <div
        ref={pinDivRef}
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 2,
          pointerEvents: "none",
          overflow: "hidden",
          display: isMobile ? "none" : "block",
        }}
      />

      {/* Mapbox attribution. Required wherever their map or tiles are shown,
          and required as BOTH the logo and the three text links — text alone
          is not enough, and hiding either is grounds for them to disable the
          token, which would blank this hero in production with no error.

          It renders here, a sibling of the map rather than a control inside
          it, for two reasons: the map container has a CSS filter, which traps
          anything inside it beneath the hero's gradient overlays, and that
          same filter would recolour the logo. This element sits above the
          overlays at z-index 3 and is untouched by the filter.

          It is shown on phones too: the mobile branch is a static Mapbox
          image, which carries the same requirement, and anything baked into
          that image is invisible at 30% opacity under two gradients.

          The logo uses Mapbox's own class, so their stylesheet draws their
          own asset at their own size. Nothing here restyles it; the pale
          backing is on the container, the same way their built-in control
          works, so the mark stays legible on a dark map. */}
      <div className="vh-mapattr">
        <a
          className="mapboxgl-ctrl-logo"
          href="https://www.mapbox.com/about/maps"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Mapbox"
        />
        <span className="vh-mapattr-links">
          <a
            href="https://www.mapbox.com/about/maps"
            target="_blank"
            rel="noopener noreferrer"
          >
            © Mapbox
          </a>
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
          >
            © OpenStreetMap
          </a>
          <a
            href="https://apps.mapbox.com/feedback/#/-119.5/35.7/5.4"
            target="_blank"
            rel="noopener noreferrer"
          >
            Improve this map
          </a>
        </span>
      </div>

      <style>{`
        .vh-mapattr {
          position: absolute;
          right: 0;
          bottom: 0;
          z-index: 3;
          display: flex;
          align-items: center;
          gap: 7px;
          padding: 2px 8px 2px 6px;
          background: rgb(var(--color-white-rgb) / 0.62);
          border-top-left-radius: 4px;
        }
        .vh-mapattr .mapboxgl-ctrl-logo { margin: 0; }
        .vh-mapattr-links {
          display: flex;
          gap: 8px;
          font-family: var(--font-urbanist, 'Urbanist', sans-serif);
          font-size: 10px;
          font-weight: 600;
          line-height: 1.2;
          white-space: nowrap;
        }
        .vh-mapattr-links a {
          color: var(--color-navy-dark);
          text-decoration: none;
        }
        .vh-mapattr-links a:hover { text-decoration: underline; }
        /* On a phone the hero is narrow and the three links would wrap into
           the headline. The logo and the two copyright notices stay; the
           feedback link is the one Mapbox treats as conditional on the
           Streets tileset, which this dark style is not. */
        @media (max-width: 640px) {
          .vh-mapattr { gap: 5px; padding: 2px 6px 2px 4px; }
          .vh-mapattr-links { font-size: 9px; gap: 6px; }
          .vh-mapattr-links a:last-child { display: none; }
        }
      `}</style>
    </div>
  );
}

// Back-to-top button. This page uses infinite scroll over a large vet list,
// and the search/filter controls live at the top — so getting back up is a
// primary action, not an edge case. Matches the Hero editor's scroll-top
// button (same size, color, threshold) so the pattern is consistent app-wide.
// Reusable custom filter dropdown: muted prefix + bold value (Option C),
// dark/filled when active, styled popup with click-outside + Escape to close.
// `options` is either [{value,label}] or grouped [{group, items:[{value,label}]}].
function FilterDropdown({
  prefix,
  value,
  displayValue,
  options,
  grouped = false,
  onChange,
  active = false,
  widthClass = "",
  style,
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const pick = (v) => {
    onChange(v);
    setOpen(false);
  };

  const renderOpt = (opt) => (
    <div
      role="option"
      aria-selected={opt.value === value}
      tabIndex={0}
      onKeyDown={onActivate(() => pick(opt.value))}
      key={opt.value}
      className={`fdd-opt${opt.value === value ? " sel" : ""}`}
      onClick={() => pick(opt.value)}
    >
      {opt.label}
    </div>
  );

  return (
    <div
      className={`fdd-wrap fbar-item ${widthClass}${open ? " open" : ""}`}
      ref={wrapRef}
      style={style}
    >
      <button
        type="button"
        className={`fdd-btn${active ? " fdd-active" : ""}`}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="fdd-text">
          {prefix && <span className="fdd-prefix">{prefix}</span>}
          <span className="fdd-value">{displayValue}</span>
        </span>
        <span
          className="fdd-chev"
          style={{
            transform: open ? "rotate(180deg)" : "rotate(0deg)",
            transition: "transform 0.2s ease",
          }}
        >
          <ChevronDown size={14} strokeWidth={2.4} />
        </span>
      </button>
      {open && (
        <div className="fdd-pop" role="listbox">
          {grouped
            ? options.map((g) => (
                <div key={g.group} className="fdd-group">
                  {g.group ? (
                    <div className="fdd-group-label">{g.group}</div>
                  ) : null}
                  {g.items.map(renderOpt)}
                </div>
              ))
            : options.map(renderOpt)}
        </div>
      )}
    </div>
  );
}

function VetsScrollTopButton() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 600);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  if (!show) return null;
  return (
    <button
      type="button"
      className="vets-scrolltop"
      aria-label="Back to top"
      onClick={() => window.scrollTo({ top: 0, behavior: smoothScroll() })}
    >
      <ArrowUp size={20} strokeWidth={2.4} />
      <style>{`
        .vets-scrolltop {
          position: fixed; right: 20px; bottom: 20px; z-index: 90;
          width: 44px; height: 44px; border-radius: 9999px; border: none;
          background: var(--color-navy-dark); color: var(--color-white);
          display: inline-flex; align-items: center; justify-content: center;
          cursor: pointer;
          box-shadow: 0 6px 20px rgb(var(--color-navy-dark-rgb) / 0.28);
          transition: background 0.15s, transform 0.15s;
          box-shadow: 0 6px 20px rgb(var(--color-navy-dark-rgb) / 0.28), 0 0 0 2px rgb(var(--color-white-rgb) / 0.9);
        }
        @media (hover: hover) { .vets-scrolltop:hover { background: var(--color-navy-dark); transform: translateY(-2px); } }
        @media (max-width: 768px) {
          .vets-scrolltop { bottom: 20px; right: 16px; }
        }
      `}</style>
    </button>
  );
}

function VetsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [session, setSession] = useState(undefined);
  const [savedVetIds, setSavedVetIds] = useState(new Set());
  const [animatingId, setAnimatingId] = useState(null);
  const [vets, setVets] = useState([]);
  const [prices, setPrices] = useState({});
  // Clinics holding any price at all, and each clinic's newest price date.
  // prices[] only carries the four card chips now (see /api/prices), so these
  // answer what the full rows used to.
  const [pricedIds, setPricedIds] = useState(new Set());
  const [newestPrice, setNewestPrice] = useState({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(searchParams.get("search") || "");
  const [neighborhood, setNeighborhood] = useState("All");
  const [acceptingFilter, setAcceptingFilter] = useState("All");
  const [priceRange, setPriceRange] = useState("all");
  // "price:exam" | "price:dental" | "price:spay" | "price:neuter" | "near" |
  // "recent" | "az". The default is the same as before: cheapest exam first.
  const [sortBy, setSortBy] = useState("price:exam");
  // Set the moment the visitor picks a sort, so the signed-out default below
  // can never override a deliberate choice.
  const sortChosen = useRef(false);
  // Visitor's position for "Nearest", asked for only when they pick it.
  // geoState: "idle" | "asking" | "ok" | "denied".
  const [userCoords, setUserCoords] = useState(null);
  const [geoState, setGeoState] = useState("idle");
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [ownership, setOwnership] = useState("All");
  const [paymentPlan, setPaymentPlan] = useState("All");
  const [vetTypeFilter, setVetTypeFilter] = useState("All");
  const [visibleCount, setVisibleCount] = useState(20);
  const [isMobile, setIsMobile] = useState(false);
  const [mapVisible, setMapVisible] = useState(false);
  const loaderRef = useRef(null);

  const handleZoomComplete = useCallback(() => setMapVisible(true), []);

  useEffect(() => {
    const obs = new IntersectionObserver(
      (e) => {
        if (e[0].isIntersecting) setVisibleCount((p) => p + 20);
      },
      { threshold: 0.1 },
    );
    if (loaderRef.current) obs.observe(loaderRef.current);
    return () => obs.disconnect();
  }, [loading]); // ← fixed: was [], now [loading] so observer attaches after data loads

  useEffect(() => {
    setVisibleCount(20);
  }, [
    search,
    neighborhood,
    acceptingFilter,
    priceRange,
    sortBy,
    ownership,
    paymentPlan,
    vetTypeFilter,
  ]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => subscription.unsubscribe();
  }, []);

  // Signed out there are no prices in state — price access was closed on
  // 13 Dec — so "Lowest Doctor Exam" has nothing to compare and every pair
  // comes out equal. The list then falls through to the query's own order,
  // which is alphabetical: 1,806 clinics across California beginning with
  // "101 Pet Vet". The label said one thing and the page did another.
  //
  // "Recently verified" is true, works without an account, and is a
  // defensible order to show a stranger. It does not solve the real problem
  // — that the page has no location to work from until someone gives one —
  // but it stops the dropdown lying while that is designed properly.
  useEffect(() => {
    if (session === undefined) return; // auth hasn't answered yet
    if (session) return; // signed in: prices exist, price sorting works
    if (sortChosen.current) return; // their own pick wins
    setSortBy((current) => (current === "price:exam" ? "recent" : current));
  }, [session]);

  // Vets are public — anon can read active vets — so this runs for everyone.
  // Loading ends in the price effect below, not here, so the grid doesn't
  // render a screen of "No pricing available" cards and then correct itself.
  useEffect(() => {
    async function fetchVets() {
      const vd = await fetchAll(() => supabase.from("vets").select("*").eq("status", "active").order("name").order("id"));
      setVets(vd || []);
      if (!vd || vd.length === 0) setLoading(false);
    }
    fetchVets();
  }, []);

  // Prices are account-only, and this waits on the session check.
  // session === undefined means we don't know who's asking yet. Querying now
  // races the auth token restore, so a signed-in visitor on a hard refresh
  // could send it unauthenticated and get an empty set back. That used to be
  // harmless because anon could read prices; it isn't any more.
  // A signed-out visitor never sends it at all. RLS returns nothing either
  // way, but not asking is what makes the gate real — until now every price
  // was in the DOM under a CSS blur, readable from devtools.
  useEffect(() => {
    if (session === undefined) return;
    if (!session) {
      setPrices({});
      setLoading(false);
      return;
    }
    let cancelled = false;
    async function fetchPrices() {
      // From /api/prices, not the vet_prices table. The table is admin-only
      // now: this page used to page through all ~16,000 price rows, which is
      // also exactly what a scraper wants. The server sends one entry per
      // active clinic with the four chips a card shows (cheapest Exam,
      // Dental, Spay, Neuter), contested prices already left out, and counts
      // the load against the account's daily limit.
      const res = await fetchPriceDirectory();
      if (cancelled) return;
      const pm = {};
      const priced = new Set();
      const newest = {};
      if (res.ok && res.vets) {
        for (const [id, v] of Object.entries(res.vets)) {
          const vetId = Number(id);
          pm[vetId] = v.rows || [];
          if (v.priced) priced.add(vetId);
          if (v.newest) newest[vetId] = v.newest;
        }
      } else if (res.status !== 401) {
        console.error("price directory failed:", res.status, res.error);
      }
      setPrices(pm);
      setPricedIds(priced);
      setNewestPrice(newest);
      setLoading(false);
    }
    fetchPrices();
    return () => {
      cancelled = true;
    };
    // Keyed on the account, not the session object: Supabase hands back a new
    // session object on every token refresh and tab focus, which re-ran this
    // and re-downloaded every price each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session === undefined ? undefined : (session?.user?.id ?? null)]);

  useEffect(() => {
    if (!session) return;
    // paging-ok: one account's saved clinics
    supabase
      .from("saved_vets")
      .select("vet_id")
      .eq("user_id", session.user.id)
      .then(({ data }) =>
        setSavedVetIds(new Set(data?.map((s) => s.vet_id) || [])),
      );
  }, [session]);

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth <= 768);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  async function toggleSave(e, vetId) {
    e.preventDefault();
    e.stopPropagation();
    if (!session) {
      router.push(authHref({ from: "vets-save" }));
      return;
    }
    setAnimatingId(vetId);
    setTimeout(() => setAnimatingId(null), 400);
    if (savedVetIds.has(vetId)) {
      await supabase
        .from("saved_vets")
        .delete()
        .eq("user_id", session.user.id)
        .eq("vet_id", vetId);
      setSavedVetIds((prev) => {
        const n = new Set(prev);
        n.delete(vetId);
        return n;
      });
    } else {
      await supabase
        .from("saved_vets")
        .insert({ user_id: session.user.id, vet_id: vetId });
      setSavedVetIds((prev) => new Set([...prev, vetId]));
    }
  }

  const vetTypes = [
    "All",
    ...new Set(
      vets
        .flatMap((v) => (Array.isArray(v.vet_type) ? v.vet_type : [v.vet_type]))
        .filter((t) => t && typeof t === "string")
        .map((t) => t.trim())
        .sort(),
    ),
  ];

  // Cheapest price a clinic lists for one of PRICE_SERVICES, or null.
  function servicePrice(vetId, key) {
    const names = PRICE_SERVICES[key]?.names || [];
    return (
      pickLowest(prices[vetId], (p) => names.includes(p.services?.name))
        ?.price_low ?? null
    );
  }

  // A five-digit search is a ZIP, so it means "near here", not "named this".
  // null = not a ZIP search · "unknown" = five digits we have no centre for
  // (outside California) · {lat,lng} = ready to rank by distance.
  const [searchCoords, setSearchCoords] = useState(null);

  useEffect(() => {
    const q = search.trim();
    if (!/^\d{5}$/.test(q)) {
      setSearchCoords(null);
      return;
    }
    let cancelled = false;
    // Loaded on demand. The centroid table is ~73KB and most visitors never
    // type a ZIP, so it must not ride in the main bundle for everyone.
    import("../../lib/zipCoords").then(({ coordsForZip }) => {
      if (cancelled) return;
      const point = coordsForZip(q);
      setSearchCoords(point || "unknown");
      // Typing a ZIP is a statement about where you are, so order by distance
      // from it. Without this the 25-mile radius was sorted by whatever the
      // dropdown happened to say — usually cheapest exam — so the first
      // results could be the far edge of the radius. Set directly rather than
      // through chooseSort(), which would ask the browser for a location we
      // no longer need. The dropdown visibly moves to "Nearest", so this is
      // not a hidden change, and picking another sort still wins.
      if (point) setSortBy("near");
    });
    return () => {
      cancelled = true;
    };
  }, [search]);

  const zipPoint =
    searchCoords && searchCoords !== "unknown" ? searchCoords : null;

  // Distance from a typed ZIP, as opposed to distanceTo() which measures from
  // the visitor's own position.
  function milesFromZip(v) {
    if (!zipPoint || v.latitude == null || v.longitude == null) return null;
    return milesBetween(
      zipPoint.lat,
      zipPoint.lng,
      Number(v.latitude),
      Number(v.longitude),
    );
  }

  function distanceTo(v) {
    if (!userCoords || v.latitude == null || v.longitude == null) return null;
    return milesBetween(
      userCoords.lat,
      userCoords.lng,
      Number(v.latitude),
      Number(v.longitude),
    );
  }

  function chooseSort(v) {
    sortChosen.current = true;
    // The "location is off" note is only for the fallback, not a sort the
    // visitor picks themselves.
    if (v !== "near" && geoState === "denied") setGeoState("idle");

    // "Nearest" with no position yet: ask first, and only move the sort once
    // a position is actually in hand.
    //
    // This used to switch to "near" immediately and correct itself when the
    // browser answered. In between, sortBy was "near" with no coordinates, so
    // the list fell through to the price sort — and signed out there are no
    // prices, so every clinic compared equal and the order came out
    // alphabetical. Picking "Nearest" visibly scrambled the list for up to
    // eight seconds before snapping back to "Recently verified".
    //
    // That window is the normal case, not a rare one: Chrome blocks the
    // permission prompt outright once a visitor has dismissed it a few times,
    // and the error can take a moment to arrive.
    if (v === "near" && !userCoords) {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        setGeoState("denied");
        setSortBy("recent");
        return;
      }
      setGeoState("asking");
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          setGeoState("ok");
          setSortBy("near");
        },
        // Declined, blocked (non-HTTPS) or timed out: say so, and fall back to
        // the freshest prices rather than an order that looks random.
        () => {
          setGeoState("denied");
          setSortBy("recent");
        },
        { timeout: 8000, maximumAge: 10 * 60 * 1000 },
      );
      return;
    }

    setSortBy(v);
  }

  const filtered = vets
    // ── FIX: neighborhood filter now uses composite neighborhood||city key ──
    .filter((v) => {
      if (neighborhood === "All") return true;
      const [hood, city] = neighborhood.split("||");
      return v.neighborhood === hood && v.city === city;
    })
    .filter((v) => ownership === "All" || v.ownership === ownership)
    .filter((v) => {
      if (vetTypeFilter === "All") return true;
      return (Array.isArray(v.vet_type) ? v.vet_type : [v.vet_type])
        .filter((t) => t && typeof t === "string")
        .map((t) => t.trim())
        .includes(vetTypeFilter);
    })
    .filter((v) => {
      if (acceptingFilter === "All") return true;
      if (acceptingFilter === "Yes") return v.accepting_new_patients === true;
      return v.accepting_new_patients === false;
    })
    .filter((v) => {
      if (paymentPlan === "All") return true;
      const plans = vetPlans(v);
      if (paymentPlan === "any") return plans.length > 0;
      return plans.includes(paymentPlan);
    })
    .filter((v) => {
      if (priceRange === "all") return true;
      if (priceRange === "noprice") return !pricedIds.has(v.id);
      const range = EXAM_FEE_RANGES.find((x) => x.value === priceRange);
      if (!range) return true;
      // Cheapest exam row, so a clinic quoting by weight is filtered on the
      // same basis as its card shows.
      const ep = servicePrice(v.id, "exam");
      if (ep === null) return false;
      if (range.below != null && !(ep < range.below)) return false;
      if (range.from != null && !(ep >= range.from)) return false;
      if (range.above != null && !(ep > range.above)) return false;
      if (range.upTo != null && !(ep <= range.upTo)) return false;
      return true;
    })
    .filter((v) => {
      // A ZIP search replaces the text match with a radius, because the clinic
      // two blocks away in the next ZIP is still the nearest one. 25 miles
      // covers a city without reaching the next one.
      if (zipPoint) {
        const d = milesFromZip(v);
        return d !== null && d <= 25;
      }
      return (
        v.name.toLowerCase().includes(search.toLowerCase()) ||
        (v.neighborhood || "").toLowerCase().includes(search.toLowerCase())
      );
    })
    .sort((a, b) => {
      if (sortBy === "az") return a.name.localeCompare(b.name);
      if (sortBy === "recent") {
        // last_verified is a date string (YYYY-MM-DD), so it sorts as text.
        const d = (b.last_verified || "").localeCompare(a.last_verified || "");
        return d || a.name.localeCompare(b.name);
      }
      if (sortBy === "near") {
        // A typed ZIP wins over the browser's position. It is deliberate and
        // exact, while a desktop location fix over WiFi can be miles out — and
        // someone who types a ZIP after sharing their location is telling you
        // they want that place, not where they are sitting.
        if (zipPoint) {
          const ad = milesFromZip(a);
          const bd = milesFromZip(b);
          if (ad === null && bd === null) return a.name.localeCompare(b.name);
          if (ad === null) return 1;
          if (bd === null) return -1;
          return ad - bd;
        }
        // Without a position yet this falls through to the default order.
        if (userCoords) {
          const ad = distanceTo(a);
          const bd = distanceTo(b);
          if (ad === null && bd === null) return a.name.localeCompare(b.name);
          if (ad === null) return 1;
          if (bd === null) return -1;
          return ad - bd;
        }
      }
      const svc = sortBy.startsWith("price:") ? sortBy.slice(6) : "exam";
      const ae = servicePrice(a.id, svc);
      const be = servicePrice(b.id, svc);
      if (ae === null && be === null) return 0;
      if (ae === null) return 1;
      if (be === null) return -1;
      return ae - be;
    });

  // Count filters set away from their default, for the Filters button badge.
  const activeFilterCount =
    (acceptingFilter !== "All" ? 1 : 0) +
    (priceRange !== "all" ? 1 : 0) +
    (ownership !== "All" ? 1 : 0) +
    (paymentPlan !== "All" ? 1 : 0) +
    (vetTypeFilter !== "All" ? 1 : 0);

  return (
    <>
      <style>{`
        @keyframes heartPop{0%{transform:scale(1)}40%{transform:scale(1.5)}70%{transform:scale(0.85)}100%{transform:scale(1)}}
        @keyframes mapPinDrop{0%{transform:translateY(-50px) scale(0.3);opacity:0}60%{transform:translateY(5px) scale(1.15);opacity:1}80%{transform:translateY(-3px) scale(0.95)}100%{transform:translateY(0) scale(1);opacity:1}}
        .heart-btn{transition:transform 0.1s;border:none;background:none;cursor:pointer;padding:0;line-height:1;display:inline-flex;align-items:center;justify-content:center}
        @media (hover: hover) { .heart-btn:hover {transform:scale(1.15)} }
        .heart-animating{animation:heartPop 0.4s ease forwards}
        .vet-card{border-radius:16px;padding:20px;background:var(--color-white);transition:box-shadow 0.25s,transform 0.25s;box-shadow:0 2px 12px rgb(var(--color-navy-dark-rgb) / 0.07);border:1px solid var(--color-border);position:relative}
        .vet-card-outer{border-radius:18px;padding:1.5px;height:100%;background:var(--color-border);transition:transform 0.3s,background 0.25s ease}
        @media (hover: hover) { .vet-card-outer:hover {background:var(--color-border);transform:translateY(-3px)} }
        @media (hover: hover) { .vet-card-outer:hover .vet-card {box-shadow:0 0 0 1.5px rgb(var(--color-gold-rgb) / 0.9),0 16px 48px rgb(var(--color-navy-dark-rgb) / 0.13)} }
        .vet-card{border-radius:17px!important;display:flex!important;flex-direction:column!important;height:100%!important;box-sizing:border-box!important}
        .filter-pill{display:inline-flex;align-items:center;justify-content:center;height:44px;flex-shrink:0;padding:0 18px;border-radius:9999px;border: var(--pill-border-w, 2px) solid var(--control-border);background:var(--color-white);color:var(--color-ink);cursor:pointer;font-size:15px;font-weight:600;font-family:var(--font,'Urbanist',sans-serif);transition:all 0.15s;white-space:nowrap;box-sizing:border-box}
        @media (hover: hover) { .filter-pill:hover {border-color:var(--color-navy-dark)} }
        .filter-pill.active{background:var(--color-navy-dark);color:var(--color-white);border-color:var(--color-navy-dark)}
        .sort-pill{font-size:15px}
        .pp-select{padding:0 36px 0 14px;border-radius:12px;border: 1px solid var(--color-border-field);font-size:15px;font-weight:500;font-family:var(--font,'Urbanist',sans-serif);background:var(--color-white) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1l5 5 5-5' stroke='${svgHex("muted")}' stroke-width='1.5' fill='none' stroke-linecap='round'/%3E%3C/svg%3E") no-repeat right 12px center;color:var(--color-ink);outline:none;cursor:pointer;height:44px;flex-shrink:0;appearance:none;-webkit-appearance:none}
        .pp-select:focus{border-color:var(--color-terracotta)}
        .dir-search{width:100%;height:44px;flex-shrink:0;padding:0 14px;border-radius:12px;border: 1px solid var(--color-border-field);font-size:15px;font-weight:500;outline:none;box-sizing:border-box;font-family:var(--font,'Urbanist',sans-serif);background:var(--color-white);transition:border-color 0.15s}
        .dir-search:focus{border-color:var(--color-terracotta)}
        /* The wrapper carries the flex sizing the input used to; the input
           fills it. Right padding leaves room for the clear button. */
        .dir-search-wrap{position:relative;display:flex;align-items:center;width:100%}
        .dir-search-wrap .dir-search{padding-right:40px}
        .dir-search-clear{
          position:absolute;right:6px;top:50%;transform:translateY(-50%);
          width:32px;height:32px;display:inline-flex;align-items:center;
          justify-content:center;border:none;background:transparent;
          border-radius:8px;cursor:pointer;color:var(--color-muted);
          transition:background 0.15s,color 0.15s;
        }
        @media (hover: hover) { .dir-search-clear:hover {background:var(--color-cream);color:var(--color-navy-dark)} }
        .badge-navy{background:var(--color-badge-navy-bg);color:var(--color-navy-mid);border-color:rgb(var(--color-navy-mid-rgb) / 0.22)}
        .badge-success{background:var(--color-success-light);color:var(--color-success-text);border-color:rgb(var(--color-success-text-rgb) / 0.22)}
        .badge-error{background:var(--color-error-light);color:var(--color-error-text);border-color:rgb(var(--color-error-rgb) / 0.24)}
        .badge-terra{background:var(--color-warning-light);color:var(--color-warning-text);border-color:rgb(var(--color-warning-text-rgb) / 0.22)}
        /* Border thickness and radius come from the same tokens the badges
           use, so a vet-type badge and a price chip sit at the same weight. */
        .price-chip{display:inline-flex;align-items:center;gap:5px;background:var(--color-cream);border:var(--pill-border-w,2px) solid var(--color-border);border-radius:var(--radius-md,8px);padding:4px 10px;font-size:14px}
        .price-chip-label{color:var(--color-muted);font-weight:600}
        .price-chip-value{color:var(--color-terracotta-700);font-weight:700}
        /* Pricing gate for logged-out users: blur the chips + overlay a signup CTA */
        .price-gate-wrap{position:relative}
        .price-gate-wrap.gated{padding:10px 0 20px}
        .price-gate-wrap.gated .price-gate-inner{filter:blur(5px);pointer-events:none;user-select:none}
        .price-gate-overlay{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;z-index:2;padding:0 16px}
        .price-gate-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;background:var(--color-navy-dark);color:var(--color-white);border:2px solid var(--color-navy-dark);border-radius:12px;padding:9px 18px;font-size:15px;font-weight:700;font-family:var(--font,'Urbanist',sans-serif);cursor:pointer;text-decoration:none;box-shadow:0 2px 10px rgb(var(--color-navy-dark-rgb) / 0.2);transition:background 0.15s,color 0.15s}
        @media (hover: hover) { .price-gate-btn:hover {background:var(--color-white);color:var(--color-navy-dark);border:2px solid var(--color-navy-dark)} }
        @media(max-width:768px){
          .price-gate-overlay{padding:0 12px}
          .price-gate-btn{width:100%}
        }
        .more-filters{overflow:hidden;max-height:0;opacity:0;transition:max-height 0.3s ease,opacity 0.24s ease}
        .more-filters.open{max-height:600px;opacity:1;overflow:visible}
        /* Two-row evenly-spaced filter bar. Every item is flex:1 so they share
           width equally and shrink together (no wrapping) from desktop to tablet. */
        .filters-row{display:flex;gap:12px;align-items:center}
        .filters-row-2{margin-top:0}
        /* Up to five filters here, all on one row on laptops and desktops,
           sharing the width equally (long values end in "…"). Only on
           tablet widths, where five would be too narrow to read, do they
           wrap; phones stack them (see max-width:768px). */
        @media(min-width:769px) and (max-width:1023px){.filters-row-2{flex-wrap:wrap}.filters-row-2>.fbar-item{flex:1 1 200px!important}}
        .fbar-item{flex:1 1 0!important;min-width:0}
        /* Proportional widths: search widest, filters narrowest, evenly distributed */
        .fbar-search{flex:2.2 1 0!important}
        .fbar-nbhd{flex:1.4 1 0!important}
        .fbar-sort{flex:1.2 1 0!important}
        .fbar-filters{flex:0.85 1 0!important}
        /* fbar-item and fbar-search now sit on .dir-search-wrap, so this
           targets the wrapper rather than the input it used to. */
        .dir-search-wrap.fbar-item{max-width:none}
        .filters-btn{height:44px;padding:0 16px;border-radius:12px;border: 1px solid var(--color-border-field);background:var(--color-white);color:var(--color-navy-dark);cursor:pointer;font-size:15px;font-weight:700;font-family:var(--font,'Urbanist',sans-serif);white-space:nowrap;display:inline-flex;align-items:center;justify-content:space-between;gap:8px;box-sizing:border-box;transition:all 0.15s}
        /* Label hard left, chevron hard right, at every width - matching the
           selects beside it. The label and its count badge are wrapped so they
           travel together; without the wrapper, space-between would push the
           badge into the middle of the button on its own. */
        .filters-btn-label{display:inline-flex;align-items:center;gap:8px}
        /* Muted when closed, white when open - the same two states the
           selects beside it use. It was inheriting the button's navy, which
           read as a heavier chevron than its neighbours. */
        .filters-chev{display:inline-flex;align-items:center;flex-shrink:0;color:var(--color-muted);transition:transform 0.26s ease,color 0.15s ease}
        .filters-btn.open .filters-chev{color:var(--color-white)}
        @media (hover: hover) { .filters-btn:hover {border-color:var(--color-navy-dark)} }
        .filters-btn.open{background:var(--color-navy-dark);color:var(--color-white);border-color:var(--color-navy-dark)}
        .filters-badge{background:var(--color-terracotta-600);color:var(--color-white);font-size:12px;font-weight:700;border-radius:9999px;min-width:20px;height:20px;display:inline-flex;align-items:center;justify-content:center;padding:0 6px}
        /* Active dropdown = dark/filled. A select is "active" when its value is
           set (handled inline via class), matching the mockup. */
        .pp-select.fbar-active{background-color:var(--color-navy-dark);color:var(--color-white);border-color:var(--color-navy-dark);background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1l5 5 5-5' stroke='${svgHex("white")}' stroke-width='1.5' fill='none' stroke-linecap='round'/%3E%3C/svg%3E")}
        /* Custom filter dropdown (Option C: muted prefix + bold value) */
        .fdd-wrap{position:relative;display:flex}
        .fdd-btn{width:100%;height:44px;padding:0 14px;border: 1px solid var(--color-border-field);border-radius:12px;background:var(--color-white);color:var(--color-navy-dark);cursor:pointer;font-family:var(--font,'Urbanist',sans-serif);font-size:15px;display:inline-flex;align-items:center;justify-content:space-between;gap:8px;box-sizing:border-box;transition:border-color 0.15s,background 0.15s;min-width:0}
        @media (hover: hover) { .fdd-btn:hover {border-color:var(--color-navy-dark)} }
        .fdd-text{display:inline-flex;align-items:baseline;gap:5px;overflow:hidden;white-space:nowrap;min-width:0}
        .fdd-prefix{color:var(--color-muted);font-weight:600;flex-shrink:0}
        .fdd-value{color:var(--color-navy-dark);font-weight:700;overflow:hidden;text-overflow:ellipsis}
        .fdd-chev{color:var(--color-muted);display:inline-flex;align-items:center;flex-shrink:0}
        .fdd-btn.fdd-active{background:var(--color-navy-dark);border-color:var(--color-navy-dark)}
        .fdd-btn.fdd-active .fdd-prefix{color:rgb(var(--color-white-rgb) / 0.6)}
        .fdd-btn.fdd-active .fdd-value{color:var(--color-white)}
        .fdd-btn.fdd-active .fdd-chev{color:rgb(var(--color-white-rgb) / 0.7)}
        .fdd-pop{position:absolute;top:50px;left:0;right:0;background:var(--color-white);border:1px solid var(--color-border);border-radius:12px;padding:6px;box-shadow:0 12px 32px rgb(var(--color-navy-dark-rgb) / 0.14);z-index:50;max-height:320px;overflow-y:auto}
        .fdd-opt{padding:10px 12px;border-radius:8px;font-size:15px;font-weight:500;color:var(--color-navy-dark);cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        @media (hover: hover) { .fdd-opt:hover {background:var(--color-cream)} }
        .fdd-opt.sel{background:var(--color-cream);color:var(--color-terracotta-700);font-weight:700}
        .fdd-group-label{font-size:11px;font-weight:700;color:var(--color-muted);text-transform:uppercase;letter-spacing:0.06em;padding:8px 12px 4px}
        .fdd-group + .fdd-group{position:relative;margin-top:8px;padding-top:8px}
        .fdd-group + .fdd-group::before{content:"";position:absolute;top:0;left:10px;right:10px;height:1px;background:var(--color-border)}
        .clear-all-filters{background:none;border:none;color:var(--color-terracotta-700);font-size:13px;font-weight:700;font-family:var(--font,'Urbanist',sans-serif);cursor:pointer;padding:8px 4px;transition:color 0.15s}
        @media (hover: hover) { .clear-all-filters:hover {color:var(--color-navy-dark)} }
        @media(max-width:768px){
          .vets-header{min-height:368px!important;height:368px!important;padding:80px 0 88px!important}
          /* Mobile: stack every control full-width. Use width:100% + flex:none,
             NEVER flex:1 (which would smash heights in a column). */
          .filters-row{flex-direction:column!important;align-items:stretch!important;gap:10px!important}
          .filters-row-2{margin-top:0!important}
          .fbar-item{flex:none!important;width:100%!important;max-width:none!important;box-sizing:border-box}
        }
        @keyframes shimmer{0%{background-position:-200% center}100%{background-position:200% center}}
        .skeleton{background:linear-gradient(90deg,var(--color-border) 25%,var(--color-border-strong) 50%,var(--color-border) 75%);background-size:200% 100%;animation:shimmer 1.8s infinite;border-radius:18px}
      `}</style>

      <div
        style={{
          background: "var(--color-cream)",
          minHeight: "calc(100vh - 64px)",
        }}
      >
        {/* Illustrated banner once this page's art exists (lib/heroArt.js);
            until then the current animated map header below. */}
        {heroArt("search") ? (
          <HeroBanner art={heroArt("search")} noFade>
            <p className="hb-eyebrow">California</p>
            <h1 className="hb-h1">Find a Vet</h1>
            <p className="hb-lede">
              {loading
                ? "\u00A0"
                : `${vets.length} verified vets across\u00A0California`}
            </p>
          </HeroBanner>
        ) : (
          <div
            className="vets-header"
            style={{
              background: "var(--color-navy-dark)",
              padding: "80px 0 88px",
              minHeight: "393px",
              position: "relative",
              overflow: "hidden",
              borderBottom: "1px solid rgb(var(--color-white-rgb) / 0.07)",
              boxSizing: "border-box",
            }}
          >
            <MapHeader isMobile={isMobile} onReady={handleZoomComplete} />
            <StarField />
            <div
              style={{
                position: "absolute",
                inset: 0,
                pointerEvents: "none",
                zIndex: 2,
                background:
                  "linear-gradient(to right, rgb(var(--color-navy-deeper-rgb) / 0.97) 0%, rgb(var(--color-navy-deeper-rgb) / 0.9) 18%, rgb(var(--color-navy-deeper-rgb) / 0.55) 34%, rgb(var(--color-navy-deeper-rgb) / 0.1) 48%, transparent 58%)",
              }}
            />
            <div
              style={{
                position: "absolute",
                inset: 0,
                pointerEvents: "none",
                zIndex: 2,
                background:
                  "linear-gradient(to bottom, rgb(var(--color-navy-deeper-rgb) / 0.35) 0%, transparent 22%, transparent 78%, rgb(var(--color-navy-deeper-rgb) / 0.35) 100%)",
              }}
            />

            <div
              className="pp-container"
              style={{
                position: "relative",
                zIndex: 4,
              }}
            >
              <p
                style={{
                  fontSize: "13px",
                  fontWeight: "700",
                  letterSpacing: "0.10em",
                  textTransform: "uppercase",
                  color: "var(--color-gold)",
                  marginBottom: "12px",
                }}
              >
                California
              </p>
              <h1
                style={{
                  fontSize: "clamp(30px,5.5vw,56px)",
                  fontWeight: "800",
                  color: "var(--color-white)",
                  fontFamily: "var(--font,'Urbanist',sans-serif)",
                  marginBottom: "16px",
                  letterSpacing: "-0.025em",
                  lineHeight: "1.05",
                }}
              >
                Find a Vet
              </h1>
              <p
                style={{
                  fontSize: "17px",
                  fontWeight: 500,
                  color: "rgb(var(--color-white-rgb) / 0.65)",
                  margin: 0,
                  lineHeight: "1.75",
                  maxWidth: "380px",
                }}
              >
                {loading
                  ? "\u00A0"
                  : `${vets.length} verified vets across California`}
              </p>
            </div>
          </div>
        )}

        <div
          className="pp-container"
          style={{
            paddingTop: "32px",
            paddingBottom: "80px",
          }}
        >
          <div
            style={{
              background: "var(--color-white)",
              borderRadius: "16px",
              padding: "20px",
              marginBottom: "20px",
              border: "1px solid var(--color-border)",
              boxShadow: "0 2px 8px rgb(var(--color-navy-dark-rgb) / 0.05)",
            }}
          >
            {/* A nudge, not a gate.
                Signed out there are no prices, so the page opens on 1,806
                clinics across the whole state in no order that means anything
                to the visitor. A ZIP fixes that in one keystroke and costs
                nothing now that the lookup is a local table — but it must not
                be a wall: Find a Vet is a main landing page, and hiding the
                list behind a form would hide 1,806 clinic listings from
                Google too. So the list still renders in full below this.

                It shows only to signed-out visitors with an empty search:
                signed in, the price sort is doing real work, and once someone
                has typed anything the prompt has done its job. */}
            {session === null && !search.trim() && (
              <p
                style={{
                  margin: "0 0 12px",
                  fontSize: "15px",
                  fontWeight: 600,
                  color: "var(--color-navy-dark)",
                }}
              >
                Enter your ZIP code to see the clinics closest to you.
              </p>
            )}

            <div
              className="filters-row"
              style={{
                display: "flex",
                gap: "12px",
                alignItems: "center",
              }}
            >
              {/* The input is wrapped so the clear button can sit inside it.
                  Clearing a search that returned nothing used to mean
                  backspacing through the whole term. */}
              <div className="dir-search-wrap fbar-item fbar-search">
                <input
                  aria-label="Search by vet name, neighborhood or ZIP"
                  type="text"
                  className="dir-search"
                  placeholder="Search by vet name, neighborhood or ZIP..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && (
                  <button
                    type="button"
                    className="dir-search-clear"
                    aria-label="Clear search"
                    onClick={() => setSearch("")}
                  >
                    <X size={16} strokeWidth={2.5} />
                  </button>
                )}
              </div>

              {/* neighborhood dropdown uses neighborhood||city composite value */}
              <FilterDropdown
                prefix="Area:"
                value={neighborhood}
                displayValue={
                  neighborhood === "All" ? "All" : neighborhood.split("||")[0]
                }
                grouped
                options={[
                  {
                    group: "",
                    items: [{ value: "All", label: "All Neighborhoods" }],
                  },
                  ...Object.entries(
                    vets.reduce((acc, v) => {
                      if (!v.neighborhood || !v.city) return acc;
                      if (!acc[v.city]) acc[v.city] = new Set();
                      acc[v.city].add(v.neighborhood);
                      return acc;
                    }, {}),
                  )
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([city, hoods]) => ({
                      group: city,
                      items: [...hoods].sort().map((h) => ({
                        value: `${h}||${city}`,
                        label: h,
                      })),
                    })),
                ]}
                onChange={(v) => setNeighborhood(v)}
                active={neighborhood !== "All"}
                widthClass="fbar-nbhd"
              />

              {/* Sort dropdown */}
              <FilterDropdown
                prefix="Sort:"
                value={sortBy}
                displayValue={sortLabel(sortBy)}
                options={SORT_OPTIONS}
                grouped
                onChange={chooseSort}
                active={false}
                widthClass="fbar-sort"
              />

              <button
                className={`filters-btn fbar-item fbar-filters${showMoreFilters ? " open" : ""}`}
                onClick={() => setShowMoreFilters(!showMoreFilters)}
              >
                <span className="filters-btn-label">
                  Filters
                  {activeFilterCount > 0 && (
                    <span className="filters-badge">{activeFilterCount}</span>
                  )}
                </span>
                <span
                  className="filters-chev"
                  style={{
                    transform: showMoreFilters
                      ? "rotate(180deg)"
                      : "rotate(0deg)",
                  }}
                >
                  <ChevronDown size={14} strokeWidth={2.4} />
                </span>
              </button>
            </div>

            <div className={`more-filters${showMoreFilters ? " open" : ""}`}>
              <div
                className="more-filters-pad"
                style={{
                  paddingTop: "16px",
                  marginTop: "16px",
                  borderTop: "1px solid var(--color-border)",
                }}
              >
                <div className="filters-row filters-row-2">
                  {/* Price dropdown — account only. With no prices in
                      state, a guest picking "Under $75" gets zero vets and
                      picking "No Pricing Available" gets every vet. Both are
                      wrong, so the filter isn't offered.

                      Order (13 Dec 2026): cost first (Exam fee, Payment
                      plans), then can I get in (Availability), then what
                      kind of clinic (Vet type, Ownership).

                      Nothing stands in for it. This slot used to hold an empty
                      spacer to keep four equal columns, but a signed-out
                      visitor just saw a hole between Availability and
                      Ownership and read it as a control that failed to load.
                      Every item here is flex:1, so dropping the slot lets the
                      filters that ARE offered share the row evenly. Same for
                      Type below. */}
                  {session ? (
                    <FilterDropdown
                      prefix="Exam fee:"
                      value={priceRange}
                      displayValue={
                        priceRange === "all"
                          ? "All"
                          : (
                              EXAM_FEE_RANGES.find(
                                (r) => r.value === priceRange,
                              ) || {}
                            ).label || "All"
                      }
                      options={EXAM_FEE_RANGES.map((x) => ({
                        value: x.value,
                        label: x.label,
                      }))}
                      onChange={(v) => setPriceRange(v)}
                      active={priceRange !== "all"}
                    />
                  ) : null}

                  {/* Payment plans dropdown — public: plans are on the
                      vets row, which everyone can read. */}
                  <FilterDropdown
                    prefix="Payment:"
                    value={paymentPlan}
                    displayValue={
                      (
                        PAYMENT_PLAN_OPTIONS.find(
                          (o) => o.value === paymentPlan,
                        ) || {}
                      ).label || "All"
                    }
                    options={PAYMENT_PLAN_OPTIONS}
                    onChange={(v) => setPaymentPlan(v)}
                    active={paymentPlan !== "All"}
                  />

                  {/* Availability dropdown */}
                  <FilterDropdown
                    prefix="Availability:"
                    value={acceptingFilter}
                    displayValue={
                      acceptingFilter === "Yes" ? "Accepting" : "All"
                    }
                    options={[
                      { value: "All", label: "All Vets" },
                      { value: "Yes", label: "Accepting Patients" },
                    ]}
                    onChange={(v) => setAcceptingFilter(v)}
                    active={acceptingFilter !== "All"}
                  />

                  {/* Vet type dropdown */}
                  {vetTypes.length > 2 ? (
                    <FilterDropdown
                      prefix="Vet type:"
                      value={vetTypeFilter}
                      displayValue={vetTypeFilter}
                      options={vetTypes.map((t) => ({ value: t, label: t }))}
                      onChange={(v) => setVetTypeFilter(v)}
                      active={vetTypeFilter !== "All"}
                    />
                  ) : null}

                  {/* Ownership dropdown */}
                  <FilterDropdown
                    prefix="Ownership:"
                    value={ownership}
                    displayValue={ownership}
                    options={["All", "Independent", "Corporate", "Other"].map(
                      (o) => ({ value: o, label: o }),
                    )}
                    onChange={(v) => setOwnership(v)}
                    active={ownership !== "All"}
                  />
                </div>
                {activeFilterCount > 0 && (
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "flex-end",
                      marginTop: "16px",
                    }}
                  >
                    <button
                      className="clear-all-filters"
                      onClick={() => {
                        setAcceptingFilter("All");
                        setPriceRange("all");
                        setOwnership("All");
                        setPaymentPlan("All");
                        setVetTypeFilter("All");
                      }}
                    >
                      Clear all filters
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <p
            style={{
              color: "var(--color-muted)",
              fontSize: "15px",
              fontWeight: 500,
              marginBottom: "16px",
            }}
          >
            {loading
              ? "\u00A0"
              : `${filtered.length} vet${filtered.length !== 1 ? "s" : ""} found`}
            {/* What the order means, when it isn't obvious from the menu. */}
            {!loading && sortBy === "near" && geoState === "asking" &&
              " · Finding your location…"}
            {!loading && sortBy === "near" && geoState === "ok" &&
              " · Closest first"}
          </p>

          {/* On its own line and in bold, unlike the two notes above it.
              Those are status; this one explains why the order is not the one
              the visitor asked for, so it has to be read rather than skimmed
              past at the end of a grey count. */}
          {!loading && sortBy === "recent" && geoState === "denied" && (
            <p
              style={{
                color: "var(--color-navy-dark)",
                fontSize: "15px",
                fontWeight: 700,
                margin: "-6px 0 16px",
              }}
            >
              Location is off, so showing the most recently verified first.
            </p>
          )}

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill,minmax(340px,1fr))",
              gap: "20px",
              alignItems: "stretch",
            }}
          >
            {loading
              ? [1, 2, 3, 4, 5, 6].map((i) => (
                  <div
                    key={`sk-${i}`}
                    className="skeleton"
                    style={{ height: "260px" }}
                  />
                ))
              : filtered.slice(0, visibleCount).map((vet) => {
                  const vp = prices[vet.id] || [];
                  const exam = pickLowest(
                    vp,
                    (p) => p.services?.name === "Doctor Exam",
                  );
                  const dental = pickLowest(
                    vp,
                    (p) => p.services?.name === "Dental Cleaning",
                  );
                  const spay = pickLowest(vp, (p) =>
                    SPAY_NAMES.includes(p.services?.name),
                  );
                  const neuter = pickLowest(vp, (p) =>
                    NEUTER_NAMES.includes(p.services?.name),
                  );
                  const lu = vet.last_verified
                    ? new Date(vet.last_verified + "T12:00:00")
                    : newestPrice[vet.id]
                      ? new Date(newestPrice[vet.id])
                      : null;
                  const isSaved = savedVetIds.has(vet.id);
                  return (
                    <div key={vet.id} className="vet-card-outer">
                      <div className="vet-card">
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start",
                            marginBottom: "8px",
                          }}
                        >
                          <div style={{ flex: 1, paddingRight: "12px" }}>
                            <Link
                              href={`/vet/${vet.slug}`}
                              style={{
                                fontSize: "17px",
                                fontWeight: "700",
                                color: "var(--color-navy-dark)",
                                textDecoration: "none",
                                fontFamily: "var(--font,'Urbanist',sans-serif)",
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                                overflow: "hidden",
                              }}
                            >
                              {vet.name}
                            </Link>
                            <p
                              style={{
                                fontSize: "15px",
                                fontWeight: "500",
                                color: "var(--color-muted)",
                                margin: "2px 0 0",
                                // letterSpacing: "0.02em",
                              }}
                            >
                              {[vet.neighborhood && vet.neighborhood.trim().toLowerCase() !== (vet.city || "").trim().toLowerCase() ? vet.neighborhood : null, vet.city]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-pressed={isSaved}
                            aria-label={
                              isSaved
                                ? `Remove ${vet.name} from saved vets`
                                : `Save ${vet.name}`
                            }
                            onClick={(e) => toggleSave(e, vet.id)}
                            className={`heart-btn${animatingId === vet.id ? " heart-animating" : ""}`}
                          >
                            <Heart
                              size={22}
                              strokeWidth={2}
                              color="var(--color-terracotta)"
                              fill={
                                isSaved ? "var(--color-terracotta)" : "none"
                              }
                            />
                          </button>
                        </div>
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: "8px",
                            marginBottom: "10px",
                          }}
                        >
                          {vet.accepting_new_patients === true && (
                            <span className="badge badge-success">
                              <Check size={12} strokeWidth={2.6} />
                              Accepting
                            </span>
                          )}
                          {vet.accepting_new_patients === false && (
                            <span className="badge badge-error">
                              <X size={12} strokeWidth={2.6} />
                              Not Accepting
                            </span>
                          )}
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
                              <span key={t} className="badge badge-navy">
                                {t}
                              </span>
                            ))}
                          {vet.ownership && (
                            <span className="badge badge-terra">
                              {vet.ownership}
                            </span>
                          )}
                        </div>
                        {vet.phone && (
                          <p
                            style={{
                              fontSize: "15px",
                              color: "var(--color-navy-dark)",
                              marginBottom: "4px",
                              fontWeight: "500",
                            }}
                          >
                            <a
                              href={`tel:${vet.phone}`}
                              style={{
                                color: "inherit",
                                textDecoration: "none",
                              }}
                            >
                              {formatPhone(vet.phone)}
                            </a>
                          </p>
                        )}
                        {/* "No pricing available" is a claim about the
                            clinic, so it can only be made when we have
                            actually looked. Signed out we never query, so
                            every card would have said it. Guests fall through
                            to the gated branch instead. */}
                        {session && !exam && !dental && !spay && !neuter ? (
                          <p
                            style={{
                              fontSize: "14px",
                              fontWeight: 500,
                              color: "var(--color-muted)",
                              fontStyle: "italic",
                              margin: "10px 0 0",
                            }}
                          >
                            No pricing available
                          </p>
                        ) : (
                          <div
                            className={`price-gate-wrap${!session ? " gated" : ""}`}
                          >
                            {!session && (
                              <div className="price-gate-overlay">
                                <Link
                                  href={authHref({
                                    tab: "signup",
                                    from: "vets-price-gate",
                                    redirect: "/vets",
                                  })}
                                  className="price-gate-btn"
                                >
                                  <Lock size={13} strokeWidth={2.5} />
                                  Sign up to see pricing
                                </Link>
                              </div>
                            )}
                            <div
                              className="price-gate-inner"
                              style={{
                                display: "flex",
                                gap: "8px",
                                marginTop: "10px",
                                marginBottom: "14px",
                                flexWrap: "wrap",
                                minHeight: "32px",
                              }}
                            >
                              {/* Redacted placeholders, not invented prices —
                                  see the note on the home page. Gives the blur
                                  something to blur so the card keeps its
                                  shape. aria-hidden: the sign-up link is the
                                  real content here. */}
                              {!session &&
                                ["Exam", "Dental", "Spay", "Neuter"].map(
                                  (label) => (
                                    <span
                                      key={label}
                                      className="price-chip"
                                      aria-hidden="true"
                                    >
                                      <span className="price-chip-label">
                                        {label}
                                      </span>
                                      <span className="price-chip-value">
                                        $•••
                                      </span>
                                    </span>
                                  ),
                                )}
                              {exam && (
                                <span className="price-chip">
                                  <span className="price-chip-label">Exam</span>
                                  <span className="price-chip-value">
                                    {exam._tiered ? "from " : ""}
                                    {formatPrice(
                                      exam.price_low,
                                      exam.price_high,
                                      exam.price_type,
                                    )}
                                  </span>
                                </span>
                              )}
                              {dental && (
                                <span className="price-chip">
                                  <span className="price-chip-label">
                                    Dental
                                  </span>
                                  <span className="price-chip-value">
                                    {dental._tiered ? "from " : ""}
                                    {formatPrice(
                                      dental.price_low,
                                      dental.price_high,
                                      dental.price_type,
                                    )}
                                  </span>
                                </span>
                              )}
                              {spay && (
                                <span className="price-chip">
                                  <span className="price-chip-label">Spay</span>
                                  <span className="price-chip-value">
                                    {spay._tiered ? "from " : ""}
                                    {formatPrice(
                                      spay.price_low,
                                      spay.price_high,
                                      spay.price_type,
                                    )}
                                  </span>
                                </span>
                              )}
                              {neuter && (
                                <span className="price-chip">
                                  <span className="price-chip-label">
                                    Neuter
                                  </span>
                                  <span className="price-chip-value">
                                    {neuter._tiered ? "from " : ""}
                                    {formatPrice(
                                      neuter.price_low,
                                      neuter.price_high,
                                      neuter.price_type,
                                    )}
                                  </span>
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginTop: "auto",
                            paddingTop: "14px",
                            borderTop: "1px solid var(--color-border)",
                          }}
                        >
                          <span
                            style={{
                              fontSize: "14px",
                              fontWeight: "500",
                              color: "var(--color-muted)",
                              // letterSpacing: "0.02em",
                            }}
                          >
                            {lu
                              ? `Last verified: ${lu.toLocaleDateString("en-US", { month: "long", year: "numeric" })}`
                              : ""}
                          </span>
                          <Link
                            href={`/vet/${vet.slug}`}
                            style={{
                              fontSize: "14px",
                              fontWeight: "700",
                              color: "var(--color-terracotta-700)",
                              textDecoration: "none",
                            }}
                          >
                            View profile{" "}
                            <ArrowRight
                              size={14}
                              strokeWidth={2.4}
                              style={{
                                marginLeft: "4px",
                                verticalAlign: "middle",
                              }}
                            />
                          </Link>
                        </div>
                      </div>
                    </div>
                  );
                })}
          </div>

          {visibleCount < filtered.length && (
            <div
              ref={loaderRef}
              style={{
                textAlign: "center",
                padding: "32px",
                color: "var(--color-muted)",
                fontSize: "15px",
                fontWeight: 500,
              }}
            >
              Loading more vets…
            </div>
          )}
          {visibleCount >= filtered.length &&
            filtered.length > 0 &&
            !loading && (
              <div
                style={{
                  textAlign: "center",
                  padding: "24px",
                  color: "var(--color-muted)",
                  fontSize: "15px",
                  fontWeight: 500,
                }}
              >
                All {filtered.length} vets shown
              </div>
            )}
          {!loading && filtered.length === 0 && (
            <div style={{ textAlign: "center", padding: "60px 20px" }}>
              <div style={{ marginBottom: "12px" }}>
                <ArtNoResults width={140} />
              </div>
              <p
                style={{
                  fontSize: "24px",
                  fontWeight: "700",
                  color: "var(--color-navy-dark)",
                  margin: "0 0 8px",
                }}
              >
                No vets found
              </p>
              <p
                style={{
                  fontSize: "16px",
                  fontWeight: 500,
                  color: "var(--color-muted)",
                  margin: 0,
                }}
              >
                Try adjusting your filters
              </p>
            </div>
          )}
        </div>
      </div>
      <VetsScrollTopButton />
    </>
  );
}

// Skeleton grid — shown while the route/data loads. Kept identical to the
// in-page loading state so the user sees ONE continuous skeleton instead of
// a spinner flashing then swapping to skeletons.
export function VetsSkeleton() {
  return (
    <div style={{ maxWidth: "1280px", margin: "0 auto", padding: "40px 24px" }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill,minmax(340px,1fr))",
          gap: "20px",
          alignItems: "stretch",
        }}
      >
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div
            key={`sk-${i}`}
            className="skeleton"
            style={{ height: "260px" }}
          />
        ))}
      </div>
      <style>{`
        @keyframes shimmer { 0%{background-position:-200% 0} 100%{background-position:200% 0} }
        .skeleton{background:linear-gradient(90deg,var(--color-border) 25%,var(--color-border-strong) 50%,var(--color-border) 75%);background-size:200% 100%;animation:shimmer 1.8s infinite;border-radius:18px}
      `}</style>
    </div>
  );
}

export default function VetsPage() {
  return (
    <Suspense fallback={<VetsSkeleton />}>
      <VetsContent />
    </Suspense>
  );
}
