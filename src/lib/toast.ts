/**
 * lib/toast.ts
 * Global toast state — framework-free, no deps.
 * Works with useSyncExternalStore for React 18 concurrent mode safety.
 */

export type ToastKind = "info" | "success" | "error" | "progress"

export interface Toast {
  id: string
  kind: ToastKind
  title: string
  message?: string
  /** 0-100, only relevant when kind === "progress" */
  progress?: number
  /** ms until auto-dismiss. 0 = never auto-dismiss */
  duration?: number
  createdAt: number
}

// ── Internal store ────────────────────────────────────────────────────────────
let toasts: Toast[] = []
let listeners: Array<() => void> = []
const timers = new Map<string, ReturnType<typeof setTimeout>>()

function emit() {
  listeners.forEach(fn => fn())
}

function getSnapshot() {
  return toasts
}

function subscribe(fn: () => void) {
  listeners.push(fn)
  return () => { listeners = listeners.filter(l => l !== fn) }
}

// ── Public API ────────────────────────────────────────────────────────────────
let counter = 0

export function toast(opts: Omit<Toast, "id" | "createdAt">): string {
  const id = `t-${Date.now()}-${++counter}`
  const entry: Toast = { ...opts, id, createdAt: Date.now(), duration: opts.duration ?? (opts.kind === "progress" ? 0 : 4000) }
  toasts = [...toasts.filter(t => t.id !== id), entry]
  emit()

  if (entry.duration && entry.duration > 0) {
    if (timers.has(id)) clearTimeout(timers.get(id)!)
    timers.set(id, setTimeout(() => dismissToast(id), entry.duration))
  }

  return id
}

export function updateToast(id: string, patch: Partial<Omit<Toast, "id" | "createdAt">>) {
  toasts = toasts.map(t => t.id === id ? { ...t, ...patch } : t)
  emit()

  // If updated to success/error, auto-dismiss after 3s
  if (patch.kind === "success" || patch.kind === "error") {
    if (timers.has(id)) clearTimeout(timers.get(id)!)
    timers.set(id, setTimeout(() => dismissToast(id), 3500))
  }
}

export function dismissToast(id: string) {
  if (timers.has(id)) clearTimeout(timers.get(id)!)
  timers.delete(id)
  toasts = toasts.filter(t => t.id !== id)
  emit()
}

export function dismissAll() {
  timers.forEach(t => clearTimeout(t))
  timers.clear()
  toasts = []
  emit()
}

export const toastStore = { subscribe, getSnapshot }
