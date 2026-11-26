// ────────────────────────────────────────────────────────────────────────────
// Where a visuals run keeps its state.
//
// On the blueprint's existing `__meta__` PageSpec row, in the `wireframe` Json
// column — a column that has been in the schema since the model was written and
// has never been used. Job state and the rendered screens live there, and each
// screen's image is also mirrored onto its own PageSpec.wireframe so the Pages
// tab can show a page next to its picture.
//
// Why not new tables: this machine's DATABASE_URL points at production, so a
// migration cannot be applied from here (see CLAUDE.md). The column already
// exists and is exactly the shape this needs, so the feature ships now instead
// of waiting on a migration window. If visuals later need querying rather than
// reading, that is the moment to promote them to their own table.
// ────────────────────────────────────────────────────────────────────────────

import { db } from "@/lib/db"
import type { ScreenCopy, VisualsJob } from "./types"

export interface RenderedScreen extends ScreenCopy {
  url?: string
  model?: string
  costUsd?: number
  error?: string
}

export interface VisualsState {
  job: VisualsJob
  screens: RenderedScreen[]
}

const EMPTY: VisualsState = { job: { status: "idle", progress: 0 }, screens: [] }

async function metaRow(versionId: string) {
  return db.pageSpec.findFirst({
    where: { frontendBlueprintVersionId: versionId, name: "__meta__" },
    select: { id: true, wireframe: true },
  })
}

export async function readVisuals(versionId: string): Promise<VisualsState> {
  const row = await metaRow(versionId)
  const raw = row?.wireframe as any
  if (!raw || typeof raw !== "object") return EMPTY
  return {
    job: raw.job ?? EMPTY.job,
    screens: Array.isArray(raw.screens) ? raw.screens : [],
  }
}

/** Read-modify-write. Runs are sequential within one worker, and two runs on
 *  the same blueprint are prevented by the status check in the start route, so
 *  a last-writer-wins merge is the right amount of machinery here. */
export async function writeVisuals(versionId: string, patch: Partial<VisualsState>): Promise<void> {
  const row = await metaRow(versionId)
  if (!row) throw new Error(`blueprint ${versionId} has no __meta__ row to store visuals on`)
  const current = await readVisuals(versionId)
  const next: VisualsState = {
    job: { ...current.job, ...(patch.job ?? {}) },
    screens: patch.screens ?? current.screens,
  }
  await db.pageSpec.update({ where: { id: row.id }, data: { wireframe: next as any } })
}

export async function patchJob(versionId: string, job: Partial<VisualsJob>): Promise<void> {
  await writeVisuals(versionId, { job: job as VisualsJob })
}

/** Mirror one rendered screen onto the PageSpec whose route matches, so the
 *  Pages tab can show it. Best-effort: a deck screen with no blueprint page is
 *  normal and simply has nowhere to mirror to. */
export async function mirrorToPageSpec(versionId: string, route: string, url: string): Promise<void> {
  const page = await db.pageSpec.findFirst({
    where: { frontendBlueprintVersionId: versionId, route, NOT: { name: "__meta__" } },
    select: { id: true },
  })
  if (!page) return
  await db.pageSpec.update({ where: { id: page.id }, data: { wireframe: { image: url } as any } })
}
