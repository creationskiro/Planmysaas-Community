"use client"

/**
 * components/shared/confirm-dialog.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * The product-side replacement for `window.confirm()` and `window.alert()`.
 *
 * Why those had to go, in the app and not only in admin:
 *   • They block the main thread, so React stops rendering — a background save
 *     finishing mid-dialog paints only after the user answers.
 *   • They cannot be styled, cannot show consequences, and cannot ask for a
 *     reason, so every destructive action looked identical and unrecorded.
 *   • On mobile they render as a browser-chrome sheet with the origin in bold,
 *     which reads like a security prompt rather than part of the product.
 *   • Some browsers suppress repeated dialogs — the second confirm in a flow
 *     silently returns false, cancelling an action the user never saw.
 *
 * The API stays as easy as the thing it replaces:
 *
 *     if (!(await confirmAction({ title: "Delete routine?" })).confirmed) return
 *
 * Built on the Radix dialog primitive, so focus trapping, Escape, scroll lock,
 * `aria-modal` and the labelled title come from a maintained implementation
 * rather than hand-rolled listeners.
 *
 * Extras worth using on anything destructive:
 *   • `details`        — the consequences, as short bullets. Users read three
 *                        bullets; they do not read a paragraph.
 *   • `typeToConfirm`  — the name has to be typed. Use for irreversible things.
 *   • `requireReason`  — captures a reason string the caller can send to the
 *                        API so the audit trail carries the "why".
 *   • `recoveryNote`   — states how long something can be restored, because
 *                        "this cannot be undone" and "recoverable for 30 days"
 *                        deserve different amounts of hesitation.
 *
 * Mounted once per app shell as <ConfirmDialogHost />.
 */

import * as React from "react"
import { AlertTriangle } from "lucide-react"

import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"

export interface ConfirmOptions {
  /** The question or the action, in the user's words. Keep it short. */
  title: string
  /** One or two sentences on what happens. Optional when the title says it all. */
  description?: string
  /** Consequences as bullets — what changes, what stops, what is kept. */
  details?: string[]
  /** Verb for the confirm button ("Delete routine", "Disconnect"). Defaults to "Confirm". */
  confirmLabel?: string
  cancelLabel?: string
  /** "danger" turns the confirm button destructive and focuses Cancel first. */
  tone?: "default" | "danger"
  /** Exact text the user must type before Confirm unlocks. Case-insensitive. */
  typeToConfirm?: string
  /** Ask for a reason. Pass an object to change the label or minimum length. */
  requireReason?: boolean | { label?: string; placeholder?: string; minLength?: number }
  /** e.g. "Restorable for 30 days" — shown beside the buttons. */
  recoveryNote?: string
  /** Ask for a value. Replaces window.prompt(); the value comes back on the result. */
  input?: {
    label: string
    placeholder?: string
    defaultValue?: string
    /** Multi-line answers (a note, a reason) get a textarea. */
    multiline?: boolean
    /** Blocks Confirm until something is typed. Default false — an optional note stays optional. */
    required?: boolean
    /** Masks the value, for secrets. */
    secret?: boolean
  }
}

export interface ConfirmResult {
  confirmed: boolean
  /** Trimmed reason when requireReason was set. */
  reason?: string
  /** Trimmed value when `input` was set. */
  value?: string
}

interface AlertOptions {
  title: string
  description?: string
  details?: string[]
  okLabel?: string
  tone?: "default" | "danger"
}

type Request =
  & ConfirmOptions
  & { id: number; kind: "confirm" | "alert"; resolve: (result: ConfirmResult) => void }

/* ── Store ──────────────────────────────────────────────────────────────────
   A module-level queue rather than a context provider: any module — including
   ones outside the React tree, like an API error handler — can raise a dialog,
   and two dialogs raised in the same tick queue instead of racing. */

let queue: Request[] = []
let nextId = 0
const listeners = new Set<() => void>()
const SERVER_SNAPSHOT: Request[] = []

function emit() { for (const l of listeners) l() }
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
function snapshot() { return queue }

function enqueue(kind: Request["kind"], opts: ConfirmOptions): Promise<ConfirmResult> {
  return new Promise<ConfirmResult>(resolve => {
    queue = [...queue, { ...opts, kind, id: ++nextId, resolve }]
    emit()
  })
}

/** Ask before doing something. Resolves when the user answers. */
export function confirmAction(opts: ConfirmOptions): Promise<ConfirmResult> {
  return enqueue("confirm", opts)
}

/**
 * Tell the user something they must acknowledge. For anything they do not have
 * to acknowledge, use a toast — a dialog interrupts, a toast informs.
 */
export function alertDialog(opts: AlertOptions): Promise<void> {
  return enqueue("alert", { ...opts, confirmLabel: opts.okLabel ?? "OK" }).then(() => undefined)
}

/**
 * Ask for one value. The replacement for window.prompt(), which cannot be
 * styled, cannot explain itself, and is blocked outright by some browsers.
 */
export function promptDialog(
  opts: Omit<ConfirmOptions, "input"> & { input: NonNullable<ConfirmOptions["input"]> },
): Promise<ConfirmResult> {
  return enqueue("confirm", opts)
}

/* ── Host ─────────────────────────────────────────────────────────────────── */

export function ConfirmDialogHost() {
  const items = React.useSyncExternalStore(subscribe, snapshot, () => SERVER_SNAPSHOT)
  const current = items[0]

  const [typed, setTyped] = React.useState("")
  const [reason, setReason] = React.useState("")
  const [value, setValue] = React.useState("")
  const cancelRef = React.useRef<HTMLButtonElement>(null)
  const confirmRef = React.useRef<HTMLButtonElement>(null)
  const typeRef = React.useRef<HTMLInputElement>(null)
  const inputRef = React.useRef<HTMLInputElement & HTMLTextAreaElement>(null)

  // Each dialog starts from empty inputs; queued dialogs must not inherit the
  // text typed into the one before.
  React.useEffect(() => {
    setTyped("")
    setReason("")
    setValue(queue[0]?.input?.defaultValue ?? "")
  }, [current?.id])

  const settle = React.useCallback((result: ConfirmResult) => {
    const item = queue[0]
    if (!item) return
    queue = queue.slice(1)
    emit()
    item.resolve(result)
  }, [])

  if (!current) return null

  const isAlert = current.kind === "alert"
  const danger = current.tone === "danger"
  const reasonCfg = typeof current.requireReason === "object" ? current.requireReason : {}
  const needsReason = Boolean(current.requireReason)
  const minReason = reasonCfg.minLength ?? 3
  const needsType = Boolean(current.typeToConfirm)
  const typeOk = !needsType || typed.trim().toLowerCase() === current.typeToConfirm!.trim().toLowerCase()
  const reasonOk = !needsReason || reason.trim().length >= minReason
  const input = current.input
  const inputOk = !input?.required || value.trim().length > 0
  const canConfirm = typeOk && reasonOk && inputOk

  function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!canConfirm) return
    settle({
      confirmed: true,
      reason: needsReason ? reason.trim() : undefined,
      value: input ? value.trim() : undefined,
    })
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => { if (!open) settle({ confirmed: false }) }}
    >
      <DialogContent
        className="sm:max-w-[460px]"
        onOpenAutoFocus={(e) => {
          // Focus the field that has to be filled; otherwise the safe button.
          // A destructive confirm should never be one stray Enter away.
          e.preventDefault()
          const target = input
            ? inputRef.current
            : needsType
              ? typeRef.current
              : (danger || isAlert ? cancelRef.current : confirmRef.current)
          target?.focus()
        }}
      >
        <form onSubmit={onSubmit}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {danger && <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />}
              <span>{current.title}</span>
            </DialogTitle>
            {current.description && (
              <DialogDescription>{current.description}</DialogDescription>
            )}
          </DialogHeader>

          {current.details && current.details.length > 0 && (
            <ul className="mt-3 space-y-1.5 rounded-[var(--radius)] border border-border bg-muted/40 p-3 text-[13px] text-muted-foreground">
              {current.details.map((d, i) => (
                <li key={i} className="flex gap-2">
                  <span aria-hidden="true" className="select-none text-muted-foreground/70">·</span>
                  <span>{d}</span>
                </li>
              ))}
            </ul>
          )}

          {input && (
            <div className="mt-4 space-y-1.5">
              <Label htmlFor="confirm-input">{input.label}</Label>
              {input.multiline ? (
                <Textarea
                  id="confirm-input"
                  ref={inputRef}
                  rows={3}
                  value={value}
                  onChange={e => setValue(e.target.value)}
                  placeholder={input.placeholder}
                />
              ) : (
                <Input
                  id="confirm-input"
                  ref={inputRef}
                  type={input.secret ? "password" : "text"}
                  value={value}
                  onChange={e => setValue(e.target.value)}
                  placeholder={input.placeholder}
                  autoComplete={input.secret ? "new-password" : "off"}
                  spellCheck={false}
                />
              )}
              {!input.required && (
                <p className="text-xs text-muted-foreground">Optional — leave empty to skip.</p>
              )}
            </div>
          )}

          {needsType && (
            <div className="mt-4 space-y-1.5">
              <Label htmlFor="confirm-type">
                Type <span className="font-semibold text-foreground">{current.typeToConfirm}</span> to continue
              </Label>
              <Input
                id="confirm-type"
                ref={typeRef}
                value={typed}
                onChange={e => setTyped(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={typed.length > 0 && !typeOk}
              />
            </div>
          )}

          {needsReason && (
            <div className="mt-4 space-y-1.5">
              <Label htmlFor="confirm-reason">{reasonCfg.label ?? "Reason"}</Label>
              <Textarea
                id="confirm-reason"
                rows={2}
                value={reason}
                onChange={e => setReason(e.target.value)}
                placeholder={reasonCfg.placeholder ?? "Recorded with this action"}
                aria-describedby="confirm-reason-hint"
              />
              <p id="confirm-reason-hint" className="text-xs text-muted-foreground">
                At least {minReason} characters. Stored with the action.
              </p>
            </div>
          )}

          <DialogFooter className="mt-5 items-center gap-2 sm:justify-between">
            <p className="text-xs text-muted-foreground sm:mr-auto">
              {current.recoveryNote ?? (danger && !isAlert ? "This cannot be undone." : "")}
            </p>
            <div className="flex gap-2">
              {!isAlert && (
                <Button
                  ref={cancelRef}
                  type="button"
                  variant="outline"
                  onClick={() => settle({ confirmed: false })}
                >
                  {current.cancelLabel ?? "Cancel"}
                </Button>
              )}
              <Button
                ref={confirmRef}
                type="submit"
                variant={danger ? "destructive" : "default"}
                disabled={!canConfirm}
              >
                {current.confirmLabel ?? (isAlert ? "OK" : "Confirm")}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default ConfirmDialogHost
