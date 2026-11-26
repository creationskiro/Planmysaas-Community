"use client"

import { useState, useEffect } from "react"

const STORAGE_KEY = "pms_starred_projects"

/**
 * Client wrapper that re-orders server-rendered project cards
 * so starred projects appear first. Uses localStorage.
 */
export function ProjectGridSorted({
  projectIds,
  children,
}: {
  projectIds: string[]
  children: React.ReactNode[]
}) {
  const [sorted, setSorted] = useState<React.ReactNode[]>(children)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      const starred = new Set<string>(raw ? JSON.parse(raw) : [])
      if (starred.size === 0) { setSorted(children); return }

      const starredItems: React.ReactNode[] = []
      const rest: React.ReactNode[] = []

      children.forEach((child, i) => {
        if (starred.has(projectIds[i])) {
          starredItems.push(child)
        } else {
          rest.push(child)
        }
      })

      setSorted([...starredItems, ...rest])
    } catch {
      setSorted(children)
    }
  }, [children, projectIds])

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 14 }} className="stagger-children">
      {sorted}
    </div>
  )
}
