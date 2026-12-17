"use client";

import {
  ArtStomach,
  ArtEyes,
  ArtSkin,
  ArtBreathing,
  ArtBehavior,
  ArtLimping,
  ArtSomethingElse,
} from "../../../components/BrandArt";
import { useEffect, useState, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../../lib/supabase";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  Dog,
  Cat,
  Bird,
  Rabbit,
  Fish,
  PawPrint,
  Mic,
  CircleStop,
  Clock,
  Sun,
  Calendar,
  CalendarDays,
  CircleAlert,
  TriangleAlert,
  OctagonAlert,
  ChevronDown,
  Clipboard,
  ChevronUp,
  ArrowLeft,
  CircleCheck,
} from "lucide-react";
import PageLoader from "../../../components/PageLoader";
import {
  triggerVetRecommendation,
  triggerCostEstimate,
  triggerVisitPrep,
} from "../../../lib/copilotApi";
import { renderMarkdown } from "../../../lib/renderMarkdown";
import { C } from "../../../lib/tokens";
import { onActivate, smoothScroll } from "../../../lib/a11y";

const SESSION_KEY = "petparrk_symptom_session";
const NAVBAR_H = 64;

// ── Species helpers (matches profile page logic) ────────────────────────
const BANNER_LUCIDE = {
  dog: Dog,
  cat: Cat,
  bird: Bird,
  small_furry: Rabbit,
  reptile_fish: Fish,
};

function speciesBucket(species) {
  if (!species) return null;
  const s = String(species).toLowerCase().trim();
  if (s.startsWith("dog")) return "dog";
  if (s.startsWith("cat")) return "cat";
  if (s.startsWith("bird")) return "bird";
  if (
    s.startsWith("rabbit") ||
    s.startsWith("hamster") ||
    s.startsWith("guinea") ||
    s.startsWith("ferret") ||
    s.startsWith("otter") ||
    s.startsWith("rat") ||
    s.startsWith("mouse")
  )
    return "small_furry";
  if (
    s.startsWith("reptile") ||
    s.startsWith("fish") ||
    s.startsWith("snake") ||
    s.startsWith("lizard") ||
    s.startsWith("turtle") ||
    s.startsWith("frog") ||
    s.startsWith("gecko")
  )
    return "reptile_fish";
  return null;
}

const SYMPTOM_AREAS = [
  {
    id: "stomach",
    label: "Stomach / Digestion",
    art: ArtStomach,
    desc: "Vomiting, diarrhea, not eating",
  },
  {
    id: "eyes_ears",
    label: "Eyes / Ears",
    art: ArtEyes,
    desc: "Discharge, scratching, redness",
  },
  {
    id: "skin",
    label: "Skin / Coat",
    art: ArtSkin,
    desc: "Itching, rash, hair loss, lumps",
  },
  {
    id: "breathing",
    label: "Breathing / Cough",
    art: ArtBreathing,
    desc: "Coughing, wheezing, labored breath",
  },
  {
    id: "behavior",
    label: "Behavior / Energy",
    art: ArtBehavior,
    desc: "Lethargy, hiding, confusion",
  },
  {
    id: "movement",
    label: "Limping / Movement",
    art: ArtLimping,
    desc: "Limping, stiffness, won't stand",
  },
  {
    id: "other",
    label: "Something else",
    art: ArtSomethingElse,
    desc: "Doesn't fit the categories above",
  },
];
const DURATIONS = [
  {
    id: "just_now",
    label: "Just started",
    icon: Clock,
    desc: "Less than an hour ago",
  },
  { id: "today", label: "Today", icon: Sun, desc: "Started sometime today" },
  {
    id: "few_days",
    label: "2–3 days",
    icon: Calendar,
    desc: "Been going on a couple days",
  },
  {
    id: "week_plus",
    label: "A week or more",
    icon: CalendarDays,
    desc: "Ongoing for a while",
  },
];
const SEVERITIES = [
  {
    id: "mild",
    label: "Mild",
    icon: CircleAlert,
    desc: "Barely noticeable. Eating, drinking, acting mostly normal.",
    color: C.success,
    bg: "var(--color-success-light)",
    border: "rgb(var(--color-success-text-rgb) / 0.22)",
  },
  {
    id: "moderate",
    label: "Moderate",
    icon: TriangleAlert,
    desc: "Clearly not themselves. Something is off but they're responsive.",
    color: "var(--color-warning)",
    bg: "var(--color-caution-light)",
    border: "rgb(var(--color-caution-rgb) / 0.4)",
  },
  {
    id: "severe",
    label: "Severe",
    icon: OctagonAlert,
    desc: "Visibly distressed, in pain, or not responding normally.",
    color: C.error,
    bg: "var(--color-error-light)",
    border: "rgb(var(--color-error-rgb) / 0.24)",
  },
];

function PetChip({ selectedPet, onStartOver }) {
  if (!selectedPet) return null;
  return (
    <div
      style={{
        marginBottom: "14px",
        padding: "10px 14px",
        background: "var(--color-white)",
        borderRadius: "12px",
        border: `1px solid ${C.border}`,
        color: C.navyDark,
        cursor: "default",
      }}
    >
      {/* Top row: avatar + name + desktop actions */}
      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
        <div
          style={{
            width: "45px",
            height: "45px",
            borderRadius: "50%",
            background: C.cream,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
            border: `1.5px solid ${C.border}`,
            flexShrink: 0,
            color: C.terracotta,
          }}
        >
          {selectedPet.photo_url ? (
            <img
              src={selectedPet.photo_url}
              alt={selectedPet.name}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : (
            (() => {
              const SpeciesIcon =
                BANNER_LUCIDE[speciesBucket(selectedPet.species)] || PawPrint;
              // 18px inside a 45px chip filled only 40% of it. 27px matches
              // the proportion the species icon has on the Pet Card tiles.
              return <SpeciesIcon size={27} strokeWidth={1.8} />;
            })()
          )}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className="pc-name">Checking on {selectedPet.name}</p>
          <p
            style={{
              margin: 0,
              fontSize: "16px",
              fontWeight: "600",
            }}
          >
            {selectedPet.species && (
              <span style={{ color: C.muted }}>{selectedPet.species}</span>
            )}
            {selectedPet.species && selectedPet.breed && (
              <span style={{ color: C.muted }}>{" · "}</span>
            )}
            {selectedPet.breed && (
              <span style={{ color: C.navyDark }}>{selectedPet.breed}</span>
            )}
          </p>
        </div>
        {/* Desktop: Triage chip in top row */}
        <div className="pc-desk-actions">
          <span
            style={{
              fontSize: "12px",
              background: C.cream,
              padding: "4px 10px",
              borderRadius: "20px",
              color: C.navyDark,
              fontWeight: "700",
              border: `2px solid ${C.border}`,
              whiteSpace: "nowrap",
            }}
          >
            Triage
          </span>
        </div>
      </div>
      {/* Mobile: Triage chip on second row, indented past avatar */}
      <div className="pc-mob-actions">
        <span
          style={{
            fontSize: "12px",
            background: C.cream,
            padding: "4px 10px",
            borderRadius: "20px",
            color: C.navyDark,
            fontWeight: "700",
            border: `1px solid ${C.border}`,
            whiteSpace: "nowrap",
          }}
        >
          Triage
        </span>
      </div>
    </div>
  );
}

export default function SymptomCheckerChatPage() {
  const router = useRouter();
  const [session, setSession] = useState(undefined);
  const [selectedPet, setSelectedPet] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [streaming, setStreaming] = useState(false);
  // Screen readers: replies stream in a few words at a time, so a live region
  // on the bubble would read fragments. Announce each reply once it's complete.
  const [srReply, setSrReply] = useState("");
  const wasStreaming = useRef(false);
  useEffect(() => {
    if (streaming) {
      wasStreaming.current = true;
      return;
    }
    if (!wasStreaming.current) return;
    wasStreaming.current = false;
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant" || !last.content) return;
    const text = last.content
      .replace(/\*\*|__/g, "")
      .replace(/^#+\s*/gm, "")
      .replace(/^\s*[-*•]\s+/gm, "")
      .trim();
    // Clear first so a reply identical to the last one is still announced.
    setSrReply("");
    setTimeout(() => setSrReply(text), 100);
  }, [streaming, messages]);
  const [triageResult, setTriageResult] = useState(null);
  const [differentials, setDifferentials] = useState([]);
  const [recommendation, setRecommendation] = useState(null);
  const [recommendationLoading, setRecommendationLoading] = useState(false);
  const [costEstimates, setCostEstimates] = useState({}); // { vetId: estimateData }
  const [estimateLoading, setEstimateLoading] = useState({}); // { vetId: true }
  const [visitPrep, setVisitPrep] = useState(null); // { visitPrepId, prepContent }
  const [visitPrepLoading, setVisitPrepLoading] = useState(false);
  const [visitPrepExpanded, setVisitPrepExpanded] = useState(false);
  const [visitPrepError, setVisitPrepError] = useState("");
  // Follow-up: links this check to a prior one and supplies background context.
  const [followUpCheckId, setFollowUpCheckId] = useState(null);
  const [followUpSummary, setFollowUpSummary] = useState(null);
  const [triageCardExpanded, setTriageCardExpanded] = useState(true);
  // Transitions stay off until a toggle is pressed — see .triage-body.
  const [toggleUsed, setToggleUsed] = useState(false);
  const [nearbyVets, setNearbyVets] = useState([]);

  // Location-aware vets. Everything below feeds /api/vets/nearby, which ranks
  // by triage, distance and open-now — the same route the home page uses, so
  // the two can't disagree about what's near you.
  const [specialistVets, setSpecialistVets] = useState([]);
  const [nearbyCovered, setNearbyCovered] = useState(null); // null = not asked yet
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [userLocation, setUserLocation] = useState(null); // {lat,lng} or {zip}
  const [zipInput, setZipInput] = useState("");
  const [locError, setLocError] = useState("");
  const LOCATION_KEY = "petparrk_location";

  // Resuming a check after a guest signs up. The conversation is held in
  // localStorage rather than this tab's sessionStorage, because confirming an
  // email opens the link in a new tab — anything kept only in this tab would
  // be gone by the time they came back.
  const PENDING_KEY = "petparrk_pending_check";
  const [pendingResume, setPendingResume] = useState(null);
  const [resumedFromGuest, setResumedFromGuest] = useState(false);
  const [showSavePet, setShowSavePet] = useState(false);
  const [savePetName, setSavePetName] = useState("");
  const [savingPet, setSavingPet] = useState(false);
  const [savePetError, setSavePetError] = useState("");
  const [savedPetName, setSavedPetName] = useState("");
  const [unansweredQuestion, setUnansweredQuestion] = useState("");
  const [autoSend, setAutoSend] = useState(false);
  // Pets the person already has. If they added one before coming back here —
  // from the profile, say — the check should attach to it rather than create
  // a duplicate. "new" means create a pet from what they told the checker.
  const [ownPets, setOwnPets] = useState([]);
  const [savePetChoice, setSavePetChoice] = useState("new");
  const [guestMode, setGuestMode] = useState(false);
  const [guestPet, setGuestPet] = useState({ species: "", breed: "", age: "" });
  const [freeCheckUsed, setFreeCheckUsed] = useState(false);
  // Set by the symptom-checker landing page when a guest passes Turnstile,
  // carried through the session object. Null for signed-in users.
  const [guestCaptchaToken, setGuestCaptchaToken] = useState(null);
  // Set when someone picks a severity before verification has finished, so
  // the tap gets an explanation instead of being silently ignored.
  const [captchaPending, setCaptchaPending] = useState(false);

  // Turnstile lives here rather than only on the landing page. Five different
  // places write the guest session and only one of them carried a token, so
  // any other entry path — Start New Check, the back link, a resumed session —
  // arrived with nothing and the first message was rejected. Every path ends
  // up on this page, so this is the one place that covers them all.
  const [guidedStep, setGuidedStep] = useState(1);
  // Invisible widget: verifies silently so a challenge never interrupts
  // someone mid-triage. Sign-in keeps the managed widget, where a visible
  // check reads as reassurance. Falls back to the managed key if the
  // invisible one isn't configured.
  const TURNSTILE_SITE_KEY =
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY_INVISIBLE ||
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const turnstileRef = useRef(null);
  const turnstileWidgetId = useRef(null);

  // One id per check. Going back to Step 3 and re-picking a severity clears
  // the messages and sends a fresh first message — which the route used to
  // count as a second check. The id is created once when this page mounts, so
  // it survives going back, and the server counts each id once. A genuinely
  // new check always means a fresh mount: Start New Check navigates away to
  // /symptom-checker and back.
  const checkIdRef = useRef(null);
  if (checkIdRef.current === null) {
    checkIdRef.current =
      (typeof crypto !== "undefined" &&
        crypto.randomUUID &&
        crypto.randomUUID()) ||
      String(Date.now()) + Math.random().toString(36).slice(2);
  }

  // A per-browser id so the guest allowance follows the device, not just the
  // network address. Clearable by the user, so the server treats it as one
  // signal among two rather than proof of anything.
  function getDeviceId() {
    if (typeof window === "undefined") return null;
    try {
      let id = localStorage.getItem("petparrk_device_id");
      if (!id) {
        id =
          (crypto.randomUUID && crypto.randomUUID()) ||
          String(Date.now()) + Math.random().toString(36).slice(2);
        localStorage.setItem("petparrk_device_id", id);
      }
      return id;
    } catch {
      return null;
    }
  }

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return;
    // Match the server's definition of a guest: no signed-in session. The
    // client's guestMode flag is only set by some entry paths, so gating on it
    // left the widget unrendered for Start New Check, the back link and
    // resumed sessions — while the route still demanded a token.
    if (session || session === undefined) return;
    if (guestCaptchaToken) return;
    let widgetId;
    function renderWidget() {
      if (!window.turnstile || !turnstileRef.current) return;
      if (turnstileRef.current.dataset.rendered === "1") return;
      turnstileRef.current.dataset.rendered = "1";
      widgetId = window.turnstile.render(turnstileRef.current, {
        sitekey: TURNSTILE_SITE_KEY,
        // Stay hidden unless Cloudflare actually needs the person to do
        // something. Without this the widget could flash into view on the
        // severity step and vanish again once it passed.
        appearance: "interaction-only",
        callback: (token) => setGuestCaptchaToken(token),
        "expired-callback": () => setGuestCaptchaToken(null),
        "error-callback": () => setGuestCaptchaToken(null),
      });
      turnstileWidgetId.current = widgetId;
    }
    if (window.turnstile) {
      renderWidget();
      return;
    }
    const existing = document.querySelector(
      'script[src*="challenges.cloudflare.com"]',
    );
    const script = existing || document.createElement("script");
    if (!existing) {
      script.src =
        "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", renderWidget);
    return () => {
      script.removeEventListener("load", renderWidget);
      // Cloudflare keeps its own registry of widget ids. Without this it logs
      // "Cannot find Widget" when React removes the node from underneath it —
      // which is exactly what the console was showing.
      if (widgetId && window.turnstile?.remove) {
        try {
          window.turnstile.remove(widgetId);
        } catch {}
      }
    };
    // The container is mounted outside AnimatePresence, so it exists from the
    // first step onward and this runs once instead of chasing step changes.
  }, [TURNSTILE_SITE_KEY, session, guestCaptchaToken]);
  const [triageMounted, setTriageMounted] = useState(false);
  const [ready, setReady] = useState(false);
  const [guidedAnswers, setGuidedAnswers] = useState({
    area: null,
    duration: null,
    severity: null,
  });
  const [stepDirection, setStepDirection] = useState(1);
  // After a card is chosen (or Back), the old step unmounts and focus would
  // fall to <body>, sending screen readers to the top of the page. Move it to
  // the new step's question instead. Only set by user actions, never on load.
  const focusStepHeading = useRef(false);
  const stepHeadingRef = useCallback((el) => {
    if (el && focusStepHeading.current) {
      focusStepHeading.current = false;
      el.focus({ preventScroll: true });
    }
  }, []);
  const [recording, setRecording] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);

  const messagesAreaRef = useRef(null);
  const textareaRef = useRef(null);
  const recognitionRef = useRef(null);
  const initializedRef = useRef(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_e, s) =>
      // Only when the user actually changes. Supabase fires an event when a
      // tab regains focus and hands back a fresh session object; taking it
      // re-ran every effect keyed on `session`, which refetched the location
      // and the nearby vets and rebuilt the triage card underneath you.
      setSession((prev) =>
        prev?.user?.id === s?.user?.id && !!prev === !!s ? prev : s,
      ),
    );
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    try {
      // Returning from sign-up? Restore the conversation still as a guest,
      // with the wall up. It only unlocks once the sign-in is confirmed (see
      // the effect below) — restoring it unlocked would let anyone type this
      // address by hand and get an unlimited chat without an account.
      try {
        const params = new URLSearchParams(window.location.search);
        if (params.get("resume") === "1") {
          const pending = JSON.parse(
            localStorage.getItem(PENDING_KEY) || "null",
          );
          const fresh =
            pending && Date.now() - (pending.savedAt || 0) < 24 * 3600 * 1000;
          if (fresh && pending.messages?.length) {
            sessionStorage.setItem(
              SESSION_KEY,
              JSON.stringify({
                messages: pending.messages,
                triageResult: pending.triageResult || null,
                differentials: pending.differentials || [],
                guestMode: true,
                guestPet: pending.guestPet || {
                  species: "",
                  breed: "",
                  age: "",
                },
                freeCheckUsed: true,
              }),
            );
            setPendingResume(pending);
            // Drop resume=1 from the address. It has done its job, and a
            // leftover flag reads as if something is still pending. This
            // rewrites the address without reloading or adding history.
            try {
              const url = new URL(window.location.href);
              url.searchParams.delete("resume");
              window.history.replaceState(null, "", url.pathname + url.search);
            } catch {}
          }
        }
      } catch {}
      const saved = sessionStorage.getItem(SESSION_KEY);
      if (!saved) {
        router.replace("/symptom-checker");
        return;
      }
      const parsed = JSON.parse(saved);
      // Follow-up linkage carried from the entry page.
      if (parsed.followUpCheckId) setFollowUpCheckId(parsed.followUpCheckId);
      if (parsed.followUpSummary) setFollowUpSummary(parsed.followUpSummary);
      if (parsed.autoStart && parsed.selectedPet) {
        setSelectedPet(parsed.selectedPet);
        setGuidedStep(1);
        setReady(true);
      } else if (parsed.autoStart && parsed.guestMode) {
        setGuestMode(true);
        setGuestPet(parsed.guestPet || { species: "", breed: "", age: "" });
        setGuidedStep(1);
        setReady(true);
      } else if (parsed.messages?.length > 0) {
        setSelectedPet(parsed.selectedPet || null);
        setMessages(parsed.messages || []);
        setTriageResult(parsed.triageResult || null);
        setDifferentials(parsed.differentials || []);
        setGuestMode(parsed.guestMode || false);
        setGuestPet(parsed.guestPet || { species: "", breed: "", age: "" });
        setFreeCheckUsed(parsed.freeCheckUsed || false);
        setGuestCaptchaToken(parsed.captchaToken || null);
        if (parsed.recommendation) setRecommendation(parsed.recommendation);
        if (parsed.costEstimates) setCostEstimates(parsed.costEstimates);
        if (parsed.visitPrep) setVisitPrep(parsed.visitPrep);
        if (parsed.resumedFromGuest) setResumedFromGuest(true);
        setGuidedStep("chat");
        setReady(true);
      } else {
        router.replace("/symptom-checker");
      }
    } catch (e) {
      router.replace("/symptom-checker");
    }
  }, []);

  useEffect(() => {
    if (!ready || messages.length === 0) return;
    try {
      sessionStorage.setItem(
        SESSION_KEY,
        JSON.stringify({
          selectedPet,
          messages,
          triageResult,
          differentials,
          guestMode,
          guestPet,
          freeCheckUsed,
          recommendation,
          costEstimates,
          visitPrep,
          followUpCheckId,
          followUpSummary,
          resumedFromGuest,
        }),
      );
    } catch (e) {}
  }, [
    messages,
    triageResult,
    differentials,
    selectedPet,
    guestMode,
    freeCheckUsed,
    recommendation,
    costEstimates,
    visitPrep,
    followUpCheckId,
    followUpSummary,
    ready,
  ]);

  // Auto-scroll to bottom of messages area on new content
  useEffect(() => {
    if (messagesAreaRef.current) {
      messagesAreaRef.current.scrollTop = messagesAreaRef.current.scrollHeight;
    }
  }, [messages]);

  // When triage first appears — scroll messages area to TOP so user sees result card
  const animatedTriageRef = useRef(null);
  useEffect(() => {
    if (!triageResult || guidedStep !== "chat") return;
    // Animate once per result. This unmounts the card and remounts it to
    // replay the entrance — fine the first time, but it re-ran on any render
    // that re-triggered the effect, and switching browser tabs does exactly
    // that: Supabase fires an auth state change on focus. The card blinked
    // open and shut every time you came back.
    const key = JSON.stringify(triageResult);
    if (animatedTriageRef.current === key) {
      setTriageMounted(true);
      return;
    }
    animatedTriageRef.current = key;
    setTriageMounted(false);
    requestAnimationFrame(() => {
      setTriageMounted(true);
      setTimeout(() => {
        if (messagesAreaRef.current)
          messagesAreaRef.current.scrollTo({
            top: 0,
            behavior: smoothScroll(),
          });
      }, 150);
    });
    // Vets are loaded by the location effect below, not here. This used to
    // fetch the first three active vets in the table — no location, no
    // ordering — which is how a guest in Oakland was shown clinics in
    // Yorba Linda and Coronado.
  }, [triageResult, guidedStep]);

  // Remember where someone is, so they're asked once rather than every check.
  // Signed-in users fall back to the ZIP on their profile.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(LOCATION_KEY) || "null");
      if (saved && (typeof saved.lat === "number" || saved.zip)) {
        setUserLocation(saved);
        return;
      }
    } catch {}
    if (!session?.user?.id) return;
    supabase
      .from("profiles")
      .select("zip_code")
      .eq("id", session.user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.zip_code && /^\d{5}$/.test(data.zip_code)) {
          // Same guard: a new object here would refetch vets for a ZIP we
          // already have.
          setUserLocation((prev) =>
            prev?.zip === data.zip_code ? prev : { zip: data.zip_code },
          );
        }
      });
  }, [session]);

  // Load vets whenever there's a result that calls for one and a location to
  // search from. Monitor-at-home results never ask.
  useEffect(() => {
    if (!triageResult || triageResult === "MONITOR" || !userLocation) return;
    let cancelled = false;
    setNearbyLoading(true);
    const species = (selectedPet || guestPet)?.species || "";
    fetch("/api/vets/nearby", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(typeof userLocation.lat === "number"
          ? { lat: userLocation.lat, lng: userLocation.lng }
          : { zip: userLocation.zip }),
        triage: triageResult,
        differentials,
        species,
      }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data.error) {
          setLocError(
            data.error === "zip_outside_california"
              ? "Nehalyn only covers California right now. Try a California ZIP code, or call your nearest vet directly."
              : data.error === "zip_invalid" || data.error === "zip_not_found"
                ? "We couldn't find that ZIP code. Check it and try again."
                : "Something went wrong finding vets. Try again.",
          );
          setNearbyVets([]);
          setSpecialistVets([]);
          setNearbyCovered(null);
          // Clear the location so the prompt comes back with the error shown.
          // Keeping it set hid the ZIP field, so a mistyped ZIP was a dead end.
          setUserLocation(null);
          try {
            localStorage.removeItem(LOCATION_KEY);
          } catch {}
          return;
        }
        setNearbyVets(data.primary || []);
        setSpecialistVets(data.specialists || []);
        setNearbyCovered(!!data.covered);
        // Keep the resolved point, so a ZIP isn't looked up again next time.
        try {
          localStorage.setItem(
            LOCATION_KEY,
            JSON.stringify({
              lat: data.lat,
              lng: data.lng,
              zip: userLocation.zip || null,
            }),
          );
        } catch {}
      })
      .catch(() => {
        if (!cancelled)
          setLocError("Something went wrong finding vets. Try again.");
      })
      .finally(() => {
        if (!cancelled) setNearbyLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [triageResult, userLocation, differentials]);

  function useMyLocation() {
    setLocError("");
    if (!navigator.geolocation) {
      setLocError(
        "Your browser can't share location. Enter a ZIP code instead.",
      );
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        setUserLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        }),
      (err) => {
        // Name the actual cause. On a Mac, "unavailable" usually means Location
        // Services is off for the browser in System Settings — different from
        // someone saying no, and not something a retry will fix.
        if (err && err.code === 1) {
          setLocError("Location access was blocked. Enter a ZIP code instead.");
        } else if (err && err.code === 2) {
          setLocError(
            "Your location isn't available right now. Enter a ZIP code instead.",
          );
        } else {
          setLocError(
            "Finding your location took too long. Enter a ZIP code instead.",
          );
        }
      },
      { timeout: 10000, maximumAge: 600000 },
    );
  }

  function submitZip(e) {
    e?.preventDefault?.();
    const z = zipInput.trim();
    if (!/^\d{5}$/.test(z)) {
      setLocError("Enter a 5-digit ZIP code.");
      return;
    }
    setLocError("");
    setUserLocation({ zip: z });
  }

  // Unlock a resumed check only once the sign-in is confirmed. Until then the
  // conversation shows with the guest wall still up.
  useEffect(() => {
    if (!pendingResume || !session?.user?.id) return;
    setGuestMode(false);
    setFreeCheckUsed(false);
    setResumedFromGuest(true);
    setShowSavePet(true);
    // The wall message is still sitting in the transcript, telling someone
    // who now has an account that they're out of checks. Replace rather than
    // remove — a message vanishing from a conversation they just read is its
    // own small confusion.
    setMessages((prev) => {
      const replaced = prev.map((m) =>
        m.role === "assistant" &&
        typeof m.content === "string" &&
        m.content.startsWith("You've used both of your free checks")
          ? {
              ...m,
              content: "You're signed in now. Let's pick up where we left off.",
            }
          : m,
      );
      // A third attempt is blocked before the check runs, so the question was
      // never answered — they'd come back to their own words and nothing
      // else. Offer to run it rather than making them retype it.
      const lastUser = [...replaced].reverse().find((m) => m.role === "user");
      setUnansweredQuestion(lastUser && !triageResult ? lastUser.content : "");
      return replaced;
    });
    // paging-ok: the signed-in owner's own pets
    supabase
      .from("pets")
      .select("id, name, species, breed, slug")
      .eq("owner_id", session.user.id)
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        const list = data || [];
        setOwnPets(list);
        // If one of their pets matches what the checker was told, pick it —
        // most likely they added this same pet from the profile.
        const want = String(
          pendingResume?.guestPet?.species || "",
        ).toLowerCase();
        const match = list.find(
          (p) => want && String(p.species || "").toLowerCase() === want,
        );
        setSavePetChoice(match ? match.id : "new");
      });
  }, [pendingResume, session]);

  // The checker asks for an age ("3 years", "7 months"); pets store a
  // birthday. Estimate one from the age and flag it as estimated, so the pet's
  // age keeps updating correctly instead of being frozen at what was typed.
  function birthdayFromAge(age) {
    const m = String(age || "")
      .toLowerCase()
      .match(/(\d+(?:\.\d+)?)\s*(year|yr|y|month|mo|week|wk)?/);
    if (!m) return null;
    const n = parseFloat(m[1]);
    if (!Number.isFinite(n) || n <= 0) return null;
    const unit = m[2] || "year";
    const d = new Date();
    if (unit.startsWith("w")) d.setDate(d.getDate() - Math.round(n * 7));
    else if (unit.startsWith("m")) d.setMonth(d.getMonth() - Math.round(n));
    else d.setMonth(d.getMonth() - Math.round(n * 12));
    return d.toISOString().slice(0, 10);
  }

  function clearPendingResume() {
    try {
      localStorage.removeItem(PENDING_KEY);
    } catch {}
    setPendingResume(null);
    setShowSavePet(false);
  }

  // Save the pet the guest described, then attach this check to it, so it
  // lands in their health history. The database generates the pet's slug,
  // the same way it does for pets added from the profile.
  async function savePetAndCheck(e) {
    e?.preventDefault?.();
    if (!session?.user?.id) return;
    const usingExisting = savePetChoice !== "new";
    const name = savePetName.trim();
    if (!usingExisting && !name) {
      setSavePetError("Add your pet's name to save this check.");
      return;
    }
    setSavingPet(true);
    setSavePetError("");

    let pet;
    if (usingExisting) {
      // Attach to a pet they already have — no new pet, no duplicate.
      pet = ownPets.find((p) => p.id === savePetChoice);
      if (!pet) {
        setSavingPet(false);
        setSavePetError("Choose a pet, or add a new one.");
        return;
      }
    } else {
      const birthday = birthdayFromAge(guestPet?.age);
      const { data, error: petErr } = await supabase
        .from("pets")
        .insert({
          owner_id: session.user.id,
          name,
          species: guestPet?.species || null,
          breed: guestPet?.breed || null,
          birthday,
          is_birthday_estimated: !!birthday,
        })
        .select()
        .single();
      if (petErr || !data) {
        setSavingPet(false);
        setSavePetError("We couldn't save your pet. Please try again.");
        return;
      }
      pet = data;
    }
    if (triageResult) {
      const { error: checkErr } = await supabase.from("symptom_checks").insert({
        pet_id: pet.id,
        owner_id: session.user.id,
        triage_result: triageResult,
        differentials,
        transcript: JSON.stringify(messages),
        created_at: new Date().toISOString(),
      });
      if (checkErr)
        console.error("symptom_checks insert failed:", checkErr.message);
    }
    setSelectedPet(pet);
    setResumedFromGuest(false);
    setSavedPetName(pet.name || name);
    // Saving swaps the add-pet block for the prep control, which sits further
    // down the triage card — so the thing they just unlocked was off screen
    // and they had to find it. Bring it to them.
    setTimeout(() => {
      // start, not center — centring left it sitting somewhere different from
      // where the block had been, so it felt like the page had moved.
      const el = document.querySelector(".triage-prep-toggle");
      if (el) {
        const y = el.getBoundingClientRect().top + window.scrollY - 120;
        window.scrollTo({ top: y, behavior: smoothScroll() });
      }
    }, 120);
    setSavingPet(false);
    clearPendingResume();
  }

  // Keep the conversation without creating a pet. The chat stays open.
  function skipSavePet() {
    clearPendingResume();
  }

  // Hold the conversation before sending a guest to sign up, so it's still
  // here when they return — in whatever tab that turns out to be.
  function holdCheckForSignup() {
    try {
      localStorage.setItem(
        PENDING_KEY,
        JSON.stringify({
          messages,
          triageResult,
          differentials,
          guestPet,
          savedAt: Date.now(),
        }),
      );
    } catch {}
  }

  function changeLocation() {
    try {
      localStorage.removeItem(LOCATION_KEY);
    } catch {}
    setUserLocation(null);
    setNearbyVets([]);
    setSpecialistVets([]);
    setNearbyCovered(null);
    setZipInput("");
  }

  useEffect(() => {
    if (guidedStep !== "chat") return;
    if (window.innerWidth >= 768) textareaRef.current?.focus();
  }, [guidedStep]);

  useEffect(() => {
    const ua = navigator.userAgent;
    if (ua.includes("Firefox") || ua.includes("FxiOS") || ua.includes("CriOS"))
      return;
    if (/iPhone|iPad|iPod/.test(ua) && !ua.includes("Safari")) return;
    setSpeechSupported(
      !!(window.SpeechRecognition || window.webkitSpeechRecognition),
    );
  }, []);

  // Scroll to top whenever guidedStep changes (better UX on mobile)
  useEffect(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: smoothScroll() });
    }
  }, [guidedStep]);

  // Auto-resize textarea
  const adjustTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 180) + "px";
  }, []);

  function handleInputChange(e) {
    setInput(e.target.value);
    adjustTextarea();
  }

  function toggleRecording() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    if (recording) {
      recognitionRef.current?.stop();
      setRecording(false);
      return;
    }
    const r = new SR();
    r.continuous = false;
    r.interimResults = false;
    r.lang = "en-US";
    r.onresult = (e) => {
      setInput((p) =>
        p ? p + " " + e.results[0][0].transcript : e.results[0][0].transcript,
      );
      setTimeout(adjustTextarea, 10);
    };
    r.onerror = (e) => {
      setRecording(false);
      if (e.error === "not-allowed") alert("Mic access denied.");
    };
    r.onend = () => setRecording(false);
    recognitionRef.current = r;
    r.start();
    setRecording(true);
  }

  function resetSession() {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch (e) {}
    router.push("/symptom-checker");
  }
  function selectArea(area) {
    setGuidedAnswers((a) => ({ ...a, area }));
    focusStepHeading.current = true;
    setStepDirection(1);
    setGuidedStep(2);
  }
  function selectDuration(duration) {
    setGuidedAnswers((a) => ({ ...a, duration }));
    focusStepHeading.current = true;
    setStepDirection(1);
    setGuidedStep(3);
  }

  function processContent(content, prevTriage) {
    let newTriage = prevTriage;
    if (content.includes("[TRIAGE_RESULT: EMERGENCY]")) newTriage = "EMERGENCY";
    else if (content.includes("[TRIAGE_RESULT: SEE_VET]"))
      newTriage = "SEE_VET";
    else if (content.includes("[TRIAGE_RESULT: MONITOR]"))
      newTriage = "MONITOR";
    const diffMatch = content.match(/\[DIFFERENTIALS:\s*([^\]]+)\]/);
    const parsedDiffs = diffMatch
      ? diffMatch[1]
          .split(",")
          .map((d) => d.trim())
          .filter(Boolean)
      : [];
    const clean = content
      .replace(/\[TRIAGE_RESULT: EMERGENCY\]/g, "")
      .replace(/\[TRIAGE_RESULT: SEE_VET\]/g, "")
      .replace(/\[TRIAGE_RESULT: MONITOR\]/g, "")
      .replace(/\[DIFFERENTIALS:[^\]]*\]/g, "")
      // Mid-stream the tag arrives a character at a time, so "[DIFFERENTIALS:
      // Ear inf" has no closing bracket yet and the rules above can't match it
      // — which is why it flashed on screen before disappearing. Drop any
      // unterminated tag still being typed at the end of the buffer.
      .replace(/\[(TRIAGE_RESULT|DIFFERENTIALS)[^\]]*$/, "")
      .trim();
    return { newTriage, parsedDiffs, clean };
  }

  async function callStream(apiMessages, onChunk, onDone) {
    // The route reads this to tell a signed-in user from a guest. Without it
    // everyone is treated as a guest, which means the guest limit and the
    // captcha requirement apply to account holders too.
    const headers = { "Content-Type": "application/json" };
    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
    }
    const res = await fetch("/api/symptom-checker", {
      method: "POST",
      headers,
      body: JSON.stringify({
        messages: apiMessages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
        pet: selectedPet || (guestMode || resumedFromGuest ? guestPet : null),
        // Background from a prior check, when this is a follow-up. The route
        // appends it to the system prompt as context, never as a diagnosis.
        followUpContext: followUpSummary || null,
        // Guests only. The route requires this on the first message of a new
        // check when TURNSTILE_SECRET_KEY is configured; without it every
        // first message is rejected and the retry only works because by then
        // it is no longer the first turn.
        captchaToken: session ? null : guestCaptchaToken || null,
        deviceId: session ? null : getDeviceId(),
        checkId: session ? null : checkIdRef.current,
      }),
    });
    // Turnstile tokens are single-use. Once one has been spent on the first
    // message of a check, the next check must not reuse it — Cloudflare
    // rejects that as "timeout-or-duplicate". Resetting asks the widget for a
    // fresh token, which arrives via the callback above.
    if (!session && turnstileWidgetId.current && window.turnstile?.reset) {
      try {
        window.turnstile.reset(turnstileWidgetId.current);
        setGuestCaptchaToken(null);
      } catch {}
    }
    if (!res.ok) {
      // A guest who has used their two free checks gets a 401 with
      // guest_limit_reached. Surfacing that as "Something went wrong" made a
      // deliberate limit look like a crash.
      let payload = null;
      try {
        payload = await res.json();
      } catch {}
      if (res.status === 401 && payload?.error === "guest_limit_reached") {
        setFreeCheckUsed(true);
        const err = new Error("guest_limit_reached");
        err.code = "guest_limit_reached";
        throw err;
      }
      // Turnstile rejected the request, or no token reached the route at all.
      // Same reasoning as the limit above: this is a verification problem and
      // it is recoverable, so it should say so. Showing it as "Something went
      // wrong" sent us looking for a server crash that was never there.
      if (res.status === 403 && payload?.error === "captcha_failed") {
        const err = new Error("captcha_failed");
        err.code = "captcha_failed";
        throw err;
      }
      throw new Error("Stream failed");
    }
    if (!res.body) throw new Error("Stream failed");
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let full = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      full += decoder.decode(value, { stream: true });
      onChunk(full);
    }
    onDone(full);
  }

  async function selectSeverity(severity) {
    // Cloudflare hasn't handed back a token yet. This guard used to live as a
    // `disabled` prop on the severity card's <div> — where it does nothing at
    // all, because a div is not a form control. So a quick tap sent the first
    // message with no token and the route answered 403. Guarding here covers
    // both ways the card can be activated, mouse and keyboard.
    if (!session && TURNSTILE_SITE_KEY && !guestCaptchaToken) {
      setCaptchaPending(true);
      return;
    }
    setCaptchaPending(false);
    const answers = { ...guidedAnswers, severity };
    setGuidedAnswers(answers);
    setStepDirection(1);
    setGuidedStep("chat");
    const areaLabel =
      SYMPTOM_AREAS.find((a) => a.id === answers.area)?.label || answers.area;
    const durLabel =
      DURATIONS.find((d) => d.id === answers.duration)?.label ||
      answers.duration;
    const petDesc = selectedPet
      ? `${selectedPet.name} (${[selectedPet.species, selectedPet.breed].filter(Boolean).join(", ")})`
      : guestPet.species
        ? `my ${[guestPet.breed, guestPet.species].filter(Boolean).join(" ")}${guestPet.age ? ", " + guestPet.age + " old" : ""}`
        : "my pet";
    const petName = selectedPet?.name;
    const firstMsg = {
      role: "user",
      content: `I'm checking on ${petDesc}. The issue is related to their **${areaLabel}**. It started **${durLabel.toLowerCase()}** and seems **${severity.toLowerCase()}** in severity. What should I know?`,
    };
    const greetMsg = {
      role: "assistant",
      content: `Hi! I'm here to help check on ${petName || "your pet"}. 🐾\n\nBefore we start, please know that I'm an AI assistant, not a veterinarian or medical professional. I provide triage guidance only, it may be incomplete or wrong, and it's not a substitute for professional veterinary care.\n\nNow, tell me — what's going on with ${petName || "your pet"} today? Describe what you're seeing and I'll ask a few follow-up questions.`,
    };
    setMessages([greetMsg, firstMsg, { role: "assistant", content: "" }]);
    setLoading(true);
    setStreaming(true);
    try {
      await callStream(
        [firstMsg],
        (partial) => {
          const { clean } = processContent(partial, null);
          setMessages([
            greetMsg,
            firstMsg,
            { role: "assistant", content: clean },
          ]);
        },
        async (full) => {
          const { newTriage, parsedDiffs, clean } = processContent(full, null);
          const aMsg = { role: "assistant", content: clean };
          setMessages([greetMsg, firstMsg, aMsg]);
          if (parsedDiffs.length > 0) setDifferentials(parsedDiffs);
          if (newTriage) {
            setTriageResult(newTriage);
            setTriageCardExpanded(true);
            if (guestMode) setFreeCheckUsed(true);
          }
          if (session && selectedPet && newTriage) {
            const { data: savedCheck, error: saveError } = await supabase
              .from("symptom_checks")
              .insert({
                pet_id: selectedPet.id,
                owner_id: session.user.id,
                triage_result: newTriage,
                differentials: parsedDiffs,
                transcript: JSON.stringify([greetMsg, firstMsg, aMsg]),
                created_at: new Date().toISOString(),
                parent_check_id: followUpCheckId || null,
              })
              .select("id")
              .single();

            if (saveError) {
              console.error(
                "symptom_checks insert failed:",
                saveError.message,
                saveError,
              );
            }
            if (savedCheck && newTriage !== "MONITOR") {
              setRecommendationLoading(true);
              triggerVetRecommendation({
                symptomCheckId: savedCheck.id,
                petId: selectedPet.id,
                triageResult: newTriage,
                differentials: parsedDiffs,
                userZip: null,
              })
                .then((rec) => {
                  if (rec && rec.rankedVets && rec.rankedVets.length > 0) {
                    setRecommendation({
                      recommendationId: rec.recommendationId,
                      symptomCheckId: savedCheck.id,
                      rankedVets: rec.rankedVets,
                      differentials: parsedDiffs,
                      triageResult: newTriage,
                    });
                  }
                })
                .catch((err) => console.error("Recommendation failed:", err))
                .finally(() => setRecommendationLoading(false));
            }
          }
        },
      );
    } catch (e) {
      setMessages([
        greetMsg,
        firstMsg,
        {
          role: "assistant",
          content:
            e?.code === "guest_limit_reached"
              ? "You've used both of your free checks. Create a free account to keep checking on your pet — your history is saved, and there's no limit."
              : e?.code === "captcha_failed"
                ? "We couldn't verify your browser. That's a security check on our side, not a problem with anything you told us. Refresh the page and try again."
                : "Something went wrong. Please try again.",
        },
      ]);
    }
    setLoading(false);
    setStreaming(false);
  }

  useEffect(() => {
    if (!autoSend || !input.trim() || loading || streaming) return;
    setAutoSend(false);
    sendMessage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSend, input, loading, streaming]);

  async function sendMessage() {
    // Typing usually means they've moved on, so the panel steps aside — but
    // not while the check is still unattached. The visit prep button points
    // at this panel, and hiding it left an instruction with nothing to act
    // on. "Not now" still dismisses it deliberately.
    if (selectedPet?.id) setShowSavePet(false);
    if (!input.trim() || loading || streaming || (guestMode && freeCheckUsed))
      return;
    const userMsg = { role: "user", content: input.trim() };
    const updated = [...messages, userMsg];
    setMessages([...updated, { role: "assistant", content: "" }]);
    setInput("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    setLoading(true);
    setStreaming(true);
    try {
      const apiMsgs = updated
        .filter((_, i) => !(i === 0 && updated[0].role === "assistant"))
        .map((m) => ({ role: m.role, content: m.content }));
      await callStream(
        apiMsgs,
        (partial) => {
          const { clean } = processContent(partial, triageResult);
          setMessages([...updated, { role: "assistant", content: clean }]);
        },
        async (full) => {
          const { newTriage, parsedDiffs, clean } = processContent(
            full,
            triageResult,
          );
          const aMsg = { role: "assistant", content: clean };
          setMessages([...updated, aMsg]);
          if (parsedDiffs.length > 0) setDifferentials(parsedDiffs);
          if (newTriage && newTriage !== triageResult) {
            setTriageResult(newTriage);
            setTriageCardExpanded(true);
            if (guestMode) setFreeCheckUsed(true);
          }
          if (session && selectedPet && full.includes("[TRIAGE_RESULT:")) {
            const { data: savedCheck, error: saveError } = await supabase
              .from("symptom_checks")
              .insert({
                pet_id: selectedPet.id,
                owner_id: session.user.id,
                triage_result: newTriage,
                differentials: parsedDiffs,
                transcript: JSON.stringify([...updated, aMsg]),
                created_at: new Date().toISOString(),
                parent_check_id: followUpCheckId || null,
              })
              .select("id")
              .single();

            if (saveError) {
              console.error(
                "symptom_checks insert failed:",
                saveError.message,
                saveError,
              );
            }
            if (savedCheck && newTriage !== "MONITOR") {
              setRecommendationLoading(true);
              triggerVetRecommendation({
                symptomCheckId: savedCheck.id,
                petId: selectedPet.id,
                triageResult: newTriage,
                differentials: parsedDiffs,
                userZip: null,
              })
                .then((rec) => {
                  if (rec && rec.rankedVets && rec.rankedVets.length > 0) {
                    setRecommendation({
                      recommendationId: rec.recommendationId,
                      symptomCheckId: savedCheck.id,
                      rankedVets: rec.rankedVets,
                      differentials: parsedDiffs,
                      triageResult: newTriage,
                    });
                  }
                })
                .catch((err) => console.error("Recommendation failed:", err))
                .finally(() => setRecommendationLoading(false));
            }
          }
        },
      );
    } catch (e) {
      setMessages([
        ...updated,
        {
          role: "assistant",
          content:
            e?.code === "guest_limit_reached"
              ? "You've used both of your free checks. Create a free account to keep checking on your pet — your history is saved, and there's no limit."
              : e?.code === "captcha_failed"
                ? "We couldn't verify your browser. That's a security check on our side, not a problem with anything you told us. Refresh the page and try again."
                : "Something went wrong. Please try again.",
        },
      ]);
    }
    setLoading(false);
    setStreaming(false);
  }

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  // Markdown-lite rendering lives in lib/renderMarkdown.js so the health
  // history page formats assistant messages identically.

  function renderMsg(msg, i) {
    const isUser = msg.role === "user";
    const isStreamingMsg = streaming && i === messages.length - 1 && !isUser;
    const lines = msg.content.split("\n");
    return (
      <div
        key={i}
        style={{
          display: "flex",
          justifyContent: isUser ? "flex-end" : "flex-start",
          marginBottom: "14px",
          alignItems: "flex-start",
        }}
      >
        {!isUser && (
          <div
            style={{
              width: "30px",
              height: "30px",
              borderRadius: "50%",
              background: C.terracotta,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              marginRight: "8px",
              marginTop: "2px",
            }}
          >
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="-1.5 -1 21 25"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
            >
              <circle cx="9" cy="1.5" r="1.5" fill="white" />
              <line
                x1="9"
                y1="3"
                x2="9"
                y2="7"
                stroke="white"
                strokeWidth="1.2"
                strokeLinecap="round"
              />
              <rect
                x="0"
                y="7"
                width="18"
                height="15"
                rx="4"
                stroke="white"
                strokeWidth="1.3"
              />
              <circle
                cx="0"
                cy="14.5"
                r="2.2"
                stroke="white"
                strokeWidth="1.2"
              />
              <circle
                cx="18"
                cy="14.5"
                r="2.2"
                stroke="white"
                strokeWidth="1.2"
              />
              <circle cx="4.5" cy="12" r="2.2" fill="white" />
              <circle cx="13.5" cy="12" r="2.2" fill="white" />
              <path
                d="M3 16.5 Q9 20 15 16.5"
                stroke="white"
                strokeWidth="1.3"
                strokeLinecap="round"
              />
            </svg>
          </div>
        )}
        <div
          style={{
            maxWidth: "78%",
            background: isUser ? C.navyMid : "var(--color-white)",
            color: isUser ? "var(--color-white)" : C.navyDark,
            padding: "12px 16px",
            borderRadius: isUser ? "16px 16px 4px 16px" : "16px 16px 16px 4px",
            fontSize: "16px",
            fontWeight: 500,
            lineHeight: "1.65",
            border: isUser ? "none" : `1px solid ${C.border}`,
            boxShadow: isUser
              ? "none"
              : "0 1px 4px rgb(var(--color-navy-dark-rgb) / 0.06)",
          }}
        >
          {msg.content === "" && isStreamingMsg ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "5px",
                padding: "2px 0",
              }}
            >
              <span className="dot-bounce" />
              <span className="dot-bounce" style={{ animationDelay: "0.2s" }} />
              <span className="dot-bounce" style={{ animationDelay: "0.4s" }} />
            </div>
          ) : (
            renderMarkdown(msg.content, isUser)
          )}
        </div>
        {isUser && (
          <div
            style={{
              width: "30px",
              height: "30px",
              borderRadius: "50%",
              background: C.navyMid,
              border: "none",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              marginLeft: "8px",
              marginTop: "2px",
              color: "var(--color-white)",
            }}
          >
            <PawPrint size={14} strokeWidth={2} />
          </div>
        )}
      </div>
    );
  }

  async function getCostEstimate(vetId, vetName) {
    if (costEstimates[vetId] || estimateLoading[vetId]) return;
    if (!recommendation) return;
    setEstimateLoading((l) => ({ ...l, [vetId]: true }));
    try {
      const data = await triggerCostEstimate({
        recommendationId: recommendation.recommendationId,
        symptomCheckId: recommendation.symptomCheckId,
        petId: selectedPet?.id,
        vetId: vetId,
        differentials: recommendation.differentials,
      });
      setCostEstimates((e) => ({ ...e, [vetId]: data }));
    } catch (err) {
      setCostEstimates((e) => ({
        ...e,
        [vetId]: { error: err.message || "Estimate failed" },
      }));
    }
    setEstimateLoading((l) => ({ ...l, [vetId]: false }));
  }

  function renderPrepContent(content, cfg) {
    if (!content) return null;
    const sections = [
      { key: "questions_to_ask", label: "Questions to ask", isList: true },
      { key: "symptoms_to_mention", label: "Worth mentioning", isList: true },
      { key: "what_to_bring", label: "What to bring", isList: true },
      { key: "what_to_expect", label: "What to expect", isList: false },
      { key: "cost_note", label: "On cost", isList: false },
    ];
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        {sections.map((sec) => {
          const val = content[sec.key];
          if (sec.isList) {
            if (!Array.isArray(val) || val.length === 0) return null;
            return (
              <div key={sec.key}>
                <p className="triage-prep-h">{sec.label}</p>
                <ul className="triage-prep-list">
                  {val.map((item, i) => (
                    <li key={i} className="triage-prep-item">
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            );
          }
          if (!val || typeof val !== "string") return null;
          return (
            <div key={sec.key}>
              {/* Same classes as the list sections above — "What to expect"
                  and "On cost" are headings and body like any other. */}
              <p className="triage-prep-h">{sec.label}</p>
              <p className="triage-prep-item">{val}</p>
            </div>
          );
        })}
      </div>
    );
  }

  async function getVisitPrep() {
    setToggleUsed(true);
    setVisitPrepError("");
    if (visitPrep || visitPrepLoading) {
      setVisitPrepExpanded((v) => !v);
      return;
    }
    if (!recommendation && !triageResult) return;
    setVisitPrepLoading(true);
    try {
      const data = await triggerVisitPrep({
        petId: selectedPet?.id,
        symptomCheckId: recommendation?.symptomCheckId,
        triageResult: triageResult,
        differentials: differentials,
      });
      setVisitPrep(data);
      setVisitPrepExpanded(true);
      setVisitPrepError("");
    } catch (err) {
      // Was console-only, so a failure looked like a button that did nothing.
      console.error("Visit prep failed:", err);
      setVisitPrepError("We couldn't prepare this just now. Try again.");
    }
    setVisitPrepLoading(false);
  }

  function renderTriageCard() {
    if (!triageResult || !triageMounted) return null;
    const cfg = {
      EMERGENCY: {
        dotColor: "var(--color-error)",
        label: "Emergency — Act Now",
        color: "var(--color-error)", // fills and icons
        textColor: "var(--color-error-text)", // text on the pale backgrounds
        bg: "var(--color-error-light)",
        border: "rgb(var(--color-error-rgb) / 0.24)",
        pillBg: "rgb(var(--color-error-rgb) / 0.12)",
        msg: "Take your pet to an emergency vet immediately. Don't wait.",
        vetLabel: "24-Hour Emergency Vets",
      },
      SEE_VET: {
        dotColor: "var(--color-caution)",
        label: "See a Vet Soon",
        color: "var(--color-warning)",
        textColor: "var(--color-caution-text)",
        bg: "var(--color-caution-light)",
        border: "rgb(var(--color-caution-rgb) / 0.4)",
        pillBg: "rgb(var(--color-caution-rgb) / 0.14)",
        msg: "Schedule an appointment within 24–48 hours.",
        vetLabel: "Nearby Vets",
      },
      MONITOR: {
        dotColor: "var(--color-success)",
        label: "Monitor at Home",
        color: "var(--color-success)",
        textColor: "var(--color-success-text)",
        bg: "var(--color-success-light)",
        border: "rgb(var(--color-success-text-rgb) / 0.22)",
        pillBg: "rgb(var(--color-success-text-rgb) / 0.12)",
        msg: "Watch carefully for the next 24 hours.",
        vetLabel: null,
      },
    }[triageResult];
    return (
      <div
        role={!triageCardExpanded ? "button" : undefined}
        tabIndex={!triageCardExpanded ? 0 : undefined}
        aria-expanded={triageCardExpanded}
        onKeyDown={
          !triageCardExpanded
            ? onActivate(() => setTriageCardExpanded(true))
            : undefined
        }
        style={{
          marginBottom: "16px",
          background: cfg.bg,
          border: `2px solid ${cfg.border}`,
          borderRadius: "14px",
          overflow: "hidden",
          cursor: triageCardExpanded ? "default" : "pointer",
        }}
        onClick={
          !triageCardExpanded ? () => setTriageCardExpanded(true) : undefined
        }
      >
        {/* Always-visible header */}
        <div style={{ padding: "18px 22px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span
                style={{
                  display: "inline-block",
                  width: 14,
                  height: 14,
                  borderRadius: "50%",
                  background: cfg.dotColor,
                  flexShrink: 0,
                }}
              />
              <span
                style={{
                  fontWeight: "800",
                  fontSize: "17px",
                  color: cfg.textColor,
                  fontFamily: "var(--font-urbanist,system-ui)",
                }}
              >
                {cfg.label}
              </span>
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setToggleUsed(true);
                setTriageCardExpanded(!triageCardExpanded);
              }}
              className="triage-toggle-btn"
              style={{ color: cfg.color, opacity: 0.7 }}
              aria-label={triageCardExpanded ? "Collapse" : "Expand"}
            >
              {triageCardExpanded ? "Collapse" : "Expand"}
              <span
                className={`triage-chevron ${triageCardExpanded ? "open" : ""}`}
              >
                <ChevronDown size={14} strokeWidth={2.4} />
              </span>
            </button>
          </div>
        </div>
        {/* Animated body */}
        <div
          className={`triage-body ${toggleUsed ? "animated" : ""} ${triageCardExpanded ? "open" : ""}`}
        >
          <div className="triage-body-inner">
            <div style={{ padding: "0 22px 22px" }}>
              <p
                style={{
                  margin: "0 0 16px",
                  fontSize: "15px",
                  color: C.navyDark,
                  fontWeight: "600",
                  lineHeight: "1.6",
                }}
              >
                {cfg.msg}
              </p>
              {differentials.length > 0 && (
                <div style={{ marginBottom: "16px" }}>
                  <p
                    style={{
                      margin: "0 0 8px",
                      fontSize: "13px",
                      fontWeight: "700",
                      color: C.muted,
                      textTransform: "uppercase",
                      letterSpacing: "0.02em",
                    }}
                  >
                    Could be:
                  </p>
                  <div
                    style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}
                  >
                    {differentials.map((d, i) => (
                      <span
                        key={i}
                        style={{
                          display: "inline-block",
                          padding: "4px 12px",
                          background: "var(--color-white)",
                          border: `2px solid ${cfg.border}`,
                          borderRadius: "20px",
                          fontSize: "14px",
                          fontWeight: "700",
                          color: cfg.textColor,
                        }}
                      >
                        {d}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {/* Where are you? Asked only when the result calls for a vet,
                  and remembered after the first answer. "Use my location" is
                  one tap and never touches the server's geocoder; ZIP is the
                  fallback. */}
              {cfg.vetLabel && !userLocation && (
                <div className="triage-loc">
                  <p className="triage-loc-title">Find vets near you</p>
                  <p className="triage-loc-sub">
                    {triageResult === "EMERGENCY"
                      ? "Share your location to see the nearest emergency vets."
                      : "Share your location or enter a ZIP code to see vets nearby."}
                  </p>
                  <div className="triage-loc-row">
                    <button
                      type="button"
                      className="triage-loc-btn"
                      onClick={useMyLocation}
                    >
                      Use my location
                    </button>
                    <form className="triage-loc-zip" onSubmit={submitZip}>
                      <input
                        inputMode="numeric"
                        maxLength={5}
                        placeholder="ZIP code"
                        aria-label="ZIP code"
                        value={zipInput}
                        onChange={(e) =>
                          setZipInput(e.target.value.replace(/\D/g, ""))
                        }
                      />
                      <button type="submit">Search</button>
                    </form>
                  </div>
                  {locError && (
                    <p role="alert" className="triage-loc-error">
                      {locError}
                    </p>
                  )}
                </div>
              )}

              {cfg.vetLabel && userLocation && nearbyLoading && (
                <p className="triage-loc-sub">Finding vets near you…</p>
              )}

              {cfg.vetLabel && userLocation && !nearbyLoading && locError && (
                <p className="triage-loc-error">{locError}</p>
              )}

              {/* Outside the area the directory covers. Say so rather than
                  showing the nearest vet two hundred miles away. For an
                  emergency, still tell them what to do. */}
              {cfg.vetLabel &&
                userLocation &&
                !nearbyLoading &&
                nearbyCovered === false && (
                  <div className="triage-loc">
                    <p className="triage-loc-title">
                      We don't cover your area yet
                    </p>
                    <p className="triage-loc-sub">
                      {triageResult === "EMERGENCY"
                        ? "Search for a 24-hour emergency vet near you and call ahead — don't wait for us."
                        : "We don't have vets listed near you yet. Your regular vet is the right first call."}
                    </p>
                    <button
                      type="button"
                      className="triage-loc-link"
                      onClick={changeLocation}
                    >
                      Try a different location
                    </button>
                  </div>
                )}

              {cfg.vetLabel &&
                userLocation &&
                !nearbyLoading &&
                nearbyVets.length > 0 && (
                  <div>
                    <p
                      style={{
                        margin: "0 0 10px",
                        fontSize: "11px",
                        fontWeight: "700",
                        color: C.muted,
                        textTransform: "uppercase",
                        letterSpacing: "0.06em",
                      }}
                    >
                      {cfg.vetLabel}
                    </p>
                    {nearbyVets.map((vet) => (
                      <div
                        key={vet.id}
                        style={{
                          background: "var(--color-white)",
                          borderRadius: "12px",
                          padding: "16px 16px",
                          marginBottom: "15px",
                          border: `1px solid ${C.border}`,
                        }}
                      >
                        <div
                          className="triage-vet-row"
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start",
                            gap: "10px",
                          }}
                        >
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <p
                              style={{
                                margin: "0 0 5px",
                                fontWeight: "700",
                                fontSize: "16px",
                                color: C.navyDark,
                                fontFamily: "var(--font-urbanist,system-ui)",
                              }}
                            >
                              {vet.name}
                            </p>
                            <p
                              style={{
                                margin: "0 0 5px",
                                fontSize: "15px",
                                fontWeight: 500,
                                color: C.muted,
                              }}
                            >
                              {[
                                vet.city,
                                typeof vet.distance_miles === "number"
                                  ? `${vet.distance_miles} mi`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                              {vet.open_now === true && (
                                <span className="triage-open"> · Open now</span>
                              )}
                              {vet.open_now === false && (
                                <span className="triage-closed">
                                  {" "}
                                  · Closed now
                                </span>
                              )}
                            </p>
                            {vet.reasoning && (
                              <p
                                style={{
                                  margin: "0 0 10px",
                                  fontSize: "14px",
                                  fontWeight: 500,
                                  color: C.navyDark,
                                  fontStyle: "italic",
                                  lineHeight: "1.5",
                                  opacity: 0.85,
                                }}
                              >
                                {vet.reasoning}
                              </p>
                            )}
                            {vet.fit_signal && vet.fit_signal.label && (
                              <div
                                className="fit-badge"
                                title={vet.fit_signal.tooltip || ""}
                                style={{
                                  marginTop: 0,
                                  marginBottom: "10px",
                                  background: cfg.pillBg,
                                  color: cfg.textColor,
                                }}
                              >
                                {vet.fit_signal.label}
                              </div>
                            )}
                            <div
                              style={{
                                display: "flex",
                                gap: "8px",
                                flexWrap: "wrap",
                                alignItems: "center",
                              }}
                            >
                              {vet.phone && (
                                <a
                                  href={`tel:${vet.phone}`}
                                  className="triage-phone-btn"
                                  style={{
                                    background: cfg.color,
                                    ["--btn-color"]: cfg.color,
                                  }}
                                >
                                  {vet.phone}
                                </a>
                              )}
                              {recommendation?.recommendationId &&
                                !costEstimates[vet.id] &&
                                !estimateLoading[vet.id] && (
                                  <button
                                    type="button"
                                    className="triage-estimate-btn"
                                    onClick={() =>
                                      getCostEstimate(vet.id, vet.name)
                                    }
                                    style={{ ["--btn-color"]: cfg.color }}
                                  >
                                    Estimate cost
                                  </button>
                                )}
                              {estimateLoading[vet.id] && (
                                <span
                                  style={{
                                    fontSize: "13px",
                                    fontWeight: 600,
                                    color: C.muted,
                                    padding: "8px 4px",
                                  }}
                                >
                                  Calculating…
                                </span>
                              )}
                            </div>
                            {costEstimates[vet.id] &&
                              !costEstimates[vet.id].error &&
                              costEstimates[vet.id].estimateLow != null && (
                                <div
                                  style={{
                                    marginTop: "10px",
                                    padding: "14px 14px",
                                    background: cfg.bg,
                                    borderRadius: "12px",
                                    border: `1px solid ${cfg.border}`,
                                  }}
                                >
                                  <div
                                    style={{
                                      fontWeight: 800,
                                      fontSize: "16px",
                                      color: cfg.textColor,
                                      fontFamily:
                                        "var(--font-urbanist,system-ui)",
                                    }}
                                  >
                                    {costEstimates[vet.id].estimateLow ===
                                    costEstimates[vet.id].estimateHigh
                                      ? `$${costEstimates[vet.id].estimateLow}`
                                      : `$${costEstimates[vet.id].estimateLow}–$${costEstimates[vet.id].estimateHigh}`}
                                  </div>
                                  {costEstimates[vet.id].reasoning && (
                                    <p
                                      style={{
                                        margin: "0 0 0",
                                        fontSize: "15px",
                                        color: C.navyDark,
                                        lineHeight: "1.6",
                                        fontWeight: 500,
                                      }}
                                    >
                                      {costEstimates[vet.id].reasoning}
                                    </p>
                                  )}
                                </div>
                              )}
                            {costEstimates[vet.id] &&
                              (costEstimates[vet.id].error ||
                                costEstimates[vet.id].estimateLow == null) && (
                                <p
                                  style={{
                                    marginTop: "8px",
                                    fontSize: "13px",
                                    color: C.muted,
                                    fontStyle: "italic",
                                  }}
                                >
                                  {costEstimates[vet.id].reasoning ||
                                    "Cost data not available. Call for a quote."}
                                </p>
                              )}
                          </div>
                          <a
                            href={`/vet/${vet.slug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="triage-view-profile"
                          >
                            View profile ↗
                          </a>
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      className="triage-loc-link"
                      onClick={changeLocation}
                    >
                      Change location
                    </button>
                  </div>
                )}

              {/* Specialists that match the condition and are within reach.
                  Framed as referral because that's how they work — most won't
                  see a pet without a referral from its regular vet, so listing
                  them as a first stop would send people to the wrong door. */}
              {cfg.vetLabel &&
                userLocation &&
                !nearbyLoading &&
                specialistVets.length > 0 && (
                  <div className="triage-specialists">
                    <p className="triage-spec-title">Specialists near you</p>
                    <p className="triage-spec-sub">
                      Usually seen by referral from your regular vet.
                    </p>
                    {specialistVets.map((v) => (
                      <a
                        key={v.id}
                        href={`/vet/${v.slug}`}
                        className="triage-spec-row"
                      >
                        <span className="triage-spec-name">{v.name}</span>
                        <span className="triage-spec-meta">
                          {(v.matched_specialties || []).join(", ")} ·{" "}
                          {v.distance_miles} mi
                        </span>
                      </a>
                    ))}
                  </div>
                )}
              {/* Every triage, not just the ones suggesting a vet. It was
                  gated on cfg.vetLabel, which is null for monitor-at-home — so
                  it vanished on green. A panel that appears on two results and
                  disappears on the third is how someone learns it isn't
                  there. */}
              {session && (
                <div className="triage-prep">
                  {!selectedPet?.id ? (
                    // One line, not a disabled button plus a hint repeating
                    // it. The save panel is on screen directly above, so a
                    // link to open it did nothing.
                    // A button, not a signpost. The panel it used to point at
                    // is gone after a refresh or after "Not now", and the
                    // check still has no pet — so pointing upward left a dead
                    // end. This opens the panel wherever it went and scrolls
                    // to it.
                    <div className="triage-prep-hint triage-prep-block">
                      <p className="triage-prep-hint-text">
                        Add your pet and we&rsquo;ll prepare you for the visit —
                        what to ask, what to bring, what to expect.
                      </p>
                      <button
                        type="button"
                        className="triage-prep-hint-cta"
                        onClick={() => {
                          setShowSavePet(true);
                          setTimeout(() => {
                            document
                              .querySelector(".save-pet")
                              ?.scrollIntoView({
                                behavior: smoothScroll(),
                                block: "center",
                              });
                          }, 60);
                        }}
                      >
                        Add your pet
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="triage-prep-toggle"
                      onClick={getVisitPrep}
                      disabled={visitPrepLoading}
                      style={{
                        ["--btn-color"]: cfg.color,
                        background: cfg.pillBg,
                        color: cfg.textColor,
                      }}
                    >
                      <Clipboard size={16} strokeWidth={2.2} />
                      {visitPrepLoading
                        ? "Preparing…"
                        : visitPrep
                          ? visitPrepExpanded
                            ? "Hide visit prep"
                            : "Show visit prep"
                          : "Prep me for this visit"}
                      {/* Always shown, hard right. It used to appear only after
                        the prep had loaded, so before that the row gave no
                        sign it opened anything — which is why it was
                        overlooked. */}
                      <span
                        className={`triage-chevron ${visitPrepExpanded ? "open" : ""}`}
                        style={{ marginLeft: "auto" }}
                      >
                        <ChevronDown size={24} strokeWidth={2.4} />
                      </span>
                    </button>
                  )}
                  {visitPrepError && (
                    <p role="alert" className="triage-prep-error">
                      {visitPrepError}
                    </p>
                  )}
                  {visitPrep && (
                    <div
                      className={`triage-prep-body ${toggleUsed ? "animated" : ""} ${visitPrepExpanded ? "open" : ""}`}
                    >
                      <div className="triage-prep-body-inner">
                        <div style={{ paddingTop: "14px" }}>
                          {renderPrepContent(visitPrep.prepContent, cfg)}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
              <div
                className="triage-action-row"
                style={{
                  display: "flex",
                  gap: "10px",
                  marginTop: "16px",
                  flexWrap: "wrap",
                }}
              >
                <button onClick={resetSession} className="triage-outline-btn">
                  Start New Check
                </button>
                {/* Only with a pet to look at. Signed in but nothing saved
                    means this lands on an empty profile, right beside the
                    button asking them to add one. */}
                {session && selectedPet?.id && (
                  <Link
                    href="/profile"
                    className="triage-primary-btn"
                    style={{
                      background: cfg.color,
                      ["--btn-color"]: cfg.color,
                    }}
                  >
                    View Pet Profile
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!ready) return <PageLoader for="symptomChat" />;

  // ── GUIDED FLOW — no header, full viewport ──
  if (guidedStep !== "chat") {
    const petName = selectedPet?.name || guestPet.species || "your pet";
    const sv = {
      enter: (dir) => ({ x: dir > 0 ? 60 : -60, opacity: 0 }),
      center: { x: 0, opacity: 1 },
      exit: (dir) => ({ x: dir > 0 ? -60 : 60, opacity: 0 }),
    };
    const stepNum = guidedStep === 1 ? 1 : guidedStep === 2 ? 2 : 3;
    return (
      <>
        <style>{`
          .g-card{border:2px solid ${C.border};border-radius:14px;padding:18px 18px;cursor:pointer;background:var(--color-white);display:flex;align-items:center;gap:14px;transition:border-color 0.15s,box-shadow 0.15s,transform 0.15s;margin-bottom:10px;color:${C.navyDark};}
          .g-dur{border:1.5px solid ${C.border};border-radius:14px;padding:18px 18px;cursor:pointer;background:var(--color-white);display:flex;flex-direction:column;align-items:center;text-align:center;transition:border-color 0.15s,box-shadow 0.15s,transform 0.15s;color:${C.navyDark};}
          /* Hover only where hover exists. On touch devices the hover state
             sticks after a tap, so returning to a step showed an option
             looking already selected when nothing was. */
          @media (hover: hover) {
            .g-dur:hover{border-color:${C.terracotta};background:var(--color-white);}
            .g-card:hover{border-color:${C.terracotta};background:var(--color-white);}
            .g-sev:hover{border-color:${C.terracotta};background:var(--color-white);}
          }
          /* The tile keeps its border in every state. Clearing it on hover was
             tried and reverted: hover doesn't exist on touch, so the effect was
             desktop-only, and removing an edge reads as receding when the row
             is meant to be gaining emphasis. The colour comes from the severity
             via --sev-border, set inline on the tile. */
          .g-sev-tile { border: 1px solid var(--sev-border, transparent); }
          .g-sev{border:1.5px solid ${C.border};border-radius:14px;padding:18px 20px;cursor:pointer;background:var(--color-white);transition:border-color 0.15s,background 0.15s,transform 0.15s;margin-bottom:10px;color:${C.navyDark};}

        .back-btn { background:none !important; border:none !important; cursor:pointer; font-size:13px; color:${C.terracotta700} !important; font-weight:700; font-family:var(--font-urbanist,system-ui); display:inline-flex; align-items:center; gap:4px; line-height:1; padding:15px 0; margin-top:-15px; transition:color 0.15s; outline:none !important; box-shadow:none !important; -webkit-appearance:none; appearance:none; }
        @media (hover: hover) { .back-btn:hover { color:var(--color-navy-dark) !important; outline:none !important; box-shadow:none !important; } }
        .back-btn:active { color:var(--color-navy-dark) !important; outline:none !important; box-shadow:none !important; }
        .back-btn:focus { color:${C.terracotta700} !important; outline:none !important; box-shadow:none !important; background:none !important; border:none !important; }
        .back-btn:focus-visible { color:${C.terracotta700} !important; outline:var(--focus-outline) !important; outline-offset:2px !important; box-shadow:none !important; background:none !important; border:none !important; }
        .back-btn:focus:not(:focus-visible) { color:${C.terracotta700} !important; outline:none !important; box-shadow:none !important; }
        /* Shown only when a severity was tapped before Cloudflare handed back
           a token. It clears the moment the token arrives, so in the normal
           case nobody ever sees it. */
        .sc-captcha-wait { margin:0 0 16px; font-size:15px; font-weight:600; color:${C.navyDark}; text-align:center; }
        `}</style>
        {/* Full viewport height, no header */}
        <div
          style={{
            background: C.cream,
            minHeight: `calc(100vh - ${NAVBAR_H}px)`,
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div
            className="guided-scroll"
            style={{
              flex: 1,
              overflowY: "auto",
              padding: "32px 24px 40px",
              boxSizing: "border-box",
              //scrollbarGutter: "stable",
            }}
          >
            <div
              style={{
                maxWidth: "768px",
                margin: "0 auto",
                fontFamily: "var(--font-urbanist,system-ui,sans-serif)",
              }}
            >
              <h1 className="sr-only">Symptom Checker</h1>
              <div style={{ marginBottom: "30px", paddingTop: "0px" }}>
                <button
                  onClick={(e) => {
                    e.currentTarget.blur();
                    if (guidedStep === 1) router.push("/symptom-checker");
                    else {
                      focusStepHeading.current = true;
                      setStepDirection(-1);
                      setGuidedStep((s) => s - 1);
                    }
                  }}
                  className="back-btn"
                >
                  <ArrowLeft
                    size={14}
                    strokeWidth={2.4}
                    style={{ marginRight: "4px", verticalAlign: "middle" }}
                  />{" "}
                  Back to Symptom Checker
                </button>
              </div>
              <div style={{ marginBottom: "28px" }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: "8px",
                  }}
                >
                  <span
                    style={{
                      fontSize: "13px",
                      fontWeight: "700",
                      color: C.terracotta700,
                      textTransform: "uppercase",
                      letterSpacing: "0.06em",
                    }}
                  >
                    Step {stepNum} of 3
                  </span>
                  <span
                    style={{
                      fontSize: "13px",
                      fontWeight: "700",
                      textTransform: "uppercase",
                      letterSpacing: "0.06em",
                      color: C.muted,
                    }}
                  >
                    {stepNum === 1
                      ? "Area"
                      : stepNum === 2
                        ? "Duration"
                        : "Severity"}
                  </span>
                </div>
                <div
                  style={{
                    height: "4px",
                    background: C.border,
                    borderRadius: "4px",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      height: "100%",
                      width: `${(stepNum / 3) * 100}%`,
                      background: C.terracotta,
                      borderRadius: "4px",
                      transition: "width 0.4s ease",
                    }}
                  />
                </div>
              </div>
              {/* Outside AnimatePresence on purpose. Inside the animated step
                  this mounted and was then torn down by the step transition —
                  Cloudflare logged "Cannot find Widget" each time and no token
                  survived. Mounted here it renders once and persists across
                  all three steps. Hidden until the last step so it doesn't
                  distract, but visibility: hidden keeps it in the DOM where
                  visibility toggling with display:none would not. */}
              {!session && TURNSTILE_SITE_KEY && (
                <div
                  style={{
                    height: guidedStep === 3 ? "auto" : 0,
                    overflow: "hidden",
                    marginBottom: guidedStep === 3 ? 16 : 0,
                  }}
                >
                  <div ref={turnstileRef} />
                </div>
              )}
              {/* Only while a tap is actually waiting on verification. It
                  clears itself the moment the token arrives, so in the normal
                  case this never appears. Without it, tapping a severity too
                  early did nothing at all and looked broken. */}
              {captchaPending && !guestCaptchaToken && (
                <p role="status" className="sc-captcha-wait">
                  Just finishing a quick security check — try that again in a
                  moment.
                </p>
              )}
              <AnimatePresence mode="wait" custom={stepDirection}>
                {guidedStep === 1 && (
                  <motion.div
                    key="s1"
                    custom={stepDirection}
                    variants={sv}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.25, ease: "easeInOut" }}
                  >
                    <h2
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      style={{
                        outline: "none",
                        margin: "0 0 6px",
                        fontSize: "clamp(20px,3vw,26px)",
                        fontWeight: "800",
                        color: C.navyDark,
                        fontFamily: "var(--font-urbanist,system-ui)",
                      }}
                    >
                      What area is the problem?
                    </h2>
                    <p
                      style={{
                        margin: "0 0 20px",
                        fontSize: "16px",
                        fontWeight: 500,
                        color: C.slate,
                      }}
                    >
                      Tap the one that best describes what's going on with{" "}
                      {petName}.
                    </p>
                    {SYMPTOM_AREAS.map((area) => {
                      const Art = area.art;
                      return (
                        <div
                          role="button"
                          tabIndex={0}
                          onKeyDown={onActivate(() => selectArea(area.id))}
                          key={area.id}
                          className="g-card"
                          onClick={() => selectArea(area.id)}
                        >
                          <span
                            style={{
                              flexShrink: 0,
                              width: "68px",
                              height: "68px",
                              borderRadius: "18px",
                              background:
                                "rgb(var(--color-terracotta-rgb) / 0.14)",
                              border:
                                "1px solid rgb(var(--color-terracotta-rgb) / 0.28)",
                              boxSizing: "border-box",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <Art size={44} />
                          </span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <p
                              style={{
                                margin: "0 0 2px",
                                fontWeight: "700",
                                fontSize: "17px",
                                color: C.navyDark,
                                fontFamily: "var(--font-urbanist,system-ui)",
                              }}
                            >
                              {area.label}
                            </p>
                            <p
                              style={{
                                margin: 0,
                                fontSize: "15px",
                                fontWeight: "500",
                                color: C.muted,
                                textWrap: "pretty",
                              }}
                            >
                              {area.desc}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </motion.div>
                )}
                {guidedStep === 2 && (
                  <motion.div
                    key="s2"
                    custom={stepDirection}
                    variants={sv}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.25, ease: "easeInOut" }}
                  >
                    <h2
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      style={{
                        outline: "none",
                        margin: "0 0 6px",
                        fontSize: "clamp(20px,3vw,26px)",
                        fontWeight: "800",
                        color: C.navyDark,
                        fontFamily: "var(--font-urbanist,system-ui)",
                      }}
                    >
                      How long has this been going on?
                    </h2>
                    <p
                      style={{
                        margin: "0 0 20px",
                        fontSize: "16px",
                        fontWeight: 500,
                        color: C.slate,
                      }}
                    >
                      Give your best estimate — it helps with the assessment.
                    </p>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "10px",
                      }}
                    >
                      {DURATIONS.map((d) => {
                        const Icon = d.icon;
                        return (
                          <div
                            role="button"
                            tabIndex={0}
                            onKeyDown={onActivate(() => selectDuration(d.id))}
                            key={d.id}
                            className="g-card"
                            onClick={() => selectDuration(d.id)}
                          >
                            <span
                              style={{
                                flexShrink: 0,
                                width: "68px",
                                height: "68px",
                                borderRadius: "18px",
                                background:
                                  "rgb(var(--color-terracotta-rgb) / 0.14)",
                                border:
                                  "1px solid rgb(var(--color-terracotta-rgb) / 0.28)",
                                boxSizing: "border-box",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                color: C.terracotta,
                              }}
                            >
                              <Icon size={30} strokeWidth={2} />
                            </span>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <p
                                style={{
                                  margin: "0 0 2px",
                                  fontWeight: "700",
                                  fontSize: "17px",
                                  color: C.navyDark,
                                  fontFamily: "var(--font-urbanist,system-ui)",
                                }}
                              >
                                {d.label}
                              </p>
                              <p
                                style={{
                                  margin: 0,
                                  fontSize: "15px",
                                  fontWeight: 500,
                                  color: C.muted,
                                  textWrap: "pretty",
                                }}
                              >
                                {d.desc}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
                {guidedStep === 3 && (
                  <motion.div
                    key="s3"
                    custom={stepDirection}
                    variants={sv}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{ duration: 0.25, ease: "easeInOut" }}
                  >
                    <h2
                      ref={stepHeadingRef}
                      tabIndex={-1}
                      style={{
                        outline: "none",
                        margin: "0 0 6px",
                        fontSize: "clamp(20px,3vw,26px)",
                        fontWeight: "800",
                        color: C.navyDark,
                        fontFamily: "var(--font-urbanist,system-ui)",
                      }}
                    >
                      How severe does it seem?
                    </h2>
                    <p
                      style={{
                        margin: "0 0 20px",
                        fontSize: "16px",
                        fontWeight: 500,
                        color: C.slate,
                      }}
                    >
                      Use your best judgment — you know {petName} best.
                    </p>
                    {SEVERITIES.map((s) => {
                      const Icon = s.icon;
                      return (
                        <div
                          role="button"
                          tabIndex={0}
                          onKeyDown={onActivate(() => selectSeverity(s.id))}
                          key={s.id}
                          className="g-sev"
                          aria-disabled={
                            !session &&
                            !!TURNSTILE_SITE_KEY &&
                            !guestCaptchaToken
                          }
                          onClick={() => selectSeverity(s.id)}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.borderColor = s.border;
                            e.currentTarget.style.background = s.bg;
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.borderColor = C.border;
                            e.currentTarget.style.background =
                              "var(--color-white)";
                          }}
                          onTouchStart={(e) => {
                            e.currentTarget.style.borderColor = s.border;
                            e.currentTarget.style.background = s.bg;
                          }}
                          onTouchEnd={(e) => {
                            e.currentTarget.style.borderColor = C.border;
                            e.currentTarget.style.background =
                              "var(--color-white)";
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "14px",
                            }}
                          >
                            <span
                              className="g-sev-tile"
                              style={{
                                flexShrink: 0,
                                width: "68px",
                                height: "68px",
                                borderRadius: "18px",
                                background: s.bg,
                                // Only the colour is passed inline, as a custom
                                // property. The border itself is declared in
                                // CSS — an inline `border` would beat the hover
                                // rule and never clear.
                                "--sev-border": `color-mix(in srgb, ${s.color} 26.7%, transparent)`,
                                boxSizing: "border-box",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                color: s.color,
                              }}
                            >
                              <Icon size={30} strokeWidth={2} />
                            </span>
                            <div>
                              <p
                                style={{
                                  margin: "0 0 4px",
                                  fontWeight: "800",
                                  fontSize: "17px",
                                  color: s.color,
                                  fontFamily: "var(--font-urbanist,system-ui)",
                                }}
                              >
                                {s.label}
                              </p>
                              <p
                                style={{
                                  margin: 0,
                                  fontSize: "15px",
                                  fontWeight: 500,
                                  color: C.muted,
                                  lineHeight: "1.5",
                                  textWrap: "pretty",
                                }}
                              >
                                {s.desc}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
              <p
                style={{
                  margin: "24px 0 0",
                  fontSize: "13px",
                  fontWeight: "500",
                  color: C.muted,
                  textAlign: "center",
                  // Second copy of the disclaimer — the first one was capped
                  // last round and this one was missed.
                  maxWidth: "68ch",
                  textWrap: "balance",
                  marginLeft: "auto",
                  marginRight: "auto",
                }}
              >
                <span
                  style={{
                    display: "inline-block",
                    verticalAlign: "middle",
                    marginRight: "4px",
                  }}
                >
                  ⚕️
                </span>
                Nehalyn provides triage guidance only. We are not veterinarians
                or medical professionals.
                <br />
                This is AI-generated and may be incomplete or wrong — check
                anything important with a vet. It is not a substitute for
                professional veterinary care.
              </p>
            </div>
          </div>
        </div>
      </>
    );
  }

  // ── CHAT VIEW — fixed layout, no header, full viewport ──
  return (
    <>
      <style>{`
        /* Full-viewport chat shell — page never scrolls, only messages area scrolls */
        .chat-shell {
          position: fixed;
          top: ${NAVBAR_H}px;
          left: 0; right: 0; bottom: 0;
          display: flex;
          flex-direction: column;
          background: ${C.cream};
        }
        /* The guest wall renders in the chat view, so its button styles belong
           here. They were in the guided-flow block, where the wall never
           appears, which is why the button rendered as a bare link. */
        .sc-signup-btn {
          display: inline-flex; align-items: center; justify-content: center;
          height: 44px; padding: 0 24px; border-radius: 12px;
          background: ${C.terracotta600}; color: var(--color-white);
          border: 2px solid ${C.terracotta600};
          text-decoration: none; font-size: 15px; font-weight: 700;
          font-family: var(--font-urbanist,system-ui);
          transition: background 0.2s, color 0.2s;
        }
        @media (hover: hover) { .sc-signup-btn:hover { background: var(--color-white); color: ${C.terracotta700}; } }
        .chat-textarea { font-weight: 500; }
        .chat-messages {
          flex: 1;
          overflow-y: scroll;
          padding: 32px 24px 20px;
          scrollbar-width: none;
        }
        .chat-messages::-webkit-scrollbar { display: none; }
        .chat-footer {
          border-top: 1px solid ${C.border};
          padding: 12px 24px 16px;
          background: ${C.cream};
          flex-shrink: 0;
        }


        /* Auto-expanding textarea with icons inside */
        .chat-input-wrap {
          position: relative;
          background: var(--color-white);
          border: 1px solid var(--color-border-field);
          border-radius: 16px;
          transition: border-color 0.15s, box-shadow 0.15s;
          display: flex;
          align-items: flex-end;
        }
        /* Focus shows on the wrapper, not the bare textarea: a terracotta
           border (4.01 on white) with a soft halo. Buttons inside keep their
           own keyboard focus outline. */
        .chat-input-wrap:focus-within {
          border-color: ${C.terracotta};
          outline: none !important;
          box-shadow: 0 0 0 3px rgb(var(--color-terracotta-rgb) / 0.15) !important;
        }
        .chat-input-wrap:focus-within .chat-textarea {
          outline: none !important;
          box-shadow: none !important;
        }
        .chat-textarea:focus {
          outline: none !important;
          box-shadow: none !important;
        }
        .chat-input-wrap.recording {
          border-color: ${C.terracotta};
        }
        .chat-textarea {
          flex: 1;
          padding: 13px 16px 13px 16px;
          border: none;
          background: transparent;
          -webkit-tap-highlight-color: transparent;
          font-size: 15px;
          font-family: var(--font-urbanist, system-ui, sans-serif);
          color: ${C.navyDark};
          outline: none;
          resize: none;
          line-height: 1.5;
          min-height: 48px;
          max-height: 180px;
          overflow-y: auto;
          box-sizing: border-box;
        }
        .chat-textarea::placeholder { color: ${C.muted}; }




        /* Icon buttons inside the input — sit at bottom-right */
        .input-icons {
          display: flex;
          align-items: center;
          gap: 4px;
          padding: 0 8px 8px 0;
          flex-shrink: 0;
          align-self: flex-end;
        }
        .icon-btn {
          width: 34px; height: 34px;
          border-radius: 50%;
          border: none;
          cursor: pointer;
          display: flex; align-items: center; justify-content: center;
          font-size: 13px;
          font-weight: 800;
          line-height: 1;
          transition: background 0.15s, opacity 0.2s;
          flex-shrink: 0;
          padding: 0;
        }
        .mic-btn {
          background: transparent;
          color: ${C.muted};
          outline: none;
        }
        @media (hover: hover) { .mic-btn:hover { background: ${C.cream}; color: ${C.navyDark}; } }
        .mic-btn:focus:not(:focus-visible) { outline: none; }
        .mic-btn:focus-visible { outline: var(--focus-outline); outline-offset: 2px; }
        .mic-btn.recording-active { color: ${C.terracotta}; }
        .triage-outline-btn { height:42px; padding:0 24px; background:var(--color-white); border:2px solid ${C.border}; border-radius:12px; font-size:15px; cursor:pointer; font-weight:700; font-family:var(--font-urbanist,system-ui); color:${C.navyDark}; transition:background 0.2s,color 0.2s,border-color 0.2s; }
        @media (hover: hover) { .triage-outline-btn:hover { background:${C.navyDark}; color:var(--color-white); border-color:${C.navyDark}; } }
        .triage-primary-btn { height:42px; padding:0 24px; border:2px solid transparent; border-radius:12px; font-size:15px; font-weight:700; font-family:var(--font-urbanist,system-ui); color:var(--color-white); text-decoration:none; display:inline-flex; align-items:center; justify-content:center; transition:background 0.2s,color 0.2s,border-color 0.2s; }
        @media (hover: hover) { .triage-primary-btn:hover { background:var(--color-white) !important; color:var(--btn-color) !important; border-color:var(--btn-color) !important; } }
        .triage-phone-btn { display:inline-flex; align-items:center; height:35px; padding:0 18px; border-radius:10px; font-size:14px; font-weight:700; color:var(--color-white); text-decoration:none; border:2px solid transparent; transition:background 0.2s, color 0.2s, border-color 0.2s; }
        @media (hover: hover) { .triage-phone-btn:hover { background:var(--color-white) !important; color:var(--btn-color) !important; border-color:var(--btn-color) !important; } }
        .triage-estimate-btn { background:var(--color-white); border:2px solid var(--btn-color); border-radius:999px; padding:8px 16px; font-size:14px; font-weight:700; cursor:pointer; font-family:var(--font-urbanist,system-ui); color:var(--btn-color); transition:background 0.2s, color 0.2s; }
        @media (hover: hover) { .triage-estimate-btn:hover { background:var(--btn-color); color:var(--color-white); } }
        /* Location prompt, not-covered notice and specialists. Uses the shared
           control border so these match every other input on the site. */
        .triage-loc { margin: 4px 0 16px; padding: 16px; border-radius: 12px; background: var(--color-white); border: 1px solid ${C.border}; }
        .triage-loc-title { margin: 0 0 4px; font-size: 16px; font-weight: 700; color: ${C.navyDark}; }
        .triage-loc-sub { margin: 0 0 12px; font-size: 15px; font-weight: 500; color: ${C.muted}; line-height: 1.5; }
        .triage-loc-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
        .triage-loc-btn { height: 42px; padding: 0 16px; border-radius: 12px; border: 2px solid ${C.terracotta600}; background: ${C.terracotta600}; color: var(--color-white); font-family: inherit; font-size: 15px; font-weight: 700; cursor: pointer; transition: background 0.2s, color 0.2s; }
        @media (hover: hover) { .triage-loc-btn:hover { background: var(--color-white); color: ${C.terracotta700}; } }
        .triage-loc-zip { display: flex; gap: 8px; }
        .triage-loc-zip input { width: 110px; height: 42px; padding: 0 12px; border-radius: 12px; border: 1px solid var(--color-border-field); font-family: inherit; font-size: 15px; font-weight: 500; color: ${C.navyDark}; background: var(--color-white); box-sizing: border-box; }
        .triage-loc-zip input:focus { outline: none; border-color: ${C.terracotta}; }
        .triage-loc-zip button { height: 42px; padding: 0 14px; border-radius: 12px; border: var(--pill-border-w, 2px) solid var(--control-border); background: var(--color-white); color: ${C.navyDark}; font-family: inherit; font-size: 15px; font-weight: 700; cursor: pointer; transition: border-color 0.2s; }
        @media (hover: hover) { .triage-loc-zip button:hover { background: ${C.navyDark}; color: var(--color-white); border-color: ${C.navyDark}; } }
        .triage-loc-error { margin: 10px 0 0; font-size: 14px; font-weight: 600; color: var(--color-error); }
        .triage-loc-link { margin: 4px 0 0; padding: 0; border: none; background: none; font-family: inherit; font-size: 14px; font-weight: 700; color: ${C.terracotta700}; text-decoration: underline; cursor: pointer; }
        @media (max-width: 640px) {
          /* One column on a phone: each control full width, stacked, so every
             target is easy to hit with a thumb. */
          .triage-loc-row { flex-direction: column; align-items: stretch; }
          .triage-loc-btn { width: 100%; }
          /* ZIP field and its Search button stack too. Side by side they
             overflowed the card at 375px. */
          .triage-loc-zip { width: 100%; flex-direction: column; }
          .triage-loc-zip input { width: 100%; }
          .triage-loc-zip button { width: 100%; }
          /* The call button is the main action — in an emergency it's the one
             thing someone needs to hit, so it gets the full width. */
          .triage-phone-btn { width: 100%; justify-content: center; box-sizing: border-box; }
        }
        /* Save-your-check panel. Same card, button and input treatment as the
           location prompt: 42px terracotta button that inverts on hover, the
           shared control border on the input, stacking full width on phones. */
        .save-pet { margin: 0 0 24px; padding: 20px 20px; border-radius: 16px; background: var(--color-white); border: 1px solid ${C.border}; box-shadow: 0 2px 12px rgb(var(--color-navy-dark-rgb) / 0.05); }
        /* Doubled class so this beats the global paragraph line-height, which
           otherwise stretched a two-line title far apart. */
        .save-pet .save-pet-title { margin: 0 0 6px; font-size: 24px; line-height: 1.2; font-weight: 800; color: ${C.navyDark}; }
        .save-pet .save-pet-sub { margin: 0 0 14px; font-size: 16px; font-weight: 500; color: ${C.muted}; line-height: 1.55; text-wrap: pretty; }
        .save-pet-row { display: flex; gap: 10px; align-items: center; }
        .save-pet-input { flex: 1; min-width: 0; height: 42px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--color-border-field); font-family: inherit; font-size: 15px; font-weight: 500; color: ${C.navyDark}; background: var(--color-white); box-sizing: border-box; }
        .save-pet-input:focus { outline: none; border-color: ${C.terracotta}; }
        .save-pet-btn { height: 42px; padding: 0 22px; border-radius: 12px; border: 2px solid ${C.terracotta600}; background: ${C.terracotta600}; color: var(--color-white); font-family: inherit; font-size: 15px; font-weight: 700; cursor: pointer; transition: background 0.2s, color 0.2s; flex-shrink: 0; }
        @media (hover: hover) { .save-pet-btn:hover:not(:disabled) { background: var(--color-white); color: ${C.terracotta700}; } }
        .save-pet-btn:disabled { opacity: 0.6; cursor: default; }
        /* Pet choices. Each is a full-width row with the shared control
           border; the chosen one takes the terracotta border, the same
           treatment as a focused field. */
        .save-pet-choices { display: flex; flex-direction: column; gap: 8px; margin: 0 0 14px; }
        .save-pet-choice { display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 16px; border-radius: 12px; border: var(--pill-border-w, 2px) solid var(--control-border); background: var(--color-white); cursor: pointer; transition: border-color 0.15s, background 0.15s; box-sizing: border-box; }
        .save-pet-choice input { width: 18px; height: 18px; margin: 0; accent-color: ${C.terracotta}; flex-shrink: 0; cursor: pointer; }
        .save-pet-choice-name { font-size: 16px; font-weight: 700; color: ${C.navyDark}; }
        .save-pet-choice-meta { font-size: 15px; font-weight: 500; color: ${C.muted}; }
        .save-pet-choice.is-active { border-color: ${C.terracotta}; background: var(--color-warning-light); }
        @media (hover: hover) {
          .save-pet-choice:not(.is-active):hover { border-color: ${C.navyDark}; }
        }
        .save-pet-error { margin: 10px 0 0; font-size: 14px; font-weight: 600; color: var(--color-error); }
        .save-pet-skip { margin: 12px 0 0; padding: 0; border: none; background: none; font-family: inherit; font-size: 15px; font-weight: 700; color: ${C.muted}; text-decoration: underline; cursor: pointer; }
        @media (hover: hover) { .save-pet-skip:hover { color: ${C.navyDark}; } }
        .save-pet-done { display: flex; align-items: center; gap: 8px; margin: 0 0 24px; font-size: 16px; font-weight: 600; color: var(--color-success-text); }
        @media (max-width: 640px) {
          .save-pet-row { flex-direction: column; align-items: stretch; }
          /* No flex:1 when stacked. In a column, flex:1 grows along the
             vertical axis from a zero basis, which squashed the field. */
          .save-pet-input { flex: none; width: 100%; }
          .save-pet-btn { width: 100%; }
        }
        .triage-open { color: var(--color-success-text); font-weight: 700; }
        .triage-closed { color: ${C.muted}; font-weight: 600; }
        .triage-specialists { margin: 8px 0 16px; padding: 14px 16px; border-radius: 12px; background: var(--color-white); border: 1px solid ${C.border}; }
        .triage-spec-title { margin: 0 0 2px; font-size: 16px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.02em; color: ${C.muted}; }
        .triage-spec-sub { margin: 0 0 10px; font-size: 15px; font-weight: 500; color: ${C.muted}; }
        .triage-spec-row { display: flex; flex-direction: column; gap: 2px; padding: 10px 0; border-top: 1px solid ${C.border}; text-decoration: none; }
        .triage-spec-row:first-of-type { border-top: none; }
        .triage-spec-name { font-size: 16px; font-weight: 700; color: ${C.navyDark}; }
        .triage-spec-meta { font-size: 15px; font-weight: 500; color: ${C.muted}; }
        .triage-view-profile { font-size:13px; color:${C.terracotta700}; text-decoration:underline; white-space:nowrap; flex-shrink:0; margin-top:2px; font-weight:700; transition:color 0.15s; }
        @media (hover: hover) { .triage-view-profile:hover { color:${C.navyDark}; } }
        /* No transition until someone presses a toggle. A backgrounded tab is
           throttled, and on return the browser recalculates layout — which
           replays a grid-template-rows transition from its starting value.
           That's the blink when switching tabs. Opening and closing still
           animates, because pressing the toggle adds .animated. */
        .triage-body { display:grid; grid-template-rows:0fr; opacity:0; }
        .triage-body.animated { transition:grid-template-rows 0.45s cubic-bezier(0.4,0,0.2,1), opacity 0.35s ease; }
        .triage-body.open { grid-template-rows:1fr; opacity:1; }
        .triage-body-inner { overflow:hidden; }
        .triage-toggle-btn { background:none; border:none; cursor:pointer; padding:4px 6px; font-weight:700; font-size:13px; font-family:var(--font-urbanist,system-ui); display:inline-flex; align-items:center; gap:4px; transition:opacity 0.15s; }
        @media (hover: hover) { .triage-toggle-btn:hover { opacity:0.7; } }
        .triage-chevron { transition:transform 0.45s cubic-bezier(0.4,0,0.2,1); display:inline-flex; }
        .triage-chevron.open { transform:rotate(180deg); }
        .triage-skeleton { background:var(--color-white); border-radius:12px; padding:14px 16px; margin-bottom:8px; overflow:hidden; position:relative; }
        .triage-skeleton::before { content:""; position:absolute; inset:0; background:linear-gradient(90deg, transparent, rgb(var(--color-white-rgb) / 0.6), transparent); animation:triage-shimmer 1.4s infinite; }
        @keyframes triage-shimmer { 0% { transform:translateX(-100%); } 100% { transform:translateX(100%); } }
        .triage-skeleton-line { height:14px; background:${C.border}; border-radius:6px; margin-bottom:8px; }
        .triage-skeleton-line.short { width:40%; }
        .triage-skeleton-line.medium { width:65%; }
        .triage-skeleton-line.long { width:85%; }
        .fit-badge { display:inline-flex; align-items:center; padding:4px 10px; margin-top:8px; border-radius:9999px; font-size:12px; font-weight:600; letter-spacing:0.02em; white-space:nowrap; }
        .triage-prep { margin-top:16px; }
        /* Taller, larger type, and a border in its own colour. At 46px with
           14px text and no outline it read as a caption rather than a control,
           which is why it was overlooked entirely. */
        .triage-prep-toggle { width:100%; display:inline-flex; align-items:center; gap:10px; min-height:54px; padding:0 18px; border:var(--pill-border-w, 2px) solid currentColor; border-radius:12px; font-size:16px; font-weight:800; cursor:pointer; font-family:var(--font-urbanist,system-ui); transition:filter 0.15s; text-align:left; }
        /* Section headings and bullets inside visit prep, classed so they can
           be styled without touching the component. */
        .triage-prep-h { margin:0 0 8px; font-size:14px; font-weight:700; color:${C.muted}; text-transform:uppercase; letter-spacing:0.06em; }
        .triage-prep-list { margin:0; padding-left:18px; display:flex; flex-direction:column; gap:6px; }
        .triage-prep-item { font-size:15px; font-weight:500; line-height:1.6; color:${C.navyDark}; }
        .triage-prep-error { margin:8px 0 0; font-size:14px; font-weight:600; color:var(--color-error); }
        .sc-resume-run { display:flex; justify-content:center; margin:4px 0 8px; }
        .sc-resume-run-btn {
          height:44px; padding:0 22px; border-radius:12px;
          border:var(--pill-border-w, 2px) solid ${C.terracotta600};
          background:${C.terracotta600}; color:var(--color-white);
          font-family:inherit; font-size:15px; font-weight:700; cursor:pointer;
          transition:background 0.2s, color 0.2s;
        }
        @media (hover: hover) { .sc-resume-run-btn:hover { background:var(--color-white); color:${C.terracotta700}; } }
        .triage-prep-hint-btn { padding:0; border:none; background:none; font-family:inherit; font-size:14px; font-weight:700; color:${C.terracotta700}; text-decoration:underline; cursor:pointer; }
        @media (hover: hover) { .triage-prep-hint-btn:hover { color:${C.navyDark}; } }
        .triage-prep-hint { margin:8px 0 0; font-size:16px; font-weight:700; color:${C.navyDark}; line-height:1.55; text-wrap: pretty;}
        .triage-prep-hint-text { margin:0 0 10px; }
        /* Set apart from the triage itself: adding a pet isn't part of the
           result, it's what unlocks the prep that will sit in this slot. */
        .triage-prep-block { padding-top:16px; margin-top:16px; border-top:1px solid ${C.border}; }
        /* Navy, not terracotta. Every other button in this card — the phone
           numbers, View Pet Profile — is terracotta, so a terracotta button
           here disappeared among them. */
        .triage-prep-hint-cta {
          height: 42px;
          padding: 0 24px;
          border-radius: 12px;
          border: var(--pill-border-w, 2px) solid var(--color-navy-dark);
          background: var(--color-navy-dark);
          color: var(--color-white);
          font-family: inherit;
          font-size: 15px;
          font-weight: 700;
          cursor: pointer;
          transition: background 0.2s, color 0.2s;
        }
        @media (hover: hover) { .triage-prep-hint-cta:hover { background:var(--color-white); color:var(--color-navy-dark); } }
        @media (max-width: 640px) {
          .triage-prep-hint-cta { width: 100%; box-sizing: border-box; }
        }
        .triage-prep-toggle:disabled { opacity:0.65; cursor:not-allowed; }
        @media (hover: hover) { .triage-prep-toggle:hover { filter:brightness(0.96); } }
        .triage-prep-body { display:grid; grid-template-rows:0fr; opacity:0; }
        .triage-prep-body.animated { transition:grid-template-rows 0.45s cubic-bezier(0.4,0,0.2,1), opacity 0.35s ease; }
        .triage-prep-body.open { grid-template-rows:1fr; opacity:1; }
        .triage-prep-body-inner { overflow:hidden; }
        @media (max-width: 600px) {
          .triage-vet-row { flex-direction: column !important; align-items: stretch !important; }
          .triage-vet-row > a { align-self: flex-start; margin-top: 4px; }
          .triage-action-row { flex-direction: column !important; }
          .triage-action-row .triage-outline-btn,
          .triage-action-row .triage-primary-btn { width: 100%; }
        }
        .start-over-btn { background:none; border:none; cursor:pointer; font-size:14px; color:${C.terracotta700}; font-weight:700; padding:15px 0; margin-top:-15px; font-family:var(--font-urbanist,system-ui); white-space:nowrap; flex-shrink:0; transition:color 0.15s; text-decoration:none; display:inline-flex; align-items:center; line-height:1; }
        @media (hover: hover) { .start-over-btn:hover { color:var(--color-navy-dark); } }
        .back-btn { background:none !important; border:none !important; cursor:pointer; font-size:13px; color:${C.terracotta700} !important; font-weight:700; font-family:var(--font-urbanist,system-ui); display:inline-flex; align-items:center; gap:4px; line-height:1; padding:15px 0; margin-top:-15px; transition:color 0.15s; outline:none !important; box-shadow:none !important; -webkit-appearance:none; appearance:none; }
        .back-btn:link, .back-btn:visited { color:${C.terracotta700} !important; }
        @media (hover: hover) { .back-btn:hover { color:var(--color-navy-dark) !important; outline:none !important; box-shadow:none !important; } }
        .back-btn:active { color:var(--color-navy-dark) !important; outline:none !important; box-shadow:none !important; }
        .back-btn:focus { color:${C.terracotta700} !important; outline:none !important; box-shadow:none !important; background:none !important; border:none !important; }
        .back-btn:focus-visible { color:${C.terracotta700} !important; outline:var(--focus-outline) !important; outline-offset:2px !important; box-shadow:none !important; background:none !important; border:none !important; }
        .back-btn:focus:not(:focus-visible) { color:${C.terracotta700} !important; outline:none !important; box-shadow:none !important; }
        .pc-name { margin:0; font-weight:700; font-size:20px; color:${C.navyDark}; font-family:var(--font-urbanist,system-ui); }
        .pc-desk-actions { display:flex; align-items:center; gap:8px; flex-shrink:0; }
        .pc-mob-actions { display:none; }
        @media(max-width:600px) {
          .pc-name { font-size:18px; }
          .pc-desk-actions { display:none; }
          .pc-mob-actions { display:flex; align-items:center; gap:8px; margin-top:8px; padding-top:8px; margin-left:42px; border-top:1px solid ${C.border}; }
        }
        /* Send button — always visible. Gray when empty, navyMid when has content */
        .send-icon-btn {
          background: color-mix(in srgb, var(--color-ghost) 60%, transparent);
          color: rgb(var(--color-muted-rgb) / 0.7);
          opacity: 1;
          pointer-events: none;
          outline: none;
          box-shadow: none;
          transition: background 0.2s, color 0.2s;
          border: 1px solid var(--color-ghost);
        }
        .send-icon-btn.visible {
          background: var(--color-terracotta-600);
          color: var(--color-white);
          pointer-events: auto;
          cursor: pointer;
        }
        @media (hover: hover) { .send-icon-btn.visible:hover { background: var(--color-terracotta-700); } }
        .send-icon-btn:focus:not(:focus-visible) { outline: none; box-shadow: none; }
        .send-icon-btn:focus-visible { outline: var(--focus-outline); outline-offset: 2px; }




        @keyframes dotBounce { 0%,80%,100%{transform:translateY(0);opacity:0.4} 40%{transform:translateY(-5px);opacity:1} }
        .dot-bounce { width:7px;height:7px;border-radius:50%;background:${C.muted};display:inline-block;animation:dotBounce 1.2s infinite ease-in-out; }

        .scc-arrow-btn { background:none; border:none; cursor:pointer; padding:0; display:inline-flex; align-items:center; flex-shrink:0; }
        .scc-arrow { display:inline-block; font-size:16px; color:${C.terracotta700}; font-weight:700; transition:transform 0.2s ease; }
        @media (hover: hover) { .scc-arrow-btn:hover .scc-arrow { transform:translateX(4px); } }

        .sv-arrow { font-size: 16px; font-weight: 700; color: ${C.terracotta700}; background: none; border: none; cursor: pointer; padding: 0; display: inline-flex; align-items: center; gap: 3px; transition: gap 0.2s ease; }
        @media (hover: hover) { .sv-arrow:hover { gap: 7px; } }
        .sv-arrow .sv-arrow-icon { display: inline-block; transition: transform 0.2s ease; }
        @media (hover: hover) { .sv-arrow:hover .sv-arrow-icon { transform: translateX(3px); } }
      `}</style>

      <div className="chat-shell">
        <h1 className="sr-only">Symptom Checker</h1>
        <div className="sr-only" aria-live="polite" aria-atomic="true">
          {srReply}
        </div>
        {/* Scrollable messages area */}
        <div ref={messagesAreaRef} className="chat-messages">
          <div style={{ maxWidth: "768px", margin: "0 auto" }}>
            {/* No way back to the steps once the chat has started. Going back
                let someone re-pick their answers and get a different triage
                after they'd already seen one — a way to shop for the answer
                they wanted, and it left two results that couldn't both be
                right. A wrong step is corrected by typing it in the chat, which
                the chat handles naturally. A genuinely new check starts from
                scratch and counts as one. */}
            <div
              style={{
                marginBottom: "30px",
                paddingTop: "5px",
                display: "flex",
                justifyContent: "flex-start",
                alignItems: "center",
              }}
            >
              {/* Leaves the check and returns to the landing page. Arriving
                  there uses nothing — only starting another check does — so the
                  label says where it goes rather than implying a cost. */}
              <button onClick={resetSession} className="back-btn">
                <ArrowLeft
                  size={14}
                  strokeWidth={2.4}
                  style={{ marginRight: "4px", verticalAlign: "middle" }}
                />{" "}
                Back to Symptom Checker
              </button>
            </div>

            {/* Returning from sign-up. The conversation is back; this offers
                to save the pet they described and attach the check to it, so
                it lands in their health history. Species, breed and age are
                already known from the checker — only the name is asked. */}
            {showSavePet && (
              <form className="save-pet" onSubmit={savePetAndCheck}>
                <p className="save-pet-title">
                  Add your pet to save this and get visit prep
                </p>
                <p className="save-pet-sub">
                  {ownPets.length > 0
                    ? "Which pet is this for? We'll keep this result in their health history, and prepare you for the vet visit — what to ask, what to bring, what to expect."
                    : `Add your ${guestPet?.breed || guestPet?.species || "pet"}'s name and we'll keep this in their health history, then prepare you for the vet visit — what to ask, what to bring, what to expect.`}
                </p>

                {/* Their existing pets, as choices. Shown only when they have
                    any — typically because they added one from the profile
                    before coming back here. Choosing one attaches the check
                    to it instead of creating a duplicate. */}
                {ownPets.length > 0 && (
                  <div
                    className="save-pet-choices"
                    role="radiogroup"
                    aria-label="Choose a pet"
                  >
                    {ownPets.map((p) => (
                      <label
                        key={p.id}
                        className={`save-pet-choice${savePetChoice === p.id ? " is-active" : ""}`}
                      >
                        <input
                          type="radio"
                          name="save-pet-choice"
                          value={p.id}
                          checked={savePetChoice === p.id}
                          onChange={() => setSavePetChoice(p.id)}
                        />
                        <span className="save-pet-choice-name">{p.name}</span>
                        {(p.breed || p.species) && (
                          <span className="save-pet-choice-meta">
                            {p.breed || p.species}
                          </span>
                        )}
                      </label>
                    ))}
                    <label
                      className={`save-pet-choice${savePetChoice === "new" ? " is-active" : ""}`}
                    >
                      <input
                        type="radio"
                        name="save-pet-choice"
                        value="new"
                        checked={savePetChoice === "new"}
                        onChange={() => setSavePetChoice("new")}
                      />
                      <span className="save-pet-choice-name">A new pet</span>
                    </label>
                  </div>
                )}

                <div className="save-pet-row">
                  {savePetChoice === "new" && (
                    <input
                      className="save-pet-input"
                      placeholder="Pet's name"
                      aria-label="Pet's name"
                      value={savePetName}
                      onChange={(e) => setSavePetName(e.target.value)}
                      maxLength={60}
                      autoFocus={ownPets.length === 0}
                    />
                  )}
                  <button
                    type="submit"
                    className="save-pet-btn"
                    disabled={savingPet}
                  >
                    {savingPet ? "Saving…" : "Save"}
                  </button>
                </div>
                {savePetError && (
                  <p role="alert" className="save-pet-error">
                    {savePetError}
                  </p>
                )}
                <button
                  type="button"
                  className="save-pet-skip"
                  onClick={skipSavePet}
                >
                  Not now
                </button>
              </form>
            )}

            {/* A calm confirmation. The green and the check mark carry the
                success; an exclamation mark would shout about something that
                just quietly worked. */}
            {savedPetName && !showSavePet && (
              <p className="save-pet-done">
                <CircleCheck size={24} strokeWidth={2.4} aria-hidden="true" />
                Saved to {savedPetName}'s health history.
              </p>
            )}
            <PetChip selectedPet={selectedPet} onStartOver={resetSession} />
            {/* Triage card — at top of messages, auto-scrolled to on appearance */}
            {triageResult && renderTriageCard()}
            {/* Messages */}
            {messages.map((msg, i) => renderMsg(msg, i))}
            {/* Their question is in the transcript with no answer under it,
                because the third attempt was blocked before the check ran.
                One tap runs it through the normal send path rather than
                making them type it again. */}
            {unansweredQuestion && !triageResult && !loading && !streaming && (
              <div className="sc-resume-run">
                <button
                  type="button"
                  className="sc-resume-run-btn"
                  onClick={() => {
                    setInput(unansweredQuestion);
                    setUnansweredQuestion("");
                    setAutoSend(true);
                  }}
                >
                  Continue where we left off
                </button>
              </div>
            )}
            {guestMode && freeCheckUsed && (
              <div
                style={{
                  textAlign: "center",
                  padding: "24px",
                  background: "var(--color-white)",
                  borderRadius: "16px",
                  border: `1px solid ${C.border}`,
                  marginTop: "16px",
                }}
              >
                <p
                  className="sc-signup-title"
                  style={{
                    margin: "0 0 6px",
                    fontSize: "24px",
                    color: C.navyDark,
                    fontWeight: "700",
                  }}
                >
                  Create a free account to continue.
                </p>
                <p
                  className="sc-signup-sub"
                  style={{
                    margin: "0 0 20px",
                    fontSize: "16px",
                    fontWeight: 500,
                    color: C.muted,
                  }}
                >
                  Your account keeps a record of every check, so you can see how
                  things change over time.
                </p>
                <Link
                  href={`/auth?tab=signup&redirect=${encodeURIComponent(
                    "/symptom-checker/chat?resume=1",
                  )}`}
                  className="sc-signup-btn"
                  onClick={holdCheckForSignup}
                >
                  Sign Up Free
                </Link>
              </div>
            )}
          </div>
        </div>

        {/* Pinned footer */}
        <div className="chat-footer">
          <div style={{ maxWidth: "768px", margin: "0 auto" }}>
            {!(guestMode && freeCheckUsed) && (
              <div
                className={`chat-input-wrap${recording ? " recording" : ""}`}
              >
                <textarea
                  aria-label="Describe what's happening"
                  ref={textareaRef}
                  className="chat-textarea"
                  value={input}
                  onChange={handleInputChange}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    triageResult
                      ? "Ask a follow-up question…"
                      : "Describe what you're seeing…"
                  }
                  rows={1}
                />
                <div className="input-icons">
                  {/* Voice button — always visible if supported */}
                  {speechSupported && (
                    <button
                      className={`icon-btn mic-btn${recording ? " recording-active" : ""}`}
                      onClick={toggleRecording}
                      title={recording ? "Stop recording" : "Record voice"}
                    >
                      {recording ? (
                        <CircleStop size={16} strokeWidth={2} />
                      ) : (
                        <Mic size={16} strokeWidth={2} />
                      )}
                    </button>
                  )}
                  {/* Send button — only appears when input has content */}
                  <button
                    className={`icon-btn send-icon-btn${input.trim() ? " visible" : ""}`}
                    onClick={sendMessage}
                    disabled={loading || streaming || !input.trim()}
                    title="Send"
                  >
                    <svg
                      aria-hidden="true"
                      width="18"
                      height="18"
                      viewBox="0 0 12 13"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                      style={{ display: "block" }}
                    >
                      <path
                        d="M6 10.5V1.5M6 1.5L2 5.5M6 1.5L10 5.5"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                </div>
              </div>
            )}
            <p
              style={{
                marginTop: "10px",
                fontSize: "13px",
                fontWeight: "500",
                color: C.muted,
                textAlign: "center",
                lineHeight: "1.8",
                // Ran 111-138ch at wide widths; capped and centred.
                maxWidth: "68ch",
                textWrap: "balance",
                marginLeft: "auto",
                marginRight: "auto",
              }}
            >
              {/* <span
                style={{
                  display: "inline-block",
                  verticalAlign: "middle",
                  marginRight: "4px",
                  marginTop: "-7px",
                  left: "48px",
                  padding: "",
                }}
              >
                ⚕️
              </span> */}
              ⚕️ Nehalyn provides triage guidance only. We are not
              veterinarians or medical professionals.
              <br />
              This is AI-generated and may be incomplete or wrong — check
              anything important with a vet. It is not a substitute for
              professional veterinary care.
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
