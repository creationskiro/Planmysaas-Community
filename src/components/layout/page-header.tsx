import { cn } from "@/lib/utils"

interface PageHeaderProps {
  title: string
  description?: string
  kicker?: React.ReactNode
  children?: React.ReactNode
  action?: React.ReactNode
  className?: string
}

export function PageHeader({ title, description, kicker, children, action, className }: PageHeaderProps) {
  return (
    <div
      className={cn("page-header-root", className)}
      style={{
        minHeight: 64,
        padding: "12px 24px",
        borderBottom: "1px solid var(--border)",
        backgroundColor: "var(--bg)",
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        flexWrap: "wrap",
      }}
    >
      <div>
        {kicker && (
          <div style={{ fontSize: 11, fontWeight: 600, color: "var(--fg-tertiary)", letterSpacing: "0.04em", textTransform: "uppercase", marginBottom: 3 }}>
            {kicker}
          </div>
        )}
        <h1 style={{ fontSize: 15, fontWeight: 600, color: "var(--fg)", lineHeight: 1.2 }}>{title}</h1>
        {description && (
          <p style={{ fontSize: 12, color: "var(--muted-fg)", marginTop: 2 }}>{description}</p>
        )}
      </div>
      {(children || action) && (
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>{action ?? children}</div>
      )}
    </div>
  )
}
