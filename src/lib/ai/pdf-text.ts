// ────────────────────────────────────────────────────────────────────────────
// Reading a PDF without paying to look at every page.
//
// A PDF sent to Anthropic as a `document` block is rendered page by page: each
// page becomes an IMAGE as well as its text. Measured on the first file anyone
// attached — a 28-page, 293 KB spec — that is 343,358 input tokens, roughly
// 12,263 per page, and $1.03 a call at Sonnet input pricing.
//
// The same document's text extracts to 14,768 characters: about 3,700 tokens,
// or $0.01. Eighty-five times cheaper, and for that file nothing is lost —
// every one of its 27 pages carries real text, so the images were paying to
// re-read what the text already said.
//
// That is not true of every PDF. A scanned contract or a slide deck of
// screenshots has no extractable text, and sending its text would be sending
// nothing. So the decision is made per document rather than globally:
//
//   coverage = pages with real text / total pages
//
//   high coverage  → the text IS the document. Send text.
//   low coverage   → the pages carry meaning the text does not. Send the
//                    document block and pay for eyes, because a cheap answer
//                    about a document we could not read is worse than an
//                    expensive one.
//
// When text is sent, pages that came back thin are named in the output so the
// model knows there was something on them it has not seen, and does not
// describe a diagram it never looked at.
//
// Page-level rasterising — text for most pages, images for the few visual ones
// — would be better still and is deliberately not done here: it needs a canvas
// implementation, which means a native dependency in the Docker image. The
// coverage test buys most of the saving with none of that risk.
// ────────────────────────────────────────────────────────────────────────────

import { extractText, getDocumentProxy } from "unpdf"

/** A page with less than this much text is treated as carrying visual content. */
const MIN_CHARS_PER_PAGE = 50

/**
 * Below this share of readable pages, the text is not a fair substitute for
 * the document and we fall back to sending it as images.
 *
 * 0.6 rather than something stricter because the founder reviews the resulting
 * understanding before anything is generated from it: a diagram the model did
 * not see shows up there as an assumption or an open question, and they can
 * correct it. A scanned document, where coverage is near zero, never gets that
 * far — it goes down the image path.
 */
const MIN_COVERAGE = 0.6

/**
 * Ceiling on extracted characters. ~4 chars a token, so this is about 30k
 * tokens or $0.09 — generous for a spec, and a hard stop on the 500-page PDF
 * that would otherwise quietly become the most expensive prompt in the system.
 */
const MAX_CHARS = 120_000

export interface PdfReadResult {
  /** "text" — extraction was representative. "images" — send the document block. */
  strategy: "text" | "images"
  /** Extracted text, capped. Empty when strategy is "images". */
  text: string
  totalPages: number
  /** Pages that came back with almost nothing — visual content we have not read. */
  thinPages: number[]
  coverage: number
  truncated: boolean
  /** Set when extraction threw; the caller should fall back to images. */
  error?: string
}

export async function readPdf(bytes: Buffer): Promise<PdfReadResult> {
  const empty = (error?: string): PdfReadResult => ({
    strategy: "images", text: "", totalPages: 0, thinPages: [], coverage: 0, truncated: false, error,
  })

  let pages: string[]
  let totalPages: number
  try {
    const doc = await getDocumentProxy(new Uint8Array(bytes))
    const out = await extractText(doc, { mergePages: false })
    totalPages = out.totalPages
    pages = Array.isArray(out.text) ? out.text : [String(out.text)]
  } catch (e) {
    // A corrupt, encrypted or unusual PDF. The document block still handles
    // many of those, so fall back rather than failing the whole generation.
    return empty(e instanceof Error ? e.message : "could not read the PDF")
  }

  if (totalPages === 0) return empty("the PDF reported no pages")

  const thinPages = pages
    .map((p, i) => ({ page: i + 1, chars: p.trim().length }))
    .filter(p => p.chars < MIN_CHARS_PER_PAGE)
    .map(p => p.page)

  const coverage = (totalPages - thinPages.length) / totalPages
  if (coverage < MIN_COVERAGE) {
    return {
      strategy: "images", text: "", totalPages, thinPages, coverage, truncated: false,
    }
  }

  const joined = pages
    .map((p, i) => {
      const body = p.trim()
      return body ? `[page ${i + 1}]\n${body}` : null
    })
    .filter(Boolean)
    .join("\n\n")

  return {
    strategy:  "text",
    text:      joined.slice(0, MAX_CHARS),
    totalPages,
    thinPages,
    coverage,
    truncated: joined.length > MAX_CHARS,
  }
}

/** What goes into the prompt, including what we did NOT read. */
export function formatPdfForPrompt(filename: string, r: PdfReadResult): string {
  const notes: string[] = []
  if (r.thinPages.length > 0) {
    notes.push(
      `Pages ${r.thinPages.slice(0, 20).join(", ")}${r.thinPages.length > 20 ? ", …" : ""} ` +
      `contained little or no text — they are diagrams, screenshots or images. ` +
      `You have NOT seen them. Do not describe what is on them.`,
    )
  }
  if (r.truncated) {
    notes.push(`This document was longer than the limit and has been cut off.`)
  }

  return [
    `--- ${filename} (PDF, ${r.totalPages} page${r.totalPages === 1 ? "" : "s"}, read as text) ---`,
    ...notes,
    r.text,
    `--- end of ${filename} ---`,
  ].join("\n")
}
