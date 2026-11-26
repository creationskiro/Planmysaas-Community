import { NextResponse } from "next/server"
import { getActiveWorkspaceId } from "@/lib/actions/workspace"

// GET /api/workspaces/active — returns the current user's active workspace id,
// resolved + access-checked server-side. Replaces the sidebar's old
// `document.cookie` read, which was possible only because the cookie was
// non-HttpOnly (fixed alongside this route — see userflow audit P0-2).
export async function GET() {
  const id = await getActiveWorkspaceId()
  return NextResponse.json({ id })
}
