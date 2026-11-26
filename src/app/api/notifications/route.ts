import { NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { getUser } from "@/lib/auth"

// ─── GET: fetch notifications for the current user ───────────────────────────
export async function GET(req: NextRequest) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const filter = req.nextUrl.searchParams.get("filter") ?? "all" // all | unread

  const notifications = await db.notification.findMany({
    where: {
      userId: user.dbUser.id,
      ...(filter === "unread" ? { read: false } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  })

  const unreadCount = await db.notification.count({
    where: { userId: user.dbUser.id, read: false },
  })

  return NextResponse.json({ notifications, unreadCount })
}

// ─── PATCH: mark notifications as read ──────────────────────────────────────
export async function PATCH(req: NextRequest) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const { ids, all } = body

  if (all) {
    await db.notification.updateMany({
      where: { userId: user.dbUser.id, read: false },
      data: { read: true },
    })
  } else if (Array.isArray(ids) && ids.length > 0) {
    await db.notification.updateMany({
      where: { userId: user.dbUser.id, id: { in: ids } },
      data: { read: true },
    })
  }

  return NextResponse.json({ ok: true })
}

// ─── DELETE: delete a notification ──────────────────────────────────────────
export async function DELETE(req: NextRequest) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const { id, all } = body

  if (all) {
    await db.notification.deleteMany({ where: { userId: user.dbUser.id } })
  } else if (id) {
    await db.notification.deleteMany({ where: { id, userId: user.dbUser.id } })
  }

  return NextResponse.json({ ok: true })
}
