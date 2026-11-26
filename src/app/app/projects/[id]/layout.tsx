"use client"

import { useParams } from "next/navigation"
import useSWR from "swr"
import { ProjectEventPoller } from "@/components/layout/project-event-poller"
import { PipelineProgressBar } from "@/components/autopilot/pipeline-progress-bar"
import { Breadcrumbs } from "@/components/layout/breadcrumbs"
import "./project-mobile.css"

const fetcher = (url: string) => fetch(url).then(r => r.ok ? r.json() : null)

export default function ProjectLayout({ children }: { children: React.ReactNode }) {
  const params = useParams()
  const id = params?.id as string

  const { data: project } = useSWR(id ? `/api/projects/${id}` : null, fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 30000,
  })

  // Generate All's PipelineProvider is in the app layout, around the shell —
  // the v3 sidebar lives there, outside this layout.
  return (
      <div style={{ display: "flex", height: "100%", overflow: "hidden" }}>
        {/* pms-project-col: on phones this column is the page's one scroller —
            see project-mobile.css. */}
        <div className="pms-project-col" style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", minWidth: 0 }}>
          <PipelineProgressBar />
          <div style={{ padding: "0 20px", flexShrink: 0 }}>
            <Breadcrumbs projectName={project?.name} />
          </div>
          {children}
        </div>
        <ProjectEventPoller />
      </div>
  )
}
