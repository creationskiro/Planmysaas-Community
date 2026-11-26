"use client"

import { useSyncExternalStore, useCallback } from "react"
import { toastStore, dismissToast, Toast } from "@/lib/toast"
import { CheckCircle2, XCircle, AlertCircle, Info, X } from "lucide-react"

// ── Icon per kind ─────────────────────────────────────────────────────────────
function ToastIcon({ kind }: { kind: Toast["kind"] }) {
  // Pass only width/height as props — flexShrink must stay inside style only
  const dims = { width: 16, height: 16 }
  const iconStyle = { flexShrink: 0 }
  if (kind === "success")  return <CheckCircle2 {...dims} style={{ ...iconStyle, color: "#16a34a" }} />
  if (kind === "error")    return <XCircle      {...dims} style={{ ...iconStyle, color: "#dc2626" }} />
  if (kind === "progress") return (
    <svg {...dims} style={{ ...iconStyle, color: "#FF7A00" }} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
      <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" strokeLinecap="round" />
    </svg>
  )
  return <Info {...dims} style={{ ...iconStyle, color: "#FF7A00" }} />
}

// ── Border accent colour ──────────────────────────────────────────────────────
function accentColor(kind: Toast["kind"]) {
  if (kind === "success")  return "#16a34a"
  if (kind === "error")    return "#dc2626"
  if (kind === "progress") return "#FF7A00"
  return "#FF7A00"
}

// ── Single toast card ─────────────────────────────────────────────────────────
function ToastCard({ t }: { t: Toast }) {
  const accent = accentColor(t.kind)
  const isProgress = t.kind === "progress"

  return (
    <div
      role={t.kind === "error" ? "alert" : "status"}
      style={{
        position: "relative",
        display: "flex", flexDirection: "column", gap: 6,
        minWidth: 300, maxWidth: 360,
        backgroundColor: "var(--card, #ffffff)",
        border: "1px solid var(--border, #e4e4e7)",
        borderLeft: `3px solid ${accent}`,
        borderRadius: 12,
        padding: "12px 14px",
        boxShadow: "0 4px 20px rgba(0,0,0,0.10), 0 1px 4px rgba(0,0,0,0.06)",
        animation: "toastIn 0.25s cubic-bezier(0.16,1,0.3,1)",
        overflow: "hidden",
      }}
    >
      {/* Header row */}
      <div style={{ display: "flex", alignItems: "flex-start", gap: 9 }}>
        <ToastIcon kind={t.kind} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: "var(--fg, #18181b)", lineHeight: 1.3 }}>{t.title}</p>
          {t.message && (
            <p style={{ fontSize: 12, color: "var(--muted-fg, #52525b)", marginTop: 2, lineHeight: 1.5 }}>{t.message}</p>
          )}
        </div>
        <button
          onClick={() => dismissToast(t.id)}
          aria-label="Dismiss notification"
          style={{
            background: "none", border: "none", cursor: "pointer",
            padding: 6, borderRadius: 4, color: "var(--muted-fg, #a1a1aa)", flexShrink: 0,
            display: "flex", alignItems: "center", justifyContent: "center",
            minWidth: 28, minHeight: 28,
          }}
        >
          <X style={{ width: 13, height: 13 }} />
        </button>
      </div>

      {/* Progress bar */}
      {isProgress && typeof t.progress === "number" && (
        <div style={{ height: 4, borderRadius: 99, backgroundColor: "var(--muted, #f4f4f5)", overflow: "hidden" }}>
          <div
            style={{
              height: "100%", borderRadius: 99,
              backgroundColor: accent,
              width: `${Math.min(100, Math.max(0, t.progress))}%`,
              transition: "width 0.5s ease",
            }}
          />
        </div>
      )}

      {/* Animated shimmer for indeterminate progress */}
      {isProgress && t.progress === undefined && (
        <div style={{ height: 3, borderRadius: 99, backgroundColor: "var(--muted, #eff6ff)", overflow: "hidden" }}>
          <div className="toast-shimmer" style={{
            height: "100%", width: "40%", borderRadius: 99,
            backgroundColor: accent,
          }} />
        </div>
      )}
    </div>
  )
}

// Stable empty array for SSR snapshot — must be a constant, not inline `() => []`
const EMPTY_TOASTS: Toast[] = []

// ── Toast container (bottom-right) ────────────────────────────────────────────
export function ToastContainer() {
  const toasts = useSyncExternalStore(
    toastStore.subscribe,
    toastStore.getSnapshot,
    () => EMPTY_TOASTS,   // stable reference — no new array on every render
  )


  if (toasts.length === 0) return null

  return (
    <>
      <style>{`
        @keyframes toastIn {
          from { opacity: 0; transform: translateY(12px) scale(0.95); }
          to   { opacity: 1; transform: translateY(0)   scale(1); }
        }
        .toast-shimmer {
          animation: shimmer 1.4s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .toast-shimmer { animation: none; }
        }
        @keyframes shimmer {
          0%   { transform: translateX(-150%); }
          100% { transform: translateX(350%); }
        }
      `}</style>

      {/* Toast stack — bottom-right on desktop, anchored bottom-right but
          edge-safe on mobile. Pre-audit: at `bottom: 24, right: 24` on a
          320px viewport with a 360px-wide toast, the toast LITERALLY
          touched the right viewport edge. Now the container is full-width
          on mobile (max-width still 360 per ToastCard's own cap), with
          16px gutters left+right and `safe-area-inset-bottom` clearance
          for notched phones. */}
      <div
        className="pms-toast-stack"
        // One live region for the stack: a screen reader hears each toast as it
        // arrives instead of nothing at all.
        aria-live="polite"
        aria-atomic="false"
        aria-label="Notifications"
        style={{
          display: "flex", flexDirection: "column", gap: 10,
          zIndex: 9999, pointerEvents: "none",
        }}
      >
        {toasts.map(t => (
          <div key={t.id} style={{ pointerEvents: "auto" }}>
            <ToastCard t={t} />
          </div>
        ))}
      </div>
      <style>{`
        .pms-toast-stack {
          position: fixed;
          right: 24px;
          bottom: 24px;
          align-items: flex-end;
        }
        @media (max-width: 768px) {
          .pms-toast-stack {
            /* Stretch across the bottom so a 360px-wide toast doesn't
               clip the viewport edge. Toast cards keep their internal
               max-width via .toast-card styling. */
            left: 16px;
            right: 16px;
            bottom: max(16px, env(safe-area-inset-bottom, 16px));
            align-items: stretch;
          }
        }
      `}</style>
    </>
  )
}
