"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { AlertCircle, Check, Loader2 } from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"
import { ProjectBriefEditor } from "@/components/project-brief/project-brief-editor"
import { briefFormFromIdea, type BriefFormValue } from "@/lib/project-brief/form"

const SAVE_DEBOUNCE_MS = 1200

type SaveState = "idle" | "saving" | "saved" | "error"

function SaveBadge({ state }: { state: SaveState }) {
  if (state === "idle") return null
  const map = {
    saving: { text: "Saving…", Icon: Loader2, cls: "text-muted-foreground", spin: true },
    saved:  { text: "Saved", Icon: Check, cls: "text-[var(--success)]", spin: false },
    error:  { text: "Save failed — keep editing to retry", Icon: AlertCircle, cls: "text-destructive", spin: false },
  }[state]
  return (
    <span role="status" className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${map.cls}`}>
      <map.Icon className={`h-3.5 w-3.5 ${map.spin ? "animate-spin" : ""}`} /> {map.text}
    </span>
  )
}

export default function BriefClient({ projectId }: { projectId: string }) {
  const [form, setForm] = useState<BriefFormValue | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [save, setSave] = useState<SaveState>("idle")
  const lastSaved = useRef("")
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inflight = useRef<AbortController | null>(null)

  useEffect(() => {
    const ctrl = new AbortController()
    fetch(`/api/projects/${projectId}/idea`, { signal: ctrl.signal })
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((idea: Record<string, unknown>) => {
        const f = briefFormFromIdea(idea)
        lastSaved.current = JSON.stringify(f)
        setForm(f)
      })
      .catch(err => { if (!ctrl.signal.aborted) setLoadError((err as Error).message) })
    return () => ctrl.abort()
  }, [projectId])

  const persist = useCallback(async (f: BriefFormValue) => {
    inflight.current?.abort()
    const ctrl = new AbortController()
    inflight.current = ctrl
    setSave("saving")
    try {
      const res = await fetch(`/api/projects/${projectId}/idea`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(f), signal: ctrl.signal,
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      lastSaved.current = JSON.stringify(f)
      setSave("saved")
      window.setTimeout(() => setSave(s => (s === "saved" ? "idle" : s)), 1800)
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") setSave("error")
    }
  }, [projectId])

  // Autosave after a pause, like the rest of the project pages.
  useEffect(() => {
    if (!form || JSON.stringify(form) === lastSaved.current) return
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => persist(form), SAVE_DEBOUNCE_MS)
    return () => { if (timer.current) clearTimeout(timer.current) }
  }, [form, persist])

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background">
      <PageHeader
        title="Project brief"
        description="The decisions your blueprint is built on. Changing them marks the plan out of date — Generate All rebuilds what depends on them."
        action={<SaveBadge state={save} />}
      />
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto w-full max-w-3xl">
          {loadError ? (
            <p role="alert" className="text-[13px] text-destructive">Could not load the brief ({loadError}). Refresh to try again.</p>
          ) : !form ? (
            <p className="inline-flex items-center gap-2 text-[13px] text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading the brief…</p>
          ) : (
            <ProjectBriefEditor value={form} onChange={setForm} />
          )}
        </div>
      </div>
    </div>
  )
}
