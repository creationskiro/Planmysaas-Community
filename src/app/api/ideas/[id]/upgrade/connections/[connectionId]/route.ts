// DELETE /api/ideas/[id]/upgrade/connections/[connectionId]
// "Disconnect & purge" — overwrites credentialEnc with an empty blob
// and marks the row disconnected. Run rows + log entries are kept (the
// audit history is the user's right to inspect even after disconnect).
//
// Idea-scoped analogue of the project-side route at
// /api/projects/[id]/upgrade/connections/[connectionId].

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyIdeaAccessByKind } from "@/lib/idea-guard"
import { encryptJson } from "@/lib/upgrade-keystore/crypto"

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; connectionId: string }> },
) {
  const { id, connectionId } = await params

  const guard = await verifyIdeaAccessByKind(Promise.resolve({ id }), "upgrade")
  if (guard instanceof NextResponse) return guard
  const { idea } = guard

  const conn = await db.providerConnection.findFirst({
    where: { id: connectionId, ideaId: idea.id },
  })
  if (!conn) return NextResponse.json({ error: "Connection not found" }, { status: 404 })

  // Overwrite credentialEnc first — even if the subsequent status update
  // were somehow rolled back, the stored credential is already useless.
  await db.providerConnection.update({
    where: { id: connectionId },
    data: {
      status:         "disconnected",
      disconnectedAt: new Date(),
      credentialEnc:  encryptJson({ purged: true, at: new Date().toISOString() }),
    },
  })

  return NextResponse.json({ ok: true, purgedAt: new Date().toISOString() })
}
