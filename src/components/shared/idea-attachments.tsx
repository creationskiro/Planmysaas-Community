"use client"

// ────────────────────────────────────────────────────────────────────────────
// Attach files to an idea, in both places an idea gets written.
//
// Until now neither capture surface took a file, so a founder with a spec, a
// competitor teardown or a screenshot of the flow they are describing had one
// option: retype the gist into a textarea. The model then reasoned about the
// retyped gist. This hands it the source.
//
// Uploads go to the existing /api/nova/files endpoint rather than a new one —
// it already does magic-byte sniffing, an extension blocklist that survives a
// lying MIME type, a per-file cap and a per-workspace quota, and it writes the
// NovaFile row those files are read back from. A second upload path would be a
// second place for that to be got wrong.
//
// `projectId` is optional because the validation surface has no project yet:
// there the file belongs to the workspace, and the project inherits it at
// promotion time through the workspace it is created in.
// ────────────────────────────────────────────────────────────────────────────

import { useCallback, useEffect, useId, useRef, useState } from "react"
import { Paperclip, X, FileText, Image as ImageIcon, Loader2, AlertCircle } from "lucide-react"
import { IDEA_ATTACHMENTS_ENABLED } from "@/lib/ai/attachment-flag"
import {
  MAX_FILE_BYTES,
  MAX_FILES_PER_TURN,
  SAFE_UPLOAD_MIMES,
} from "@/lib/nova/upload-policy"

const ACCENT = "#FF7A00"

export interface IdeaAttachment {
  id: string
  filename: string
  mimeType: string
  sizeBytes: number
}

/** The accept attribute mirrors the server's allowlist so the file picker does
 *  not offer something the upload will refuse a second later. */
const ACCEPT = [...SAFE_UPLOAD_MIMES].join(",")

function prettySize(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

export function IdeaAttachments({
  workspaceId,
  projectId,
  value,
  onChange,
  disabled = false,
}: {
  workspaceId: string
  projectId?: string | null
  value: IdeaAttachment[]
  onChange: (next: IdeaAttachment[] | ((prev: IdeaAttachment[]) => IdeaAttachment[])) => void
  disabled?: boolean
}) {
  // Off by decision — see @/lib/ai/attachment-flag. Returning null here hides
  // the control on both capture surfaces from one place, and the hooks below
  // still run in the same order on every render.
  const hidden = !IDEA_ATTACHMENTS_ENABLED

  // Held in a ref so the loader effect does not re-run every time the parent
  // hands down a new closure.
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)

  // Show what is already attached.
  //
  // This component only ever knew about files uploaded in the current session,
  // so revisiting the page showed an empty control over a workspace that
  // already held the file. A founder re-uploaded the same PDF four times
  // because nothing told them it was there — and each copy is read, and paid
  // for, on every generation.
  useEffect(() => {
    if (hidden || !workspaceId) return
    let cancelled = false
    const qs = new URLSearchParams({ workspaceId, ...(projectId ? { projectId } : {}) })
    fetch(`/api/nova/files?${qs}`)
      .then(r => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.files) return
        const existing: IdeaAttachment[] = data.files.map((f: any) => ({
          id: String(f.id), filename: String(f.filename),
          mimeType: String(f.mimeType), sizeBytes: Number(f.sizeBytes),
        }))
        // Merge rather than replace: a file uploaded a moment ago may not be in
        // this response yet, and dropping it would look like the upload failed.
        onChangeRef.current(prev => {
          const seen = new Set(prev.map(p => p.id))
          return [...prev, ...existing.filter(e => !seen.has(e.id))]
        })
      })
      .catch(() => { /* the control still works for new uploads */ })
    return () => { cancelled = true }
  }, [hidden, workspaceId, projectId])

  const remaining = MAX_FILES_PER_TURN - value.length
  const canAdd = !disabled && remaining > 0

  const upload = useCallback(async (files: File[]) => {
    if (!files.length) return
    setError(null)

    // Trim to what is left rather than uploading some and failing the rest
    // server-side, which would leave the count right and the founder confused.
    const batch = files.slice(0, Math.max(0, MAX_FILES_PER_TURN - value.length))
    if (files.length > batch.length) {
      setError(`Up to ${MAX_FILES_PER_TURN} files. The rest were skipped.`)
    }

    const accepted: IdeaAttachment[] = []
    for (const file of batch) {
      // Already here? Say so instead of storing a second copy. Every copy is
      // read, and paid for, on every generation — the same PDF four times over
      // is four times the bill for one document.
      if (value.some(v => v.filename === file.name && v.sizeBytes === file.size)) {
        setError(`${file.name} is already attached.`)
        continue
      }
      // Checked here too so an oversize file is named immediately instead of
      // after a round trip that was never going to succeed.
      if (file.size > MAX_FILE_BYTES) {
        setError(`${file.name} is ${prettySize(file.size)} — the limit is ${MAX_FILE_BYTES / 1024 / 1024} MB.`)
        continue
      }
      setBusy(n => n + 1)
      try {
        const form = new FormData()
        form.append("workspaceId", workspaceId)
        if (projectId) form.append("projectId", projectId)
        form.append("file", file)
        const res = await fetch("/api/nova/files", { method: "POST", body: form })
        const data = await res.json().catch(() => null)
        if (!res.ok) {
          setError(data?.error ?? `Could not attach ${file.name}.`)
          continue
        }
        accepted.push({
          id:        String(data?.id ?? data?.file?.id ?? ""),
          filename:  String(data?.filename ?? data?.file?.filename ?? file.name),
          mimeType:  String(data?.mimeType ?? data?.file?.mimeType ?? file.type),
          sizeBytes: Number(data?.sizeBytes ?? data?.file?.sizeBytes ?? file.size),
        })
      } catch {
        setError(`Could not reach the server while attaching ${file.name}.`)
      } finally {
        setBusy(n => n - 1)
      }
    }
    if (accepted.length) onChange([...value, ...accepted.filter(a => a.id)])
  }, [onChange, projectId, value, workspaceId])

  if (hidden) return null

  return (
    <div style={{ marginTop: 10 }}>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        multiple
        accept={ACCEPT}
        disabled={!canAdd}
        onChange={(e) => {
          upload(Array.from(e.target.files ?? []))
          // Reset so picking the same file twice still fires a change.
          if (inputRef.current) inputRef.current.value = ""
        }}
        style={{ display: "none" }}
      />

      <div
        onDragOver={(e) => { if (canAdd) { e.preventDefault(); setDragging(true) } }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          if (!canAdd) return
          e.preventDefault()
          setDragging(false)
          upload(Array.from(e.dataTransfer.files ?? []))
        }}
        style={{
          display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap",
          padding: "9px 12px", borderRadius: 10,
          border: `1px dashed ${dragging ? ACCENT : "var(--border)"}`,
          background: dragging ? "rgba(255,122,0,0.06)" : "transparent",
          transition: "border-color .15s, background .15s",
        }}
      >
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={!canAdd}
          style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            padding: "6px 11px", borderRadius: 8,
            border: "1px solid var(--border)", background: "var(--card)",
            color: canAdd ? "var(--fg)" : "var(--muted-fg)",
            fontSize: 12.5, fontWeight: 600, fontFamily: "inherit",
            cursor: canAdd ? "pointer" : "not-allowed",
          }}
        >
          {busy > 0 ? <Loader2 size={13} className="animate-spin" /> : <Paperclip size={13} />}
          {busy > 0 ? "Attaching…" : "Attach files"}
        </button>

        <span style={{ fontSize: 11.5, color: "var(--muted-fg)", lineHeight: 1.5 }}>
          {remaining > 0
            ? `Specs, screenshots, competitor notes — PDF, image, text or CSV, up to ${MAX_FILE_BYTES / 1024 / 1024} MB each. The report reads them.`
            : `Attachment limit reached (${MAX_FILES_PER_TURN}).`}
        </span>
      </div>

      {value.length > 0 && (
        <ul style={{ listStyle: "none", margin: "8px 0 0", padding: 0, display: "flex", flexWrap: "wrap", gap: 7 }}>
          {value.map((f) => {
            const isImage = f.mimeType.startsWith("image/")
            return (
              <li
                key={f.id}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 7,
                  padding: "5px 8px 5px 10px", borderRadius: 999,
                  border: "1px solid var(--border)", background: "var(--card)",
                  maxWidth: "100%",
                }}
              >
                {isImage
                  ? <ImageIcon size={12} style={{ color: ACCENT, flexShrink: 0 }} />
                  : <FileText size={12} style={{ color: ACCENT, flexShrink: 0 }} />}
                <span style={{
                  fontSize: 12, color: "var(--fg)", fontWeight: 500,
                  overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                  maxWidth: 190,
                }}>
                  {f.filename}
                </span>
                <span style={{ fontSize: 11, color: "var(--muted-fg)", flexShrink: 0 }}>
                  {prettySize(f.sizeBytes)}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    // Drop it from the list first so the click feels immediate,
                    // then delete it for real. Removing it only from local
                    // state left the file in the workspace, where the next
                    // page load found it again and every generation kept
                    // paying to read it.
                    onChange(prev => (Array.isArray(prev) ? prev : value).filter(v => v.id !== f.id))
                    const res = await fetch(`/api/nova/files/${f.id}`, { method: "DELETE" }).catch(() => null)
                    if (!res || !res.ok) {
                      setError(`Couldn't remove ${f.filename} — it may reappear on reload.`)
                    }
                  }}
                  aria-label={`Remove ${f.filename}`}
                  disabled={disabled}
                  style={{
                    display: "inline-flex", alignItems: "center", justifyContent: "center",
                    width: 18, height: 18, borderRadius: "50%", flexShrink: 0,
                    border: "none", background: "none", cursor: disabled ? "not-allowed" : "pointer",
                    color: "var(--muted-fg)",
                  }}
                >
                  <X size={11} />
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {error && (
        <div role="alert" style={{
          display: "flex", alignItems: "flex-start", gap: 7,
          marginTop: 8, fontSize: 12, color: "#ef4444", lineHeight: 1.5,
        }}>
          <AlertCircle size={13} style={{ marginTop: 1, flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}
    </div>
  )
}
