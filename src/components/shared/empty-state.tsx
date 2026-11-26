import { cn } from "@/lib/utils"
import { LucideIcon } from "lucide-react"

interface EmptyStateProps {
  icon: LucideIcon
  title: string
  description: string
  action?: React.ReactNode
  badge?: string
  className?: string
  color?: string
}

export function EmptyState({ icon: Icon, title, description, action, badge, color = "#FF7A00", className }: EmptyStateProps) {
  return (
    <div style={{
      flex: 1, display: "flex", flexDirection: "column", alignItems: "center",
      justifyContent: "center", textAlign: "center", padding: "64px 24px",
    }} className={cn(className)}>
      <div style={{
        width: 56, height: 56, borderRadius: 16,
        background: `linear-gradient(135deg, ${color}20, ${color}10)`,
        border: `1px solid ${color}25`,
        display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 18,
        boxShadow: `0 4px 24px ${color}15`,
      }}>
        <Icon style={{ width: 22, height: 22, color }} />
      </div>
      {badge && (
        <div style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 10px", backgroundColor: `${color}12`, border: `1px solid ${color}25`, borderRadius: 99, marginBottom: 12 }}>
          <span style={{ fontSize: 10, fontWeight: 600, color, letterSpacing: "0.06em", textTransform: "uppercase" }}>{badge}</span>
        </div>
      )}
      <h3 style={{ fontSize: 15, fontWeight: 700, color: "var(--fg)", marginBottom: 8, letterSpacing: "-0.01em" }}>{title}</h3>
      <p style={{ fontSize: 13, color: "var(--muted-fg)", maxWidth: 300, lineHeight: 1.7 }}>{description}</p>
      {action && <div style={{ marginTop: 24 }}>{action}</div>}
    </div>
  )
}
