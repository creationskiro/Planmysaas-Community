"use client"

// Settings → Your AI. A member can run idea validation on their own Anthropic
// API key instead of the key this install was set up with (ANTHROPIC_API_KEY).

import { useState } from "react"
import Link from "next/link"
import { Bot, KeyRound, Loader2, Trash2, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { confirmAction } from "@/components/shared/confirm-dialog"
import type { KeyStatus } from "@/lib/ai/user-keys"


function when(iso: string | null): string {
  if (!iso) return "never"
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
}

export function AiKeyClient({ initialKey }: { initialKey: KeyStatus | null }) {
  const [key, setKey] = useState<KeyStatus | null>(initialKey)
  const [draft, setDraft] = useState("")
  const [busy, setBusy] = useState<"save" | "remove" | "toggle" | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    setBusy("save")
    setError(null)
    try {
      const res = await fetch("/api/user/ai-key", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: draft }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error ?? "Couldn't save the key.")
      setKey(data.key)
      setDraft("")
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  async function remove() {
    const { confirmed } = await confirmAction({
      title: "Remove your Anthropic key?",
      description: "Plan My SaaS forgets the key straight away.",
      details: [
        "Validations you start afterwards run on this install's shared key.",
        "A validation running on your key now stops before its next section.",
      ],
      confirmLabel: "Remove key",
      tone: "danger",
      recoveryNote: "You can paste the same key again any time.",
    })
    if (!confirmed) return
    setBusy("remove")
    setError(null)
    try {
      const res = await fetch("/api/user/ai-key", { method: "DELETE" })
      if (!res.ok) throw new Error("Couldn't remove the key.")
      setKey(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  async function toggleUse(on: boolean) {
    setBusy("toggle")
    setError(null)
    try {
      const res = await fetch("/api/user/ai-key", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ useForRuns: on }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error ?? "Couldn't change the setting.")
      setKey(data.key)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-2">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-foreground">
          <Bot className="h-5 w-5 text-primary" aria-hidden /> Your AI
        </h1>
        <p className="text-sm text-muted-foreground">
          Run idea validation on your own Anthropic key instead of the one this install was set up with.
          Anthropic bills you for the model directly.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="h-4 w-4 text-primary" aria-hidden /> Anthropic API key
          </CardTitle>
          <CardDescription>
            The full validation runs inside Plan My SaaS on your key, with the same prompts, checks and report as
            ours. The key is checked with Anthropic, stored encrypted, and never shown again.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {key ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3">
              <div className="flex flex-col gap-1 text-sm">
                <span className="font-medium text-foreground">sk-ant-…{key.last4}</span>
                <span className="text-muted-foreground">Added {when(key.createdAt)} · last used {when(key.lastUsedAt)}</span>
                {key.lastError ? (
                  <span className="flex items-center gap-1 text-red-500">
                    <TriangleAlert className="h-3.5 w-3.5" aria-hidden /> {key.lastError}
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="secondary">Saved</Badge>
                <Button variant="destructive" size="sm" onClick={remove} disabled={busy !== null} aria-label="Remove Anthropic key">
                  {busy === "remove" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                  <span className="ml-1.5">Remove</span>
                </Button>
              </div>
            </div>
          ) : null}

          {key ? (
            <div className="flex items-start justify-between gap-4 rounded-md border border-border p-3">
              <div className="flex flex-col gap-1">
                <Label htmlFor="use-key" className="text-sm font-medium text-foreground">Run my validations on this key</Label>
                <span className="text-xs text-muted-foreground">
                  {key.useForRuns
                    ? "On: new runs and resumes use your key."
                    : "Off: validations run on this install's shared key."}
                </span>
              </div>
              <Switch id="use-key" checked={key.useForRuns} onCheckedChange={(on: boolean) => void toggleUse(on)} disabled={busy !== null} />
            </div>
          ) : null}

          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => { e.preventDefault(); if (draft.trim()) void save() }}
          >
            <Label htmlFor="anthropic-key">{key ? "Replace with a new key" : "Paste your key"}</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="anthropic-key"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="sk-ant-…"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" variant="premium" disabled={!draft.trim() || busy !== null}>
                {busy === "save" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                {busy === "save" ? "Checking…" : "Save key"}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Create one at console.anthropic.com → API keys. A Claude Pro or Max subscription is not an API key.
            </p>
            {error ? <p className="text-sm text-red-500" role="alert">{error}</p> : null}
          </form>
        </CardContent>
      </Card>

    </div>
  )
}
