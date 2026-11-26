// Legacy signout route — redirect to new logout endpoint
import { NextResponse } from "next/server"
import { clearSessionCookie } from "@/lib/jwt"
export async function POST() {
  const res = NextResponse.redirect(new URL("/login", process.env.APP_URL ?? "http://localhost:3000"))
  clearSessionCookie(res)
  return res
}
export async function GET() {
  const res = NextResponse.redirect(new URL("/login", process.env.APP_URL ?? "http://localhost:3000"))
  clearSessionCookie(res)
  return res
}
