"use client"

import { useEffect, useState } from "react"
import {
  AlertCircle, Check, Copy, ExternalLink, Eye, Loader2, Lock, RefreshCcw, Share2, X,
} from "lucide-react"
import { motion, AnimatePresence } from "motion/react"

/**
 * ShareDialogV2 — premium modal for share-link management.
 *
 * Mirrors the legacy ShareButton API surface:
 *   GET    /api/ideas/[id]/share — load current state
 *   POST   /api/ideas/[id]/share — enable / rotate token / set password
 *   DELETE /api/ideas/[id]/share — disable + invalidate token
 *
 * Features:
 *   · Open / close (controlled)
 *   · Lazy state load on open
 *   · Enable share link CTA when disabled
 *   · Show URL + copy button + open-in-new-tab + view-count when enabled
 *   · Rotate token (invalidates old URL)
 *   · Set / remove password gate
 *   · Disable share entirely
 *   · Premium glass + brand-orange accents matching admin/manager/chat
 */

interface ShareState {
  enabled:     boolean
  url:         string | null
  hasPassword: boolean
  views:       number
}

interface Props {
  ideaId: string
  open:   boolean
  onClose: () => void
}

export function ShareDialogV2({ ideaId, open, onClose }: Props) {
  const [state, setState]       = useState<ShareState | null>(null)
  const [busy, setBusy]         = useState(false)
  const [pwInput, setPwInput]   = useState("")
  const [copied, setCopied]     = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setCopied(false)
    setPwInput("")
    setErrorMsg(null)
    void loadState()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ideaId])

  // Esc to close
  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onClose])

  async function loadState() {
    setBusy(true)
    setErrorMsg(null)
    try {
      const res  = await fetch(`/api/ideas/${ideaId}/share`)
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error ?? "Failed to load share state")
      setState({
        enabled:     !!json.enabled,
        url:         json.url ?? null,
        hasPassword: !!json.hasPassword,
        views:       Number(json.views) || 0,
      })
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load")
    } finally {
      setBusy(false)
    }
  }

  async function enableOrUpdate(opts: { rotate?: boolean; password?: string | null } = {}) {
    setBusy(true)
    setErrorMsg(null)
    try {
      const body: Record<string, unknown> = {}
      if (opts.rotate) body.rotate = true
      if (opts.password !== undefined) body.password = opts.password
      const res  = await fetch(`/api/ideas/${ideaId}/share`, {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify(body),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json?.error ?? "Share update failed")
      setState({
        enabled:     !!json.enabled,
        url:         json.url ?? null,
        hasPassword: !!json.hasPassword,
        views:       state?.views ?? 0,
      })
      if (opts.password !== undefined) setPwInput("")
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Update failed")
    } finally {
      setBusy(false)
    }
  }

  async function disable() {
    setBusy(true)
    setErrorMsg(null)
    try {
      const res = await fetch(`/api/ideas/${ideaId}/share`, { method: "DELETE" })
      if (!res.ok) throw new Error("Disable failed")
      setState((s) => s ? { ...s, enabled: false } : s)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Disable failed")
    } finally {
      setBusy(false)
    }
  }

  async function copyUrl() {
    if (!state?.url) return
    try {
      await navigator.clipboard.writeText(state.url)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setErrorMsg("Couldn't copy — select and copy manually.")
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          onClick={onClose}
        >
          {/* Backdrop with blur */}
          <div
            className="absolute inset-0 bg-foreground/40 backdrop-blur-sm"
            aria-hidden
          />
          {/* Dialog */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-dialog-title"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-border/60 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/[0.08] text-primary">
                  <Share2 className="h-3.5 w-3.5" />
                </div>
                <h3 id="share-dialog-title" className="text-[14px] font-semibold tracking-tight text-foreground">
                  Share validation report
                </h3>
              </div>
              <button
                onClick={onClose}
                aria-label="Close"
                className="rounded-md p-1 text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5">
              {busy && state == null ? (
                <div className="flex items-center justify-center py-6 text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              ) : (
                <>
                  {errorMsg && (
                    <div className="mb-3 flex items-start gap-1.5 rounded-md border border-red-500/30 bg-red-500/[0.05] p-2.5 text-[12px] text-red-700">
                      <AlertCircle className="mt-0.5 h-3 w-3 flex-shrink-0" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  {!state?.enabled ? (
                    // Disabled — show enable CTA
                    <div className="text-center">
                      <p className="mx-auto mb-3 max-w-xs text-[13px] leading-snug text-muted-foreground">
                        Generate a public share link so investors, co-founders, or friends can read your report without signing in.
                      </p>
                      <button
                        onClick={() => enableOrUpdate()}
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/[0.08] px-5 py-2 text-sm font-semibold text-primary transition hover:bg-primary/[0.16] disabled:opacity-60"
                      >
                        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Share2 className="h-3.5 w-3.5" />}
                        Enable share link
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {/* URL row */}
                      <div>
                        <label className="mb-1 block text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                          Public link
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            readOnly
                            value={state.url ?? ""}
                            className="flex-1 rounded-md border border-border bg-muted/30 px-3 py-2 font-mono text-[11.5px] text-foreground/85 focus:outline-none focus:ring-2 focus:ring-ring"
                          />
                          <button
                            onClick={copyUrl}
                            className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-3 py-1.5 text-[11px] font-medium text-foreground/80 transition hover:border-primary/30 hover:bg-primary/[0.06] hover:text-primary"
                            title="Copy URL"
                          >
                            {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                            {copied ? "Copied" : "Copy"}
                          </button>
                          {state.url && (
                            <a
                              href={state.url}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="rounded-full border border-border bg-muted/40 p-1.5 text-foreground/80 transition hover:border-primary/30 hover:bg-primary/[0.06] hover:text-primary"
                              title="Open in new tab"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                        <div className="mt-1.5 flex items-center gap-2 text-[10.5px] text-muted-foreground">
                          <span className="inline-flex items-center gap-0.5">
                            <Eye className="h-2.5 w-2.5" />
                            {state.views} view{state.views !== 1 ? "s" : ""}
                          </span>
                          {state.hasPassword && (
                            <span className="inline-flex items-center gap-0.5">
                              <Lock className="h-2.5 w-2.5" />
                              Password-protected
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Password row */}
                      <div>
                        <label className="mb-1 block text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                          {state.hasPassword ? "Change password" : "Add password"}
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="password"
                            placeholder={state.hasPassword ? "Enter new password" : "Optional password"}
                            value={pwInput}
                            onChange={(e) => setPwInput(e.target.value)}
                            className="flex-1 rounded-md border border-border bg-background px-3 py-2 text-[12px] text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-ring"
                          />
                          <button
                            onClick={() => enableOrUpdate({ password: pwInput || null })}
                            disabled={busy}
                            className="rounded-full border border-border bg-muted/40 px-3 py-2 text-[11px] font-medium text-foreground/80 transition hover:border-primary/30 hover:bg-primary/[0.06] hover:text-primary disabled:opacity-60"
                          >
                            {pwInput ? "Set" : "Remove"}
                          </button>
                        </div>
                      </div>

                      {/* Actions row */}
                      <div className="flex items-center gap-1.5 border-t border-border/60 pt-3">
                        <button
                          onClick={() => enableOrUpdate({ rotate: true })}
                          disabled={busy}
                          className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-3 py-1.5 text-[11px] font-medium text-foreground/75 transition hover:border-primary/30 hover:bg-primary/[0.06] hover:text-primary disabled:opacity-60"
                          title="Generate a new URL — old one stops working"
                        >
                          <RefreshCcw className="h-3 w-3" />
                          Rotate URL
                        </button>
                        <button
                          onClick={disable}
                          disabled={busy}
                          className="ml-auto inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/[0.05] px-3 py-1.5 text-[11px] font-medium text-red-700 transition hover:bg-red-500/[0.10] disabled:opacity-60"
                        >
                          Disable share
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
