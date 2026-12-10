"use client";

/* ════════════════════════════════════════════════════════════════════════
   VetCleanupDialog — Delete / Merge into… / duplicate warning on Approve

   Two modes:
     mode="delete"      Opened from a Delete button on a pending clinic or an
                        inactive clinic. Shows what (if anything) points at it.
                        Nothing points at it -> Delete. Something does -> Merge
                        into the real clinic (prices, saves, notes… move first).
     mode="duplicates"  Opened by Approve when a clinic with the same name or
                        phone already exists. Merge the pending entry into the
                        existing clinic, or create a new clinic anyway.

   All changes go through /api/admin/vet-cleanup, which runs each delete or
   merge as one database transaction (see supabase/sql/2026-12-07-vet-cleanup.sql).
   Every destructive step needs two presses.

   Props:
     open, mode, source { kind: "vet"|"pending", id, name, phone, status, city }
     matches        (duplicates mode) array from find_duplicates
     onClose()
     onDone(result) after a successful delete or merge
     onCreateAnyway() (duplicates mode) continue approving as a new clinic
   ════════════════════════════════════════════════════════════════════════ */

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { supabase } from "../../lib/supabase";
import { useDialog } from "../../lib/a11y";
import { C } from "../../lib/tokens";

const REF_LABELS = {
  vet_prices: "price",
  saved_vets: "user save",
  call_notes: "call note",
  price_reports: "price report",
  copilot_cost_estimates: "cost estimate",
  price_submissions: "community price submission",
};

function describeRefs(refs) {
  const totals = {};
  Object.entries(refs || {}).forEach(([key, n]) => {
    const table = key.split(".")[0];
    const label = REF_LABELS[table] || table.replace(/_/g, " ");
    totals[label] = (totals[label] || 0) + Number(n || 0);
  });
  return Object.entries(totals).map(
    ([label, n]) => `${n} ${label}${n === 1 ? "" : "s"}`,
  );
}

function describeMoved(moved) {
  const parts = [];
  Object.entries(moved || {}).forEach(([key, v]) => {
    const table = key.split(".")[0];
    const label = REF_LABELS[table] || table.replace(/_/g, " ");
    if (v.moved)
      parts.push(`${v.moved} ${label}${v.moved === 1 ? "" : "s"} moved`);
    if (v.dropped_target_already_has_service)
      parts.push(
        `${v.dropped_target_already_has_service} ${label}${v.dropped_target_already_has_service === 1 ? "" : "s"} dropped (the clinic already had a price for that service)`,
      );
    if (v.dropped_duplicates)
      parts.push(
        `${v.dropped_duplicates} duplicate ${label}${v.dropped_duplicates === 1 ? "" : "s"} dropped`,
      );
  });
  return parts;
}

async function callCleanup(payload) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const res = await fetch("/api/admin/vet-cleanup", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session?.access_token || ""}`,
    },
    body: JSON.stringify(payload),
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    /* empty */
  }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function statusLabel(c) {
  if (c.kind === "pending") return "Pending";
  return c.status === "active" ? "Active" : "Inactive";
}

export default function VetCleanupDialog({
  open,
  mode = "delete",
  source,
  matches = [],
  onClose,
  onDone,
  onCreateAnyway,
}) {
  const [busy, setBusy] = useState(false);
  const dialogRef = useDialog(open, () => !busy && onClose?.());
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(null); // delete preview
  const [suggestions, setSuggestions] = useState([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [target, setTarget] = useState(null);
  const [mergePreview, setMergePreview] = useState(null);
  const [armed, setArmed] = useState(null); // "delete" | "merge" — second press
  const [keepCopy, setKeepCopy] = useState(null); // merge: true = keep copy hidden, false = delete it
  const [done, setDone] = useState(null);

  // Reset whenever the dialog opens for a clinic.
  useEffect(() => {
    if (!open || !source) return;
    setBusy(false);
    setError("");
    setPreview(null);
    setQuery("");
    setResults([]);
    setTarget(null);
    setMergePreview(null);
    setArmed(null);
    setDone(null);
    setKeepCopy(null);
    setSuggestions(mode === "duplicates" ? matches : []);
    if (mode === "delete") {
      callCleanup({ action: "preview", kind: source.kind, id: source.id })
        .then(setPreview)
        .catch((e) => setError(e.message));
      callCleanup({
        action: "find_duplicates",
        name: source.name,
        phone: source.phone || "",
        excludeKind: source.kind,
        excludeId: source.id,
      })
        .then((d) => setSuggestions(d.matches || []))
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, source?.kind, source?.id, mode]);

  // Search any clinic to merge into.
  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      const like = `%${q.replace(/[%_]/g, "")}%`;
      const [v, p] = await Promise.all([
        supabase
          .from("vets")
          .select("id, name, phone, status, city")
          .ilike("name", like)
          .limit(8),
        supabase
          .from("pending_vets")
          .select("id, name, phone, status, city")
          .eq("status", "pending")
          .ilike("name", like)
          .limit(5),
      ]);
      const list = [
        ...(v.data || []).map((x) => ({ ...x, kind: "vet", id: String(x.id) })),
        ...(p.data || []).map((x) => ({
          ...x,
          kind: "pending",
          id: String(x.id),
        })),
      ].filter(
        (x) => !(x.kind === source?.kind && x.id === String(source?.id)),
      );
      setResults(list);
    }, 250);
    return () => clearTimeout(t);
  }, [query, open, source?.kind, source?.id]);

  // Preview a merge whenever a target is picked.
  useEffect(() => {
    if (!target || !source) return;
    setMergePreview(null);
    setArmed(null);
    setError("");
    callCleanup({
      action: "preview",
      kind: source.kind,
      id: source.id,
      targetKind: target.kind,
      targetId: target.id,
    })
      .then(setMergePreview)
      .catch((e) => setError(e.message));
  }, [target, source]);

  // Lock the page behind the pop-up, the same way ReportPriceModal does.
  // `overflow: hidden` alone does not stop scrolling in iOS Safari.
  useEffect(() => {
    if (!open) return;
    const scrollY = window.scrollY;
    const body = document.body;
    const prev = {
      overflow: body.style.overflow,
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
    };
    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.width = "100%";
    return () => {
      body.style.overflow = prev.overflow;
      body.style.position = prev.position;
      body.style.top = prev.top;
      body.style.width = prev.width;
      const root = document.documentElement;
      const prevBehavior = root.style.scrollBehavior;
      root.style.scrollBehavior = "auto";
      window.scrollTo(0, scrollY);
      root.style.scrollBehavior = prevBehavior;
    };
  }, [open]);

  const refsText = useMemo(() => describeRefs(preview?.references), [preview]);
  const mergeRefsText = useMemo(
    () => describeRefs(mergePreview?.references),
    [mergePreview],
  );

  if (!open || !source || typeof document === "undefined") return null;

  async function doDelete() {
    if (armed !== "delete") return setArmed("delete");
    setBusy(true);
    setError("");
    try {
      const r = await callCleanup({
        action: "delete",
        kind: source.kind,
        id: source.id,
      });
      setDone({ text: `Deleted "${source.name}".`, result: r });
      onDone?.(r);
    } catch (e) {
      setError(e.message);
      setArmed(null);
    } finally {
      setBusy(false);
    }
  }

  async function doMerge() {
    if (armed !== "merge") return setArmed("merge");
    setBusy(true);
    setError("");
    try {
      const r = await callCleanup({
        action: "merge",
        kind: source.kind,
        id: source.id,
        targetKind: target.kind,
        targetId: target.id,
        keepSource: keepCopy,
      });
      const parts = describeMoved(r.moved);
      const fate = keepCopy
        ? `kept "${source.name}" hidden (${source.kind === "pending" ? "rejected" : "inactive"})`
        : `deleted "${source.name}"`;
      setDone({
        text: `Merged into "${target.name}" and ${fate}.${parts.length ? " " + parts.join(", ") + "." : ""}`,
        result: r,
      });
      onDone?.(r);
    } catch (e) {
      setError(e.message);
      setArmed(null);
    } finally {
      setBusy(false);
    }
  }

  const canDelete = mode === "delete" && preview && !preview.blocked;
  const title =
    mode === "duplicates"
      ? "This clinic may already be in Admin"
      : "Delete this clinic?";

  // Same pills as the rest of Admin (adm-ustatus, styled on the Admin page).
  const pill = (c) => (
    <span
      className={`adm-ustatus adm-ustatus-${c.kind === "pending" ? "new" : c.status === "active" ? "active" : "banned"}`}
    >
      {statusLabel(c)}
    </span>
  );

  const option = (c) => {
    const on = target && target.kind === c.kind && target.id === String(c.id);
    return (
      <li key={`${c.kind}-${c.id}`}>
        <button
          type="button"
          className={`vcd-option${on ? " is-selected" : ""}`}
          onClick={() => setTarget({ ...c, id: String(c.id) })}
          disabled={busy}
          aria-pressed={on}
        >
          <span className="vcd-option-name">{c.name}</span>
          {c.city && <span className="vcd-option-line">{c.city}</span>}
          {c.phone && <span className="vcd-option-line">{c.phone}</span>}
          {c.match && (
            <span className="vcd-option-line vcd-option-match">
              Same {c.match}
            </span>
          )}
          <span className="vcd-pill-row">{pill(c)}</span>
        </button>
      </li>
    );
  };

  const showMerge =
    mode === "duplicates" ||
    (preview && !(preview.blocked && refsText.length === 0));

  return createPortal(
    <div className="vcd-overlay" onClick={() => !busy && onClose?.()}>
      <div
        className="vcd-card"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="vcd-title"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          className="vcd-close"
          onClick={onClose}
          aria-label="Close"
          type="button"
          disabled={busy}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 18 18"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M4 4 L14 14 M14 4 L4 14"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </button>

        <div className="vcd-head">
          <h3 id="vcd-title">{done ? "Done" : title}</h3>
          <div className="vcd-subtitle">
            <div className="vcd-line vcd-line-name">{source.name}</div>
            {source.city && <div className="vcd-line">{source.city}</div>}
            {source.phone && <div className="vcd-line">{source.phone}</div>}
            <div className="vcd-pill-row">{pill(source)}</div>
          </div>
        </div>

        {done ? (
          <p className="vcd-text">{done.text}</p>
        ) : (
          <>
            {mode === "delete" && !preview && !error && (
              <p className="vcd-text vcd-muted">Checking…</p>
            )}

            {mode === "delete" && preview && (
              <>
                {preview.blocked && refsText.length === 0 && (
                  <div className="vcd-notice">{preview.blocked}</div>
                )}
                {refsText.length > 0 ? (
                  <div className="vcd-notice">
                    This clinic still has {refsText.join(", ")}, so it
                    can&apos;t simply be deleted. Merge it into the real clinic
                    below: everything moves across, and then you choose whether
                    to keep this copy (hidden) or delete it.
                  </div>
                ) : (
                  !preview.blocked && (
                    <p className="vcd-text">
                      Nothing else points at this clinic (no prices, saves or
                      notes), so it can be deleted. This can&apos;t be undone.
                    </p>
                  )
                )}
              </>
            )}

            {mode === "duplicates" && (
              <p className="vcd-text">
                A clinic with the same name or phone is already in Admin. Merge
                this pending entry into it (its prices move across, and you
                choose whether to keep or delete the entry), or create a new
                clinic anyway.
              </p>
            )}

            {showMerge && (
              <div className="vcd-field">
                <label className="vcd-label" htmlFor="vcd-search">
                  {mode === "duplicates" ? "Already in Admin" : "Merge into…"}
                </label>
                {suggestions.length > 0 && (
                  <ul className="vcd-options">{suggestions.map(option)}</ul>
                )}
                <input
                  id="vcd-search"
                  className="vcd-input"
                  placeholder="Search for the real clinic by name"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  disabled={busy}
                />
                {results.length > 0 && (
                  <ul className="vcd-options">{results.map(option)}</ul>
                )}

                {target && (
                  <>
                    {!mergePreview && !error && (
                      <p className="vcd-text vcd-muted">Checking…</p>
                    )}
                    {mergePreview?.blocked && (
                      <div className="vcd-notice">{mergePreview.blocked}</div>
                    )}
                    {mergePreview && !mergePreview.blocked && (
                      <p className="vcd-text">
                        Merge into <strong>{target.name}</strong>:{" "}
                        {mergeRefsText.length
                          ? `${mergeRefsText.join(", ")} will move across (where it already has a price for a service, its own price is kept).`
                          : "nothing to move."}{" "}
                        {target.name}&apos;s status doesn&apos;t change.
                      </p>
                    )}
                    {mergePreview && !mergePreview.blocked && (
                      <fieldset
                        className="vcd-field vcd-choice"
                        disabled={busy}
                      >
                        <legend className="vcd-label">
                          Then, what happens to this copy?
                        </legend>
                        <label
                          className={`vcd-radio-row${keepCopy === true ? " is-selected" : ""}`}
                        >
                          <input
                            type="radio"
                            name="vcd-keep"
                            checked={keepCopy === true}
                            onChange={() => {
                              setKeepCopy(true);
                              setArmed(null);
                            }}
                          />
                          Keep it, hidden (
                          {source.kind === "pending"
                            ? "marked rejected"
                            : "stays inactive"}
                          )
                        </label>
                        <label
                          className={`vcd-radio-row${keepCopy === false ? " is-selected" : ""}`}
                        >
                          <input
                            type="radio"
                            name="vcd-keep"
                            checked={keepCopy === false}
                            onChange={() => {
                              setKeepCopy(false);
                              setArmed(null);
                            }}
                          />
                          Delete it permanently
                        </label>
                      </fieldset>
                    )}
                  </>
                )}
              </div>
            )}

            {error && <div className="vcd-error">{error}</div>}
          </>
        )}

        <div className="vcd-final-row">
          {done ? (
            <button type="button" className="vcd-submit-btn" onClick={onClose}>
              Close
            </button>
          ) : (
            <>
              <button
                type="button"
                className="vcd-cancel-btn"
                onClick={onClose}
                disabled={busy}
              >
                Cancel
              </button>
              {mode === "duplicates" && onCreateAnyway && (
                <button
                  type="button"
                  className="vcd-cancel-btn"
                  onClick={onCreateAnyway}
                  disabled={busy}
                >
                  Create new clinic anyway
                </button>
              )}
              {canDelete && !target && (
                <button
                  type="button"
                  className="vcd-submit-btn"
                  onClick={doDelete}
                  disabled={busy}
                >
                  {busy
                    ? "Deleting…"
                    : armed === "delete"
                      ? "Yes, delete permanently"
                      : "Delete"}
                </button>
              )}
              {target && mergePreview && !mergePreview.blocked && (
                <button
                  type="button"
                  className="vcd-submit-btn"
                  onClick={doMerge}
                  disabled={busy || keepCopy === null}
                  title={
                    keepCopy === null
                      ? "Choose whether to keep or delete the copy first"
                      : undefined
                  }
                >
                  {busy
                    ? "Merging…"
                    : armed === "merge"
                      ? keepCopy
                        ? "Yes, merge and keep the copy"
                        : "Yes, merge and delete the copy"
                      : "Merge"}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      <style>{`
        /* Same look as ReportPriceModal and the site's other modals. */
        .vcd-overlay {
          position: fixed; inset: 0;
          background: rgb(var(--color-navy-dark-rgb) / 0.55);
          -webkit-backdrop-filter: blur(4px);
          backdrop-filter: blur(4px);
          display: flex; align-items: center; justify-content: center;
          padding: 16px; z-index: 9999;
        }
        .vcd-card {
          animation: vcd-scale-in 0.28s cubic-bezier(0.4, 0, 0.2, 1);
          position: relative;
          background: var(--color-white);
          border: 1.5px solid ${C.terracotta};
          border-radius: 16px;
          padding: 28px;
          box-shadow: 0 4px 20px rgb(var(--color-terracotta-rgb) / 0.08), 0 24px 60px rgb(var(--color-navy-dark-rgb) / 0.25);
          font-family: var(--font-urbanist, "Urbanist", sans-serif);
          max-width: 480px; width: 100%;
          max-height: 90vh; overflow-y: auto;
          box-sizing: border-box;
        }
        @keyframes vcd-scale-in {
          from { opacity: 0; transform: scale(0.96) translateY(6px); }
          to { opacity: 1; transform: scale(1) translateY(0); }
        }
        .vcd-close {
          position: absolute; top: 14px; right: 14px; width: 36px; height: 36px;
          border: none; background: transparent; color: ${C.muted}; cursor: pointer; border-radius: 8px;
          display: flex; align-items: center; justify-content: center;
          transition: background 0.15s, color 0.15s; z-index: 10;
        }
        @media (hover: hover) { .vcd-close:hover { background: ${C.cream}; color: ${C.navyDark}; } }
        .vcd-head { padding-bottom: 16px; border-bottom: 1px solid ${C.border}; margin-bottom: 20px; padding-right: 40px; }
        .vcd-head h3 { margin: 0; font-size: 22px; font-weight: 800; color: ${C.navyDark}; letter-spacing: -0.01em; }
        .vcd-subtitle { margin: 10px 0 0; display: flex; flex-direction: column; gap: 3px; }
        .vcd-line { font-size: 15px; font-weight: 500; color: ${C.slate}; line-height: 1.4; }
        .vcd-line-name { font-size: 16px; font-weight: 700; color: ${C.navyDark}; }
        .vcd-pill-row { display: flex; margin-top: 6px; }
        .vcd-text { margin: 0 0 14px; font-size: 15px; font-weight: 500; color: ${C.slate}; line-height: 1.6; }
        .vcd-text strong { color: ${C.navyDark}; }
        .vcd-muted { color: ${C.muted}; }
        .vcd-notice {
          margin: 0 0 14px; padding: 12px 14px; background: ${C.cream}; border-radius: 10px;
          font-size: 15px; font-weight: 500; color: ${C.navyDark}; line-height: 1.6;
        }
        .vcd-field { margin-bottom: 14px; }
        .vcd-label {
          display: block; font-size: 14px; font-weight: 700; color: ${C.muted};
          margin-bottom: 6px; text-transform: uppercase; letter-spacing: 0.1em; padding: 0;
        }
        .vcd-input {
          width: 100%; height: 46px; padding: 11px 14px;
          border: 1px solid var(--color-border-field); border-radius: 10px;
          font-size: 15px; font-weight: 500; background: var(--color-white); color: ${C.navyDark};
          outline: none; font-family: var(--font-urbanist, "Urbanist", sans-serif);
          box-sizing: border-box; transition: border-color 0.15s; -webkit-appearance: none; appearance: none;
          margin-bottom: 8px;
        }
        .vcd-input:focus { border-color: ${C.terracotta}; }
        .vcd-options { list-style: none; margin: 0 0 8px; padding: 0; display: flex; flex-direction: column; gap: 8px; }
        .vcd-option {
          width: 100%; text-align: left; display: flex; flex-direction: column; gap: 2px;
          padding: 12px 14px; border: 1.5px solid ${C.border}; border-radius: 10px;
          background: var(--color-white); cursor: pointer; font-family: inherit; color: ${C.navyDark};
          transition: background 0.15s, border-color 0.15s;
        }
        @media (hover: hover) { .vcd-option:hover:not(:disabled) { background: ${C.cream}; } }
        .vcd-option.is-selected { background: ${C.cream}; border-color: ${C.terracotta}; }
        .vcd-option-name { font-size: 15px; font-weight: 700; }
        .vcd-option-line { font-size: 14px; font-weight: 500; color: ${C.slate}; }
        .vcd-option-match { color: ${C.muted}; }
        .vcd-choice { border: none; padding: 0; margin: 0 0 14px; display: flex; flex-direction: column; gap: 8px; }
        .vcd-radio-row {
          display: flex; align-items: center; gap: 12px; font-size: 15px; color: ${C.navyDark};
          cursor: pointer; padding: 12px 14px; border: 1.5px solid ${C.border}; border-radius: 10px;
          font-weight: 500; transition: background 0.15s, border-color 0.15s;
        }
        @media (hover: hover) { .vcd-radio-row:hover { background: ${C.cream}; } }
        .vcd-radio-row.is-selected { background: ${C.cream}; border-color: ${C.terracotta}; }
        .vcd-radio-row input { margin: 0; accent-color: ${C.terracotta}; flex-shrink: 0; }
        .vcd-error {
          margin: 8px 0 14px; padding: 12px 14px; background: ${C.errorBg};
          border: 1px solid ${C.errorBorder}; border-radius: 10px; color: ${C.errorText};
          font-size: 14px; font-weight: 600;
        }
        .vcd-final-row { display: flex; gap: 10px; justify-content: flex-end; align-items: center; margin-top: 8px; flex-wrap: wrap; }
        .vcd-cancel-btn, .vcd-submit-btn {
          padding: 0 24px; height: 42px; border-radius: 12px; font-size: 15px; font-weight: 700; cursor: pointer;
          font-family: var(--font-urbanist, "Urbanist", sans-serif); line-height: 1;
          display: inline-flex; align-items: center; justify-content: center; white-space: nowrap;
        }
        .vcd-cancel-btn {
          background: var(--color-white); color: ${C.navyDark}; border: 2px solid ${C.border};
          transition: background 0.15s, color 0.15s, border-color 0.15s;
        }
        @media (hover: hover) {
          .vcd-cancel-btn:hover:not(:disabled) { background: ${C.navyDark}; color: var(--color-white); border-color: ${C.navyDark}; }
        }
        .vcd-submit-btn {
          background: ${C.terracotta600}; color: var(--color-white); border: 2px solid ${C.terracotta600};
          transition: background 0.2s, color 0.2s;
        }
        @media (hover: hover) {
          .vcd-submit-btn:hover:not(:disabled) { background: var(--color-white); color: ${C.terracotta700}; }
        }
        .vcd-submit-btn:disabled, .vcd-cancel-btn:disabled { opacity: 0.5; cursor: not-allowed; }
        /* Mobile: stack buttons full width, main action on top (same as the site's other modals). */
        @media (max-width: 600px) {
          .vcd-card { padding: 24px 20px; }
          .vcd-final-row { flex-direction: column-reverse; gap: 10px; align-items: stretch; }
          .vcd-cancel-btn, .vcd-submit-btn { width: 100%; white-space: normal; height: auto; min-height: 42px; padding: 10px 16px; }
        }
      `}</style>
    </div>,
    document.body,
  );
}
