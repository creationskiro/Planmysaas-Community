import { cn } from "@/lib/utils"

type Status =
  | "draft"
  | "active"
  | "pending"
  | "locked"
  | "failed"
  | "archived"
  | "completed"
  | "running"
  | "open"
  | "closed"
  | "approved"
  | "rejected"
  | "deferred"
  | "backlog"

const statusConfig: Record<
  Status,
  { label: string; className: string }
> = {
  draft:     { label: "Draft",     className: "bg-zinc-800 text-zinc-400 border-zinc-700" },
  active:    { label: "Active",    className: "bg-emerald-950 text-emerald-400 border-emerald-800" },
  pending:   { label: "Pending",   className: "bg-yellow-950 text-yellow-400 border-yellow-800" },
  locked:    { label: "Locked",    className: "bg-indigo-950 text-indigo-400 border-indigo-800" },
  failed:    { label: "Failed",    className: "bg-red-950 text-red-400 border-red-800" },
  archived:  { label: "Archived",  className: "bg-zinc-900 text-zinc-500 border-zinc-800" },
  completed: { label: "Complete",  className: "bg-emerald-950 text-emerald-400 border-emerald-800" },
  running:   { label: "Running",   className: "bg-blue-950 text-blue-400 border-blue-800" },
  open:      { label: "Open",      className: "bg-yellow-950 text-yellow-400 border-yellow-800" },
  closed:    { label: "Closed",    className: "bg-zinc-900 text-zinc-500 border-zinc-800" },
  approved:  { label: "Approved",  className: "bg-emerald-950 text-emerald-400 border-emerald-800" },
  rejected:  { label: "Rejected",  className: "bg-red-950 text-red-400 border-red-800" },
  deferred:  { label: "Deferred",  className: "bg-zinc-800 text-zinc-400 border-zinc-700" },
  backlog:   { label: "Backlog",   className: "bg-zinc-800 text-zinc-400 border-zinc-700" },
}

interface StatusPillProps {
  status: Status | string
  className?: string
}

export function StatusPill({ status, className }: StatusPillProps) {
  const config = statusConfig[status as Status] ?? {
    label: status,
    className: "bg-zinc-800 text-zinc-400 border-zinc-700",
  }

  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border",
        config.className,
        className
      )}
    >
      {config.label}
    </span>
  )
}

type Severity = "critical" | "high" | "medium" | "low"

const severityConfig: Record<Severity, { label: string; className: string }> = {
  critical: { label: "Critical", className: "bg-red-950 text-red-400 border-red-800" },
  high:     { label: "High",     className: "bg-orange-950 text-orange-400 border-orange-800" },
  medium:   { label: "Medium",   className: "bg-yellow-950 text-yellow-400 border-yellow-800" },
  low:      { label: "Low",      className: "bg-zinc-800 text-zinc-400 border-zinc-700" },
}

export function SeverityPill({
  severity,
  className,
}: {
  severity: Severity | string
  className?: string
}) {
  const config = severityConfig[severity as Severity] ?? {
    label: severity,
    className: "bg-zinc-800 text-zinc-400 border-zinc-700",
  }

  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border",
        config.className,
        className
      )}
    >
      {config.label}
    </span>
  )
}

type VersionType = "patch" | "minor" | "major"

export function VersionBadge({
  tag,
  type,
  className,
}: {
  tag: string
  type?: VersionType | string
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono font-medium bg-indigo-950 text-indigo-300 border border-indigo-800",
        className
      )}
    >
      {tag}
      {type && (
        <span className="text-indigo-500 capitalize">{type}</span>
      )}
    </span>
  )
}
