export interface WorkspaceOwner {
  id: string
  name: string | null
  email: string
  avatarUrl: string | null
}

export interface WorkspaceWithMembership {
  id: string
  name: string
  slug: string
  plan?: string
  mode?: string
  companyName?: string | null
  logoUrl?: string | null
  isOwner: boolean
  role: string
  memberId?: string | null
  joinedAt?: string
  createdAt?: string
  owner: WorkspaceOwner
  projectCount?: number
  memberCount?: number
  _count?: { projects: number; members: number }
}

export interface RoleDetail {
  label: string
  badgeBg: string
  badgeColor: string
  badgeBorder: string
  description: string
  capabilities: string[]
}

// Copy is kept short on purpose: it sits in cards and badges, often on a
// phone. One plain sentence per role; capabilities as 2–4 word phrases.
export const ROLE_DETAILS: Record<string, RoleDetail> = {
  owner: {
    label: "Owner",
    badgeBg: "rgba(245,158,11,0.12)",
    badgeColor: "#F59E0B",
    badgeBorder: "rgba(245,158,11,0.28)",
    description: "Full control, including billing and deleting the workspace.",
    capabilities: ["Billing and plan", "Invite and remove people", "All projects", "Delete the workspace"],
  },
  admin: {
    label: "Admin",
    badgeBg: "rgba(255,122,0,0.12)",
    badgeColor: "#FF7A00",
    badgeBorder: "rgba(255,122,0,0.28)",
    description: "Manages people, settings and every project.",
    capabilities: ["Workspace settings", "Invite and manage people", "All projects", "Usage and quotas"],
  },
  editor: {
    label: "Editor",
    badgeBg: "rgba(59,130,246,0.12)",
    badgeColor: "#3B82F6",
    badgeBorder: "rgba(59,130,246,0.28)",
    description: "Creates and edits projects and runs AI generation.",
    capabilities: ["Create and edit projects", "Run AI generation", "Export", "See the team"],
  },
  viewer: {
    label: "Viewer",
    badgeBg: "var(--muted)",
    badgeColor: "var(--muted-fg)",
    badgeBorder: "var(--border)",
    description: "Read-only access to projects and documents.",
    capabilities: ["View projects", "Read documents", "Export read-only reports"],
  },
  member: {
    label: "Member",
    badgeBg: "var(--muted)",
    badgeColor: "var(--fg)",
    badgeBorder: "var(--border)",
    description: "Works on the projects assigned to them.",
    capabilities: ["Assigned projects", "Run AI generation", "See the team"],
  },
}
