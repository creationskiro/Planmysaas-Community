"use client"

import Link from "next/link"
import { useParams } from "next/navigation"
import { MessageSquare, ArrowRight } from "lucide-react"

export default function FeedbackPage() {
  const params = useParams()
  const id = params?.id as string

  return (
    <div style={{
      display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
      height: "100%", minHeight: 400, padding: 32, textAlign: "center",
    }}>
      <div style={{
        width: 48, height: 48, borderRadius: 12,
        backgroundColor: "rgba(255,122,0,0.1)", border: "1px solid rgba(255,122,0,0.2)",
        display: "flex", alignItems: "center", justifyContent: "center",
        marginBottom: 16,
      }}>
        <MessageSquare style={{ width: 22, height: 22, color: "#FF7A00" }} />
      </div>
      <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--fg)", marginBottom: 6 }}>
        Feedback lives in Backlog
      </h2>
      <p style={{ fontSize: 13, color: "var(--muted-fg)", maxWidth: 360, lineHeight: 1.6, marginBottom: 20 }}>
        All feedback items, bugs, and improvement suggestions are managed in the unified Backlog view.
      </p>
      <Link className="btn-std"
        href={`/app/projects/${id}/backlog`}
        style={{
          display: "inline-flex", alignItems: "center", gap: 6,
          padding: "8px 18px", fontSize: 13, fontWeight: 600, textDecoration: "none" }}
      >
        Go to Backlog <ArrowRight style={{ width: 14, height: 14 }} />
      </Link>
    </div>
  )
}
