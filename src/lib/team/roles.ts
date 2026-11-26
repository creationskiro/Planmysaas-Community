// ────────────────────────────────────────────────────────────────────────────
// Team roles — single source of truth for permissions, UI labels, and
// email copy. Keep this small and concrete — one role definition drives
// what the team page shows, what the invite email says, and what the
// server-side guards allow.
// ────────────────────────────────────────────────────────────────────────────

export type TeamRole = "owner" | "admin" | "editor" | "viewer"

export interface RoleConfig {
  id: TeamRole
  label: string
  /** 1-line summary used in dropdowns + email. */
  tagline: string
  /** 3–5 concrete capabilities rendered in the invite email + UI. */
  capabilities: string[]

  // Guard flags — SERVER-SIDE truth. Any new permission check should read from here.
  canEditBilling:      boolean   // billing page, upgrade, payment method
  canInviteMembers:    boolean
  canManageWorkspace:  boolean   // rename, delete workspace, transfer ownership
  canCreateProjects:   boolean
  canEditProjects:     boolean   // edit planning data inside a project
  canDeleteProjects:   boolean
  canRunAIActions:     boolean   // generate research/architecture/docs/etc.
  canExport:           boolean
  canViewAllProjects:  boolean   // false = scoped to explicit project assignments

  // Outreach (Growth) permissions — separate flags so a teammate can be
  // allowed to send outbound without also being trusted with inbox secrets,
  // CRM tokens, webhook signing keys, or public API keys.
  canSendOutreach:        boolean  // create/edit campaigns, import leads, run discovery, send sequences
  canManageOutreachSetup: boolean  // sender accounts (SMTP/IMAP), CRM tokens, webhooks, API keys, calendar URL
}

export const ROLES: Record<TeamRole, RoleConfig> = {
  owner: {
    id: "owner",
    label: "Owner",
    tagline: "Full control over the workspace, billing, and every project.",
    capabilities: [
      "Every permission the Admin role has",
      "Manage billing, payment method, and plan",
      "Transfer ownership or delete the workspace",
    ],
    canEditBilling: true,
    canInviteMembers: true,
    canManageWorkspace: true,
    canCreateProjects: true,
    canEditProjects: true,
    canDeleteProjects: true,
    canRunAIActions: true,
    canExport: true,
    canViewAllProjects: true,
    canSendOutreach: true,
    canManageOutreachSetup: true,
  },
  admin: {
    id: "admin",
    label: "Admin",
    tagline: "Manage projects and teammates. Billing stays with the owner.",
    capabilities: [
      "Access every project in the workspace",
      "Invite, remove, or change roles for teammates",
      "Create, edit, and delete projects",
      "Run AI actions and export any blueprint",
      "Manage outreach senders, integrations, webhooks, and API keys",
    ],
    canEditBilling: false,
    canInviteMembers: true,
    canManageWorkspace: false,
    canCreateProjects: true,
    canEditProjects: true,
    canDeleteProjects: true,
    canRunAIActions: true,
    canExport: true,
    canViewAllProjects: true,
    canSendOutreach: true,
    canManageOutreachSetup: true,
  },
  editor: {
    id: "editor",
    label: "Editor",
    tagline: "Work on specific projects the owner shared with you.",
    capabilities: [
      "Open and edit each project you are added to",
      "Run AI actions on those projects",
      "Export any blueprint you can access",
      "Send outreach: build campaigns, import leads, send sequences, draft replies",
      "No access to billing, sender inboxes, CRM tokens, webhooks, or API keys",
    ],
    canEditBilling: false,
    canInviteMembers: false,
    canManageWorkspace: false,
    canCreateProjects: false,
    canEditProjects: true,
    canDeleteProjects: false,
    canRunAIActions: true,
    canExport: true,
    canViewAllProjects: false,
    canSendOutreach: true,
    canManageOutreachSetup: false,
  },
  viewer: {
    id: "viewer",
    label: "Viewer",
    tagline: "Read-only access to specific projects — perfect for stakeholders.",
    capabilities: [
      "Open each project you are assigned to",
      "Browse documents, prompts, and architecture (read-only)",
      "Browse outreach campaigns + analytics (read-only)",
      "Cannot generate, edit project data, or download exports",
      "No access to billing or unassigned projects",
    ],
    canEditBilling: false,
    canInviteMembers: false,
    canManageWorkspace: false,
    canCreateProjects: false,
    canEditProjects: false,
    canDeleteProjects: false,
    canRunAIActions: false,
    canExport: false,
    canViewAllProjects: false,
    canSendOutreach: false,
    canManageOutreachSetup: false,
  },
}

/** Roles an admin/owner can assign when sending an invite. */
export const ASSIGNABLE_ROLES: TeamRole[] = ["admin", "editor", "viewer"]

export function getRole(id: string | null | undefined): RoleConfig {
  if (!id) return ROLES.viewer
  return ROLES[id as TeamRole] ?? ROLES.viewer
}

/** Editor/Viewer need per-project assignment; Admin/Owner see everything. */
export function roleRequiresProjectScope(role: TeamRole): boolean {
  return role === "editor" || role === "viewer"
}
