import { Metadata } from "next"
import { Suspense } from "react"
import { ProjectsContent } from "./projects-content"

export const metadata: Metadata = { title: "Projects | Plan My SaaS" }

export default function ProjectsPage() {
  return (
    <Suspense fallback={<div style={{ flex: 1, backgroundColor: "var(--bg)" }} />}>
      <ProjectsContent />
    </Suspense>
  )
}
