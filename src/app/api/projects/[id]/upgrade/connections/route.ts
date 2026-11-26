// GET /api/projects/[id]/upgrade/connections
// Lists provider connections for the project. Never returns the
// encrypted credential blob — only the display metadata the UI needs
// to render the connect-screen state.

import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { verifyProjectOwnership } from "@/lib/project-guard"

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await verifyProjectOwnership(params)
  if (guard instanceof NextResponse) return guard
  const { project } = guard

  const conns = await db.providerConnection.findMany({
    where: { projectId: project.id },
    orderBy: { createdAt: "desc" },
    select: {
      id:             true,
      provider:       true,
      externalId:     true,
      displayName:    true,
      scopesGranted:  true,
      status:         true,
      lastScanAt:     true,
      createdAt:      true,
      disconnectedAt: true,
    },
  })
  return NextResponse.json(conns)
}
