import Link from "next/link"

export default function AppNotFound() {
  return (
    <div style={{
      display: "flex", alignItems: "center", justifyContent: "center",
      height: "100%", minHeight: 400, padding: 32,
      fontFamily: "var(--font-inter), system-ui, sans-serif",
    }}>
      <div style={{ textAlign: "center", maxWidth: 400 }}>
        <p style={{ fontSize: 48, fontWeight: 700, color: "var(--fg)", margin: "0 0 8px", lineHeight: 1 }}>
          404
        </p>
        <h2 style={{ fontSize: 16, fontWeight: 600, color: "var(--fg)", margin: "0 0 6px" }}>
          Page not found
        </h2>
        <p style={{ fontSize: 13, color: "var(--muted-fg)", margin: "0 0 20px", lineHeight: 1.5 }}>
          The page you&apos;re looking for doesn&apos;t exist or has been moved.
        </p>
        <Link className="btn-std"
          href="/app/ideas"
          style={{
            padding: "7px 18px", fontSize: 12, fontWeight: 500, textDecoration: "none" }}
        >
          Back to Ideas
        </Link>
      </div>
    </div>
  )
}
