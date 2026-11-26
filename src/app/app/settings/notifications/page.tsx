"use client"

import { useState, useEffect } from "react"
import { Bell, CheckCheck, AlertCircle, Zap, Info, Check } from "lucide-react"
import { toast } from "@/lib/toast"
import { NovaButton } from "@/components/ui/nova-button"

const ACCENT = "#FF7A00"

const DEFAULT_PREFS = {
  generation_complete: true,
  research_complete:   true,
  billing_events:      true,
  team_activity:       false,
  system_alerts:       true,
}

const PREFS_CONFIG = [
  {
    key: "generation_complete",
    icon: CheckCheck,
    color: "var(--success, #10b981)",
    label: "Generation complete",
    desc: "When AI finishes generating architecture, feature specs, prompt packs, phases, or technical design.",
  },
  {
    key: "research_complete",
    icon: AlertCircle,
    color: "#FF7A00",
    label: "Research complete",
    desc: "When market research and competitor analysis finishes running.",
  },
  {
    key: "billing_events",
    icon: Zap,
    color: "var(--warning, #f59e0b)",
    label: "Billing & subscription",
    desc: "Payment receipts, plan changes, trial reminders, and renewal notices.",
  },
  {
    key: "team_activity",
    icon: Info,
    color: "#3b82f6",
    label: "Team activity",
    desc: "When teammates join your workspace, accept invites, or share a project.",
  },
  {
    key: "system_alerts",
    icon: AlertCircle,
    color: "var(--destructive, #ef4444)",
    label: "System alerts",
    desc: "Generation failures, API quota warnings, and critical errors.",
  },
]

const STORAGE_KEY = "pms_notif_prefs"

function loadPrefs(): typeof DEFAULT_PREFS {
  if (typeof window === "undefined") return DEFAULT_PREFS
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS
  } catch { return DEFAULT_PREFS }
}

export default function NotificationSettingsPage() {
  const [prefs, setPrefs] = useState(DEFAULT_PREFS)

  useEffect(() => {
    setPrefs(loadPrefs())
  }, [])

  const toggle = (key: string) => {
    setPrefs(prev => {
      const next = { ...prev, [key]: !prev[key as keyof typeof prev] }
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)) } catch {}
      toast({ kind: "success", title: "Preferences saved", duration: 1500 })
      return next
    })
  }

  const setAll = (val: boolean) => {
    const next = {
      generation_complete: val,
      research_complete: val,
      billing_events: val,
      team_activity: val,
      system_alerts: val,
    }
    setPrefs(next)
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)) } catch {}
    toast({ kind: "success", title: val ? "All notifications enabled" : "All notifications muted" })
  }

  return (
    <div style={{ flex: 1, overflowY: "auto", height: "100%", backgroundColor: "var(--bg)" }}>
      {/* Centered layout matching API Keys (maxWidth: 1000, margin: 0 auto) */}
      <div style={{ padding: "32px 32px 80px", maxWidth: 1000, margin: "0 auto", display: "flex", flexDirection: "column", gap: 24 }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 4 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
              <Bell style={{ width: 22, height: 22, color: ACCENT }} />
              <h1 style={{ fontSize: 24, fontWeight: 800, letterSpacing: "-0.02em", color: "var(--fg)", margin: 0, fontFamily: "'Inter Tight', sans-serif" }}>
                Notification Settings
              </h1>
            </div>
            <p style={{ fontSize: 13.5, color: "var(--muted-fg)", lineHeight: 1.6, margin: 0, maxWidth: 720, fontFamily: "'Inter Tight', sans-serif" }}>
              Choose which activities trigger notifications and how you receive alerts.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <NovaButton onClick={() => setAll(true)} variant="outline" size="sm" icon={Check}>
              Enable All
            </NovaButton>
            <NovaButton onClick={() => setAll(false)} variant="ghost" size="sm">
              Mute All
            </NovaButton>
          </div>
        </div>

        <div>
          <div style={{ marginBottom: 20 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
              <Bell style={{ width: 16, height: 16, color: ACCENT }} />
              <h2 style={{ fontSize: 14, fontWeight: 700, color: "var(--fg)", margin: 0 }}>In-app notification channels</h2>
            </div>
            <p style={{ fontSize: 12.5, color: "var(--muted-fg)", margin: 0 }}>
              Activity alerts appear in the top navigation bell and system broadcast panel.
            </p>
          </div>

          <div style={{ backgroundColor: "var(--card)", border: "1px solid var(--border)", borderRadius: 12, overflow: "hidden", boxShadow: "0 1px 3px rgba(0,0,0,0.03)" }}>
            {PREFS_CONFIG.map(({ key, icon: Icon, color, label, desc }, i) => {
              const isOn = prefs[key as keyof typeof prefs]
              return (
                <div
                  key={key}
                  style={{
                    display: "flex", alignItems: "center", gap: 14,
                    padding: "16px 20px",
                    borderBottom: i < PREFS_CONFIG.length - 1 ? "1px solid var(--border)" : "none",
                  }}
                >
                  <div style={{ width: 36, height: 36, borderRadius: 9, backgroundColor: `${color}14`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Icon style={{ width: 16, height: 16, color }} />
                  </div>

                  <div style={{ flex: 1 }}>
                    <p style={{ fontSize: 13, fontWeight: 600, color: "var(--fg)", margin: 0 }}>{label}</p>
                    <p style={{ fontSize: 12, color: "var(--muted-fg)", marginTop: 2, lineHeight: 1.45, margin: 0 }}>{desc}</p>
                  </div>

                  <button
                    onClick={() => toggle(key)}
                    aria-checked={isOn}
                    role="switch"
                    style={{
                      flexShrink: 0, width: 42, height: 24, borderRadius: 99,
                      border: `1px solid ${isOn ? ACCENT : "var(--border)"}`,
                      cursor: "pointer",
                      backgroundColor: isOn ? "rgba(255,122,0,0.15)" : "var(--bg)",
                      position: "relative", transition: "all 0.2s ease",
                    }}
                  >
                    <span style={{
                      position: "absolute", top: 3, borderRadius: "50%",
                      width: 16, height: 16,
                      backgroundColor: isOn ? ACCENT : "var(--muted-fg)",
                      left: isOn ? 21 : 3,
                      transition: "left 0.2s ease, background-color 0.2s ease",
                    }} />
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
