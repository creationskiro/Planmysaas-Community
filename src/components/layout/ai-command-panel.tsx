"use client"

import { useState, useRef, useEffect, useCallback } from "react"
import { usePathname, useRouter } from "next/navigation"
import {
  Sparkles, X, Send, Loader2, AlertCircle,
  Zap, Search, Network, List, Code2, Milestone, Wand2,
  Plus, Clock, Trash2, MessageSquare, BrainCircuit, User,
  ChevronDown, Paperclip, FileText, Image as ImageIcon,
} from "lucide-react"
import { ShiningText } from "@/components/ui/shining-text"
import { ChatMarkdown } from "@/components/shared/chat-markdown"
import { readUIMessageStream } from "ai"
import type { UIMessageChunk } from "ai"
import { useCurrentUserId } from "@/components/providers/current-user"
import { userStorageKey } from "@/lib/private-storage"
import {
  readClientAction, toolActivityLabel, type ClientAction,
} from "@/lib/nova/tools/client-actions"

// Nova v2 build identifier — surfaced in the header badge so testers can
// confirm at a glance which build is live. Hardcoded mirror of
// src/lib/nova/version.ts (client-safe import would pull DB code).
const NOVA_V2_VERSION = "3.4.0"

// ── Types
type MessageRole = "user" | "assistant"

interface Message {
  id: string
  role: MessageRole
  text: string
  executed?: boolean
  intent?: string
  timestamp: string
}

interface Conversation {
  id: string
  title: string
  messages: Message[]
  createdAt: string
  projectId: string | null
}

// ── Constants
const STORAGE_KEY = "nova_conversations" as const
const MAX_HISTORY  = 20

// Quick actions — two prompt variants per action.
//   v1 prompt: matches the legacy /api/ai/command intent router (which
//              maps loose phrasing → action keys like "generate_architecture").
//   v2 prompt: explicit tool call so Nova v2 deterministically picks the
//              right *.regenerate tool from the registry. Without this,
//              the model sometimes answers in prose instead of invoking
//              the tool — bad UX. Spec §16 (P0.8) + §29.0.
type QuickAction = {
  label: string
  icon:  typeof Search
  v1Prompt: string
  v2Prompt: string
  color: string
}
const QUICK_ACTIONS: QuickAction[] = [
  { label: "Run research",          icon: Search,
    v1Prompt: "Run market research for this project",
    v2Prompt: "Use the research.run tool to run market research for this project. After it completes, summarize the top 3 insights.",
    color: "#FF7A00" },
  { label: "Generate architecture", icon: Network,
    v1Prompt: "Generate the system architecture",
    v2Prompt: "Call the architecture.regenerate tool to produce a fresh system architecture as a draft version. Then briefly explain what's in it.",
    color: "#3b82f6" },
  { label: "Write feature specs",   icon: List,
    v1Prompt: "Generate the feature specifications",
    v2Prompt: "Call the features.regenerate tool to produce a fresh feature spec as a draft version. Then list the top P0 features.",
    color: "#10b981" },
  { label: "Technical design",      icon: Code2,
    v1Prompt: "Generate technical design, data models and APIs",
    v2Prompt: "Call the tech_design.regenerate tool to produce data models + services + APIs + jobs as a draft version. Then summarize the entity count + service count.",
    color: "#f59e0b" },
  { label: "Phase plan",            icon: Milestone,
    v1Prompt: "Create a development phase plan",
    v2Prompt: "Call the phases.regenerate tool to produce a phased development plan as a draft. Then state the total estimated weeks.",
    color: "#f97316" },
  { label: "Generate prompts",      icon: Wand2,
    v1Prompt: "Generate the AI prompt pack",
    v2Prompt: "Call the prompts.regenerate tool to produce a copy-paste-ready prompt pack as a draft. Then list the categories included.",
    color: "#8b5cf6" },
  { label: "Run full pipeline",     icon: Zap,
    v1Prompt: "Run the full generation pipeline for this project",
    v2Prompt: "Run the full pipeline by calling these tools in sequence: research.run → architecture.regenerate → features.regenerate → phases.regenerate → tech_design.regenerate → prompts.regenerate. Report taskIds for each.",
    color: "#ec4899" },
]

// Context-aware suggestions based on current page
const PAGE_SUGGESTIONS: Record<string, Array<{ label: string; prompt: string }>> = {
  idea:               [{ label: "Improve my idea", prompt: "Review my idea and suggest improvements" }, { label: "Validate this idea", prompt: "What are the strengths and weaknesses of this idea?" }],
  research:           [{ label: "Summarize findings", prompt: "Summarize the key findings from my research" }, { label: "Find more competitors", prompt: "What other competitors should I research?" }],
  analysis:           [{ label: "Explain PMF score", prompt: "Explain my PMF score and how to improve it" }, { label: "Top risks", prompt: "What are my biggest risks and how to mitigate them?" }],
  "idea-validation":  [{ label: "How to improve score", prompt: "How can I improve my validation score?" }],
  architecture:       [{ label: "Review architecture", prompt: "Review my architecture for potential issues" }, { label: "Suggest improvements", prompt: "What improvements would you suggest for the architecture?" }],
  features:           [{ label: "Prioritize features", prompt: "Help me prioritize these features for MVP" }, { label: "Missing features", prompt: "What important features am I missing?" }],
  phases:             [{ label: "Is timeline realistic", prompt: "Is this development timeline realistic?" }, { label: "Reduce scope", prompt: "How can I reduce scope to ship faster?" }],
  documentation:      [{ label: "Review PRD", prompt: "Review my PRD for gaps or unclear sections" }],
  "release-planning": [{ label: "Launch checklist", prompt: "What should I check before launching?" }],
}

const INTENT_LABELS: Record<string, string> = {
  run_research:              "Running research…",
  run_analysis:              "Generating analysis…",
  generate_architecture:     "Generating architecture…",
  generate_features:         "Generating feature specs…",
  generate_technical_design: "Generating technical design…",
  generate_phases:           "Generating phase plan…",
  generate_prompts:          "Generating prompt pack…",
  generate_all:              "Running full pipeline…",
}

const WELCOME = (): Message => ({
  id: "welcome",
  role: "assistant",
  text: "Hi! I'm Nova, your AI product architect. I can run research, generate architecture, write feature specs, create prompt packs, and more. What would you like to build today?",
  timestamp: new Date().toISOString(),
})

function newConversation(pid: string | null): Conversation {
  return { id: `conv_${Date.now()}`, title: "New conversation", messages: [WELCOME()], createdAt: new Date().toISOString(), projectId: pid }
}

function titleFromFirst(text: string): string {
  return text.length > 42 ? text.slice(0, 40) + "…" : text
}

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const m = Math.floor(diff / 60000)
  if (m < 1)  return "just now"
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

// Conversations are kept per signed-in user (lib/private-storage.ts): one key
// per browser showed every account that used it the others' chats.
function loadConversations(key: string | null): Conversation[] {
  if (typeof window === "undefined" || !key) return []
  try { return JSON.parse(localStorage.getItem(key) ?? "[]") } catch { return [] }
}
function saveConversations(key: string, convs: Conversation[]) {
  try { localStorage.setItem(key, JSON.stringify(convs.slice(0, MAX_HISTORY))) } catch {}
}

// ── Nova avatar — orange gradient with glow
const NovaAvatar = ({ size = 28 }: { size?: number }) => (
  <div style={{
    width: size, height: size, borderRadius: size * 0.3,
    background: "linear-gradient(135deg, #FF7A00, #E86E00)",
    boxShadow: "0 2px 8px rgba(255,122,0,0.3)",
    display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
  }}>
    <BrainCircuit style={{ width: size * 0.5, height: size * 0.5, color: "#fff" }} />
  </div>
)

// ── User avatar — CSS var safe
const UserAvatar = ({ size = 28 }: { size?: number }) => (
  <div style={{
    width: size, height: size, borderRadius: size * 0.3,
    backgroundColor: "var(--muted)",
    border: "1px solid var(--border)",
    display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
  }}>
    <User style={{ width: size * 0.5, height: size * 0.5, color: "var(--muted-fg)" }} />
  </div>
)

// ── Panel ─────────────────────────────────────────────────────────────────────

/** The parts of a streamed message this panel looks at. The SDK's union is
 *  wider; narrowing here keeps the reader honest about what it handles. */
type UIPart = {
  type: string
  text?: string
  toolName?: string
  toolCallId?: string
  state?: string
  output?: unknown
}

/**
 * Server-sent events to UI message chunks.
 *
 * The stream is `data: {json}` lines separated by blank lines. Events can be
 * split across network reads, so the tail of each read is held back until its
 * terminator arrives — parsing greedily here truncates JSON mid-object and
 * loses whole tool results.
 */
function sseChunks(): TransformStream<string, UIMessageChunk> {
  let buffer = ""
  return new TransformStream<string, UIMessageChunk>({
    transform(text, controller) {
      buffer += text
      const events = buffer.split("\n\n")
      buffer = events.pop() ?? ""
      for (const event of events) {
        for (const line of event.split("\n")) {
          if (!line.startsWith("data:")) continue
          const payload = line.slice(5).trim()
          if (!payload || payload === "[DONE]") continue
          try { controller.enqueue(JSON.parse(payload) as UIMessageChunk) } catch { /* partial or keep-alive */ }
        }
      }
    },
  })
}

export function AiCommandPanel() {
  const router    = useRouter()
  const pathname  = usePathname()
  const projectId = pathname.match(/\/app\/projects\/([^/]+)/)?.[1] ?? null
  // Idea-scoped session: when the user is on /app/ideas/[id]/... Nova should
  // be primed with that idea's section catalog + idea_section.* tool routing.
  // Server re-verifies workspace ownership (system-prompt.ts buildIdeaSectionBlock),
  // so a bad/spoofed id can't leak anything.
  const ideaId    = pathname.match(/\/app\/ideas\/([^/]+)/)?.[1] ?? null

  const [open,        setOpen]       = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [input,       setInput]      = useState("")
  const [loading,     setLoading]    = useState(false)
  const [convs,       setConvs]      = useState<Conversation[]>([])
  const [convsOwner,  setConvsOwner] = useState<string | null>(null)
  const storageKey = userStorageKey(STORAGE_KEY, useCurrentUserId())
  const [activeId,    setActiveId]   = useState<string>("")
  // Nova v2 feature flag (spec §27 dual-run). When true, send() streams
  // through /api/nova/chat (Vercel AI SDK + 22 tools + pending changes).
  // When false (default), existing /api/ai/command intent-router runs.
  const [v2Enabled,   setV2Enabled]  = useState(false)
  const [v2Reason,    setV2Reason]   = useState<string>("off")
  // Quick Actions chip strip — collapsed by default per user feedback
  // (2026-04-30); the toggle in the section header reveals/hides them.
  // Casual chat (no projectId) hides the entire block — those tools
  // aren't dispatchable in casual mode anyway.
  const [quickActionsOpen, setQuickActionsOpen] = useState(false)

  // ── File attachments (F6 — 2026-04-30) ────────────────────────────────
  // State for staged-and-uploaded files attached to the next chat turn.
  // - Server validates MIME + size + magic bytes on upload (F2/F3); the
  //   client also does a fast pre-check so users see "rejected" instantly
  //   without waiting for a network round-trip.
  // - workspaceId is resolved server-side via /api/workspaces/active —
  //   we cache it client-side once Nova opens.
  type AttachedFile = {
    id?:        string                 // undefined while uploading
    localKey:   string                 // stable key for React + dedupe
    filename:   string
    mimeType:   string
    sizeBytes:  number
    blobUrl?:   string                 // present after successful upload
    state:      "uploading" | "ready" | "error"
    error?:     string
  }
  const [attachments,   setAttachments]   = useState<AttachedFile[]>([])
  const [activeWsId,    setActiveWsId]    = useState<string | null>(null)
  const [dragOver,      setDragOver]      = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Resolve the user's active workspace once Nova mounts. Server-side
  // re-verification on /api/nova/files means a stale cookie can't bypass
  // the access check — this is just convenience for the upload form data.
  useEffect(() => {
    let cancelled = false
    fetch("/api/workspaces/active")
      .then(r => r.ok ? r.json() : null)
      .then((d: { id?: string } | null) => {
        if (cancelled) return
        if (d?.id) setActiveWsId(d.id)
      })
      .catch(() => { /* leave null — uploads will fail with a clear error */ })
    return () => { cancelled = true }
  }, [])

  const inputRef  = useRef<HTMLTextAreaElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  // Load this user's conversations — again whenever the account changes, so
  // what is on screen always belongs to whoever is signed in.
  useEffect(() => {
    const stored = loadConversations(storageKey)
    if (stored.length > 0) { setConvs(stored); setActiveId(stored[0].id) }
    else { const fresh = newConversation(projectId); setConvs([fresh]); setActiveId(fresh.id) }
    setConvsOwner(storageKey)
  }, [storageKey]) // eslint-disable-line react-hooks/exhaustive-deps

  // Nova v2 enablement check — fires once on mount. Cheap (cached 15s
  // server-side via isFlag's unstable_cache). Routes panel.send() to the
  // streaming v2 backend when ON; existing /api/ai/command otherwise.
  useEffect(() => {
    let cancelled = false
    fetch("/api/nova/feature-status", { cache: "no-store" })
      .then(r => r.json())
      .then((data: { v2Enabled?: boolean; reason?: string }) => {
        if (cancelled) return
        setV2Enabled(!!data.v2Enabled)
        setV2Reason(data.reason ?? "off")
      })
      .catch(() => { /* fail-closed → v1 path */ })
    return () => { cancelled = true }
  }, [])

  // Saved only under the key they were loaded for: never one account's
  // conversations under another's key.
  useEffect(() => {
    if (convs.length && storageKey && convsOwner === storageKey) saveConversations(storageKey, convs)
  }, [convs, convsOwner, storageKey])
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }) }, [convs, activeId])
  useEffect(() => { if (open && !showHistory) setTimeout(() => inputRef.current?.focus(), 150) }, [open, showHistory])

  // Grow the composer with what is typed. Height is reset before measuring so
  // it shrinks back when text is deleted, not just when it is added.
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`
  }, [input, open])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === "a") { e.preventDefault(); setOpen(o => !o) }
    }
    window.addEventListener("keydown", h)
    return () => window.removeEventListener("keydown", h)
  }, [])

  const activeConv = convs.find(c => c.id === activeId)

  const updateActive = useCallback((updater: (c: Conversation) => Conversation) => {
    setConvs(prev => prev.map(c => c.id === activeId ? updater(c) : c))
  }, [activeId])

  const pushMessage = useCallback((msg: Omit<Message, "id" | "timestamp">) => {
    const full: Message = { ...msg, id: `${Date.now()}-${Math.random()}`, timestamp: new Date().toISOString() }
    updateActive(c => ({ ...c, messages: [...c.messages, full] }))
    return full
  }, [updateActive])

  const startNewChat = useCallback(() => {
    const fresh = newConversation(projectId)
    setConvs(prev => [fresh, ...prev])
    setActiveId(fresh.id)
    setShowHistory(false)
    setInput("")
  }, [projectId])

  const deleteConv = useCallback((id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setConvs(prev => {
      const next = prev.filter(c => c.id !== id)
      if (next.length === 0) { const fresh = newConversation(projectId); setActiveId(fresh.id); return [fresh] }
      if (id === activeId) setActiveId(next[0].id)
      return next
    })
  }, [activeId, projectId])

  // Streaming consumer for v2 plain-text mode (`/api/nova/chat?stream=text`).
  // Pushes a placeholder assistant message, then mutates its `text` field as
  // chunks arrive. Returns the final accumulated text on completion.
  const sendV2Stream = useCallback(async (
    userText: string,
    history: Array<{ role: MessageRole; content: string }>,
    placeholderId: string,
  ): Promise<void> => {
    // Only send projectId when actually inside a project. Backend now
    // accepts an absent projectId for casual chat mode (A2 — 2026-04-30).
    // Sending an empty string would be rejected by parseBody, so omit
    // the field entirely on dashboard/team/billing pages.
    const requestBody: Record<string, unknown> = {
      userMessage: userText,
      messages:    history,
    }
    if (projectId) requestBody.projectId = projectId
    if (ideaId)    requestBody.ideaId    = ideaId

    // F5 (2026-04-30): include any successfully-uploaded file ids on
    // this turn. Server re-verifies workspace ownership before any
    // blob URL leaks to the model — invalid ids are silently dropped.
    const readyAttachmentIds = attachments
      .filter(a => a.state === "ready" && a.id)
      .map(a => a.id as string)
    if (readyAttachmentIds.length > 0) requestBody.fileIds = readyAttachmentIds

    // Structured stream, not plain text. The text-only stream dropped every
    // tool result before it reached the browser, which is why a tool that
    // resolved the right page could never open it — and why Nova twice told
    // the founder a page had opened when nothing had.
    const res = await fetch("/api/nova/chat", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify(requestBody),
    })
    if (!res.ok || !res.body) {
      const errBody = await res.text().catch(() => "")
      // A JSON error (out of credits, a plan gate) carries a sentence meant
      // for the founder — show that, not the raw body.
      let said: string | null = null
      try { said = (JSON.parse(errBody) as { error?: unknown }).error as string ?? null } catch { /* not JSON */ }
      const msg = typeof said === "string" && said
        ? said
        : errBody.length < 300 ? `Nova v2 error: ${errBody || res.statusText}` : `Nova v2 error: ${res.statusText}`
      updateActive(c => ({
        ...c,
        messages: c.messages.map(m => m.id === placeholderId ? { ...m, text: msg } : m),
      }))
      return
    }
    // The UI message stream arrives as server-sent events, each carrying one
    // JSON chunk. readUIMessageStream folds those into a message snapshot per
    // update, so text and tool state both arrive on the same channel.
    const chunks = res.body
      .pipeThrough(new TextDecoderStream())
      .pipeThrough(sseChunks())

    let acc = ""
    const pendingActions: ClientAction[] = []
    const seenTools = new Set<string>()

    for await (const message of readUIMessageStream({ stream: chunks })) {
      let text = ""
      let activity = ""

      for (const part of (message.parts ?? []) as UIPart[]) {
        if (part.type === "text" && typeof part.text === "string") { text += part.text; continue }
        if (part.type !== "dynamic-tool") continue

        // Show what Nova is doing while it does it, in the founder's words —
        // "entity.list" means nothing to them.
        if (part.state === "input-streaming" || part.state === "input-available") {
          activity = toolActivityLabel(part.toolName ?? "")
        }
        if (part.state === "output-available" && part.toolCallId && !seenTools.has(part.toolCallId)) {
          seenTools.add(part.toolCallId)
          const action = readClientAction(part.output)
          if (action) pendingActions.push(action)
        }
      }

      acc = text
      const shown = text || (activity ? `_${activity}…_` : "")
      updateActive(c => ({
        ...c,
        messages: c.messages.map(m => m.id === placeholderId ? { ...m, text: shown } : m),
      }))
    }

    // Perform what the tools asked the browser to do, after the text has
    // settled so the founder reads the answer before the page moves.
    for (const action of pendingActions) {
      if (action.kind === "navigate" || action.kind === "review") {
        setTimeout(() => { router.push(action.href); setOpen(false) }, 450)
      } else if (action.kind === "refresh") {
        setTimeout(() => router.refresh(), 450)
      }
    }
    if (acc.length === 0) {
      updateActive(c => ({
        ...c,
        messages: c.messages.map(m => m.id === placeholderId ? { ...m, text: "(empty response)" } : m),
      }))
    }
    // F5 — clear staged attachments after a successful send. The model has
    // already received them; keeping them queued for the next turn would
    // resend the same files (cost + confusion). Errors leave them staged
    // so the user can retry without re-uploading.
    setAttachments([])
  }, [projectId, updateActive, attachments, router])

  // Pending follow-up prompt set by slash commands that return data.runAfter
  // (e.g. /skill <name>). Captured here so the next render of `send` can
  // pick it up after the slash response renders. Cleared on consumption.
  const [pendingFollowUp, setPendingFollowUp] = useState<string | null>(null)

  // Slash-command runner — intercepts BEFORE the v1/v2 branch and posts
  // to /api/nova/commands (additive, no conflict with existing flow).
  // Bypasses the loading flag because commands return fast (<1s typical).
  const runSlashCommand = useCallback(async (raw: string): Promise<void> => {
    const stripped = raw.trim().slice(1) // drop leading "/"
    const [name, ...rest] = stripped.split(/\s+/)
    if (!name) return
    pushMessage({ role: "user", text: raw.trim() })
    try {
      const res = await fetch("/api/nova/commands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, args: rest.join(" "), projectId }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data?.ok) {
        pushMessage({ role: "assistant", text: data.text ?? "(empty)", intent: `slash:${name}` })
        // Slash commands like /skill ship a follow-up prompt for the agent
        // loop to actually execute. Queue it; the next effect runs send().
        const runAfter = data?.data?.runAfter
        if (typeof runAfter === "string" && runAfter.trim()) {
          setPendingFollowUp(runAfter)
        }
      } else {
        pushMessage({ role: "assistant", text: `/${name} — ${data?.error ?? `HTTP ${res.status}`}` })
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Network error"
      pushMessage({ role: "assistant", text: `/${name} — ${msg}` })
    }
  }, [projectId, pushMessage])

  const send = useCallback(async (text: string) => {
    if (!text.trim() || loading) return
    const userText = text.trim()
    setInput("")

    // Slash-command path — bypasses the agent loop entirely (spec §12, §34.7).
    // /doctor, /status, /cost work in BOTH v1 and v2 modes (additive).
    if (userText.startsWith("/")) {
      await runSlashCommand(userText)
      return
    }

    const isFirst = activeConv?.messages.filter(m => m.role === "user").length === 0
    if (isFirst) updateActive(c => ({ ...c, title: titleFromFirst(userText) }))
    pushMessage({ role: "user", text: userText })
    setLoading(true)
    try {
      // Send conversation history for multi-turn context
      const history = (activeConv?.messages ?? [])
        .filter(m => m.id !== "welcome")
        .slice(-10)
        .map(m => ({ role: m.role, text: m.text, id: m.id }))

      if (v2Enabled) {
        // ── v2 path: streaming /api/nova/chat?stream=text ───────────────
        // History format conversion: panel uses {text}; v2 expects {content}.
        const v2History = history.map(m => ({ role: m.role, content: m.text }))
        const placeholder = pushMessage({ role: "assistant", text: "" })
        await sendV2Stream(userText, v2History, placeholder.id)
      } else {
        // ── v1 path: existing /api/ai/command (unchanged behavior) ──────
        const res  = await fetch("/api/ai/command", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: userText, projectId, conversationHistory: history }),
        })
        const data = await res.json()
        pushMessage({ role: "assistant", text: data.message ?? "Done!", executed: data.executed, intent: data.intent })
        if (data.intent === "navigate" && data.href) setTimeout(() => { router.push(data.href); setOpen(false) }, 600)
        if (data.executed) setTimeout(() => router.refresh(), 3000)
      }
    } catch {
      pushMessage({ role: "assistant", text: "Something went wrong. Please try again." })
    } finally {
      setLoading(false)
    }
  }, [loading, projectId, router, activeConv, pushMessage, updateActive, v2Enabled, sendV2Stream, runSlashCommand])

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input) }
  }

  // Consume any queued follow-up prompt from the previous slash command
  // (e.g. /skill resolved a prompt — fire it through send() now).
  useEffect(() => {
    if (!pendingFollowUp) return
    if (loading) return // wait until idle so send() actually runs
    const text = pendingFollowUp
    setPendingFollowUp(null)
    // Fire-and-forget; send() owns its own error reporting + streaming UI.
    void send(text)
  }, [pendingFollowUp, loading, send])

  // Listen for cross-page run-prompt requests (Skills page dispatches these
  // after resolving a skill). Opens the panel and runs send() — same path
  // as if the user typed the long form into the input.
  useEffect(() => {
    function onRunPrompt(e: Event) {
      const detail = (e as CustomEvent<{ prompt?: string }>).detail
      const prompt = detail?.prompt
      if (!prompt || typeof prompt !== "string") return
      setOpen(true)
      // Defer slightly so the panel mounts before send() touches messages.
      setTimeout(() => { void send(prompt) }, 50)
    }
    window.addEventListener("nova:run-prompt", onRunPrompt as EventListener)
    return () => window.removeEventListener("nova:run-prompt", onRunPrompt as EventListener)
  }, [send])

  // ── Attachment upload helpers (F6 — 2026-04-30) ────────────────────
  // Client-side fast-fail before the network round-trip. The server
  // re-validates on /api/nova/files (defense in depth) — this is purely
  // UX so users see "rejected" instantly without waiting on Vercel Blob.
  const SAFE_CLIENT_MIMES = new Set([
    "image/png", "image/jpeg", "image/webp", "image/gif",
    "application/pdf",
    "text/plain", "text/markdown", "text/csv", "application/json",
  ])
  const MAX_BYTES_CLIENT = 5 * 1024 * 1024
  const MAX_TURN_FILES = 3

  const uploadFile = useCallback(async (file: File) => {
    // Pre-check (server re-validates regardless).
    if (!SAFE_CLIENT_MIMES.has(file.type)) {
      setAttachments(prev => [...prev, {
        localKey: `err-${Date.now()}-${Math.random()}`,
        filename: file.name, mimeType: file.type, sizeBytes: file.size,
        state: "error",
        error: "Type not allowed (only PNG/JPG/WebP/GIF, PDF, .txt/.md/.csv/.json).",
      }])
      return
    }
    if (file.size > MAX_BYTES_CLIENT) {
      setAttachments(prev => [...prev, {
        localKey: `err-${Date.now()}-${Math.random()}`,
        filename: file.name, mimeType: file.type, sizeBytes: file.size,
        state: "error",
        error: `Too large (max ${MAX_BYTES_CLIENT / 1024 / 1024} MB).`,
      }])
      return
    }
    if (!activeWsId) {
      setAttachments(prev => [...prev, {
        localKey: `err-${Date.now()}-${Math.random()}`,
        filename: file.name, mimeType: file.type, sizeBytes: file.size,
        state: "error", error: "No active workspace yet — try again in a moment.",
      }])
      return
    }

    const localKey = `up-${Date.now()}-${Math.random()}`
    setAttachments(prev => {
      // Cap at MAX_TURN_FILES — older slots get bumped if user adds more.
      const next = [...prev, {
        localKey, filename: file.name, mimeType: file.type,
        sizeBytes: file.size, state: "uploading" as const,
      }]
      return next.slice(-MAX_TURN_FILES)
    })

    try {
      const fd = new FormData()
      fd.append("workspaceId", activeWsId)
      if (projectId) fd.append("projectId", projectId)
      fd.append("file", file)
      const res = await fetch("/api/nova/files", { method: "POST", body: fd })
      if (!res.ok) {
        const msg = await res.json().catch(() => ({ error: res.statusText }))
        setAttachments(prev => prev.map(a =>
          a.localKey === localKey
            ? { ...a, state: "error", error: msg.error || `Upload failed (${res.status})` }
            : a,
        ))
        return
      }
      const data = await res.json() as { file: { id: string; filename: string; mimeType: string; sizeBytes: number; url: string } }
      setAttachments(prev => prev.map(a =>
        a.localKey === localKey
          ? { ...a, id: data.file.id, blobUrl: data.file.url, state: "ready" }
          : a,
      ))
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Upload failed"
      setAttachments(prev => prev.map(a =>
        a.localKey === localKey ? { ...a, state: "error", error: msg } : a,
      ))
    }
  }, [activeWsId, projectId])

  const onPickFiles = useCallback((files: FileList | null) => {
    if (!files) return
    Array.from(files).forEach(f => { void uploadFile(f) })
    // Reset the native input value so picking the same file twice still fires onChange.
    if (fileInputRef.current) fileInputRef.current.value = ""
  }, [uploadFile])

  const removeAttachment = useCallback(async (localKey: string) => {
    const att = attachments.find(a => a.localKey === localKey)
    setAttachments(prev => prev.filter(a => a.localKey !== localKey))
    // If it had been successfully uploaded, soft-delete server-side too.
    if (att?.state === "ready" && att.id) {
      void fetch(`/api/nova/files/${att.id}`, { method: "DELETE" }).catch(() => null)
    }
  }, [attachments])

  // canSend: either non-empty text OR at least one ready attachment.
  // Loading + any in-flight upload blocks send to prevent partial turns.
  const hasUploadingFile = attachments.some(a => a.state === "uploading")
  const hasReadyAttachment = attachments.some(a => a.state === "ready")
  const canSend = !loading && !hasUploadingFile && (input.trim().length > 0 || hasReadyAttachment)

  return (
    <>
      {/* ── Trigger button — premium */}
      <button
        onClick={() => setOpen(o => !o)}
        title="Nova AI (⌘⇧A)"
        style={{
          position: "relative", display: "flex", alignItems: "center", gap: 7,
          padding: "7px 14px", borderRadius: 10,
          border: `1px solid ${open ? "#FF7A0050" : "var(--border)"}`,
          backgroundColor: open ? "#FF7A0012" : "var(--card)",
          boxShadow: open ? "0 0 12px rgba(255,122,0,0.15)" : "none",
          cursor: "pointer", transition: "all 0.18s",
        }}
        onMouseEnter={e => { if (!open) { e.currentTarget.style.borderColor = "#FF7A0040"; e.currentTarget.style.boxShadow = "0 0 12px rgba(255,122,0,0.1)" } }}
        onMouseLeave={e => { if (!open) { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.boxShadow = "none" } }}
      >
        <BrainCircuit style={{ width: 15, height: 15, color: "#FF7A00" }} />
        <span style={{ fontSize: 12, fontWeight: 700, color: open ? "#FF7A00" : "var(--fg)" }}>AI</span>
        <span style={{ width: 6, height: 6, borderRadius: "50%", backgroundColor: "#FF7A00", animation: "aiPulse 2s ease-in-out infinite" }} />
      </button>

      {/* Backdrop */}
      {open && (
        <div onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 499, backgroundColor: "rgba(0,0,0,0.15)", backdropFilter: "blur(3px)" }} />
      )}

      {/* ── Panel
          Pre-fix (2026-04-30): width was a hardcoded 420px with `right: 0`
          — on any viewport <420px (iPhone SE 320, iPhone 12 mini 375,
          iPhone 14 Pro 393, even iPhone 16 Pro 402) the panel extended
          27-100px off the LEFT edge of the screen. Buttons + labels on
          the left side were literally rendered outside the viewport and
          clipped (visible in the user's screenshot — "ICK ACTIONS",
          "Run research", "Write feature specs" etc all had left edges
          chopped).
          Fix: cap the rendered width at 100vw on small screens via
          `min(420px, 100vw)` — full-screen on phones, original 420px
          slide-over on tablets+. */}
      <div style={{
        position: "fixed", top: 0, right: 0, bottom: 0,
        width: "min(420px, 100vw)",
        backgroundColor: "var(--card)",
        borderLeft: "1px solid var(--border)",
        display: "flex", flexDirection: "column",
        zIndex: 500,
        transform: open ? "translateX(0)" : "translateX(100%)",
        transition: "transform 0.28s cubic-bezier(0.22,1,0.36,1)",
        boxShadow: open ? "-12px 0 48px rgba(0,0,0,0.12)" : "none",
      }}>

        {/* ── Premium Header */}
        <div style={{
          backgroundColor: "var(--card)",
          padding: "14px 16px",
          borderBottom: "1px solid var(--border)",
          flexShrink: 0,
          position: "relative",
          overflow: "hidden",
        }}>
          <div style={{ position: "absolute", top: -20, right: -20, width: 80, height: 80, borderRadius: "50%", background: "radial-gradient(circle, rgba(255,122,0,0.08), transparent 70%)", pointerEvents: "none" }} />
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", position: "relative" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <NovaAvatar size={34} />
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <p style={{ fontSize: 14, fontWeight: 800, color: "var(--fg)", lineHeight: 1.2 }}>Nova</p>
                  {/* Build identifier — green pill when v2 streaming is live, neutral otherwise */}
                  <span
                    title={v2Enabled
                      ? `Nova v${NOVA_V2_VERSION} — v2 streaming enabled (${v2Reason}). 22 tools, pending changes, sub-agents available.`
                      : `Nova v1 (legacy intent router). v3.4.0 build present but feature flag is off.`}
                    style={{
                      fontSize: 9, fontWeight: 700, padding: "1px 6px", borderRadius: 99,
                      backgroundColor: v2Enabled ? "rgba(16,185,129,0.10)" : "#FF7A0015",
                      color:           v2Enabled ? "#059669"               : "#FF7A00",
                      border:          v2Enabled ? "1px solid rgba(16,185,129,0.30)" : "1px solid #FF7A0025",
                      fontFamily: "ui-monospace, monospace",
                    }}
                  >
                    {v2Enabled ? `v${NOVA_V2_VERSION} · v2` : "AI"}
                  </span>
                </div>
                <p style={{ fontSize: 10, color: "var(--muted-fg)", lineHeight: 1.2, marginTop: 1 }}>
                  {projectId ? "Your product architect" : "AI Product Architect"}
                </p>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              {/* History */}
              <button
                onClick={() => setShowHistory(h => !h)}
                style={{
                  display: "flex", alignItems: "center", gap: 4, padding: "5px 9px", borderRadius: 7,
                  border: `1px solid ${showHistory ? "#E86E00" : "var(--border)"}`,
                  backgroundColor: showHistory ? "#E86E0012" : "var(--bg)",
                  cursor: "pointer", fontSize: 11, fontWeight: 500,
                  color: showHistory ? "#E86E00" : "var(--muted-fg)",
                  transition: "all 0.15s",
                }}
              >
                <Clock style={{ width: 11, height: 11 }} />
                History
              </button>
              {/* New chat */}
              <button
                onClick={startNewChat}
                title="New chat"
                style={{ display: "flex", alignItems: "center", padding: "5px 7px", borderRadius: 7, border: "1px solid var(--border)", backgroundColor: "var(--bg)", cursor: "pointer", color: "var(--muted-fg)", transition: "all 0.12s" }}
              >
                <Plus style={{ width: 14, height: 14 }} />
              </button>
              {/* Close */}
              <button
                onClick={() => setOpen(false)}
                style={{ display: "flex", alignItems: "center", padding: "5px 7px", borderRadius: 7, border: "none", backgroundColor: "transparent", cursor: "pointer", color: "var(--muted-fg)" }}
              >
                <X style={{ width: 14, height: 14 }} />
              </button>
            </div>
          </div>
        </div>

        {/* ── No-project hint ──
            Pre-A2 the banner said "general questions still work" but the
            backend actually rejected with 400 (projectId required). Now
            casual chat is wired (no tools, no project memory). Banner
            re-worded to match reality. */}
        {!projectId && !showHistory && (
          <div style={{ padding: "8px 14px", backgroundColor: "#fffbeb", borderBottom: "1px solid #fde68a", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            <AlertCircle style={{ width: 12, height: 12, color: "#d97706", flexShrink: 0 }} />
            <p style={{ fontSize: 11, color: "#92400e" }}>Casual mode — chat freely. Open a project to run generation commands.</p>
          </div>
        )}

        {/* ── History view */}
        {showHistory ? (
          <div style={{ flex: 1, overflowY: "auto", padding: "12px" }}>
            <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--muted-fg)", marginBottom: 8 }}>
              {convs.length} conversation{convs.length !== 1 ? "s" : ""}
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {convs.map(c => (
                <div
                  key={c.id}
                  onClick={() => { setActiveId(c.id); setShowHistory(false) }}
                  style={{
                    display: "flex", alignItems: "center", justifyContent: "space-between",
                    padding: "10px 12px", borderRadius: 10,
                    border: `1px solid ${c.id === activeId ? "rgba(255,122,0,0.35)" : "var(--border)"}`,
                    backgroundColor: c.id === activeId ? "#FF7A0010" : "var(--bg)",
                    cursor: "pointer", transition: "all 0.12s",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    <div style={{ width: 28, height: 28, borderRadius: 7, background: c.id === activeId ? "linear-gradient(135deg,#FF7A00,#a855f7)" : "var(--muted)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <MessageSquare style={{ width: 12, height: 12, color: c.id === activeId ? "#fff" : "var(--muted-fg)" }} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <p style={{ fontSize: 12, fontWeight: 600, color: "var(--fg)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 200 }}>{c.title}</p>
                      <p style={{ fontSize: 10, color: "var(--muted-fg)" }}>{relativeTime(c.createdAt)} · {c.messages.length} msgs</p>
                    </div>
                  </div>
                  <button
                    onClick={(e) => deleteConv(c.id, e)}
                    style={{ padding: 4, borderRadius: 6, border: "none", backgroundColor: "transparent", cursor: "pointer", color: "#d4d4d8", flexShrink: 0 }}
                    onMouseEnter={e => (e.currentTarget.style.color = "#ef4444")}
                    onMouseLeave={e => (e.currentTarget.style.color = "#d4d4d8")}
                  >
                    <Trash2 style={{ width: 12, height: 12 }} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* Active conversation title */}
            {activeConv && activeConv.title !== "New conversation" && (
              <div style={{ padding: "7px 14px", borderBottom: "1px solid var(--border)", flexShrink: 0, display: "flex", alignItems: "center", gap: 6 }}>
                <MessageSquare style={{ width: 10, height: 10, color: "var(--muted-fg)" }} />
                <span style={{ fontSize: 11, color: "var(--muted-fg)", fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{activeConv.title}</span>
              </div>
            )}

            {/* ── Messages */}
            <div style={{ flex: 1, overflowY: "auto", padding: "14px", display: "flex", flexDirection: "column", gap: 14 }}>
              {activeConv?.messages.map(msg => (
                <div key={msg.id} style={{ display: "flex", gap: 9, alignItems: "flex-start" }}>
                  {msg.role === "assistant" ? <NovaAvatar size={26} /> : <UserAvatar size={26} />}

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{
                      padding: "10px 13px",
                      borderRadius: msg.role === "user" ? "14px 14px 4px 14px" : "14px 14px 14px 4px",
                      backgroundColor: msg.role === "user" ? "var(--muted)" : "var(--bg)",
                      border: msg.role === "assistant" ? "1px solid var(--border)" : "1px solid transparent",
                      borderLeft: msg.role === "assistant" ? "3px solid #FF7A0030" : undefined,
                      fontSize: 13, color: "var(--fg)", lineHeight: 1.7,
                      // Assistant messages render markdown (headings, bold, code,
                      // lists, links). User messages stay plain so any literal
                      // backticks / asterisks they type render as typed.
                      whiteSpace: msg.role === "user" ? "pre-wrap" : undefined,
                      wordBreak: "break-word",
                    }}>
                      {msg.role === "assistant"
                        ? <ChatMarkdown text={msg.text} />
                        : msg.text
                      }
                    </div>

                    {msg.executed && msg.intent && INTENT_LABELS[msg.intent] && (
                      <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 5 }}>
                        <Loader2 style={{ width: 10, height: 10, color: "#FF9A35" }} className="animate-spin" />
                        <span style={{ fontSize: 10, color: "#FF9A35", fontWeight: 600 }}>{INTENT_LABELS[msg.intent]}</span>
                        <span style={{ fontSize: 10, color: "#a1a1aa" }}>· auto-refreshing</span>
                      </div>
                    )}

                    <p style={{ fontSize: 10, color: "#d4d4d8", marginTop: 3 }}>
                      {new Date(msg.timestamp).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                </div>
              ))}

              {loading && (
                <div style={{ display: "flex", gap: 9, alignItems: "flex-start" }}>
                  <NovaAvatar size={26} />
                  <div style={{ padding: "10px 14px", borderRadius: "12px 12px 12px 4px", backgroundColor: "var(--bg)", border: "1px solid var(--border)" }}>
                    <ShiningText text="Nova is thinking…" />
                  </div>
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            {/* ── Context suggestions — based on current page */}
            {(() => {
              const currentPage = pathname.split("/").pop() ?? ""
              const pageSuggestions = PAGE_SUGGESTIONS[currentPage] ?? []
              if (pageSuggestions.length === 0) return null
              return (
                <div style={{ padding: "8px 12px 4px", borderTop: "1px solid var(--border)", flexShrink: 0 }}>
                  <p style={{ fontSize: 9, fontWeight: 700, letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--muted-fg)", marginBottom: 6 }}>Suggestions</p>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                    {pageSuggestions.map(s => (
                      <button key={s.label} onClick={() => send(s.prompt)} disabled={loading}
                        style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 10px", borderRadius: 7, backgroundColor: "var(--muted)", border: "1px solid var(--border)", fontSize: 11, fontWeight: 600, color: "var(--fg)", cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.5 : 1, transition: "all 0.12s" }}
                        onMouseEnter={e => { e.currentTarget.style.borderColor = "#FF7A0040"; e.currentTarget.style.color = "#FF7A00" }}
                        onMouseLeave={e => { e.currentTarget.style.borderColor = "var(--border)"; e.currentTarget.style.color = "var(--fg)" }}
                      >
                        <Sparkles style={{ width: 9, height: 9 }} />{s.label}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })()}

            {/* ── Quick actions ──
                Pre-fix (2026-04-30): always rendered, multi-color chips
                (cyan/purple/green/orange/etc) which competed with chat
                content for attention. User feedback: only show inside a
                project (casual chat doesn't have these tools available
                anyway), AND auto-hide by default with a reveal toggle.
                Chips now use brand orange uniformly to match Nova's identity. */}
            {projectId && (
              <div style={{ padding: "6px 12px 6px", borderTop: "1px solid var(--border)", flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => setQuickActionsOpen(o => !o)}
                  aria-expanded={quickActionsOpen}
                  aria-controls="nova-quick-actions"
                  style={{
                    display: "flex", alignItems: "center", gap: 6,
                    background: "none", border: "none", cursor: "pointer",
                    padding: "2px 0", margin: 0,
                    fontSize: 9, fontWeight: 700, letterSpacing: "0.1em",
                    textTransform: "uppercase", color: "var(--muted-fg)",
                  }}
                >
                  Quick Actions
                  <ChevronDown
                    style={{
                      width: 11, height: 11,
                      transform: quickActionsOpen ? "rotate(180deg)" : "none",
                      transition: "transform 0.18s ease",
                    }}
                  />
                </button>
                {quickActionsOpen && (
                  <div
                    id="nova-quick-actions"
                    style={{
                      display: "flex", flexWrap: "wrap", gap: 6,
                      marginTop: 8,
                      animation: "qa-fade 0.15s ease-out",
                    }}
                  >
                    {QUICK_ACTIONS.map(action => {
                      const Icon = action.icon
                      return (
                        <button
                          key={action.label}
                          onClick={() => send(v2Enabled ? action.v2Prompt : action.v1Prompt)}
                          disabled={loading}
                          className="nova-qa-chip"
                          style={{
                            display: "flex", alignItems: "center", gap: 6,
                            // Pill / chip shape — round corners + tighter vertical padding
                            padding: "6px 12px",
                            borderRadius: 999,
                            // Ghost / transparent style — no idle fill, just a subtle
                            // brand-tinted outline. Pre-fix had an 8% orange wash that
                            // "didn't look right" per user feedback (2026-04-30).
                            // Hover gets a soft fill via CSS below.
                            backgroundColor: "transparent",
                            border: "1px solid rgba(255,122,0,0.32)",
                            color: "var(--brand, #FF7A00)",
                            fontSize: 11, fontWeight: 600,
                            cursor: loading ? "not-allowed" : "pointer",
                            opacity: loading ? 0.5 : 1,
                            transition: "background-color 0.18s ease, border-color 0.18s ease, transform 0.12s ease, box-shadow 0.18s ease",
                            whiteSpace: "nowrap",
                          }}
                        >
                          <Icon style={{ width: 11, height: 11, flexShrink: 0 }} />
                          {action.label}
                        </button>
                      )
                    })}
                  </div>
                )}
                <style>{`
                  @keyframes qa-fade {
                    from { opacity: 0; transform: translateY(-2px); }
                    to   { opacity: 1; transform: translateY(0); }
                  }
                  /* Idle = transparent ghost. Hover = soft brand wash + lift.
                     Active = slightly heavier wash. Premium feel matches the
                     rest of the orange-on-dark Nova chrome. */
                  .nova-qa-chip:hover:not(:disabled) {
                    background-color: rgba(255,122,0,0.12) !important;
                    border-color: rgba(255,122,0,0.55) !important;
                    transform: translateY(-1px);
                    box-shadow: 0 4px 14px rgba(255,122,0,0.18);
                  }
                  .nova-qa-chip:active:not(:disabled) {
                    background-color: rgba(255,122,0,0.20) !important;
                    transform: translateY(0);
                    box-shadow: 0 1px 4px rgba(255,122,0,0.22);
                  }
                  .nova-qa-chip:focus-visible {
                    outline: 2px solid rgba(255,122,0,0.55);
                    outline-offset: 2px;
                  }
                `}</style>
              </div>
            )}

            {/* ── Input bar — premium */}
            <div style={{ padding: "8px 12px 10px", borderTop: "1px solid var(--border)", flexShrink: 0 }}>
              <div style={{
                display: "flex", alignItems: "flex-end", gap: 8, padding: "8px 10px 8px 14px",
                backgroundColor: "var(--bg)",
                border: "1px solid var(--border)",
                borderRadius: 14,
                transition: "border-color 0.15s",
              }}>
                {/* A textarea, not an input: anything worth asking Nova is
                    longer than one line, and a single-line field hid the start
                    of the question as soon as it scrolled. Grows with the
                    content up to six lines, then scrolls. */}
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={handleKey}
                  rows={1}
                  placeholder={v2Enabled
                    ? "Ask anything · /doctor /status /cost for diagnostics"
                    : "Ask me anything or give a command…"}
                  disabled={loading}
                  style={{
                    flex: 1, border: "none", outline: "none", fontSize: 13,
                    color: "var(--fg)", backgroundColor: "transparent",
                    resize: "none", overflowY: "auto", maxHeight: 132,
                    lineHeight: 1.5, padding: 0, fontFamily: "inherit",
                  }}
                />
                <button
                  onClick={() => send(input)}
                  disabled={!canSend}
                  style={{
                    width: 30, height: 30, borderRadius: 9, flexShrink: 0, border: "none",
                    backgroundColor: canSend ? "#E86E00" : "var(--muted)",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    cursor: canSend ? "pointer" : "not-allowed",
                    transition: "all 0.15s",
                  }}
                >
                  {loading
                    ? <Loader2 style={{ width: 13, height: 13, color: "#a1a1aa" }} className="animate-spin" />
                    : <Send style={{ width: 12, height: 12, color: canSend ? "#fff" : "#a1a1aa" }} />
                  }
                </button>
              </div>
              {/* Keyboard shortcut hint — desktop only. Phones don't have
                  ⌘ / Enter-to-send is the soft-keyboard's job; the line
                  was visual noise on mobile (user feedback 2026-04-30). */}
              <p className="nova-kbd-hint" style={{ fontSize: 10, color: "#c4c4c8", marginTop: 5, textAlign: "center" }}>
                ⌘⇧A to toggle · Enter to send
              </p>
              <style>{`
                @media (max-width: 768px) {
                  .nova-kbd-hint { display: none; }
                }
              `}</style>
            </div>
          </>
        )}
      </div>

      {/* Keyframe animations */}
      <style>{`
        @keyframes aiPulse {
          0%, 100% { opacity: 1; transform: scale(1); }
          50%       { opacity: 0.4; transform: scale(0.75); }
        }
        @keyframes dotBounce {
          0%, 80%, 100% { transform: translateY(0); opacity: 0.5; }
          40%           { transform: translateY(-5px); opacity: 1; }
        }
      `}</style>
    </>
  )
}
