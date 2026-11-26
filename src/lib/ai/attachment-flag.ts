// ────────────────────────────────────────────────────────────────────────────
// One switch for the idea-attachment feature.
//
// Turned off on 2026-09-26 and back on the same day, once the economics
// changed rather than because anyone changed their mind about them.
//
// Off, because the first file anyone attached cost $1.03 a call: a 293 KB PDF
// sent as a `document` block is rendered page by page, ~343k input tokens,
// against Research charging a flat 60 credits whether a file is attached or
// not. Bounding that with caps stopped the bleeding without making the feature
// pay for itself.
//
// On, because PDFs are now read rather than looked at. The same file extracts
// to ~3,700 tokens and $0.011 — ninety-one times cheaper, and nothing lost:
// all 27 of its pages carry real text. Scanned and image-heavy documents still
// take the expensive path, because a cheap answer about a document we could
// not read is worse than an expensive one. See ./pdf-text.
//
// It is a constant, not an env var, so it is greppable and so turning it off
// again is a reviewable change rather than a dashboard toggle nobody can see
// in the history.
//
// What this flag does NOT touch: Nova chat's own attachments. That path has
// its own loader in /api/nova/chat and its own economics — it is a
// conversation, not a generator fanning one document across thirty sections.
// ────────────────────────────────────────────────────────────────────────────

/** Flip to false to take idea attachments out again. See the note above first. */
export const IDEA_ATTACHMENTS_ENABLED = true
