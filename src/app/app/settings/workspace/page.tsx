"use client"

import { useState, useMemo } from "react"
import useSWR from "swr"
import { Building2, ShieldCheck, Plus, Trash2, LogOut, CheckCircle2, FolderKanban, Users } from "lucide-react"
import { PrimaryButton, DangerButton } from "@/components/shared/buttons"
import { WorkspaceListSection } from "./workspace-list-section"
import { WorkspaceIdentitySection } from "./workspace-identity-section"
import { CreateWorkspaceModal } from "./create-workspace-modal"
import { DeleteOrLeaveModal } from "./delete-or-leave-modal"
import { ROLE_DETAILS, type WorkspaceWithMembership } from "./types"

const ACCENT = "#FF7A00"
const fetcher = (url: string) => fetch(url).then(r => (r.ok ? r.json() : null))

// Layout rules for the whole page live here, one block, so desktop and phone
// are designed together rather than the phone being whatever is left over.
const PAGE_CSS = `
  .ws-page { padding: 32px 32px 80px; }
  .ws-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
  .ws-current { display: flex; align-items: center; gap: 14px; }
  .ws-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 12px; }
  .ws-tabs { display: inline-flex; align-self: flex-start; padding: 3px; gap: 2px; border-radius: 999px; background: var(--card); border: 1px solid var(--border); }
  .ws-tab { padding: 7px 16px; border-radius: 999px; border: none; background: transparent; color: var(--muted-fg);
            font-family: inherit; font-size: 12.5px; font-weight: 600; line-height: 1.2; cursor: pointer; white-space: nowrap; transition: background .15s, color .15s; }
  .ws-tab[aria-selected="true"] { background: rgba(255,122,0,0.12); color: ${ACCENT}; }
  .ws-tab:hover:not([aria-selected="true"]) { color: var(--fg); }
  .ws-danger { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  @media (max-width: 720px) {
    .ws-page { padding: 20px 16px 64px; }
    .ws-head { flex-direction: column; align-items: stretch; }
    .ws-tabs { display: flex; width: 100%; align-self: stretch; }
    .ws-tab { flex: 1; padding: 8px 10px; }
    .ws-danger { flex-direction: column; align-items: stretch; }
  }
`

export default function WorkspaceSettingsPage() {
  const { data: activeWs, mutate: mutateActive } = useSWR<{ id: string }>("/api/workspaces/active", fetcher, { revalidateOnFocus: false })
  const { data: wsList, mutate: mutateWs } = useSWR<WorkspaceWithMembership[]>("/api/workspaces", fetcher, { revalidateOnFocus: false, dedupingInterval: 30000 })

  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [modalAction, setModalAction] = useState<{ ws: WorkspaceWithMembership; mode: "delete" | "leave" } | null>(null)
  const [activeTab, setActiveTab] = useState<"workspaces" | "configure">("workspaces")
  // Which workspace the Settings tab edits. Defaults to the active one; "Settings"
  // on any card in the list opens that workspace instead (it used to always open
  // the active workspace, whatever card was clicked).
  const [configId, setConfigId] = useState<string | null>(null)

  const workspaces = useMemo(() => (Array.isArray(wsList) ? wsList : []), [wsList])

  const activeWorkspace = useMemo(() => {
    if (workspaces.length === 0) return null
    return (activeWs?.id && workspaces.find(w => w.id === activeWs.id)) || workspaces[0]
  }, [activeWs, workspaces])

  const configWorkspace = (configId && workspaces.find(w => w.id === configId)) || activeWorkspace

  const roleOf = (ws: WorkspaceWithMembership) => (ws.role || (ws.isOwner ? "owner" : "member")).toLowerCase()
  const activeRoleMeta = activeWorkspace ? (ROLE_DETAILS[roleOf(activeWorkspace)] || ROLE_DETAILS.member) : ROLE_DETAILS.member
  const configIsOwner = configWorkspace?.isOwner ?? false
  // Same rule as DELETE /api/workspaces/[id]: you can't delete your last workspace (owned or joined).
  const isLastWorkspace = workspaces.length <= 1

  // Refreshes this page and — because the sidebar reads the same SWR keys —
  // the workspace switcher, so a deleted or renamed workspace never lingers there.
  const handleRefresh = () => {
    mutateWs()
    mutateActive()
  }

  return (
    <div style={{ flex: 1, overflowY: "auto", height: "100%", backgroundColor: "var(--bg)" }}>
      <style>{PAGE_CSS}</style>
      <div className="ws-page" style={{ maxWidth: 1000, margin: "0 auto", display: "flex", flexDirection: "column", gap: 22 }}>

        {/* Header */}
        <div className="ws-head">
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: 24, fontWeight: 800, letterSpacing: "-0.02em", color: "var(--fg)", margin: "0 0 6px", fontFamily: "'Inter Tight', sans-serif", display: "flex", alignItems: "center", gap: 10 }}>
              <Building2 style={{ width: 22, height: 22, color: ACCENT, flexShrink: 0 }} />
              Workspaces
            </h1>
            <p style={{ fontSize: 13.5, color: "var(--muted-fg)", lineHeight: 1.6, margin: 0, maxWidth: 620, fontFamily: "'Inter Tight', sans-serif" }}>
              Switch workspaces and manage the ones you own.
            </p>
          </div>
          <PrimaryButton onClick={() => setCreateModalOpen(true)} size="md">
            <Plus style={{ width: 14, height: 14 }} /> New workspace
          </PrimaryButton>
        </div>

        {/* Current workspace */}
        {activeWorkspace && (
          <div style={{
            backgroundColor: "var(--card)", border: "1px solid rgba(255,122,0,0.28)",
            borderRadius: 14, padding: "18px clamp(16px, 4vw, 22px)",
          }}>
            <p style={{ fontSize: 10.5, fontWeight: 700, color: "var(--muted-fg)", textTransform: "uppercase", letterSpacing: "0.08em", margin: "0 0 12px" }}>
              You are working in
            </p>
            <div className="ws-current">
              <div style={{
                width: 48, height: 48, borderRadius: 12, flexShrink: 0, overflow: "hidden",
                backgroundColor: activeWorkspace.logoUrl ? "transparent" : "rgba(255,122,0,0.1)",
                border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center",
              }}>
                {activeWorkspace.logoUrl
                  ? <img src={activeWorkspace.logoUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                  : <Building2 style={{ width: 22, height: 22, color: ACCENT }} />}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
                  <span title={activeWorkspace.name} style={{ fontSize: 17, fontWeight: 800, color: "var(--fg)", overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{activeWorkspace.name}</span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 999, backgroundColor: "rgba(34,197,94,0.12)", color: "#16a34a", fontSize: 10.5, fontWeight: 700 }}>
                    <CheckCircle2 style={{ width: 11, height: 11 }} /> Active
                  </span>
                </div>
                <div className="ws-meta" style={{ fontSize: 12, color: "var(--muted-fg)" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 999, backgroundColor: activeRoleMeta.badgeBg, color: activeRoleMeta.badgeColor, fontSize: 10.5, fontWeight: 700 }}>
                    <ShieldCheck style={{ width: 11, height: 11 }} /> {activeRoleMeta.label}
                  </span>
                  <span style={{ maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{activeWorkspace.isOwner ? "Owned by you" : `Owned by ${activeWorkspace.owner?.name || activeWorkspace.owner?.email}`}</span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <FolderKanban style={{ width: 12, height: 12 }} /> {activeWorkspace.projectCount ?? activeWorkspace._count?.projects ?? 0} projects
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <Users style={{ width: 12, height: 12 }} /> {activeWorkspace.memberCount ?? activeWorkspace._count?.members ?? 1} members
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Section switch */}
        <div className="ws-tabs" role="tablist" aria-label="Workspace sections">
          <button type="button" role="tab" className="ws-tab" aria-selected={activeTab === "workspaces"} onClick={() => setActiveTab("workspaces")}>
            All workspaces ({workspaces.length})
          </button>
          <button
            type="button" role="tab" className="ws-tab" aria-selected={activeTab === "configure"}
            onClick={() => { setConfigId(null); setActiveTab("configure") }}
          >
            Workspace settings
          </button>
        </div>

        {activeTab === "workspaces" && (
          <WorkspaceListSection
            workspaces={workspaces}
            activeWorkspaceId={activeWs?.id ?? null}
            onLeave={ws => setModalAction({ ws, mode: "leave" })}
            onSelectManage={ws => { setConfigId(ws.id); setActiveTab("configure") }}
          />
        )}

        {activeTab === "configure" && configWorkspace && (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {configWorkspace.id !== activeWorkspace?.id && (
              <p style={{ fontSize: 12.5, color: "var(--muted-fg)", margin: 0 }}>
                Editing <strong style={{ color: "var(--fg)" }}>{configWorkspace.name}</strong> — not the workspace you are working in.
              </p>
            )}

            {configIsOwner ? (
              <WorkspaceIdentitySection key={configWorkspace.id} workspace={configWorkspace} onSaved={handleRefresh} />
            ) : (
              <div style={{ padding: "16px 18px", borderRadius: 12, backgroundColor: "var(--card)", border: "1px solid var(--border)", fontSize: 12.5, color: "var(--muted-fg)", lineHeight: 1.6 }}>
                Only the owner, <strong style={{ color: "var(--fg)" }}>{configWorkspace.owner?.name || configWorkspace.owner?.email}</strong>, can change this workspace's name, type and branding.
              </div>
            )}

            {/* Danger zone */}
            <div className="ws-danger" style={{
              backgroundColor: "rgba(239,68,68,0.03)", border: "1px solid rgba(239,68,68,0.22)",
              borderRadius: 12, padding: "18px clamp(16px, 4vw, 22px)",
            }}>
              <div style={{ minWidth: 0 }}>
                <p style={{ fontSize: 13.5, fontWeight: 700, color: "var(--destructive, #ef4444)", margin: "0 0 4px" }}>
                  {configIsOwner ? "Delete this workspace" : "Leave this workspace"}
                </p>
                <p style={{ fontSize: 12, color: "var(--muted-fg)", margin: 0, lineHeight: 1.55 }}>
                  {configIsOwner
                    ? isLastWorkspace
                      ? "This is your only workspace, so it can't be deleted. Create another one first."
                      : "Removes it, with its projects, for every member."
                    : `You lose access to ${configWorkspace.name} and its projects. The owner can invite you again.`}
                </p>
              </div>
              {configIsOwner ? (
                <DangerButton onClick={() => setModalAction({ ws: configWorkspace, mode: "delete" })} disabled={isLastWorkspace}>
                  <Trash2 style={{ width: 13, height: 13 }} /> Delete workspace
                </DangerButton>
              ) : (
                <DangerButton onClick={() => setModalAction({ ws: configWorkspace, mode: "leave" })}>
                  <LogOut style={{ width: 13, height: 13 }} /> Leave workspace
                </DangerButton>
              )}
            </div>
          </div>
        )}
      </div>

      <CreateWorkspaceModal open={createModalOpen} onClose={() => setCreateModalOpen(false)} onCreated={handleRefresh} />

      {modalAction && (
        <DeleteOrLeaveModal
          workspace={modalAction.ws}
          mode={modalAction.mode}
          onClose={() => setModalAction(null)}
          onSuccess={() => { setConfigId(null); setActiveTab("workspaces"); handleRefresh() }}
        />
      )}
    </div>
  )
}
