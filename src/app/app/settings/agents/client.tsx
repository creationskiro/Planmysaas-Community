"use client"

// Settings → Agents (MCP). A member makes a key so an AI agent (Claude Code,
// Cursor, Claude Desktop, any MCP client) can work in Plan My SaaS as them:
// create and validate ideas, build blueprints, read results.

import { useEffect, useState } from "react"
import { Bot, Check, Copy, KeyRound, Loader2, Plug, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { confirmAction } from "@/components/shared/confirm-dialog"

interface KeyRow {
  id: string
  name: string
  preview: string
  workspaceName: string | null
  createdAt: string
  lastUsedAt: string | null
  usageCount: number
}

function when(iso: string | null): string {
  if (!iso) return "never"
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
}

function CopyBlock({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <Button
          type="button" variant="ghost" size="sm" className="h-7 px-2"
          onClick={() => { void navigator.clipboard.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }) }}
          aria-label={`Copy ${label}`}
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          <span className="ml-1 text-xs">{copied ? "Copied" : "Copy"}</span>
        </Button>
      </div>
      <pre className="overflow-x-auto whitespace-pre rounded-md border border-border bg-muted/50 p-3 text-xs text-foreground">{value}</pre>
    </div>
  )
}

export function AgentsClient({ mcpUrl }: { mcpUrl: string }) {
  const [keys, setKeys] = useState<KeyRow[] | null>(null)
  const [name, setName] = useState("")
  const [fresh, setFresh] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    const res = await fetch("/api/user/mcp-keys", { cache: "no-store" })
    const data = await res.json().catch(() => ({}))
    setKeys(res.ok ? data.keys ?? [] : [])
  }
  useEffect(() => { void load() }, [])

  async function create() {
    setBusy("create")
    setError(null)
    try {
      const res = await fetch("/api/user/mcp-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error ?? "Couldn't create the key.")
      setFresh(data.raw)
      setName("")
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  async function revoke(k: KeyRow) {
    const { confirmed } = await confirmAction({
      title: `Revoke "${k.name}"?`,
      description: "Any agent using this key loses access straight away.",
      details: ["Ideas and projects the agent made stay as they are."],
      confirmLabel: "Revoke key",
      tone: "danger",
      recoveryNote: "You can make a new key any time.",
    })
    if (!confirmed) return
    setBusy(k.id)
    try {
      const res = await fetch(`/api/user/mcp-keys/${k.id}`, { method: "DELETE" })
      if (!res.ok) throw new Error("Couldn't revoke the key.")
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const keyForConfig = fresh ?? "pms_ce_your_key"
  const claudeCode = `claude mcp add --transport http planmysaas ${mcpUrl} --header "X-API-Key: ${keyForConfig}"`
  const jsonConfig = JSON.stringify({
    mcpServers: { planmysaas: { type: "http", url: mcpUrl, headers: { "X-API-Key": keyForConfig } } },
  }, null, 2)

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-2">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-foreground">
          <Bot className="h-5 w-5 text-primary" aria-hidden /> Agents (MCP)
        </h1>
        <p className="text-sm text-muted-foreground">
          Connect an AI agent such as Claude Code, Cursor or Claude Desktop. It can create and validate ideas, turn them
          into projects, generate blueprints and read every result, as you. It can run the work on this install&apos;s AI
          key, or write it with its own model so no key is needed.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRound className="h-4 w-4 text-primary" aria-hidden /> Keys
          </CardTitle>
          <CardDescription>
            A key acts as you in the workspace that is open when you make it. It is shown once; store it in your agent&apos;s settings.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {fresh ? (
            <div className="flex flex-col gap-2 rounded-md border border-primary/40 bg-primary/5 p-3">
              <p className="text-sm font-medium text-foreground">Your new key. Copy it now: it won&apos;t be shown again.</p>
              <CopyBlock label="Key" value={fresh} />
            </div>
          ) : null}

          {keys === null ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading keys…</p>
          ) : keys.length === 0 ? (
            <p className="text-sm text-muted-foreground">No keys yet.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {keys.map(k => (
                <li key={k.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3">
                  <div className="flex min-w-0 flex-col gap-0.5 text-sm">
                    <span className="font-medium text-foreground">{k.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {k.preview} · {k.workspaceName ?? "workspace"} · made {when(k.createdAt)} · last used {when(k.lastUsedAt)} · {k.usageCount} calls
                    </span>
                  </div>
                  <Button variant="destructive" size="sm" onClick={() => void revoke(k)} disabled={busy !== null} aria-label={`Revoke ${k.name}`}>
                    {busy === k.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                    <span className="ml-1.5">Revoke</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}

          <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) void create() }}>
            <Label htmlFor="key-name">New key</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input id="key-name" placeholder="e.g. Claude Code on my laptop" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className="flex-1" />
              <Button type="submit" variant="premium" disabled={!name.trim() || busy !== null}>
                {busy === "create" ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                Create key
              </Button>
            </div>
            {error ? <p className="text-sm text-red-500" role="alert">{error}</p> : null}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Plug className="h-4 w-4 text-primary" aria-hidden /> Connect your agent
          </CardTitle>
          <CardDescription>Server address: {mcpUrl}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <CopyBlock label="Claude Code" value={claudeCode} />
          <CopyBlock label="Cursor, Claude Desktop and other MCP clients (JSON config)" value={jsonConfig} />
          <div className="flex flex-col gap-1.5 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">Then ask it, for example:</p>
            <p>&ldquo;Create an idea for a booking tool for yoga studios, validate it, and if the verdict is good, build the blueprint.&rdquo;</p>
            <p>&ldquo;Write the validation report for my latest idea yourself with next_validation_step.&rdquo;</p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
