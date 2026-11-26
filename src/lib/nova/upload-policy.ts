/**
 * Nova file upload security policy.
 *
 * SECURITY MODEL (per user requirement 2026-04-30 — "koe bhi code file
 * aisa upload nahi hona chahiye jis se user system ke security ko break
 * kar sake"):
 *
 *   - ALLOWLIST not blocklist for MIME types. Anything outside the safe
 *     list is rejected by default — a future format with unknown risk
 *     surface (e.g. .docx with macros) needs explicit opt-in here.
 *   - Extension blocklist on TOP of MIME allowlist as defense-in-depth:
 *     even if a file's MIME is "image/png" (faked), if its extension is
 *     `.exe` / `.html` / `.svg`, we reject. This catches polyglot files
 *     that are valid PNG headers but parse as another format.
 *   - Magic-byte sniff for images + PDFs. The first N bytes of the
 *     buffer must match the format's signature, NOT just the MIME.
 *   - SIZE CAPS — per file, per turn (enforced at chat send), per
 *     workspace (rolling — enforced at upload boundary).
 *   - Filename sanitization — strip control chars, path separators,
 *     leading/trailing whitespace; cap length. Storage path uses a
 *     UUID so the user-controllable display name never reaches the
 *     filesystem / blob key.
 *
 * What we DON'T accept (intentionally):
 *   - Any code file (.ts, .tsx, .js, .py, .sh, .bat, .cmd, .ps1, .rb, etc.)
 *   - Executables (.exe, .app, .dll, .so, .dylib, .msi)
 *   - Archives (.zip, .tar, .gz, .7z, .rar) — payload obfuscation risk
 *   - Active web content (.html, .htm, .svg) — XSS / inline-script risk
 *     when displayed
 *   - Office files (.docx, .xlsx, .pptx) — macro / OLE risk; v2 may
 *     accept these via server-side conversion but v1 rejects
 *   - Anything with unknown / generic MIME ("application/octet-stream")
 *
 * The list intentionally covers IMAGES (visual evidence, screenshots
 * for issues), PDFs (specs, requirements), and TEXT-LIKE FILES (.txt,
 * .md, .csv, .json) where the worst case is "some weird text in the
 * model's context" — not RCE.
 */

// ── Constants ──────────────────────────────────────────────────────────

/** 5 MB per file. Anthropic accepts much larger but we keep it tight to
 *  cap workspace storage cost and keep upload UX snappy. */
export const MAX_FILE_BYTES = 5 * 1024 * 1024

/** Per-turn file count cap — keeps chat costs bounded + UI sane. */
export const MAX_FILES_PER_TURN = 3

/** Workspace rolling quota (sum of NON-deleted, NON-expired blobs). */
export const MAX_WORKSPACE_BYTES = 100 * 1024 * 1024

/** Default 30-day TTL — long enough to revisit a chat the user resumed
 *  weeks later, short enough that abandoned uploads don't accumulate. */
export const FILE_TTL_DAYS = 30

/** Filename sanitization cap. Keeps DB rows compact + avoids absurd
 *  display strings. Original extension is preserved. */
export const MAX_FILENAME_LEN = 120

// ── MIME allowlist ─────────────────────────────────────────────────────

export const SAFE_UPLOAD_MIMES = new Set<string>([
  // Images — Claude vision-friendly. Used for screenshots, diagrams.
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",      // single-frame; animated frames are read as cover

  // PDFs — Claude reads natively. Specs, requirements, references.
  "application/pdf",

  // Plain text — lossless read into model context.
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
])

// ── Extension blocklist (defense-in-depth) ─────────────────────────────
//
// Anything in this set is rejected EVEN IF the MIME claims to be safe.
// Catches the polyglot trick: a file whose first bytes look like PNG but
// whose extension is `.svg` or `.html`. The browser / model renderer
// might trust the extension and execute embedded script.

export const BLOCKED_EXTENSIONS = new Set<string>([
  // Code — any language. Per user spec: "koe bhi code file aisa upload
  // nahi hona chahiye jis se user system ke security ko break kar sake".
  ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs",
  ".py", ".rb", ".php", ".pl", ".lua",
  ".sh", ".bash", ".zsh", ".fish",
  ".bat", ".cmd", ".ps1", ".vbs", ".vbe", ".wsf",
  ".rs", ".go", ".java", ".kt", ".swift", ".cpp", ".c", ".h", ".hpp",
  ".cs", ".scala", ".clj", ".ex", ".elm",
  // Executables / native binaries
  ".exe", ".app", ".dll", ".so", ".dylib", ".msi", ".bin", ".com",
  ".apk", ".ipa", ".dmg", ".pkg",
  // Archives — payload obfuscation
  ".zip", ".tar", ".gz", ".tgz", ".bz2", ".7z", ".rar", ".xz",
  // Active web — XSS / inline-script vector
  ".html", ".htm", ".xhtml", ".svg", ".xml",
  // Office — macro / OLE risk (v2 may add via conversion)
  ".doc", ".docx", ".docm", ".rtf",
  ".xls", ".xlsx", ".xlsm",
  ".ppt", ".pptx", ".pptm",
  // Linker / config that could contain payloads
  ".jar", ".war", ".class",
  // Mail / calendar files — phishing vectors
  ".msg", ".eml", ".ics",
])

// ── Helpers ────────────────────────────────────────────────────────────

/**
 * Sanitize a user-supplied filename. We display this back in the UI but
 * NEVER use it as a filesystem / blob path. Strips:
 *   - Path separators (../ traversal)
 *   - Control characters (null bytes, tabs, newlines)
 *   - Leading/trailing whitespace + dots
 *   - Caps total length
 * Preserves the file extension (if any) on the truncated form.
 */
export function sanitizeFilename(raw: string): string {
  if (!raw) return "untitled"
  // Strip path separators (Windows + POSIX) and control chars (0x00-0x1f, 0x7f).
  let cleaned = raw
    .replace(/[\\/\0\x01-\x1f\x7f]/g, "")
    .replace(/\.{2,}/g, ".")    // collapse "..." → "." to prevent "." traversal
    .trim()
    .replace(/^\.+/, "")        // no leading dots (.bashrc-style hidden paths)
  if (!cleaned) cleaned = "untitled"

  if (cleaned.length <= MAX_FILENAME_LEN) return cleaned

  // Preserve the extension when truncating the basename.
  const lastDot = cleaned.lastIndexOf(".")
  if (lastDot > 0 && cleaned.length - lastDot <= 16) {
    const ext = cleaned.slice(lastDot)
    const base = cleaned.slice(0, MAX_FILENAME_LEN - ext.length)
    return base + ext
  }
  return cleaned.slice(0, MAX_FILENAME_LEN)
}

/** Pull the lowercased extension (with leading dot) from a sanitized name. */
export function extOf(filename: string): string {
  const i = filename.lastIndexOf(".")
  if (i < 0) return ""
  return filename.slice(i).toLowerCase()
}

/**
 * Magic-byte sniff for known signatures we care about (images + PDFs).
 * Returns the inferred MIME or null on no match. The caller compares
 * this against the client-supplied MIME — mismatch means the client is
 * lying or the file is corrupt.
 */
export function sniffMime(bytes: Uint8Array): string | null {
  if (bytes.length < 4) return null
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) return "image/png"
  // JPEG: FF D8 FF
  if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) return "image/jpeg"
  // GIF: 47 49 46 38 (GIF8)
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return "image/gif"
  // WebP: RIFF .... WEBP
  if (bytes.length >= 12 &&
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return "image/webp"
  // PDF: %PDF
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return "application/pdf"
  return null
}

/**
 * Full pre-storage validation. Returns ok or a structured rejection
 * reason — the upload route translates rejection into a 400/413 + a
 * user-friendly error message.
 */
export interface ValidationResult {
  ok:          true
  filename:    string   // sanitized
  mimeType:    string   // CANONICAL — sniffed for images/PDFs, claimed for text
  ext:         string   // lowercased, with dot
}
export interface ValidationFailure {
  ok:    false
  code:  "EMPTY" | "TOO_LARGE" | "BLOCKED_EXT" | "BAD_MIME" | "MIME_MISMATCH" | "EMPTY_FILENAME"
  message: string
}

export function validateUpload(args: {
  filename: string
  claimedMime: string
  bytes: Uint8Array
}): ValidationResult | ValidationFailure {
  if (!args.bytes || args.bytes.length === 0) {
    return { ok: false, code: "EMPTY", message: "File is empty" }
  }
  if (args.bytes.length > MAX_FILE_BYTES) {
    return {
      ok: false, code: "TOO_LARGE",
      message: `File too large (${(args.bytes.length / 1024 / 1024).toFixed(1)} MB). Max allowed: ${MAX_FILE_BYTES / 1024 / 1024} MB.`,
    }
  }

  const filename = sanitizeFilename(args.filename || "untitled")
  if (!filename) {
    return { ok: false, code: "EMPTY_FILENAME", message: "Filename is empty after sanitisation" }
  }

  const ext = extOf(filename)
  if (BLOCKED_EXTENSIONS.has(ext)) {
    return {
      ok: false, code: "BLOCKED_EXT",
      message: `File type "${ext}" is not allowed. Code, executable, archive, and active-content files are blocked for security.`,
    }
  }

  const claimed = (args.claimedMime || "").toLowerCase().trim()
  if (!SAFE_UPLOAD_MIMES.has(claimed)) {
    return {
      ok: false, code: "BAD_MIME",
      message: `File type "${claimed || "unknown"}" is not in the allowed list. Only images (PNG/JPG/WebP/GIF), PDFs, and plain text formats (.txt/.md/.csv/.json) are accepted.`,
    }
  }

  // For binary formats (images, PDFs) — magic-byte sniff and require
  // it matches the claimed MIME. Text formats skip the sniff (no
  // reliable magic bytes).
  const sniffed = sniffMime(args.bytes)
  const isBinary = claimed.startsWith("image/") || claimed === "application/pdf"
  if (isBinary) {
    if (!sniffed) {
      return {
        ok: false, code: "MIME_MISMATCH",
        message: `File header doesn't match a recognised ${claimed} format. Try re-uploading.`,
      }
    }
    if (sniffed !== claimed) {
      return {
        ok: false, code: "MIME_MISMATCH",
        message: `File header says ${sniffed} but extension/MIME claims ${claimed}. Refusing to upload (could be a polyglot file).`,
      }
    }
  }

  // Canonical MIME: prefer sniffed if present, else claimed (for text).
  const mimeType = sniffed ?? claimed
  return { ok: true, filename, mimeType, ext }
}
