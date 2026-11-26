// GET /api/ce/update — the newer Community Edition release named by the last
// telemetry reply, or null. Signed-in users only (proxy default).
import { NextResponse } from "next/server"
import { updateNotice } from "@/lib/telemetry/ping"

export const dynamic = "force-dynamic"

export async function GET() {
  return NextResponse.json({ update: updateNotice() })
}
