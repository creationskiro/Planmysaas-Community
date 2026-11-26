"use client"

import { useState } from "react"
import {
  Building2, CheckCircle2, ArrowRight, ShieldCheck,
  Users, FolderKanban, LogOut, Settings2, Layers,
} from "lucide-react"
import { setActiveWorkspace } from "@/lib/actions/workspace"
import { toast } from "@/lib/toast"
import { PrimaryButton, SecondaryButton, DangerButton } from "@/components/shared/buttons"
import { ROLE_DETAILS, type WorkspaceWithMembership } from "./types"

interface WorkspaceListSectionProps {
  workspaces: WorkspaceWithMembership[]
  activeWorkspaceId: string | null
  onLeave: (ws: WorkspaceWithMembership) => void
  onSelectManage: (ws: WorkspaceWithMembership) => void
}

const LIST_CSS = `
  .wsl-filters { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
  .wsl-filters::-webkit-scrollbar { display: none; }
  .wsl-chip { flex-shrink: 0; padding: 6px 12px; border-radius: 999px; border: 1px solid var(--border); background: var(--card);
              color: var(--muted-fg); font-family: inherit; font-size: 12px; font-weight: 600; line-height: 1.2; cursor: pointer; white-space: nowrap; transition: all .15s; }
  .wsl-chip[aria-pressed="true"] { background: rgba(255,122,0,0.10); border-color: rgba(255,122,0,0.32); color: #FF7A00; }
  .wsl-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr)); gap: 12px; }
  .wsl-actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
`

const FILTER_LABEL = { all: "All", owned: "Owned by me", assigned: "Shared with me" } as const

function joinedLabel(iso?: string) {
  if (!iso) return null
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
}

export function WorkspaceListSection({
  workspaces,
  activeWorkspaceId,
  onLeave,
  onSelectManage,
}: WorkspaceListSectionProps) {
  const [filter, setFilter] = useState<"all" | "owned" | "assigned">("all")
  const [switchingId, setSwitchingId] = useState<string | null>(null)

  const owned = workspaces.filter(w => w.isOwner)
  const assigned = workspaces.filter(w => !w.isOwner)
  const displayed = filter === "owned" ? owned : filter === "assigned" ? assigned : workspaces
  const countFor = { all: workspaces.length, owned: owned.length, assigned: assigned.length }

  const handleSwitch = async (ws: WorkspaceWithMembership) => {
    if (ws.id === activeWorkspaceId || switchingId) return
    setSwitchingId(ws.id)
    try {
      await setActiveWorkspace(ws.id)
      toast({ kind: "success", title: `Switched to ${ws.name}` })
      window.location.reload()
    } catch {
      toast({ kind: "error", title: "Couldn't switch workspace. Try again." })
      setSwitchingId(null)
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <style>{LIST_CSS}</style>

      <div className="wsl-filters" role="group" aria-label="Filter workspaces">
        {(["all", "owned", "assigned"] as const).map(f => (
          <button key={f} type="button" className="wsl-chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {FILTER_LABEL[f]} ({countFor[f]})
          </button>
        ))}
      </div>

      {displayed.length === 0 ? (
        <div style={{ padding: "36px 20px", textAlign: "center", backgroundColor: "var(--card)", border: "1px dashed var(--border)", borderRadius: 12 }}>
          <Layers style={{ width: 26, height: 26, color: "var(--muted-fg)", margin: "0 auto 8px" }} />
          <p style={{ fontSize: 13.5, fontWeight: 700, color: "var(--fg)", margin: 0 }}>
            {filter === "assigned" ? "Nobody has shared a workspace with you yet" : "No workspaces here"}
          </p>
          <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: "6px auto 0", maxWidth: 360, lineHeight: 1.55 }}>
            {filter === "assigned"
              ? "When someone invites you to their workspace, it shows up here with the access you were given."
              : "Create a workspace with the New workspace button above."}
          </p>
        </div>
      ) : (
        <div className="wsl-grid">
          {displayed.map(ws => {
            const isActive = ws.id === activeWorkspaceId
            const role = (ws.role || (ws.isOwner ? "owner" : "member")).toLowerCase()
            const roleMeta = ROLE_DETAILS[role] || ROLE_DETAILS.member
            const caps = roleMeta.capabilities  // full list on hover
            const joined = joinedLabel(ws.joinedAt)

            return (
              <div
                key={ws.id}
                style={{
                  backgroundColor: "var(--card)",
                  border: `1px solid ${isActive ? "rgba(255,122,0,0.45)" : "var(--border)"}`,
                  borderRadius: 12, padding: "16px clamp(14px, 3.5vw, 18px)",
                  display: "flex", flexDirection: "column", gap: 12, minWidth: 0,
                }}
              >
                {/* Identity */}
                <div style={{ display: "flex", alignItems: "flex-start", gap: 12, minWidth: 0 }}>
                  <div style={{
                    width: 40, height: 40, borderRadius: 10, flexShrink: 0, overflow: "hidden",
                    backgroundColor: ws.logoUrl ? "transparent" : "var(--muted)",
                    border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center",
                  }}>
                    {ws.logoUrl
                      ? <img src={ws.logoUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                      : <Building2 style={{ width: 18, height: 18, color: "#FF7A00" }} />}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span title={ws.name} style={{ fontSize: 14.5, fontWeight: 700, color: "var(--fg)", overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{ws.name}</span>
                      {isActive && (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 7px", borderRadius: 999, backgroundColor: "rgba(34,197,94,0.12)", color: "#16a34a", fontSize: 10, fontWeight: 700 }}>
                          <CheckCircle2 style={{ width: 11, height: 11 }} /> Active
                        </span>
                      )}
                    </div>
                    <span style={{
                      display: "inline-flex", alignItems: "center", gap: 4, marginTop: 6,
                      padding: "2px 8px", borderRadius: 999,
                      backgroundColor: roleMeta.badgeBg, color: roleMeta.badgeColor, border: `1px solid ${roleMeta.badgeBorder}`,
                      fontSize: 10.5, fontWeight: 700,
                    }}>
                      <ShieldCheck style={{ width: 11, height: 11 }} /> {roleMeta.label}
                    </span>
                  </div>
                </div>

                {/* Facts */}
                <div style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12, color: "var(--muted-fg)" }}>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={ws.isOwner ? undefined : ws.owner?.email}>
                    {ws.isOwner
                      ? <>Owned by <strong style={{ color: "var(--fg)", fontWeight: 600 }}>you</strong></>
                      : <>Owned by <strong style={{ color: "var(--fg)", fontWeight: 600 }}>{ws.owner?.name || ws.owner?.email || "the owner"}</strong>{joined ? ` · joined ${joined}` : ""}</>}
                  </span>
                  <span style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <FolderKanban style={{ width: 12, height: 12 }} /> {ws.projectCount ?? ws._count?.projects ?? 0} projects
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <Users style={{ width: 12, height: 12 }} /> {ws.memberCount ?? ws._count?.members ?? 1} members
                    </span>
                  </span>
                  <span title={caps.join(" · ")} style={{ lineHeight: 1.5 }}>{roleMeta.description}</span>
                </div>

                {/* Actions */}
                <div className="wsl-actions" style={{ borderTop: "1px solid var(--border)", paddingTop: 12, marginTop: "auto" }}>
                  {isActive ? (
                    <span style={{ fontSize: 12, color: "#16a34a", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <CheckCircle2 style={{ width: 13, height: 13 }} /> You are working here
                    </span>
                  ) : (
                    <PrimaryButton onClick={() => handleSwitch(ws)} loading={switchingId === ws.id} loadingText="Switching…" disabled={!!switchingId}>
                      <ArrowRight style={{ width: 12, height: 12 }} /> Switch to this
                    </PrimaryButton>
                  )}
                  {ws.isOwner ? (
                    <SecondaryButton onClick={() => onSelectManage(ws)}>
                      <Settings2 style={{ width: 12, height: 12 }} /> Settings
                    </SecondaryButton>
                  ) : (
                    <DangerButton onClick={() => onLeave(ws)}>
                      <LogOut style={{ width: 12, height: 12 }} /> Leave
                    </DangerButton>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
