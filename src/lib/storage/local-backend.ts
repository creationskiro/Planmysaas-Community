// ────────────────────────────────────────────────────────────────────────────
// Local-disk storage — the Community Edition default.
//
// Files live under STORAGE_DIR (default ./data/uploads; /app/data/uploads in
// the Docker image, which docker-compose mounts as a volume). Reads go
// through storage.get() and a session-checked route, exactly like R2, so the
// directory is never served directly.
// ────────────────────────────────────────────────────────────────────────────

import { promises as fs } from "node:fs"
import path from "node:path"
import { inferContentType, type GetResult, type PutOptions, type PutResult, type StorageBackend } from "./types"

function root(): string {
  return path.resolve(process.env.STORAGE_DIR || path.join(process.cwd(), "data", "uploads"))
}

/** Resolve a storage path inside the root; refuse anything that escapes it. */
function resolveInside(p: string): string | null {
  const base = root()
  const full = path.resolve(base, p.replace(/^\/+/, ""))
  return full === base || full.startsWith(base + path.sep) ? full : null
}

async function toBuffer(data: PutOptions["data"]): Promise<Buffer> {
  if (data instanceof Buffer) return data
  if (data instanceof Uint8Array) return Buffer.from(data)
  if (data instanceof ReadableStream) return Buffer.from(await new Response(data).arrayBuffer())
  return Buffer.from(await (data as Blob).arrayBuffer())
}

export const localBackend: StorageBackend = {
  id: "local",

  configured() {
    return process.env.STORAGE_DRIVER !== "none"
  },

  async put(opts: PutOptions): Promise<PutResult | null> {
    const full = resolveInside(opts.path)
    if (!full) throw new Error(`storage path escapes STORAGE_DIR: ${opts.path}`)
    try {
      if (opts.allowOverwrite === false) {
        const exists = await fs.stat(full).then(() => true, () => false)
        if (exists) return null
      }
      const bytes = await toBuffer(opts.data)
      await fs.mkdir(path.dirname(full), { recursive: true })
      await fs.writeFile(full, bytes)
      return { url: "", path: opts.path, size: bytes.length }
    } catch (e) {
      console.error("[storage.local] write failed:", opts.path, (e as Error).message)
      return null
    }
  },

  async get(p: string): Promise<GetResult | null> {
    const full = resolveInside(p)
    if (!full) return null
    try {
      const bytes = await fs.readFile(full)
      return { bytes, contentType: inferContentType(p), size: bytes.length }
    } catch {
      return null
    }
  },
}
