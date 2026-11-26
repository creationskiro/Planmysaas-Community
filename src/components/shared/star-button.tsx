"use client"

import { useState, useEffect } from "react"
import { Star } from "lucide-react"

const STORAGE_KEY = "pms_starred_projects"

function getStarred(): Set<string> {
  if (typeof window === "undefined") return new Set()
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? new Set(JSON.parse(raw)) : new Set()
  } catch { return new Set() }
}

function saveStarred(set: Set<string>) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify([...set])) } catch {}
}

/** Check if a project is starred (safe for SSR — returns false on server). */
export function isProjectStarred(id: string): boolean {
  return getStarred().has(id)
}

/** Get all starred project IDs. */
export function getStarredIds(): string[] {
  return [...getStarred()]
}

/**
 * Star/unstar toggle button for project cards.
 * Uses localStorage — no DB migration needed.
 */
export function StarButton({ projectId }: { projectId: string }) {
  const [starred, setStarred] = useState(false)

  useEffect(() => {
    setStarred(getStarred().has(projectId))
  }, [projectId])

  const toggle = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const set = getStarred()
    if (set.has(projectId)) {
      set.delete(projectId)
      setStarred(false)
    } else {
      set.add(projectId)
      setStarred(true)
    }
    saveStarred(set)
  }

  return (
    <button
      onClick={toggle}
      title={starred ? "Unstar project" : "Star project"}
      style={{
        background: "none", border: "none", cursor: "pointer",
        padding: 4, display: "flex", alignItems: "center", justifyContent: "center",
        color: starred ? "#FF7A00" : "var(--muted-fg)",
        transition: "color 0.15s, transform 0.15s",
        transform: starred ? "scale(1.1)" : "scale(1)",
      }}
    >
      <Star
        style={{ width: 14, height: 14 }}
        fill={starred ? "#FF7A00" : "none"}
        strokeWidth={starred ? 0 : 1.5}
      />
    </button>
  )
}
