// OAuth callback is no longer used — we removed Supabase OAuth.
// Redirect any stale links to login.
import { NextResponse } from "next/server"
export async function GET() {
  return NextResponse.redirect(new URL("/login", process.env.APP_URL ?? "http://localhost:3000"))
}
