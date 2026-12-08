// app/api/admin/vet-cleanup/route.js
//
// Delete / merge clinics, and find duplicates before approving a pending one.
// All the real work happens in Postgres functions (see
// supabase/sql/2026-12-07-vet-cleanup.sql) so each delete or merge is a single
// transaction: if any step fails, nothing changes.
//
// POST body (JSON):
//   { action: "find_duplicates", name, phone, excludeKind?, excludeId? }
//       -> { matches: [{ kind, id, name, phone, status, city, match }] }
//   { action: "preview", kind, id, targetKind?, targetId? }
//       -> what a delete (no target) or merge (with target) would do; changes nothing
//   { action: "delete",  kind, id }
//   { action: "merge",   kind, id, targetKind, targetId, keepSource }
//       keepSource true  = keep the copy, hidden (clinic -> inactive, pending -> rejected)
//       keepSource false = delete the copy after moving everything
//       (required: the admin chooses every time; nothing is deleted by default)
//
//   kind / targetKind: "vet" (vets table) or "pending" (pending_vets table)
//
// Rules enforced in the database:
//   • An active clinic can't be deleted or merged away (deactivate it first).
//   • Delete only works when nothing points at the clinic; otherwise use merge.
//   • Merge moves prices, saves, notes, reports... to the target, keeps the
//     target's own price where it already has one for that service, then keeps
//     (hidden) or deletes the source, as the admin chose. Every delete/merge is written to admin_vet_cleanup_log.

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";

const KINDS = new Set(["vet", "pending"]);

function bad(message, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request) {
  const auth = await requireAdmin(request, "approve_vets");
  if (!auth.ok) return auth.response;
  const { user, supabaseAdmin } = auth;

  let body;
  try {
    body = await request.json();
  } catch {
    return bad("Invalid JSON");
  }
  const { action } = body || {};

  if (action === "find_duplicates") {
    const { name = "", phone = "", excludeKind = null, excludeId = null } = body;
    const { data, error } = await supabaseAdmin.rpc("admin_find_vet_duplicates", {
      p_name: String(name),
      p_phone: String(phone || ""),
      p_exclude_kind: excludeKind,
      p_exclude_id: excludeId != null ? String(excludeId) : null,
    });
    if (error) return bad(error.message, 500);
    return NextResponse.json({ matches: data || [] });
  }

  if (!["preview", "delete", "merge"].includes(action)) {
    return bad("Unknown action");
  }

  const { kind, id, targetKind = null, targetId = null } = body;
  if (!KINDS.has(kind) || id == null || id === "") return bad("kind and id are required");
  if (action === "merge" && (!KINDS.has(targetKind) || targetId == null || targetId === "")) {
    return bad("targetKind and targetId are required to merge");
  }
  if (action === "delete" && targetId != null) return bad("delete does not take a target");
  if (action === "merge" && typeof body.keepSource !== "boolean") {
    return bad("Choose whether to keep or delete the copy after merging");
  }

  const withTarget = action === "merge" || (action === "preview" && targetId != null);

  const { data, error } = await supabaseAdmin.rpc("admin_vet_cleanup", {
    p_kind: kind,
    p_id: String(id),
    p_target_kind: withTarget ? targetKind : null,
    p_target_id: withTarget ? String(targetId) : null,
    p_dry_run: action === "preview",
    p_actor: user?.email || null,
    p_keep_source: action === "merge" ? body.keepSource : false,
  });

  // Database "raise exception" messages are written for people, so pass them on.
  if (error) return bad(error.message, 409);
  return NextResponse.json(data);
}
