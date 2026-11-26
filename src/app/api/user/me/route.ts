import { NextResponse } from "next/server"
import { getSessionPayload } from "@/lib/jwt"
import { db } from "@/lib/db"

// GET /api/user/me — returns the current user's basic info for the sidebar
export async function GET() {
  const payload = await getSessionPayload()
  if (!payload) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const user = await db.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, email: true, name: true, avatarUrl: true, emailVerified: true },
  })

  if (!user) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json(user)
}
