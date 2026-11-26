// ────────────────────────────────────────────────────────────────────────────
// Files the founder attached, resolved into something a model can read.
//
// Upload without this is theatre: the file lands in R2, a chip appears in the
// UI, and the model that is supposed to be reasoning about the founder's spec
// never sees it. This is the step that makes an attachment worth attaching.
//
// One loader, because the cross-tenant gate is the part that must not be
// re-implemented. `workspaceId` in the WHERE clause is what stops an id
// guessed or copied from another workspace resolving into somebody else's
// document, and a second copy of this query is a second chance to leave it
// out. Nova's chat route has had this shape since files were added; this is
// the same query for the non-chat generators.
//
// Ids that do not resolve — deleted, expired, wrong workspace, plain wrong —
// are dropped silently rather than raising. A stale attachment id should not
// fail a founder's validation run; it should just not contribute to it.
// ────────────────────────────────────────────────────────────────────────────

import { db } from "@/lib/db"
import { storage } from "@/lib/storage"
import { IDEA_ATTACHMENTS_ENABLED } from "./attachment-flag"
import { readPdf, formatPdfForPrompt } from "./pdf-text"

/**
 * A file the model should read, identified by its object path rather than a
 * URL.
 *
 * It used to carry a public URL, because the R2 bucket was world-readable and
 * the provider fetched the file itself. That made an unguessable path the only
 * thing protecting a founder's spec: a path that leaks — pasted into a ticket,
 * caught in a referrer header, forwarded in a chat — stays readable by anyone,
 * forever, with no session and no audit. Bytes are now read server-side with
 * our own credentials and handed to the provider inline, so the bucket never
 * has to be public.
 */
export interface ModelAttachment {
  mimeType: string
  path:     string
  filename: string
  sizeBytes: number
}

/** An attachment with its bytes, ready to become a provider content block. */
export interface ModelAttachmentData {
  mimeType: string
  filename: string
  /** Base64 of the object's bytes. */
  base64:   string
}

/** Resolve NovaFile ids to model-readable references, scoped to a workspace. */
export async function loadAttachmentsForModel(opts: {
  fileIds:     string[] | null | undefined
  workspaceId: string
}): Promise<ModelAttachment[]> {
  // Hiding the control is not enough on its own: the endpoint stays live for
  // Nova chat, so an id could still reach a generator. Resolving nothing here
  // makes a stray id inert rather than expensive.
  if (!IDEA_ATTACHMENTS_ENABLED) return []

  const ids = (opts.fileIds ?? []).filter(Boolean)
  if (ids.length === 0) return []

  const rows = await db.novaFile.findMany({
    where: {
      id:          { in: ids },
      workspaceId: opts.workspaceId,  // CROSS-TENANT GATE — do not remove
      deletedAt:   null,
      expiresAt:   { gt: new Date() },
    },
    select: { id: true, mimeType: true, blobPath: true, filename: true, sizeBytes: true },
  }).catch(() => [])

  // Preserve the order the founder attached them in.
  const byId = new Map(rows.map(r => [r.id, r]))
  return ids
    .map(id => byId.get(id))
    .filter((r): r is NonNullable<typeof r> => !!r && !!r.blobPath)
    .map(r => ({ mimeType: r.mimeType, path: r.blobPath as string, filename: r.filename, sizeBytes: r.sizeBytes }))
}

/**
 * Every file attached to a project, for the generators that run against a
 * project rather than an idea (Research, Analysis). Capped because a prompt
 * with twenty documents in it is a different kind of failure.
 */
export async function loadProjectAttachments(opts: {
  projectId:   string
  workspaceId: string
  limit?:      number
}): Promise<ModelAttachment[]> {
  // Hiding the control is not enough on its own: the endpoint stays live for
  // Nova chat, so an id could still reach a generator. Resolving nothing here
  // makes a stray id inert rather than expensive.
  if (!IDEA_ATTACHMENTS_ENABLED) return []

  const rows = await db.novaFile.findMany({
    where: {
      projectId:   opts.projectId,
      workspaceId: opts.workspaceId,  // CROSS-TENANT GATE — do not remove
      deletedAt:   null,
      expiresAt:   { gt: new Date() },
    },
    orderBy: { createdAt: "asc" },
    take:    opts.limit ?? 5,
    select:  { mimeType: true, blobPath: true, filename: true, sizeBytes: true },
  }).catch(() => [])

  return rows
    .filter(r => !!r.blobPath)
    .map(r => ({ mimeType: r.mimeType, path: r.blobPath as string, filename: r.filename, sizeBytes: r.sizeBytes }))
}

/** Text-like types that go into the prompt as text rather than as a block. */
const INLINE_TEXT_MIMES = new Set([
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
])

/**
 * Ceiling on the raw bytes sent to the model AS IMAGES in one call.
 *
 * This governs the fallback path only. A PDF whose text extracts cleanly is
 * inlined as text and is not measured against this at all — reading a 3 MB
 * text-heavy spec costs cents, and refusing it on byte size would be refusing
 * the cheap path to protect against the expensive one.
 *
 * What it does bound is the document-block path, taken when a PDF is scanned
 * or image-heavy enough that its text is not a fair substitute. Measured
 * there: ~1,170 tokens per KB, because every page becomes an image as well as
 * its text. 400 KB is about $1.40 at Sonnet input pricing, and larger than the
 * first document anyone attached (293 KB).
 */
const MAX_IMAGE_BYTES = 400 * 1024

/** Per-file cap on inlined plain text (txt/md/csv/json). PDFs have their own,
 *  larger cap in ./pdf-text, since a PDF is usually the main document. */
const MAX_INLINE_CHARS = 20_000

/** Observed tokens per KB when a PDF goes down the image path — used for the
 *  cost line in the log, so a bill is traceable to the file that caused it. */
const TOKENS_PER_KB = 1170
const USD_PER_MTOK_IN = 3

/**
 * Read the files and split them into what the provider takes as content blocks
 * and what goes into the prompt as text.
 *
 * Bytes are read here with the server's own credentials, so the bucket does
 * not have to be public.
 *
 * PDFs take the text path whenever their text is representative of the
 * document — see ./pdf-text for how that is decided and why. On the file that
 * prompted all of this, that is 343,358 tokens and $1.03 becoming ~3,700 and
 * $0.01, with nothing lost: all 27 of its pages carry real text.
 *
 * A file that cannot be read is skipped, not raised: a missing attachment
 * should cost a worse answer, not a failed run.
 */
export async function prepareAttachments(files: ModelAttachment[]): Promise<{
  blocks:     ModelAttachmentData[]
  promptText: string
}> {
  if (files.length === 0) return { blocks: [], promptText: "" }

  const blocks: ModelAttachmentData[] = []
  const inlined: string[] = []
  const skipped: string[] = []
  let imageBudget = MAX_IMAGE_BYTES

  for (const f of files) {
    const obj = await storage.get(f.path).catch(() => null)
    if (!obj) { skipped.push(f.filename); continue }

    // Plain text — straight into the prompt.
    if (INLINE_TEXT_MIMES.has(f.mimeType)) {
      const body = obj.bytes.toString("utf8").slice(0, MAX_INLINE_CHARS)
      if (!body.trim()) continue
      inlined.push(`--- ${f.filename} (${f.mimeType}) ---\n${body}\n--- end of ${f.filename} ---`)
      continue
    }

    // PDF — read it rather than look at it, unless looking is the only option.
    if (f.mimeType === "application/pdf") {
      const read = await readPdf(obj.bytes)
      if (read.strategy === "text") {
        inlined.push(formatPdfForPrompt(f.filename, read))
        console.log(
          `[attachments] ${f.filename}: ${read.totalPages}p read as text ` +
          `(${(read.coverage * 100).toFixed(0)}% coverage, ${read.text.length} chars ` +
          `≈ $${(read.text.length / 4 * USD_PER_MTOK_IN / 1e6).toFixed(3)}) — ` +
          `vs ~$${(obj.size / 1024 * TOKENS_PER_KB * USD_PER_MTOK_IN / 1e6).toFixed(2)} as images.`,
        )
        continue
      }
      console.warn(
        `[attachments] ${f.filename}: text covered only ${(read.coverage * 100).toFixed(0)}% of ` +
        `${read.totalPages} page(s)${read.error ? ` (${read.error})` : ""} — sending as images.`,
      )
      // falls through to the image budget below
    }

    if (obj.size > imageBudget) {
      skipped.push(f.filename)
      console.warn(
        `[attachments] ${f.filename} (${(obj.size / 1024).toFixed(0)} KB) skipped — ` +
        `over the ${(MAX_IMAGE_BYTES / 1024).toFixed(0)} KB image budget for this call.`,
      )
      continue
    }
    imageBudget -= obj.size
    blocks.push({
      mimeType: f.mimeType,
      filename: f.filename,
      base64:   obj.bytes.toString("base64"),
    })
  }

  const promptText = [
    attachmentPreamble(files),
    ...(inlined.length ? ["CONTENTS OF THE ATTACHED FILES", ...inlined, ""] : []),
    skipped.length
      ? `NOTE: these attachments could not be included in this request: ${skipped.join(", ")}. Do not pretend to have read them.`
      : "",
  ].filter(Boolean).join("\n")

  if (blocks.length > 0) {
    const kb = (MAX_IMAGE_BYTES - imageBudget) / 1024
    const tokens = kb * TOKENS_PER_KB
    console.log(
      `[attachments] ${blocks.length} sent as image(s), ~${kb.toFixed(0)} KB ` +
      `≈ ${(tokens / 1000).toFixed(0)}k input tokens ≈ $${(tokens * USD_PER_MTOK_IN / 1_000_000).toFixed(2)} on this call.`,
    )
  }

  return { blocks, promptText }
}

/**
 * The line that tells the model what it is looking at and how much to trust it.
 *
 * Without it an attached competitor teardown reads as though we asserted its
 * contents, and a model that is told to prefer evidence will treat a founder's
 * own optimistic deck as a source. Naming them as founder-supplied is the
 * difference between context and a citation.
 */
export function attachmentPreamble(files: ModelAttachment[]): string {
  if (files.length === 0) return ""
  const list = files.map(f => `  - ${f.filename} (${f.mimeType})`).join("\n")
  return [
    "",
    "FOUNDER-SUPPLIED FILES",
    `The founder attached ${files.length} file${files.length === 1 ? "" : "s"} to this idea:`,
    list,
    "Read them. Use what they contain as context about the product, the market",
    "the founder is describing, or the constraints they are working under.",
    "Treat them as the founder's own material, not as independent evidence: a",
    "claim that appears only in an attached file is the founder's claim, and",
    "should be weighed as such against what you can verify.",
    "",
  ].join("\n")
}
