"use client";

/* ════════════════════════════════════════════════════════════════════════
   InlineSubmitPriceForm — the community price-submission form.

   Extracted from ProfileMain / ProfileUsername, where it existed as two
   ~1,390-line copies that had silently drifted apart in four CSS rules.
   ProfileMain's version is canonical.

   Shared by:
     • app/profile/page.js            (ProfileMain)
     • app/profile/[username]/page.js (ProfileUsername)

   Props: { C, session, showToast, onClose }
     C         — brand token object (navyDark, cream, terracotta, …)
     session   — Supabase session; the submitter
     showToast — (msg, kind) => void
     onClose   — () => void
   ════════════════════════════════════════════════════════════════════════ */

import { useState, useEffect, useRef } from "react";
import {
  Check,
  Upload,
  X,
  Search,
  FileText,
  Loader2,
  AlertTriangle,
} from "lucide-react";
import { extractReceiptPrices } from "../lib/copilotApi";
import { supabase } from "../lib/supabase";
import AutoGrowTextarea from "./AutoGrowTextarea";
import { svgHex } from "../lib/tokens";
import { onActivate } from "../lib/a11y";

const SUBMIT_EMPTY_ENTRY = {
  service_name: "",
  service_other: "",
  price_type: "exact",
  price_low: "",
  price_high: "",
  species: "",
  species_other: "",
  includes_bloodwork: false,
  includes_xrays: false,
  includes_anesthesia: false,
  carecredit: "",
  accepting_new_patients: "",
  vaccines_included: "",
};

function isVaccinePackage(n) {
  return n && n.toLowerCase().includes("vaccine package");
}

export default function InlineSubmitPriceForm({
  C,
  session,
  showToast,
  onClose,
  onSubmitted, // fired once when a submission succeeds, so the host page can
  // collapse its own header/toggle and let the success card stand alone
  // When rendered on a vet's page the vet is already context: pass vetId +
  // vetName and the form locks to it, skipping the picker entirely. Every
  // downstream check (validation, vet_id, submit guard) reads `selectedVet`,
  // so seeding it here is all that's required.
  vetId,
  vetName,
}) {
  const vetLocked = !!vetId;
  const [vets, setVets] = useState([]);
  const [vetSearch, setVetSearch] = useState("");
  const [selectedVet, setSelectedVet] = useState(
    vetId ? { id: vetId, name: vetName } : null,
  );
  const [showDropdown, setShowDropdown] = useState(false);
  // New-vet path: when the user's vet isn't in the directory, they fill in
  // these fields and we create a pending_vets row for admin review.
  const [addingNewVet, setAddingNewVet] = useState(false);
  const [newVet, setNewVet] = useState({
    name: "",
    address: "",
    city: "",
    zip_code: "",
    phone: "",
  });

  const [entries, setEntries] = useState([{ ...SUBMIT_EMPTY_ENTRY }]);
  const [visitDate, setVisitDate] = useState("");
  const [submitterNote, setSubmitterNote] = useState("");
  const [submitFile, setSubmitFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [formStatus, setFormStatus] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");

  // ── Contribution mode: type prices in, or upload receipts for AI extraction.
  // Both paths end in the same editable `entries` rows and the same submit.
  const [mode] = useState("upload"); // receipts are required; there is no manual-only path // 'manual' | 'upload'
  const [receiptFiles, setReceiptFiles] = useState([]); // {id,file,status,result}
  const [extracting, setExtracting] = useState(false);
  const [extractionRan, setExtractionRan] = useState(false);
  const [extractNotices, setExtractNotices] = useState([]); // skipped/mismatch messages
  // The clinic a mismatched receipt actually came from — offered as a switch
  // when the form isn't tied to one vet. Only when every mismatch points at
  // the same clinic; two different ones is a batch to sort out, not a choice.
  const [detectedClinic, setDetectedClinic] = useState(null);
  const [switchingClinic, setSwitchingClinic] = useState(false);
  const receiptInputRef = useRef(null);

  const fileInputRef = useRef(null);
  const dropdownRef = useRef(null);

  useEffect(() => {
    if (!session) return;
    supabase
      .from("vets")
      .select("id, name, slug, city, state, address")
      .order("name")
      .range(0, 9999)
      .then(({ data }) => setVets(data || []));
  }, [session]);

  useEffect(() => {
    function handleClick(e) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const filteredVets =
    vetSearch.trim().length === 0
      ? []
      : (() => {
          const q = vetSearch.toLowerCase().trim();
          // Score each match so the most relevant surface in the top 8:
          //   3 = name starts with the query   (Montclair ← "mont" or "m")
          //   2 = a word in the name starts with the query
          //   1 = name contains the query anywhere
          //   0 = only city or address matches
          const scored = [];
          for (const v of vets) {
            const name = (v.name || "").toLowerCase();
            const city = (v.city || "").toLowerCase();
            const address = (v.address || "").toLowerCase();
            let score = -1;
            if (name.startsWith(q)) score = 3;
            else if (name.split(/\s+/).some((w) => w.startsWith(q))) score = 2;
            else if (name.includes(q)) score = 1;
            else if (city.includes(q) || address.includes(q)) score = 0;
            if (score >= 0) scored.push({ v, score });
          }
          scored.sort(
            (a, b) =>
              b.score - a.score ||
              (a.v.name || "").localeCompare(b.v.name || ""),
          );
          return scored.slice(0, 8).map((s) => s.v);
        })();

  // Soft duplicate guard: if the new-vet name closely resembles an existing
  // directory vet, surface it so the user can pick the real one instead of
  // creating a duplicate pending vet for the admin to clean up.
  const likelyDuplicate = (() => {
    if (!addingNewVet) return null;
    const n = newVet.name.trim().toLowerCase();
    if (n.length < 3) return null;
    return (
      vets.find((v) => {
        const vn = (v.name || "").toLowerCase();
        return vn === n || vn.includes(n) || n.includes(vn);
      }) || null
    );
  })();

  function pickVet(vet) {
    setSelectedVet(vet);
    setVetSearch(vet.name);
    setShowDropdown(false);
  }

  // Switch to the clinic the receipts actually came from, then read them
  // again. Nothing was uploaded — mismatched receipts never leave the browser —
  // so re-running costs only the extraction itself.
  function switchToDetectedClinic() {
    if (!detectedClinic) return;
    const want = detectedClinic.toLowerCase();
    const target =
      vets.find((v) => (v.name || "").toLowerCase() === want) ||
      vets.find((v) => (v.name || "").toLowerCase().includes(want));
    if (!target) {
      setFormStatus("error");
      setErrorMsg(
        `We couldn't find ${detectedClinic} in the directory. Search for it above, or add it as a new clinic.`,
      );
      return;
    }
    pickVet(target);
    setExtractNotices([]);
    setDetectedClinic(null);
    setExtractionRan(false);
    setReceiptFiles((prev) => prev.map((f) => ({ ...f, status: "pending" })));
    setSwitchingClinic(true);
  }

  // Re-read once the new clinic is actually in state. Calling runExtraction
  // straight after pickVet would use the previous vet, because state updates
  // don't apply until the next render.
  useEffect(() => {
    if (!switchingClinic || !selectedVet) return;
    setSwitchingClinic(false);
    runExtraction();
  }, [switchingClinic, selectedVet]);
  function clearVet() {
    setSelectedVet(null);
    setVetSearch("");
    setShowDropdown(false);
  }
  function updateEntry(idx, field, value) {
    setEntries((prev) =>
      prev.map((e, i) => (i === idx ? { ...e, [field]: value } : e)),
    );
  }
  function addEntry() {
    setEntries((prev) => {
      // Inherit the receipt from the last row. Manually added rows are
      // normally a line the reader missed on a receipt that's already here,
      // and every entry has to trace to one to be submitted.
      const lastWithReceipt = [...prev].reverse().find((e) => e._receiptFileId);
      return [
        ...prev,
        {
          ...SUBMIT_EMPTY_ENTRY,
          _receiptFileId: lastWithReceipt?._receiptFileId || null,
          _source: lastWithReceipt ? "receipt_manual_add" : undefined,
        },
      ];
    });
  }
  function removeEntry(idx) {
    setEntries((prev) => prev.filter((_, i) => i !== idx));
  }
  // At least one entry traceable to a receipt. Drives both the dropzone and
  // the entry fields: if a batch produced nothing usable — all too old, or all
  // from another clinic — the person needs the dropzone back, not a set of
  // fields they can't legitimately submit.
  const hasBackedEntries = entries.some((e) => e._receiptFileId);

  // Receipts that haven't been read yet. The read button used to reappear
  // after every run saying "Read 1 receipt", inviting you to re-read something
  // already done. Now it only shows when there's actually something new.
  // "queued" is what a newly added file gets; "pending" is what a reset sets.
  // Counting only "pending" meant a fresh upload looked already-read and the
  // button never appeared at all.
  const unreadReceipts = receiptFiles.filter(
    (f) => !f.status || f.status === "queued" || f.status === "pending",
  );

  function validateAndSetFile(file) {
    const ok = ["image/jpeg", "image/png", "application/pdf"].includes(
      file.type,
    );
    if (!ok) {
      alert("Please use JPG, PNG, or PDF.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      alert("File must be under 5MB.");
      return;
    }
    setSubmitFile(file);
  }

  // ── Receipt upload mode ─────────────────────────────────────────────────
  const MAX_RECEIPTS = 5;
  const ONE_YEAR_MS = 1000 * 60 * 60 * 24 * 365;

  function addReceipts(fileList) {
    setErrorMsg("");
    const incoming = Array.from(fileList);
    const room = MAX_RECEIPTS - receiptFiles.length;
    const accepted = [];
    let notice = null;
    for (const file of incoming) {
      if (accepted.length >= room) {
        notice = `You can upload up to ${MAX_RECEIPTS} at a time. Any extra can go in a second batch.`;
        break;
      }
      if (!["image/jpeg", "image/png", "application/pdf"].includes(file.type)) {
        notice = "Please upload JPG, PNG, or PDF files only.";
        continue;
      }
      if (file.size > 5 * 1024 * 1024) {
        notice = `${file.name} is larger than 5MB.`;
        continue;
      }
      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        status: "queued",
        result: null,
      });
    }
    if (accepted.length) setReceiptFiles((f) => [...f, ...accepted]);
    if (notice) setErrorMsg(notice);
  }

  function removeReceipt(id) {
    setReceiptFiles((f) => f.filter((x) => x.id !== id));
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = () => reject(new Error("Could not read file"));
      reader.readAsDataURL(file);
    });
  }

  // Read all receipts, then turn their line items into editable entry rows.
  async function runExtraction() {
    if (!selectedVet) {
      setErrorMsg("Please choose the vet first, so we can match the receipts.");
      return;
    }
    if (receiptFiles.length === 0) return;

    setExtracting(true);
    setErrorMsg("");
    const notices = [];
    const detectedClinics = new Set();
    const newEntries = [];
    let earliestDate = "";

    const toRead = receiptFiles.filter(
      (f) => !f.status || f.status === "queued" || f.status === "pending",
    );
    for (const item of toRead) {
      setReceiptFiles((prev) =>
        prev.map((x) =>
          x.id === item.id ? { ...x, status: "processing" } : x,
        ),
      );
      try {
        const base64 = await fileToBase64(item.file);
        const result = await extractReceiptPrices({
          documentBase64: base64,
          documentMediaType: item.file.type,
          expectedVet: { id: selectedVet.id, name: selectedVet.name },
        });

        let status = "done";
        if (result.error) {
          status = "failed";
          notices.push(`We couldn't read ${item.file.name}.`);
        } else if (result.rejected === "sensitive_data") {
          // Refused before upload. Nothing was stored, so re-uploading a
          // covered version is the whole fix.
          status = "sensitive";
          notices.push(
            result.sensitive_kind === "ssn"
              ? `${item.file.name} appears to show a Social Security Number, so we didn't accept it. Cover it and upload again — nothing was saved.`
              : `${item.file.name} appears to show a full card number, so we didn't accept it. Cover all but the last four digits and upload again — nothing was saved.`,
          );
        } else if (result.rejected === "too_old") {
          status = "too_old";
          notices.push(
            `${item.file.name} is more than a year old, so we've set it aside — we keep pricing current by only accepting receipts from the past 12 months.`,
          );
        } else if (result.clinic_match === "mismatch") {
          status = "mismatch";
          // When the vet isn't fixed by the page, a mismatch usually just means
          // the wrong clinic was picked. Remember the detected name so the
          // notice can offer to switch rather than refusing.
          if (!vetLocked && result.clinic_name) {
            detectedClinics.add(result.clinic_name);
          }
          notices.push(
            vetLocked
              ? `${item.file.name} looks like it's from ${result.clinic_name || "another clinic"}, not this one. Open that clinic's page and add it there, so the price lands on the right vet.`
              : `${item.file.name} looks like it's from ${result.clinic_name || "another clinic"}, not the clinic selected above.`,
          );
        } else if (!result.line_items || result.line_items.length === 0) {
          status = "empty";
          notices.push(`We couldn't find prices on ${item.file.name}.`);
        } else {
          // Success — map each line item into an editable entry row.
          if (result.visit_date && !earliestDate)
            earliestDate = result.visit_date;
          for (const li of result.line_items) {
            // A matched line selects that service in the dropdown. Everything
            // else — a real service we don't list, or a product — goes to
            // "Other" with the receipt's own wording typed in, so nothing is
            // lost and the person only has to correct what's actually wrong.
            // Previously every row arrived as raw receipt text, which the
            // dropdown couldn't match, so even recognised services looked
            // unrecognised.
            const matched = li.service_name || null;
            newEntries.push({
              ...SUBMIT_EMPTY_ENTRY,
              service_name: matched || "__other__",
              service_other: matched ? "" : li.raw_label,
              price_type: "exact",
              price_low: String(li.price),
              price_high: "",
              species: result.species || "",
              // carry extraction metadata so submit can tag these rows
              _source: "receipt_extraction",
              _service_id: li.service_id,
              _raw_label: li.raw_label,
              _classification: li.classification,
              _receiptFileId: item.id,
            });
          }
        }

        setReceiptFiles((prev) =>
          prev.map((x) => (x.id === item.id ? { ...x, status, result } : x)),
        );
      } catch (err) {
        setReceiptFiles((prev) =>
          prev.map((x) => (x.id === item.id ? { ...x, status: "failed" } : x)),
        );
        notices.push(`We couldn't read ${item.file.name}.`);
      }
    }

    // Populate the editable rows. Replace the empty starter row if it's untouched.
    if (newEntries.length > 0) {
      setEntries((prev) => {
        const hasRealRows = prev.some((e) => e.service_name || e.price_low);
        return hasRealRows ? [...prev, ...newEntries] : newEntries;
      });
      if (earliestDate && !visitDate) setVisitDate(earliestDate);
    }
    setExtractNotices(notices);
    setDetectedClinic(
      detectedClinics.size === 1 ? [...detectedClinics][0] : null,
    );
    setExtractionRan(true);
    setExtracting(false);
  }

  async function handleSubmit() {
    setErrorMsg("");
    if (!selectedVet && !addingNewVet) {
      setErrorMsg("Please pick a vet, or add a new one.");
      return;
    }
    if (!selectedVet && addingNewVet) {
      if (
        !newVet.name.trim() ||
        !newVet.city.trim() ||
        !newVet.zip_code.trim()
      ) {
        setFormStatus("error");
        setErrorMsg(
          "For a new vet, please include at least the name, city, and ZIP so we can verify it.",
        );
        return;
      }
    }
    // Every entry must trace back to a receipt. Without this, a row left over
    // after all the receipts were set aside — too old, or from another clinic —
    // could still be typed into and submitted, saving a price with no proof
    // behind it. That is the exact thing requiring receipts was meant to stop.
    const unbacked = entries.some((e) => !e._receiptFileId);
    if (unbacked) {
      setFormStatus("error");
      setErrorMsg(
        "Every price you submit needs a receipt behind it. Add a receipt from this clinic, dated within the past year.",
      );
      return;
    }
    const valid = entries.every(
      (e) =>
        (e.service_name === "__other__"
          ? e.service_other && e.service_other.trim()
          : e.service_name) && e.price_low,
    );
    if (!valid) {
      setFormStatus("error");
      setErrorMsg("Please select a service and enter a price for each entry.");
      return;
    }

    // Visit date is required and must be within the last 12 months. Older
    // prices no longer reflect current rates and would skew the range; an
    // undated price can't be age-checked or trusted. Applies to every path.
    if (!visitDate) {
      setFormStatus("error");
      setErrorMsg("Please add the visit date so we know the price is current.");
      return;
    }
    {
      const vd = new Date(visitDate);
      const now = new Date();
      const oneYearAgo = new Date();
      oneYearAgo.setFullYear(now.getFullYear() - 1);
      if (!isNaN(vd.getTime())) {
        if (vd > now) {
          setFormStatus("error");
          setErrorMsg("The visit date can't be in the future.");
          return;
        }
        if (vd < oneYearAgo) {
          setFormStatus("error");
          setErrorMsg(
            "We can only accept prices from the past 12 months, since older prices may no longer be accurate. Please check the visit date.",
          );
          return;
        }
      }
    }

    setFormStatus("submitting");

    // ── Upload receipt(s) to Supabase Storage ──
    // Filename pattern: {user_id}/{timestamp}_{sanitized_name}
    // The user_id folder prefix is required by RLS policy.
    let receiptUrl = null; // single-receipt (manual proof) path
    const receiptUrlByFileId = {}; // upload-mode: per-source-file urls

    if (mode === "upload") {
      // Upload each receipt that produced at least one entry.
      const usedFileIds = new Set(
        entries.map((e) => e._receiptFileId).filter(Boolean),
      );
      for (const rf of receiptFiles) {
        if (!usedFileIds.has(rf.id)) continue;
        const safeName = rf.file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const filePath = `${session.user.id}/${Date.now()}_${safeName}`;
        const { error: uploadError } = await supabase.storage
          .from("receipts")
          .upload(filePath, rf.file, { cacheControl: "3600", upsert: false });
        if (uploadError) {
          setErrorMsg(`Receipt upload failed: ${uploadError.message}`);
          setFormStatus("error");
          return;
        }
        receiptUrlByFileId[rf.id] = filePath;
      }
    } else if (submitFile) {
      const safeName = submitFile.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const filePath = `${session.user.id}/${Date.now()}_${safeName}`;
      const { error: uploadError } = await supabase.storage
        .from("receipts")
        .upload(filePath, submitFile, { cacheControl: "3600", upsert: false });
      if (uploadError) {
        setErrorMsg(`Receipt upload failed: ${uploadError.message}`);
        setFormStatus("error");
        return;
      }
      receiptUrl = filePath;
    }

    // If the user is submitting for a vet not in our directory, create a
    // pending_vets row first; the admin "Pending Vets" tab reviews it and,
    // on approval, promotes it to a real vet and migrates these prices.
    let pendingVetId = null;
    const resolvedVetName = selectedVet?.name || newVet.name.trim();
    if (!selectedVet && addingNewVet) {
      const { data: pv, error: pvError } = await supabase
        .from("pending_vets")
        .insert({
          name: newVet.name.trim(),
          address: newVet.address.trim() || null,
          city: newVet.city.trim() || null,
          zip_code: newVet.zip_code.trim() || null,
          phone: newVet.phone.trim() || null,
          status: "pending",
          source: "user_submission",
        })
        .select()
        .single();
      if (pvError || !pv) {
        setErrorMsg(pvError?.message || "Could not save the new vet.");
        setFormStatus("error");
        return;
      }
      pendingVetId = pv.id;
    }

    // One batch id groups all receipt-extracted rows from this submission so
    // admins review them together.
    const receiptBatchId = entries.some(
      (e) => e._source === "receipt_extraction",
    )
      ? crypto.randomUUID?.() ||
        `${Date.now()}-${Math.random().toString(36).slice(2)}`
      : null;

    const rows = entries.map((e) => {
      const isExtracted = e._source === "receipt_extraction";
      return {
        vet_id: selectedVet ? selectedVet.id : null,
        pending_vet_id: pendingVetId,
        vet_name: resolvedVetName,
        user_id: session.user.id,
        service_name:
          e.service_name === "__other__"
            ? e.service_other?.trim() || "Other"
            : e.service_name,
        price_type: e.price_type,
        price_low: parseFloat(e.price_low),
        price_high: e.price_high ? parseFloat(e.price_high) : null,
        species:
          e.species === "other"
            ? e.species_other || "other"
            : e.species || null,
        includes_bloodwork: e.includes_bloodwork,
        includes_xrays: e.includes_xrays,
        includes_anesthesia: e.includes_anesthesia,
        carecredit: e.carecredit || null,
        accepting_new_patients: e.accepting_new_patients || null,
        vaccines_included: e.vaccines_included || null,
        visit_date: visitDate || null,
        submitter_note: submitterNote || null,
        receipt_url: isExtracted
          ? receiptUrlByFileId[e._receiptFileId] || null
          : receiptUrl,
        // Phase D metadata — null/'manual' for typed rows
        source: isExtracted ? "receipt_extraction" : "manual",
        service_id: isExtracted ? (e._service_id ?? null) : null,
        raw_label: isExtracted ? e._raw_label || null : null,
        receipt_batch_id: isExtracted ? receiptBatchId : null,
        extraction_confidence: isExtracted
          ? e._classification === "mapped"
            ? "high"
            : e._classification === "product"
              ? "unmapped"
              : "medium"
          : null,
      };
    });
    const { error } = await supabase.from("price_submissions").insert(rows);
    if (error) {
      setErrorMsg(error.message || "Submission failed.");
      setFormStatus("error");
      return;
    }
    setFormStatus("success");
    showToast?.("Price submitted! Thank you for contributing.");
    onSubmitted?.();
  }

  function resetAndClose() {
    setEntries([{ ...SUBMIT_EMPTY_ENTRY }]);
    setVisitDate("");
    setSubmitterNote("");
    setSubmitFile(null);
    setReceiptFiles([]);
    setExtracting(false);
    setExtractionRan(false);
    setExtractNotices([]);
    setFormStatus(null);
    setErrorMsg("");
    setSelectedVet(null);
    setVetSearch("");
    onClose();
  }
  function submitAnother() {
    setEntries([{ ...SUBMIT_EMPTY_ENTRY }]);
    setVisitDate("");
    setSubmitterNote("");
    setSubmitFile(null);
    setReceiptFiles([]);
    setExtracting(false);
    setExtractionRan(false);
    setExtractNotices([]);
    setFormStatus(null);
    setErrorMsg("");
    // When the vet is locked (rendered on a vet's page), keep it selected —
    // there's no picker to re-choose it, and clearing it would leave the
    // submit button permanently disabled. Otherwise clear for a fresh pick.
    if (vetLocked) {
      setSelectedVet({ id: vetId, name: vetName });
    } else {
      setSelectedVet(null);
      setVetSearch("");
    }
  }

  return (
    <>
      <style>{`
        .isp-card {
          background: var(--color-white);
          border: 1.5px solid ${C.terracotta};
          border-radius: 16px;
          padding: 28px;
          box-shadow: 0 4px 20px rgb(var(--color-terracotta-rgb) / 0.08);
          margin-top: 20px;
          margin-bottom: 12px;
          font-family: var(--font-urbanist,'Urbanist',sans-serif);
          position: relative;
        }
        .isp-head {
          padding-bottom: 16px;
          border-bottom: 1px solid ${C.border};
          margin-bottom: 20px;
          /*padding-right: 48px; */
        }
        .isp-head-eyebrow {
          margin: 30px 0 12px;
          font-size: 11px;
          font-weight: 700;
          color: ${C.terracotta700};
          text-transform: uppercase; letter-spacing: 0.10em;
        }
        .isp-head h3 {
          margin: 0;
          font-size: 22px; font-weight: 800;
          color: ${C.navyDark};
          letter-spacing: -0.01em;
        }
        .isp-head-subtitle {
          margin: 10px 0 0;
          font-size: 16px; 
          font-weight: 500;
          color: ${C.slate};
          line-height: 1.6;
          /* text-wrap: balance; */
          max-width: 100%;
        }
        .isp-close {
          position: absolute;
          top: 14px;
          right: 14px;
          width: 36px; height: 36px;
          border: none; background: transparent;
          color: ${C.muted}; cursor: pointer;
          border-radius: 8px;
          display: flex; align-items: center; justify-content: center;
          transition: background 0.15s, color 0.15s;
          z-index: 10;
        }
        @media (hover: hover) { .isp-close:hover { background: ${C.cream}; color: ${C.navyDark}; } }

        .isp-section { margin-bottom: 20px; }
        .isp-section-num {
          font-size: 13px;
          font-weight: 800;
          color: ${C.muted};
          text-transform: uppercase; letter-spacing: 0.10em;
          margin: 0 0 10px;
        }

        /* Vet picker */
        .isp-vet-picker { position: relative; }
        .isp-vet-input-wrap { position: relative; display: flex; align-items: center; }
        .isp-vet-input {
          width: 100%;
          padding: 0 44px 0 14px;
          height: 44px;
          border: 1px solid var(--color-border-field);
          border-radius: 12px;
          font-size: 15px;
          font-weight: 500;
          color: ${C.navyDark};
          background: var(--color-white);
          font-family: var(--font-urbanist,'Urbanist',sans-serif);
          outline: none;
          box-sizing: border-box;
          transition: border-color 0.15s;
        }
        .isp-vet-input:focus { border-color: ${C.terracotta}; }
        .isp-vet-clear {
          position: absolute; right: 8px; top: 50%;
          transform: translateY(-50%);
          width: 28px; height: 28px;
          border-radius: 50%;
          background: ${C.cream};
          border: none;
          color: ${C.muted};
          display: flex; align-items: center; justify-content: center;
          cursor: pointer;
          transition: background 0.15s, color 0.15s;
        }
        @media (hover: hover) { .isp-vet-clear:hover { background: ${C.terracotta700}; color: var(--color-white); } }
        .isp-vet-dropdown {
          position: absolute;
          top: calc(100% + 6px);
          left: 0; right: 0;
          background: var(--color-white);
          border: 1px solid ${C.border};
          border-radius: 12px;
          box-shadow: 0 12px 32px rgb(var(--color-navy-dark-rgb) / 0.15);
          max-height: 280px;
          overflow-y: auto;
          z-index: 30;
        }
        .isp-vet-result {
          padding: 12px 16px;
          cursor: pointer;
          border-bottom: 1px solid ${C.border};
          transition: background 0.15s;
        }
        .isp-vet-result:last-child { border-bottom: none; }
        @media (hover: hover) { .isp-vet-result:hover { background: ${C.cream}; } }
        .isp-vet-result-name {
          margin: 0 0 2px;
          font-size: 15px; font-weight: 700;
          color: ${C.navyDark};
        }
        .isp-vet-result-meta {
          margin: 0;
          font-size: 14px; font-weight: 500;
          color: ${C.muted};
        }
        .isp-vet-no-results {
          padding: 16px; text-align: center;
          color: ${C.muted};
          font-size: 14px;
          font-style: italic;
        }
        .isp-selected-vet {
          background: ${C.successBg};
          border: 1.5px solid ${C.successText};
          border-radius: 12px;
          padding: 10px 14px;
          font-size: 15px; font-weight: 600;
          color: ${C.successText};
          display: flex; justify-content: space-between; align-items: center;
          margin-top: 10px;
          gap: 10px;
        }

        /* Entries — white card with subtle shadow for unified look */
        /* Locked vet pill — shown instead of the picker when the form is
           rendered on a vet's page (vetId/vetName supplied). */
        .isp-locked-vet {
          /* Fallbacks: not every caller's C token object defines successBg. */
          background: ${C.successBg || "var(--color-success-light)"};
          border: 2px solid ${C.successText || "var(--color-success-text)"};
          border-radius: 12px;
          padding: 10px 14px;
          font-size: 14px;
          font-weight: 600;
          color: ${C.successText || "var(--color-success-text)"};
          display: flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 6px;
        }
        .isp-entry {
          background: var(--color-white);
          border-radius: 12px;
          padding: 20px;
          border: 1px solid ${C.border};
          margin-bottom: 20px;
          box-shadow: 0 1px 3px rgb(var(--color-navy-dark-rgb) / 0.04);
        }
        .isp-entry-head {
          display: flex; 
          justify-content: space-between; 
          align-items: flex-start;
          margin-bottom: 14px;
        }
        .isp-entry-source {
          display: block;
          margin-top: 2px;
          font-size: 13px;
          font-weight: 500;
          letter-spacing: 0;
          text-transform: none;
          color: ${C.muted};
          overflow-wrap: anywhere;
        }
        .isp-entry-num {
          margin: 0;
          font-size: 11px;
          font-weight: 700;
          color: ${C.muted};
          text-transform: uppercase;
          letter-spacing: 0.10em;
        }
        .isp-entry-remove {
          background: none; border: none;
          font-size: 13px; font-weight: 700;
          color: ${C.error};
          cursor: pointer;
          padding: 0;
        }

        /* Field labels — ALL CAPS unified vocab */
        .isp-label {
          display: block;
          font-size: 14px;
          font-weight: 700;
          color: ${C.muted};
          margin-bottom: 6px;
          text-transform: uppercase;
          letter-spacing: 0.02em;
        }
        .isp-required { color: ${C.terracotta700}; }

        /* Inputs / selects — unified site-wide vocab */
        .isp-input, .isp-select {
          width: 100%;
          height: 44px;
          padding: 0 14px;
          border: 1px solid var(--color-border-field);
          border-radius: 12px;
          font-size: 15px;
          font-weight: 500;
          background: var(--color-white);
          color: ${C.navyDark};
          outline: none;
          font-family: var(--font-urbanist,'Urbanist',sans-serif);
          box-sizing: border-box;
          transition: border-color 0.15s;
          -webkit-appearance: none;
          appearance: none;
        }
        .isp-input:focus, .isp-select:focus { border-color: ${C.terracotta}; }
        textarea.isp-input { padding: 12px 14px; height: auto; min-height: 80px; resize: none; }
        .isp-select {
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='15' height='15' viewBox='0 0 24 24' fill='none' stroke='${svgHex("muted")}' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");
          background-repeat: no-repeat; background-position: right 12px center;
          padding-right: 38px;
          cursor: pointer;
        }
        .isp-field { margin-bottom: 14px; }
        .isp-field-hint {
          margin: 4px 0 0;
          font-size: 13px;
          color: ${C.muted};
        }
        .isp-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        .isp-grid-1 { display: grid; grid-template-columns: 1fr; gap: 12px; }

        /* Price type segmented control */
        .isp-seg-group { display: flex; gap: 8px; }
        @media (max-width: 640px) {
          .isp-seg-group { flex-direction: column; align-items: stretch; }
          .isp-seg-group .isp-seg-btn { width: 100%; }
        }
        .isp-seg-btn {
          flex: 1;
          padding: 10px 6px;
          border: 2px solid ${C.border};
          border-radius: 12px;
          background: var(--color-white);
          color: ${C.slate};
          font-weight: 700;
          font-size: 15px;
          cursor: pointer;
          transition: all 0.15s;
          text-align: center;
          font-family: var(--font-urbanist,'Urbanist',sans-serif);
        }
        .isp-seg-btn.active {
          background: ${C.terracotta600};
          color: var(--color-white);
          border-color: ${C.terracotta600};
        }

        /* Includes pill toggles */
        .isp-pill-row { display: flex; gap: 8px; flex-wrap: wrap; }
        .isp-pill {
          padding: 7px 14px;
          border-radius: 20px;
          font-size: 13px; 
          font-weight: 700;
          border: 2px solid ${C.border};
          background: var(--color-white);
          cursor: pointer;
          transition: all 0.15s;
          color: ${C.slate};
          font-family: var(--font-urbanist,'Urbanist',sans-serif);
        }
        .isp-pill.active {
          background: ${C.navyDark};
          color: var(--color-white);
          border-color: ${C.navyDark};
        }

        /* Add another service button */
        .isp-add-entry {
          width: 100%;
          padding: 13px;
          background: transparent;
          color: ${C.terracotta700};
          border: 1.5px dashed ${C.terracotta};
          border-radius: 12px;
          font-size: 14px; 
          font-weight: 800;
          cursor: pointer;
          margin-bottom: 20px;
          font-family: var(--font-urbanist,'Urbanist',sans-serif);
          transition: background 0.15s;
        }
        @media (hover: hover) { .isp-add-entry:hover { background: rgb(var(--color-terracotta-rgb) / 0.06); } }

        /* Mode toggle */
        .isp-mode-toggle {
          display: flex; gap: 8px; margin-bottom: 4px;
        }
        .isp-mode-btn {
          flex: 1; height: 48px; padding: 0 16px;
          background: var(--color-white); color: ${C.navyDark};
          border: 2px solid ${C.border}; border-radius: 12px;
          font-size: 15px; font-weight: 700; cursor: pointer;
          font-family: var(--font-urbanist,'Urbanist',sans-serif);
          transition: background 0.2s, color 0.2s, border-color 0.2s;
        }
        @media (hover: hover) { .isp-mode-btn:hover { border-color: ${C.terracotta}; } }
        .isp-mode-btn.is-active {
          background: ${C.terracotta600}; color: var(--color-white); border-color: ${C.terracotta600};
        }
        .isp-mode-hint {
          margin: 12px 0 0; 
          font-size: 15px; 
          font-weight: 500;
          color: ${C.slate}; 
          line-height: 1.6;
        }
        /* Receipt drop + list (upload mode) */
        .isp-receipt-drop {
          border: 2px dashed ${C.border}; border-radius: 16px;
          padding: 28px 24px; text-align: center; color: ${C.muted};
          cursor: pointer; transition: border-color 0.2s, background 0.2s, color 0.2s;
        }
        .isp-receipt-drop.drag { border-color: ${C.terracotta}; background: ${C.cream}; color: ${C.terracotta700}; }
        .isp-receipt-drop.full { opacity: 0.6; cursor: default; }
        .isp-receipt-drop-title { margin: 10px 0 4px; font-size: 15px; font-weight: 700; color: ${C.navyDark}; }
        .isp-receipt-drop-sub { margin: 0; font-size: 13px; font-weight: 500; color: ${C.muted}; }
        .isp-receipt-list { display: flex; flex-direction: column; gap: 8px; margin-top: 14px; }
        .isp-receipt-row {
          display: flex; align-items: center; gap: 10px;
          padding: 10px 12px; border: 1px solid ${C.border}; border-radius: 12px;
          background: var(--color-white); color: ${C.muted};
        }
        @media (max-width: 640px) {
          /* Stack on a phone. Inline, the filename was being cut to a few
             characters — useless for telling two receipts apart — while the
             status pill held its full width. The name gets the row; the
             status sits beneath it, indented past the icon. */
          .isp-receipt-row {
            display: grid;
            grid-template-columns: auto 1fr auto;
            grid-template-areas:
              "icon name remove"
              ".    state state";
            align-items: center;
            row-gap: 8px;
          }
          .isp-receipt-row .isp-receipt-ico { grid-area: icon; }
          .isp-receipt-name {
            grid-area: name;
            white-space: normal;
            overflow-wrap: anywhere;
          }
          .isp-receipt-remove { grid-area: remove; }
          .isp-receipt-row .isp-receipt-state,
          .isp-receipt-row .isp-receipt-status {
            grid-area: state;
            margin-left: 0;
            justify-self: start;
          }
        }
        /* Tinted tile, matching the admin's attention rows: a white card with
           the icon alone at the left, standing for the row beside it. Neutral
           because a file is neutral — the outcome is carried by the status
           pill, not by this.
           Fill only, no border. The admin's attention rows sit inside one card
           with dividers, so there the tile's outline is the only edge. A
           receipt row already has its own border, and a bordered tile inside
           it nests two outlines a few pixels apart — which also shrinks the
           fill and washes the colour out. */
        .isp-receipt-ico {
          width: 34px; height: 34px; border-radius: 9px;
          display: flex; align-items: center; justify-content: center;
          flex-shrink: 0; box-sizing: border-box;
          background: ${C.cream}; color: ${C.muted};
        }
        .isp-receipt-name {
          flex: 1; min-width: 0; font-size: 15px; font-weight: 600; color: ${C.navyDark};
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        /* Per-file outcome. Green for read, amber for anything that needs a
           second look — same status colours as the rest of the product. */
        .isp-receipt-state {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          margin-left: auto;
          padding: 3px 10px;
          border-radius: 999px;
          font-size: 13px;
          font-weight: 700;
          white-space: nowrap;
          border: var(--pill-border-w, 2px) solid transparent;
        }
        .isp-receipt-state--ok {
          color: var(--color-success-text);
          background: rgb(var(--color-success-text-rgb) / 0.1);
          border-color: rgb(var(--color-success-text-rgb) / 0.28);
        }
        .isp-receipt-state--warn {
          color: var(--color-caution-text);
          background: rgb(var(--color-caution-rgb) / 0.14);
          border-color: rgb(var(--color-caution-rgb) / 0.34);
        }
        .isp-receipt-status {
          display: inline-flex; align-items: center; gap: 5px;
          font-size: 12px; font-weight: 700; color: ${C.terracotta700}; white-space: nowrap;
        }
        .isp-receipt-remove {
          background: none; border: none; cursor: pointer; color: ${C.muted};
          padding: 2px; display: flex; transition: color 0.15s;
        }
        @media (hover: hover) { .isp-receipt-remove:hover { color: ${C.navyDark}; } }
        .isp-extract-btn {
          margin-top: 14px; width: 100%; height: 44px;
          background: ${C.terracotta600}; color: var(--color-white);
          border: 2px solid ${C.terracotta600}; border-radius: 12px;
          font-size: 15px; font-weight: 700; cursor: pointer;
          font-family: var(--font-urbanist,'Urbanist',sans-serif);
          transition: background 0.2s, color 0.2s;
        }
        @media (hover: hover) { .isp-extract-btn:hover:not(:disabled) { background: var(--color-white); color: ${C.terracotta700}; } }
        .isp-extract-btn:disabled { opacity: 0.6; cursor: not-allowed; }
        /* Switch-clinic offer. 42px terracotta button that inverts on hover,
           matching every other primary action on the site; stacks full width
           on phones. */
        .isp-switch-clinic {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
          margin-top: 12px;
        }
        .isp-switch-btn {
          height: 42px;
          padding: 0 18px;
          border-radius: 12px;
          border: 2px solid ${C.terracotta600};
          background: ${C.terracotta600};
          color: var(--color-white);
          font-family: inherit;
          font-size: 15px;
          font-weight: 700;
          cursor: pointer;
          transition: background 0.2s, color 0.2s;
          box-sizing: border-box;
        }
        @media (hover: hover) {
          .isp-switch-btn:hover:not(:disabled) {
            background: var(--color-white);
            color: ${C.terracotta700};
          }
        }
        .isp-switch-btn:disabled { opacity: 0.6; cursor: default; }
        .isp-switch-hint {
          font-size: 14px;
          font-weight: 500;
          color: ${C.muted};
        }
        @media (max-width: 640px) {
          .isp-switch-clinic { flex-direction: column; align-items: stretch; }
          .isp-switch-btn { width: 100%; }
        }
        .isp-extract-notice {
          display: flex; align-items: flex-start; gap: 8px; margin: 0 0 10px;
          padding: 12px 14px; background: var(--color-caution-light); border: 1px solid rgb(var(--color-caution-rgb) / 0.4);
          border-radius: 12px; font-size: 16px; font-weight: 500;
          color: ${C.navyDark}; line-height: 1.5;
        }
        .isp-extract-notice svg { color: var(--color-caution-text); flex-shrink: 0; margin-top: 2px; }
        :global(.isp-spin) { animation: isp-spin 1s linear infinite; }
        @keyframes isp-spin { to { transform: rotate(360deg); } }

        /* Upload zone */
        .isp-upload-zone {
          border: 2px dashed ${C.border};
          border-radius: 12px;
          padding: 28px 16px;
          text-align: center;
          cursor: pointer;
          transition: border-color 0.2s, background 0.2s;
          background: var(--color-white);
        }
        .isp-upload-zone.drag {
          border-color: ${C.terracotta};
          background: var(--color-white);
        }
        @media (hover: hover) {
          .isp-upload-zone:hover {
            border-color: ${C.terracotta};
            background: var(--color-white);
          }
        }
        .isp-upload-zone.has-file {
          border-color: ${C.successText};
          background: var(--color-success-light);
        }
        .isp-upload-icon { color: ${C.terracotta}; margin-bottom: 8px; }
        .isp-upload-name {
          margin: 0;
          font-size: 14px; font-weight: 700;
          color: ${C.navyDark};
          overflow-wrap: break-word;
          word-break: break-all;
        }
        .isp-upload-text {
          margin: 0 0 4px;
          font-size: 14px; font-weight: 600;
          color: ${C.slate};
        }
        .isp-upload-hint {
          margin: 0;
          font-size: 13px;
          font-weight: 500;
          color: ${C.muted};
        }
        .isp-before-upload {
          background: ${C.cream};
          border-radius: 8px;
          padding: 10px 14px;
          margin: 20px 0;
          border: 1px solid ${C.border};
        }
        .isp-before-upload p {
          margin: 0;
          font-size: 14px;
          font-weight: 500;
          color: ${C.navyDark};
          line-height: 1.6;
        }

        /* Submit button row */
        .isp-error-banner {
          background: var(--color-error-light);
          color: ${C.error};
          border-radius: 8px;
          padding: 10px 14px;
          font-size: 14px;
          margin-bottom: 16px;
          font-weight: 600;
        }
        .isp-submit-btn {
          padding: 0 24px;
          height: 42px;
          background: ${C.terracotta600};
          color: var(--color-white);
          border: 2px solid ${C.terracotta600};
          border-radius: 12px;
          font-size: 15px;
          font-weight: 700;
          cursor: pointer;
          transition: background 0.2s, color 0.2s;
          font-family: var(--font-urbanist,'Urbanist',sans-serif);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          line-height: 1;
          white-space: nowrap;
        }
        @media (hover: hover) { .isp-submit-btn:hover { background: var(--color-white); color: ${C.terracotta700}; } }
        .isp-submit-btn:disabled { opacity: 0.5; cursor: not-allowed; }
        .isp-final-row {
          display: flex;
          gap: 10px;
          justify-content: flex-end;
          align-items: center;
        }
        .isp-cancel-btn {
          padding: 0 24px;
          height: 42px;
          background: var(--color-white);
          color: ${C.navyDark};
          border: 2px solid ${C.border};
          border-radius: 12px;
          font-size: 15px;
          font-weight: 700;
          cursor: pointer;
          transition: background 0.15s, color 0.15s, border-color 0.15s;
          font-family: var(--font-urbanist,'Urbanist',sans-serif);
          line-height: 1;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          white-space: nowrap;
        }
        @media (hover: hover) {
          .isp-cancel-btn:hover {
            background: ${C.navyDark};
            color: var(--color-white);
            border-color: ${C.navyDark};
          }
        }
        .isp-reviewed-note {
          font-size: 14px;
          font-weight: 500;
          color: ${C.muted};
          text-align: center;
          margin-top: 12px;
          line-height: 1.6;
        }

        /* Success state */
        .isp-success {
          padding: 32px 0px;
          text-align: center;
        }
        .isp-success h4 {
          margin: 0 0 8px;
          font-size: 24px; 
          font-weight: 800;
          color: ${C.navyDark};
        }
        .isp-success p {
          margin: 0 0 20px;
          font-size: 16px; 
          font-weight: 500;
          color: ${C.slate};
          line-height: 1.6;
          max-width: 420px;
          margin-left: auto;
          margin-right: auto;
        }
        .isp-success-actions {
          display: flex; gap: 10px;
          justify-content: center;
          flex-wrap: wrap;
        }
        .isp-btn-primary-inline {
          padding: 0 24px; 
          height: 42px;
          background: ${C.terracotta600}; 
          color: var(--color-white);
          border: 2px solid ${C.terracotta600}; 
          border-radius: 12px;
          font-size: 15px; 
          font-weight: 700;
          cursor: pointer; 
          font-family: var(--font-urbanist,'Urbanist',sans-serif);
          display: inline-flex; align-items: center; justify-content: center;
          transition: background 0.15s, color 0.15s;
        }
        @media (hover: hover) { .isp-btn-primary-inline:hover { background: var(--color-white); color: ${C.terracotta700}; } }
        .isp-btn-secondary-inline {
          padding: 0 24px; 
          height: 42px;
          background: var(--color-white); 
          color: ${C.navyDark};
          border: 2px solid ${C.border}; 
          border-radius: 12px;
          font-size: 15px; 
          font-weight: 600;
          cursor: pointer; 
          font-family: var(--font-urbanist,'Urbanist',sans-serif);
          display: inline-flex; 
          align-items: center; 
          justify-content: center;
          transition: background 0.15s, color 0.15s, border-color 0.15s;
        }
        @media (hover: hover) {
          .isp-btn-secondary-inline:hover {
            background: ${C.navyDark}; color: var(--color-white); border-color: ${C.navyDark};
          }
        }

        @media (max-width: 768px) {
          .isp-card { padding: 20px; }
          .isp-grid-2 { grid-template-columns: 1fr; }
          .isp-entry { padding: 16px; }
          .isp-final-row { flex-direction: column-reverse; }
          .isp-final-row .isp-submit-btn,
          .isp-final-row .isp-cancel-btn { width: 100%; }
          /* Success confirmation buttons stack full-width to match the
             main form's action row. Uses column (not column-reverse) because
             the primary action already comes first in the DOM here. */
          .isp-success-actions { flex-direction: column; }
          .isp-success-actions .isp-btn-primary-inline,
          .isp-success-actions .isp-btn-secondary-inline { width: 100%; }
          .isp-pill {
            padding: 7px 11px;
            font-size: 13px;
          }
        }
      `}</style>

      <div className="isp-card">
        {formStatus === "success" ? (
          <div className="isp-success">
            <h4>Thanks for contributing!</h4>
            <p>
              Your submission is now pending review. Once our team verifies it,
              it'll appear on the vet's page and count toward your community
              contributions.
            </p>
            <div className="isp-success-actions">
              <button
                onClick={submitAnother}
                className="isp-btn-primary-inline"
              >
                Submit another
              </button>
              <button
                onClick={resetAndClose}
                className="isp-btn-secondary-inline"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Close button — absolute top-right of card */}
            <button
              className="isp-close"
              onClick={resetAndClose}
              aria-label="Close form"
              type="button"
            >
              <X size={22} strokeWidth={2.2} />
            </button>

            {/* Header */}
            <div className="isp-head">
              <p className="isp-head-eyebrow">Community contribution</p>
              <h3>Add your vet bill</h3>
              <p className="isp-head-subtitle">
                Upload a receipt from the past year and we&rsquo;ll read the
                prices for you. Check them, send them, and we review them
                before they go on the clinic&rsquo;s page.
              </p>
            </div>

            {/* Vet is context on a vet page: show it locked instead of the
                picker. Seeded into `selectedVet`, so validation + submit are
                unchanged. */}
            {vetLocked ? (
              <div className="isp-section">
                <div className="isp-locked-vet">
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "8px",
                    }}
                  >
                    <Check size={16} strokeWidth={2.6} />
                    <strong>{vetName}</strong>
                  </span>
                </div>
              </div>
            ) : (
              <>
                {/* Vet picker */}
                <div className="isp-section">
                  <p className="isp-section-num">1. Which vet?</p>
                  <div className="isp-vet-picker" ref={dropdownRef}>
                    <div className="isp-vet-input-wrap">
                      <input aria-label="Which vet?"
                        className="isp-vet-input"
                        type="text"
                        value={vetSearch}
                        onChange={(e) => {
                          setVetSearch(e.target.value);
                          setSelectedVet(null);
                          setShowDropdown(true);
                        }}
                        onFocus={() => setShowDropdown(true)}
                        placeholder="Search by vet name, city, or address..."
                      />
                      {vetSearch && (
                        <button
                          type="button"
                          onClick={clearVet}
                          className="isp-vet-clear"
                          aria-label="Clear vet"
                        >
                          <X size={14} strokeWidth={2.4} />
                        </button>
                      )}
                    </div>

                    {showDropdown && vetSearch.trim() && (
                      <div className="isp-vet-dropdown">
                        {filteredVets.length === 0 ? (
                          <div role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } }}
                            className="isp-vet-result"
                            onClick={() => {
                              setNewVet({
                                name: vetSearch.trim(),
                                address: "",
                                city: "",
                                zip_code: "",
                                phone: "",
                              });
                              setAddingNewVet(true);
                              setSelectedVet(null);
                              setShowDropdown(false);
                            }}
                            style={{ cursor: "pointer" }}
                          >
                            <p className="isp-vet-result-name">
                              + Add "{vetSearch.trim()}" as a new vet
                            </p>
                            <p className="isp-vet-result-meta">
                              Not in our directory yet — we'll review it
                            </p>
                          </div>
                        ) : (
                          filteredVets.map((vet) => (
                            <div role="button" tabIndex={0} onKeyDown={onActivate(() => pickVet(vet))}
                              key={vet.id}
                              className="isp-vet-result"
                              onClick={() => pickVet(vet)}
                            >
                              <p className="isp-vet-result-name">{vet.name}</p>
                              {(vet.city || vet.state) && (
                                <p className="isp-vet-result-meta">
                                  {[vet.city, vet.state]
                                    .filter(Boolean)
                                    .join(", ")}
                                </p>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>

                  {selectedVet && (
                    <div className="isp-selected-vet">
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                        }}
                      >
                        <Check size={14} strokeWidth={2.6} />
                        <strong>{selectedVet.name}</strong>
                      </span>
                    </div>
                  )}

                  {addingNewVet && (
                    <div
                      style={{
                        marginTop: "12px",
                        padding: "16px",
                        border: `1.5px solid ${C.border}`,
                        borderRadius: "12px",
                        background: C.cream,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          marginBottom: "12px",
                        }}
                      >
                        <strong style={{ color: C.navyDark, fontSize: "15px" }}>
                          New vet details
                        </strong>
                        <button
                          type="button"
                          data-close-newvet
                          onClick={() => {
                            setAddingNewVet(false);
                            setNewVet({
                              name: "",
                              address: "",
                              city: "",
                              zip_code: "",
                              phone: "",
                            });
                          }}
                          style={{
                            background: "none",
                            border: "none",
                            color: C.muted,
                            cursor: "pointer",
                            fontSize: "13px",
                            fontWeight: 600,
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                      {likelyDuplicate && (
                        <div
                          style={{
                            marginBottom: "12px",
                            padding: "10px 12px",
                            borderRadius: "10px",
                            background: "rgb(var(--color-terracotta-rgb) / 0.08)",
                            border: `1px solid rgb(var(--color-terracotta-rgb) / 0.35)`,
                            fontSize: "13px",
                            color: C.navyDark,
                          }}
                        >
                          <span style={{ fontWeight: 600 }}>
                            Did you mean {likelyDuplicate.name}?
                          </span>{" "}
                          It's already in our directory.{" "}
                          <button
                            type="button"
                            onClick={() => {
                              pickVet(likelyDuplicate);
                              setAddingNewVet(false);
                              setNewVet({
                                name: "",
                                address: "",
                                city: "",
                                zip_code: "",
                                phone: "",
                              });
                            }}
                            style={{
                              background: "none",
                              border: "none",
                              padding: 0,
                              color: C.terracotta700,
                              fontWeight: 700,
                              cursor: "pointer",
                              textDecoration: "underline",
                              fontSize: "13px",
                            }}
                          >
                            Use this vet instead
                          </button>
                        </div>
                      )}
                      <input aria-label="Vet name"
                        className="isp-vet-input"
                        value={newVet.name}
                        onChange={(e) =>
                          setNewVet({ ...newVet, name: e.target.value })
                        }
                        placeholder="Vet name *"
                        style={{ marginBottom: "8px" }}
                      />
                      <input aria-label="Address"
                        className="isp-vet-input"
                        value={newVet.address}
                        onChange={(e) =>
                          setNewVet({ ...newVet, address: e.target.value })
                        }
                        placeholder="Address"
                        style={{ marginBottom: "8px" }}
                      />
                      <div
                        style={{
                          display: "flex",
                          gap: "8px",
                          marginBottom: "8px",
                        }}
                      >
                        <input aria-label="City"
                          className="isp-vet-input"
                          value={newVet.city}
                          onChange={(e) =>
                            setNewVet({ ...newVet, city: e.target.value })
                          }
                          placeholder="City *"
                        />
                        <input aria-label="ZIP"
                          className="isp-vet-input"
                          value={newVet.zip_code}
                          onChange={(e) =>
                            setNewVet({
                              ...newVet,
                              zip_code: e.target.value
                                .replace(/\D/g, "")
                                .slice(0, 5),
                            })
                          }
                          placeholder="ZIP *"
                          style={{ maxWidth: "120px" }}
                        />
                      </div>
                      <input aria-label="Phone"
                        className="isp-vet-input"
                        value={newVet.phone}
                        onChange={(e) =>
                          setNewVet({ ...newVet, phone: e.target.value })
                        }
                        placeholder="Phone"
                      />
                    </div>
                  )}
                </div>

                {/* Service entries */}
              </>
            )}

            {/* No mode choice any more. A price without a receipt can't be
                verified, and a directory that publishes unverifiable prices
                isn't a source of truth. Upload first, then review and correct
                what we read — the receipt stays attached either way. */}
            <div className="isp-section">
              <p className="isp-section-num">
                {vetLocked ? "1" : "2"}. Add your receipt
              </p>
              <p className="isp-mode-hint">
                Drop up to 5 receipts from the past year and we'll read the
                prices for you. You can review and adjust everything before
                anything is submitted.
              </p>
            </div>
            {mode === "upload" && (
              <div className="isp-section">
                {/* Moved here from the old manual-only block. Every submission
                    comes through this dropzone now, so this is the one place
                    the guidance is guaranteed to be seen. */}
                <div className="isp-before-upload">
                  <p>
                    <strong>Privacy first:</strong> Remove or black out any
                    account numbers, card numbers, or billing details. We only
                    use the service name and price.
                  </p>
                </div>
                <div role="button" tabIndex={0} aria-label="Add receipt photos" onKeyDown={onActivate(() => { if (receiptFiles.length < MAX_RECEIPTS) receiptInputRef.current?.click(); })}
                  className={`isp-receipt-drop ${isDragging ? "drag" : ""} ${receiptFiles.length >= MAX_RECEIPTS ? "full" : ""}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (receiptFiles.length < MAX_RECEIPTS) setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    if (receiptFiles.length < MAX_RECEIPTS)
                      addReceipts(e.dataTransfer.files);
                  }}
                  onClick={() => {
                    if (receiptFiles.length < MAX_RECEIPTS)
                      receiptInputRef.current?.click();
                  }}
                >
                  <Upload
                    size={24}
                    strokeWidth={2}
                    className="isp-upload-icon"
                  />
                  <p className="isp-receipt-drop-title">
                    {receiptFiles.length >= MAX_RECEIPTS
                      ? "Maximum of 5 receipts reached"
                      : "Drop receipts here, or click to browse"}
                  </p>
                  <p className="isp-receipt-drop-sub">
                    Up to 5 · JPG, PNG, or PDF · Past 12 months
                  </p>
                  <input
                    ref={receiptInputRef}
                    type="file"
                    accept="image/jpeg,image/png,application/pdf"
                    multiple
                    style={{ display: "none" }}
                    onChange={(e) => {
                      addReceipts(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </div>

                {receiptFiles.length > 0 && (
                  <div className="isp-receipt-list">
                    {receiptFiles.map((rf) => (
                      <div key={rf.id} className="isp-receipt-row">
                        <span className="isp-receipt-ico">
                          <FileText size={24} strokeWidth={2} />
                        </span>
                        <span className="isp-receipt-name">{rf.file.name}</span>
                        {/* Every file says where it got to. Before this, only
                            "Reading…" ever showed, so a file that failed looked
                            identical to one that worked — and with prices from
                            an earlier receipt still on screen, a failure read
                            as a contradiction. */}
                        {rf.status === "processing" ? (
                          <span className="isp-receipt-status">
                            <Loader2
                              size={17}
                              strokeWidth={2.4}
                              className="isp-spin"
                            />
                            Reading…
                          </span>
                        ) : (
                          (() => {
                            const found = entries.filter(
                              (e) => e._receiptFileId === rf.id,
                            ).length;
                            const label = {
                              done: found
                                ? `${found} ${found === 1 ? "price" : "prices"} found`
                                : "Read",
                              failed: "Couldn't read this one",
                              empty: "No prices found",
                              too_old: "Older than a year",
                              mismatch: "Different clinic",
                              sensitive: "Not accepted",
                            }[rf.status];
                            const tone =
                              rf.status === "done"
                                ? "ok"
                                : rf.status
                                  ? "warn"
                                  : "idle";
                            return (
                              <>
                                {label && (
                                  <span
                                    className={`isp-receipt-state isp-receipt-state--${tone}`}
                                  >
                                    {rf.status === "done" ? (
                                      <Check size={17} strokeWidth={2.6} />
                                    ) : (
                                      <AlertTriangle
                                        size={17}
                                        strokeWidth={2.4}
                                      />
                                    )}
                                    {label}
                                  </span>
                                )}
                                {!extracting && (
                                  <button
                                    type="button"
                                    className="isp-receipt-remove"
                                    onClick={() => removeReceipt(rf.id)}
                                    aria-label="Remove"
                                  >
                                    <X size={15} strokeWidth={2.2} />
                                  </button>
                                )}
                              </>
                            );
                          })()
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Only when something is actually waiting to be read. */}
                {(unreadReceipts.length > 0 || extracting) && (
                  <button
                    type="button"
                    className="isp-extract-btn"
                    onClick={runExtraction}
                    disabled={extracting || !selectedVet}
                  >
                    {extracting
                      ? "Reading receipts…"
                      : !selectedVet
                        ? "Choose a vet first"
                        : `Read ${unreadReceipts.length} ${unreadReceipts.length === 1 ? "receipt" : "receipts"}`}
                  </button>
                )}
              </div>
            )}

            {/* ── Notices from extraction (skipped / mismatched / too old) ── */}
            {extractNotices.length > 0 && (
              <div className="isp-section">
                {/* No icon on these. The status pill on the file just above
                    already carries one for the same problem, and this panel is
                    amber with its own border — the colour says "warning"
                    without repeating the symbol a few pixels away. */}
                {extractNotices.map((n, i) => (
                  <p key={i} className="isp-extract-notice">
                    <span>{n}</span>
                  </p>
                ))}
                {/* Every mismatch pointed at the same clinic and the page isn't
                    tied to a vet — so this is almost certainly the wrong one
                    selected, not the wrong receipt. Offer the fix. */}
                {detectedClinic && !vetLocked && (
                  <div className="isp-switch-clinic">
                    <button
                      type="button"
                      className="isp-switch-btn"
                      onClick={switchToDetectedClinic}
                      disabled={extracting}
                    >
                      Use {detectedClinic} instead
                    </button>
                    <span className="isp-switch-hint">
                      We'll read your receipts again for that clinic.
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Entries — shown for manual mode always, and for upload mode
                once extraction has produced rows to review. */}
            {hasBackedEntries && (
              <div className="isp-section">
                <p className="isp-section-num">
                  {vetLocked ? "2" : "3"}.{" "}
                  {mode === "upload"
                    ? "Review what we found"
                    : "What did you pay?"}
                </p>
                {entries.map((entry, idx) => (
                  <div key={idx} className="isp-entry">
                    <div className="isp-entry-head">
                      <p className="isp-entry-num">
                        Service {idx + 1}
                        {/* Which receipt this row came from. Without it, a row
                            and a failed file on the same screen look related
                            when they aren't — especially when two receipts
                            hold the same visit. */}
                        {(() => {
                          const src = receiptFiles.find(
                            (f) => f.id === entry._receiptFileId,
                          );
                          return src ? (
                            <span className="isp-entry-source">
                              From: {src.file.name}
                            </span>
                          ) : null;
                        })()}
                      </p>
                      {entries.length > 1 && (
                        <button
                          type="button"
                          className="isp-entry-remove"
                          onClick={() => removeEntry(idx)}
                        >
                          Remove
                        </button>
                      )}
                    </div>

                    {/* Service dropdown — categorized via optgroup */}
                    <div className="isp-field">
                      <label className="isp-label">
                        Service <span className="isp-required">*</span>
                      </label>
                      <select aria-label="Service"
                        className="isp-select"
                        value={entry.service_name}
                        onChange={(e) =>
                          updateEntry(idx, "service_name", e.target.value)
                        }
                      >
                        <option value="">— Select —</option>
                        <optgroup label="Exam">
                          <option>Annual Wellness Exam</option>
                          <option>Doctor Exam</option>
                          <option>Vet Tech Exam</option>
                        </optgroup>
                        <optgroup label="Vaccine">
                          <option>Bordetella Vaccine</option>
                          <option>Canine Influenza Vaccine</option>
                          <option>DHPP Vaccine</option>
                          <option>FeLV Vaccine</option>
                          <option>FVRCP Vaccine</option>
                          <option>Leptospirosis Vaccine</option>
                          <option>Rabies Vaccine</option>
                          <option>Vaccine Package — Cat</option>
                          <option>Vaccine Package — Dog</option>
                        </optgroup>
                        <optgroup label="Dental">
                          <option>Dental Cleaning</option>
                          <option>Dental Cleaning (No Anesthesia)</option>
                        </optgroup>
                        <optgroup label="Surgery">
                          <option>Spay</option>
                          <option>Neuter</option>
                        </optgroup>
                        <optgroup label="Diagnostics">
                          <option>Bloodwork</option>
                          <option>X-Ray</option>
                          <option>Ultrasound</option>
                          <option>Urinalysis</option>
                          <option>Fecal Test</option>
                        </optgroup>
                        <optgroup label="Preventive">
                          <option>Flea & Tick Treatment</option>
                          <option>Heartworm Test</option>
                          <option>Heartworm Prevention</option>
                          <option>Microchipping</option>
                          <option>Nail Trim</option>
                        </optgroup>
                        <optgroup label="Visit">
                          <option>Emergency Visit</option>
                          <option>Urgent Care Visit</option>
                        </optgroup>
                        <optgroup label="Treatment">
                          <option>Ear Infection Treatment</option>
                          <option>Eye Treatment</option>
                          <option>Skin / Allergy Treatment</option>
                          <option>Wound Treatment</option>
                          <option>Dental Extraction</option>
                          <option>Acupuncture</option>
                          <option>Physical Rehabilitation</option>
                        </optgroup>
                        <optgroup label="Other">
                          <option value="__other__">Other (type it in)</option>
                        </optgroup>
                      </select>
                    </div>

                    {/* Free-text service name when "Other" is chosen */}
                    {entry.service_name === "__other__" && (
                      <div className="isp-field">
                        <label className="isp-label">
                          What service was it?
                        </label>
                        <input aria-label="What service was it?"
                          className="isp-input"
                          type="text"
                          value={entry.service_other || ""}
                          onChange={(e) =>
                            updateEntry(idx, "service_other", e.target.value)
                          }
                          placeholder="e.g. Allergy injection, senior blood panel…"
                        />
                      </div>
                    )}

                    {/* Vaccines included — only when service is a vaccine package */}
                    {isVaccinePackage(entry.service_name) && (
                      <div className="isp-field">
                        <label className="isp-label">Vaccines Included</label>
                        <input aria-label="Vaccines Included"
                          type="text"
                          className="isp-input"
                          value={entry.vaccines_included || ""}
                          onChange={(e) =>
                            updateEntry(
                              idx,
                              "vaccines_included",
                              e.target.value,
                            )
                          }
                          placeholder="e.g. Rabies, DHPP, Bordetella…"
                        />
                        <p className="isp-field-hint">
                          This will display publicly on the vet profile.
                        </p>
                      </div>
                    )}

                    {/* Price type segmented control */}
                    <div className="isp-field">
                      <label className="isp-label">
                        Price Type <span className="isp-required">*</span>
                      </label>
                      <div className="isp-seg-group">
                        {["exact", "range", "starting"].map((type) => (
                          <button
                            key={type}
                            type="button"
                            onClick={() => updateEntry(idx, "price_type", type)}
                            className={`isp-seg-btn${entry.price_type === type ? " active" : ""}`}
                          >
                            {type.charAt(0).toUpperCase() + type.slice(1)}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Price input(s) */}
                    <div
                      className={
                        entry.price_type === "range"
                          ? "isp-grid-2"
                          : "isp-grid-1"
                      }
                      style={{ marginBottom: "14px" }}
                    >
                      <div>
                        <label className="isp-label">
                          {entry.price_type === "range"
                            ? "Price Low ($)"
                            : "Price ($)"}{" "}
                          <span className="isp-required">*</span>
                        </label>
                        <input aria-label={entry.price_type === "range" ? "Price Low ($)" : "Price ($)"}
                          type="number"
                          className="isp-input"
                          placeholder="e.g. 85"
                          value={entry.price_low}
                          onChange={(e) =>
                            updateEntry(idx, "price_low", e.target.value)
                          }
                        />
                      </div>
                      {entry.price_type === "range" && (
                        <div>
                          <label className="isp-label">
                            Price High ($){" "}
                            <span className="isp-required">*</span>
                          </label>
                          <input aria-label="Price High ($)"
                            type="number"
                            className="isp-input"
                            placeholder="e.g. 200"
                            value={entry.price_high}
                            onChange={(e) =>
                              updateEntry(idx, "price_high", e.target.value)
                            }
                          />
                        </div>
                      )}
                    </div>

                    {/* Species dropdown */}
                    <div className="isp-field">
                      <label className="isp-label">Species</label>
                      <select aria-label="Species"
                        className="isp-select"
                        value={entry.species}
                        onChange={(e) =>
                          updateEntry(idx, "species", e.target.value)
                        }
                      >
                        <option value="">— Select —</option>
                        <option value="dog">Dog</option>
                        <option value="cat">Cat</option>
                        <option value="rabbit">Rabbit</option>
                        <option value="bird">Bird</option>
                        <option value="other">Other</option>
                      </select>
                    </div>
                    {entry.species === "other" && (
                      <div className="isp-field">
                        <input aria-label="Specify species"
                          type="text"
                          className="isp-input"
                          value={entry.species_other || ""}
                          onChange={(e) =>
                            updateEntry(idx, "species_other", e.target.value)
                          }
                          placeholder="e.g. Guinea pig, hedgehog…"
                        />
                      </div>
                    )}

                    {/* Includes pill toggles */}
                    <div className="isp-field">
                      <label className="isp-label">Includes</label>
                      <div className="isp-pill-row">
                        {[
                          { key: "includes_bloodwork", label: "Bloodwork" },
                          { key: "includes_xrays", label: "X-Rays" },
                          { key: "includes_anesthesia", label: "Anesthesia" },
                        ].map(({ key, label }) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => updateEntry(idx, key, !entry[key])}
                            className={`isp-pill${entry[key] ? " active" : ""}`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* CareCredit + Accepting new patients side-by-side */}
                    <div className="isp-grid-2">
                      <div>
                        <label className="isp-label">CareCredit</label>
                        <select aria-label="CareCredit"
                          className="isp-select"
                          value={entry.carecredit}
                          onChange={(e) =>
                            updateEntry(idx, "carecredit", e.target.value)
                          }
                        >
                          <option value="">— Select —</option>
                          <option value="yes">Yes</option>
                          <option value="no">No</option>
                        </select>
                      </div>
                      <div>
                        <label className="isp-label">
                          Accepting New Patients
                        </label>
                        <select aria-label="Accepting New Patients"
                          className="isp-select"
                          value={entry.accepting_new_patients}
                          onChange={(e) =>
                            updateEntry(
                              idx,
                              "accepting_new_patients",
                              e.target.value,
                            )
                          }
                        >
                          <option value="">— Select —</option>
                          <option value="yes">Yes</option>
                          <option value="no">No</option>
                        </select>
                      </div>
                    </div>
                  </div>
                ))}

                {/* For a line on the receipt the reader missed. The row
                    inherits that receipt, so it still has proof behind it. */}
                <button
                  type="button"
                  className="isp-add-entry"
                  onClick={addEntry}
                >
                  + Add a service we missed
                </button>
              </div>
            )}

            {/* Section 3: Visit details */}
            <div className="isp-section">
              <p className="isp-section-num">
                {vetLocked ? "2" : "3"}. Visit details
              </p>

              <div className="isp-field">
                <label className="isp-label">
                  Date of Visit <span style={{ color: C.terracotta700 }}>*</span>
                </label>
                <input aria-label="Date of Visit"
                  type="date"
                  className="isp-input"
                  value={visitDate}
                  onChange={(e) => setVisitDate(e.target.value)}
                  max={new Date().toISOString().split("T")[0]}
                  min={
                    new Date(
                      new Date().setFullYear(new Date().getFullYear() - 1),
                    )
                      .toISOString()
                      .split("T")[0]
                  }
                  style={{ textAlign: "left" }}
                />
              </div>

              <div className="isp-field">
                <label className="isp-label">Notes</label>
                <AutoGrowTextarea aria-label="Notes"
                  className="isp-input"
                  value={submitterNote}
                  onChange={(e) => setSubmitterNote(e.target.value)}
                  placeholder="Anything else that would help others?"
                  rows={3}
                  minHeight="80px"
                />
              </div>
            </div>

            {formStatus === "error" && errorMsg && (
              <div className="isp-error-banner">{errorMsg}</div>
            )}

            <div className="isp-final-row">
              <button
                type="button"
                className="isp-cancel-btn"
                onClick={resetAndClose}
              >
                Cancel
              </button>
              <button
                type="button"
                className="isp-submit-btn"
                onClick={handleSubmit}
                disabled={
                  formStatus === "submitting" ||
                  (!selectedVet &&
                    !(
                      addingNewVet &&
                      newVet.name.trim() &&
                      newVet.city.trim() &&
                      newVet.zip_code.trim()
                    ))
                }
              >
                {formStatus === "submitting"
                  ? "Submitting..."
                  : `Submit ${entries.length > 1 ? `${entries.length} Prices` : "Price"}`}
              </button>
            </div>

            <p className="isp-reviewed-note">
              All submissions are reviewed before going live.
            </p>
          </>
        )}
      </div>
    </>
  );
}
