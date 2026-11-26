"use client"

import { useState } from "react"
import useSWR from "swr"
import { Check, Save, User } from "lucide-react"
import { NovaButton } from "@/components/ui/nova-button"
import { toast } from "@/lib/toast"
import { ProfileIdentitySection } from "./profile-identity-section"
import { ProfilePersonaSection } from "./profile-persona-section"

const fetcher = (url: string) => fetch(url).then(r => (r.ok ? r.json() : null))

export default function ProfileSettingsPage() {
  const { data: user, mutate } = useSWR("/api/auth/me", fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 60000,
  })

  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Local form state synced with user data
  const [name, setName] = useState<string | null>(null)
  const [persona, setPersona] = useState<string | null>(null)
  const [experience, setExperience] = useState<string | null>(null)
  const [primaryUseCase, setPrimaryUseCase] = useState<string | null>(null)

  const currentName = name !== null ? name : (user?.name ?? "")
  const currentPersona = persona !== null ? persona : (user?.persona ?? "")
  const currentExperience = experience !== null ? experience : (user?.experience ?? "")
  const currentUseCase = primaryUseCase !== null ? primaryUseCase : (user?.primaryUseCase ?? "")

  const save = async () => {
    setError(null)
    setSaving(true)
    const res = await fetch("/api/auth/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: currentName,
        persona: currentPersona,
        experience: currentExperience,
        primaryUseCase: currentUseCase,
      }),
    })
    setSaving(false)
    if (!res.ok) {
      const d = await res.json().catch(() => ({}))
      setError(d.error ?? "Failed to save profile")
      return
    }
    setSaved(true)
    mutate()
    toast({ kind: "success", title: "Profile settings saved" })
    setTimeout(() => setSaved(false), 2500)
  }

  return (
    <div style={{ flex: 1, overflowY: "auto", height: "100%", backgroundColor: "var(--bg)" }}>
      {/* Centered layout matching API Keys (maxWidth: 1000, margin: 0 auto) */}
      <div style={{ padding: "32px 32px 80px", maxWidth: 1000, margin: "0 auto", display: "flex", flexDirection: "column", gap: 24 }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 4 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
              <User style={{ width: 22, height: 22, color: "#FF7A00" }} />
              <h1 style={{ fontSize: 24, fontWeight: 800, letterSpacing: "-0.02em", color: "var(--fg)", margin: 0, fontFamily: "'Inter Tight', sans-serif" }}>
                Profile Settings
              </h1>
            </div>
            <p style={{ fontSize: 13.5, color: "var(--muted-fg)", lineHeight: 1.6, margin: 0, maxWidth: 720, fontFamily: "'Inter Tight', sans-serif" }}>
              Manage your identity, builder persona, and legal billing details.
            </p>
          </div>
          <NovaButton
            onClick={save}
            disabled={saving}
            loading={saving}
            loadingLabel="Saving…"
            variant="outline"
            size="md"
            icon={saved ? Check : Save}
          >
            {saved ? "Saved!" : "Save Changes"}
          </NovaButton>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {/* Identity & Avatar */}
          <ProfileIdentitySection
            user={user}
            name={currentName}
            onNameChange={setName}
            onMutate={mutate}
          />

          {/* Builder Persona & Intelligence */}
          <ProfilePersonaSection
            persona={currentPersona}
            onPersonaChange={setPersona}
            primaryUseCase={currentUseCase}
            onPrimaryUseCaseChange={setPrimaryUseCase}
            experience={currentExperience}
            onExperienceChange={setExperience}
          />


          {error && (
            <p style={{ fontSize: 12, color: "var(--destructive)", margin: 0 }}>{error}</p>
          )}
        </div>
      </div>
    </div>
  )
}
