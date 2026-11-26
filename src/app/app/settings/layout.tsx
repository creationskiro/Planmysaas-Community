"use client"

import React from "react"

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", minWidth: 0, backgroundColor: "var(--bg)" }}>
      {children}
    </div>
  )
}
