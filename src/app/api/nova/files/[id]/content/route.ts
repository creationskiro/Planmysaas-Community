/**
 * GET /api/nova/files/[id]/content — serve an uploaded file, with a session.
 * ───────────────────────────────────────────────────────────────────────────
 * The R2 bucket is private. Objects used to be fetched straight from a public
 * URL, which meant an unguessable path was the only protection on a founder's
 * spec, competitor teardown or screenshot — and a path that leaks (pasted into
 * a ticket, caught in a referrer, forwarded in a chat) stays readable by
 * anyone, forever, with no session and no audit trail.
 *
 * Every read now goes through here: the caller must have a session, a verified
 * email and a claim on the workspace the file belongs to.
 *
 * 404 rather than 403 on a file the caller cannot see, so this endpoint cannot
 * be used to test whether a given id exists in somebody else's workspace.
 */

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getSessionPayload } from "@/lib/jwt"
import { storage } from "@/lib/storage"

export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  const payload = await getSessionPayload()
  if (!payload?.sub) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (payload.emailVerified === false) {
    return NextResponse.json({ error: "Email verification required" }, { status: 403 })
  }
  const userId = payload.sub
  const { id } = await ctx.params

  const file = await db.novaFile.findFirst({
    where: {
      id,
      deletedAt: null,
      expiresAt: { gt: new Date() },
      workspace: {
        deletedAt: null,
        OR: [{ ownerId: userId }, { members: { some: { userId } } }],
      },
    },
    select: { blobPath: true, filename: true, mimeType: true, sizeBytes: true },
  })
  if (!file) return NextResponse.json({ error: "File not found" }, { status: 404 })

  const obj = await storage.get(file.blobPath).catch(() => null)
  if (!obj) return NextResponse.json({ error: "File is no longer stored" }, { status: 404 })

  // ?download=1 forces a save dialog; otherwise images and PDFs render inline.
  const download = new URL(req.url).searchParams.get("download") === "1"
  // The filename is sanitised at upload, but it is still user input reaching a
  // header — quotes and newlines are stripped so it cannot break out of it.
  const safeName = file.filename.replace(/["\\\\\r\n]/g, "")

  return new NextResponse(new Uint8Array(obj.bytes), {
    status: 200,
    headers: {
      "Content-Type":        file.mimeType,
      "Content-Length":      String(obj.size),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeName}"`,
      // Private: this is one workspace's file behind one person's session, so
      // no shared cache may keep a copy.
      "Cache-Control":       "private, max-age=300, must-revalidate",
      "X-Content-Type-Options": "nosniff",
    },
  })
}
