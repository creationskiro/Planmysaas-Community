// ────────────────────────────────────────────────────────────────────────────
// Storage abstraction — single shape for every backend (Vercel Blob, R2,
// MinIO, anything S3-compatible). Callers (tutorial recorder/composer,
// future export pipelines) only see this shape; the concrete backend is
// selected at runtime in src/lib/storage/index.ts based on env vars.
//
// Why this exists: when we move from Vercel to Coolify VPS, switching
// from Vercel Blob to Cloudflare R2 should be ONE env var change. No
// caller refactor, no diff sprawl. Clean migration boundary.
// ────────────────────────────────────────────────────────────────────────────

export type StorageData = Buffer | Blob | ReadableStream<Uint8Array> | Uint8Array

export interface PutOptions {
  /** Path inside the bucket (no leading slash). */
  path:         string
  /** Bytes / stream to upload. */
  data:         StorageData
  /** Mime type. Defaults inferred from path if omitted. */
  contentType?: string
  /** When false, paths collide → overwrite. Defaults to true (overwrite). */
  allowOverwrite?: boolean
}

export interface PutResult {
  /** Public URL — direct fetch works without auth.
   *  - Vercel Blob: blob.url
   *  - R2:          ${R2_PUBLIC_URL}/${path} */
  url:  string
  /** Path stored at — same as input (echoed for caller convenience). */
  path: string
  /** Bytes written. */
  size: number
}

export interface StorageBackend {
  /** Backend identifier — useful for logs / health checks. */
  readonly id: "vercel-blob" | "r2" | "local" | "none"
  /** True when env vars are wired correctly. False means caller should
   *  graceful-degrade (e.g. tutorial worker falls back to stub mode). */
  configured(): boolean
  /** Upload bytes; returns a public URL. Resolves null if upload fails
   *  in a way the caller can recover from (e.g. transient 5xx). Throws
   *  for misconfiguration / auth errors so they're loud. */
  put(opts: PutOptions): Promise<PutResult | null>
  /**
   * Read an object's bytes back, using the server's own credentials.
   *
   * This exists so nothing has to depend on the bucket being publicly
   * readable. A founder's spec, competitor teardown or screenshot is private
   * to their workspace; serving it from a public URL protects it with nothing
   * but an unguessable path, and a path that leaks — pasted into a ticket,
   * caught in a referrer, copied into a chat — is readable by anyone forever.
   *
   * Null when the object is missing or the backend is not configured. Throws
   * only on a misconfiguration worth being loud about.
   */
  get(path: string): Promise<GetResult | null>
}

export interface GetResult {
  bytes: Buffer
  contentType: string | null
  size: number
}

export function inferContentType(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? ""
  switch (ext) {
    case "png":  return "image/png"
    case "jpg":
    case "jpeg": return "image/jpeg"
    case "webp": return "image/webp"
    case "mp4":  return "video/mp4"
    case "webm": return "video/webm"
    case "mp3":  return "audio/mpeg"
    case "json": return "application/json"
    case "txt":  return "text/plain"
    case "html": return "text/html"
    case "pdf":  return "application/pdf"
    default:     return "application/octet-stream"
  }
}
