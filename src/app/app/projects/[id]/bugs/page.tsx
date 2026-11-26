"use client"

import Link from "next/link"
import { useParams } from "next/navigation"
import { Bug, ArrowRight } from "lucide-react"

export default function BugsPage() {
  const params = useParams()
  const id = params?.id as string

  return (
    <div style={{
      display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
      height: "100%", minHeight: 400, padding: 32, textAlign: "center",
    }}>
      <div style={{
        width: 48, height: 48, borderRadius: 12,
        backgroundColor: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.2)",
        display: "flex", alignItems: "center", justifyContent: "center",
        marginBottom: 16,
      }}>
        <Bug style={{ width: 22, height: 22, color: "#ef4444" }} />
      </div>
      <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--fg)", marginBottom: 6 }}>
        Bugs are tracked in Backlog
      </h2>
      <p style={{ fontSize: 13, color: "var(--muted-fg)", maxWidth: 360, lineHeight: 1.6, marginBottom: 20 }}>
        Bug reports, feedback, and improvements are managed together in the unified Backlog view with filters for each type.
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
