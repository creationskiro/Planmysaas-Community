/**
 * POST /api/nova/files       — upload a file for Nova chat (multipart form)
 * GET  /api/nova/files        — list files in user's workspace
 *
 * SECURITY GATES (per-request):
 *   1. Cookie-session auth — getSessionPayload(); 401 if absent.
 *   2. Email verified — 403 if not (consistent with rest of app).
 *   3. Workspace access — request workspaceId is verified via OR(ownerId,
 *      members) before any blob is written. NEVER trust the client's
 *      workspaceId without re-checking.
 *   4. Optional projectId — if provided, verified via the same workspace
 *      access check + project must be in that workspace.
 *   5. validateUpload() (src/lib/nova/upload-policy.ts) — MIME allowlist,
 *      extension blocklist, size cap, magic-byte sniff.
 *   6. Workspace quota — sum of non-deleted, non-expired files; new file
 *      can't push it past MAX_WORKSPACE_BYTES.
 *   7. Storage path = UUID-based. Client-supplied filename NEVER reaches
 *      the blob key (path traversal hardening).
 *
 * On success: writes NovaFile row + uploads via the storage abstraction
 * (R2 in production); returns the row id + a public-readable URL the
 * chat backend can pipe to Anthropic. URL is public-by-path — anyone
 * with the URL can read the contents until expiresAt + cron purge. We
 * accept this trade-off because:
 *   - Path includes a UUID that's never exposed except in the user's
 *     own chat session
 *   - 30-day TTL means the row + storage object get purged
 *   - Soft-delete on user request immediately revokes via DB (chat
 *     backend re-checks deletedAt before sending to Anthropic)
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import {
  validateUpload,
  MAX_FILES_PER_TURN,
  MAX_WORKSPACE_BYTES,
  FILE_TTL_DAYS,
} from "@/lib/nova/upload-policy"
import { storage } from "@/lib/storage"

// Body is multipart so we don't pass through edge / streaming runtime —
// keep on Node so we can use Buffer-based uploads.
export const runtime = "nodejs"
// Larger maxDuration for the rare 5MB upload over slow links.
export const maxDuration = 30

// ─── Helpers ──────────────────────────────────────────────────────────

async function verifyUploadAuth(workspaceId: string): Promise<
  | { ok: true; userId: string }
  | { ok: false; status: number; error: string }
> {
  const payload = await getSessionPayload()
  if (!payload?.sub) return { ok: false, status: 401, error: "Unauthorized" }
  if (payload.emailVerified === false) {
    return { ok: false, status: 403, error: "Email verification required" }
  }
  const userId = payload.sub

  // Workspace access — same OR(ownerId, members) predicate the team route
  // uses. Reject quietly with 403 if the user has no claim.
  const ws = await db.workspace.findFirst({
    where: {
      id:        workspaceId,
      deletedAt: null,
      OR: [
        { ownerId: userId },
        { members: { some: { userId } } },
      ],
    },
    select: { id: true },
  })
  if (!ws) return { ok: false, status: 403, error: "No access to this workspace" }
  return { ok: true, userId }
}

async function verifyProjectInWorkspace(
  projectId: string,
  workspaceId: string,
): Promise<boolean> {
  const p = await db.project.findFirst({
    where: { id: projectId, workspaceId },
    select: { id: true },
  }).catch(() => null)
  return !!p
}

// ─── POST — upload ────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  let form: FormData
  try {
    form = await req.formData()
  } catch {
    return NextResponse.json({ error: "Invalid multipart body" }, { status: 400 })
  }

  const workspaceId = String(form.get("workspaceId") || "").trim()
  const projectId   = String(form.get("projectId")   || "").trim() || null
  const file        = form.get("file") as unknown as File | null
  if (!workspaceId) return NextResponse.json({ error: "workspaceId required" }, { status: 400 })
  if (!file || typeof file !== "object" || !("arrayBuffer" in file)) {
    return NextResponse.json({ error: "file required (multipart)" }, { status: 400 })
  }

  const auth = await verifyUploadAuth(workspaceId)
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const { userId } = auth

  if (projectId) {
    const inWs = await verifyProjectInWorkspace(projectId, workspaceId)
    if (!inWs) return NextResponse.json({ error: "Project not found in this workspace" }, { status: 403 })
  }

  // Read bytes once — used for size check + magic-byte sniff + upload body.
  const buf = new Uint8Array(await (file as File).arrayBuffer())

  const v = validateUpload({
    filename:    (file as File).name,
    claimedMime: (file as File).type,
    bytes:       buf,
  })
  if (!v.ok) {
    // Use 413 for size, 415 for unsupported type, 400 for everything else.
    const status = v.code === "TOO_LARGE" ? 413
                 : v.code === "BAD_MIME" || v.code === "BLOCKED_EXT" || v.code === "MIME_MISMATCH" ? 415
                 : 400
    return NextResponse.json({ error: v.message, code: v.code }, { status })
  }

  // Already have this exact file? Hand back the row we have instead of storing
  // a second copy.
  //
  // One founder ended up with four copies of the same 287 KB PDF, because the
  // attachment control never showed what was already attached and re-uploading
  // looked like the only way to be sure. Every copy is then read, and paid
  // for, on every generation — four times the bill for one document. Matching
  // on workspace, name and exact byte length is enough: a different file with
  // the same name is a different length in practice, and being wrong here
  // costs a re-upload rather than a wrong answer.
  const already = await db.novaFile.findFirst({
    where: {
      workspaceId,
      filename:  v.filename,   // the sanitised name validateUpload produced

      sizeBytes: buf.length,
      deletedAt: null,
      expiresAt: { gt: new Date() },
      ...(projectId ? { projectId } : {}),
    },
    select: {
      id: true, filename: true, mimeType: true, sizeBytes: true,
      projectId: true, expiresAt: true, createdAt: true,
    },
  }).catch(() => null)

  if (already) {
    console.log(`[nova.files] ${already.filename} already in this workspace — returning the existing row instead of a copy.`)
    return NextResponse.json({
      ok:         true,
      deduped:    true,
      file:       { ...already, url: `/api/nova/files/${already.id}/content` },
      perTurnCap: MAX_FILES_PER_TURN,
    }, { status: 200 })
  }

  // Workspace quota check — sum of NON-deleted, NON-expired bytes already
  // stored. Reject if this upload would breach the cap.
  const now = new Date()
  const used = await db.novaFile.aggregate({
    where: {
      workspaceId,
      deletedAt: null,
      expiresAt: { gt: now },
    },
    _sum: { sizeBytes: true },
  }).catch(() => ({ _sum: { sizeBytes: 0 } }))

  const usedBytes = used._sum.sizeBytes ?? 0
  if (usedBytes + buf.length > MAX_WORKSPACE_BYTES) {
    return NextResponse.json({
      error: `Workspace storage quota would be exceeded (${(usedBytes / 1024 / 1024).toFixed(1)} MB of ${MAX_WORKSPACE_BYTES / 1024 / 1024} MB used). Delete old files or upgrade plan.`,
      code:  "QUOTA_EXCEEDED",
      usedBytes,
      maxBytes: MAX_WORKSPACE_BYTES,
    }, { status: 413 })
  }

  // Generate a UUID-based blob path. The user-controllable filename is
  // ONLY used for the display name + the blob "addRandomSuffix"-derived
  // slug — never reaches the path verbatim.
  const blobPath = `nova/${workspaceId}/${crypto.randomUUID()}/${v.filename}`

  const result = await storage.put({
    path:        blobPath,
    data:        Buffer.from(buf),
    contentType: v.mimeType,
  })
  if (!result) {
    return NextResponse.json({ error: "Storage error: upload failed" }, { status: 502 })
  }

  const expiresAt = new Date(now.getTime() + FILE_TTL_DAYS * 86400_000)
  const row = await db.novaFile.create({
    data: {
      workspaceId,
      projectId,
      userId,
      filename:  v.filename,
      mimeType:  v.mimeType,
      sizeBytes: buf.length,
      blobUrl:   result.url,
      blobPath:  result.path,
      expiresAt,
    },
    select: {
      id: true, filename: true, mimeType: true, sizeBytes: true,
      projectId: true, expiresAt: true, createdAt: true,
    },
  })

  return NextResponse.json({
    ok:        true,
    // `blobUrl` is deliberately not returned. The bucket is private, so that
    // URL no longer resolves for anyone, and handing out the object path would
    // be publishing the one thing that used to protect the file. Clients read
    // it back through the session-checked route below.
    file:      { ...row, url: `/api/nova/files/${row.id}/content` },
    quotaUsed: usedBytes + buf.length,
    quotaMax:  MAX_WORKSPACE_BYTES,
    perTurnCap: MAX_FILES_PER_TURN,
  }, { status: 201 })
}

// ─── GET — list files ─────────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const url = new URL(req.url)
  const workspaceId = url.searchParams.get("workspaceId")?.trim()
  const projectId   = url.searchParams.get("projectId")?.trim() || null
  if (!workspaceId) return NextResponse.json({ error: "workspaceId required" }, { status: 400 })

  const auth = await verifyUploadAuth(workspaceId)
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })

  const now = new Date()
  const files = await db.novaFile.findMany({
    where: {
      workspaceId,
      ...(projectId ? { projectId } : {}),
      deletedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: "desc" },
    take:    50,
    select: {
      id: true, filename: true, mimeType: true, sizeBytes: true,
      projectId: true, userId: true,
      expiresAt: true, createdAt: true,
    },
  }).catch(() => [])

  const used = files.reduce((s, f) => s + f.sizeBytes, 0)
  return NextResponse.json({
    // Same reasoning as the upload response: the bucket is private, so the
    // object URL resolves for nobody and publishing the path would hand out
    // the only thing that used to stand in for access control.
    files: files.map(f => ({ ...f, url: `/api/nova/files/${f.id}/content` })),
    quotaUsed: used,
    quotaMax:  MAX_WORKSPACE_BYTES,
  })
}
