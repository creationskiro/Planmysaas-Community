// ────────────────────────────────────────────────────────────────────────────
// Cloudflare R2 backend.
//
// R2 is S3-compatible — we use the same @aws-sdk/client-s3 most of the
// JS ecosystem uses for AWS S3, just pointed at R2's endpoint. Pricing:
// $0 egress (huge win vs Vercel Blob $0.15/GB) + $0.015/GB-month storage.
// Free tier covers 10 GB storage + 1M Class A ops + 10M Class B ops/mo —
// enough for thousands of tutorial videos before the bill kicks in.
//
// Public read access:
//   Two paths to make uploaded objects publicly fetchable:
//   1. Custom domain bound to the bucket (recommended for prod). Set
//      R2_PUBLIC_URL=https://cdn.planmysaas.com — that's where readers
//      pull from.
//   2. *.r2.dev subdomain (for dev / staging only — Cloudflare rate-
//      limits these). Set R2_PUBLIC_URL=https://pub-XXXX.r2.dev.
// Either way the bucket must have "public access" toggled on for the
// returned URLs to actually resolve.
//
// Required env vars:
//   R2_ACCOUNT_ID         — Cloudflare account ID (10-char hex)
//   R2_ACCESS_KEY_ID      — generated in Cloudflare R2 → Manage API Tokens
//   R2_SECRET_ACCESS_KEY  — paired with the above
//   R2_BUCKET             — bucket name (e.g. "planmysaas-prod"). Also
//                           accepted as R2_BUCKET_NAME, the spelling the
//                           backup module has always taken; see ./r2-env.
//   R2_PUBLIC_URL         — public origin (custom domain or r2.dev URL)
// ────────────────────────────────────────────────────────────────────────────

import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3"
import type { StorageBackend, PutOptions, PutResult, GetResult } from "./types"
import { inferContentType } from "./types"
import { r2Bucket as resolveBucket, r2Configured } from "./r2-env"

let _client: S3Client | null = null

function getClient(): S3Client | null {
  if (_client) return _client

  const accountId = process.env.R2_ACCOUNT_ID
  const accessKey = process.env.R2_ACCESS_KEY_ID
  const secretKey = process.env.R2_SECRET_ACCESS_KEY
  if (!accountId || !accessKey || !secretKey) return null

  _client = new S3Client({
    // R2's S3-compatible endpoint format — region "auto" is the
    // documented sentinel; the AWS SDK requires *some* region string.
    region:   "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId:     accessKey,
      secretAccessKey: secretKey,
    },
  })
  return _client
}

function getPublicUrl(path: string): string | null {
  const base = process.env.R2_PUBLIC_URL
  if (!base) return null
  // Trim trailing slash + leading slash on path so the join is clean.
  const trimmedBase = base.replace(/\/$/, "")
  const trimmedPath = path.replace(/^\//, "")
  return `${trimmedBase}/${trimmedPath}`
}

/** What this backend needs, and which of it this deployment has. Both live in
 *  ./r2-env, which is also what the backup module's spellings are reconciled
 *  against — a bucket set as R2_BUCKET_NAME is found here too, instead of this
 *  backend reporting "not configured" while the nightly backup runs fine. */
export { missingR2Requirements as missingR2Env, r2EnvReport, r2Bucket } from "./r2-env"

export const r2Backend: StorageBackend = {
  id: "r2",

  configured() {
    return r2Configured()
  },

  async get(path: string): Promise<GetResult | null> {
    if (!this.configured()) return null
    const client = getClient()
    if (!client) return null

    try {
      const res = await client.send(new GetObjectCommand({
        Bucket: resolveBucket(),
        Key:    path,
      }))
      if (!res.Body) return null
      // transformToByteArray is on the SDK's streaming body in Node; it reads
      // the whole object, which is what every caller here wants (files are
      // capped at 5 MB on upload).
      const bytes = Buffer.from(
        await (res.Body as unknown as { transformToByteArray: () => Promise<Uint8Array> })
          .transformToByteArray(),
      )
      return {
        bytes,
        contentType: res.ContentType ?? null,
        size: bytes.length,
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "r2 read failed"
      // A missing key is normal — an expired or purged file. R2 words it as
      // "The specified key does not exist", not S3's NoSuchKey, so matching
      // only the S3 codes logged every ordinary miss as an error.
      if (!/NoSuchKey|NotFound|does not exist/i.test(msg)) {
        console.error("[storage.r2] read failed:", path, msg)
      }
      return null
    }
  },

  async put(opts: PutOptions): Promise<PutResult | null> {
    if (!this.configured()) return null
    const client = getClient()
    if (!client) return null
    const bucket = resolveBucket()

    // Normalise body to a Buffer — S3 SDK accepts Uint8Array, ReadableStream,
    // and string; we standardise so size accounting is reliable.
    const data = opts.data
    const body: Buffer | Uint8Array | ReadableStream<Uint8Array> =
      data instanceof Buffer ? data :
      data instanceof Uint8Array ? data :
      data instanceof ReadableStream ? data :
      Buffer.from(await (data as Blob).arrayBuffer())

    const size =
      body instanceof Buffer ? body.length :
      body instanceof Uint8Array ? body.byteLength :
      0  // streams: unknown until consumed

    try {
      await client.send(new PutObjectCommand({
        Bucket:        bucket,
        Key:           opts.path,
        Body:          body,
        ContentType:   opts.contentType ?? inferContentType(opts.path),
        // The bucket is private. Objects are read back through storage.get()
        // with these same credentials and served by a session-checked route,
        // so nothing here depends on public access any more.
        CacheControl:  "private, max-age=300, must-revalidate",
      }))

      // R2_PUBLIC_URL is optional now. It used to be required, and an upload
      // with it missing was thrown away — which made sense when the only way
      // to read a file back was a public URL. Reads go through storage.get()
      // now, so an absent public origin is a private bucket working correctly,
      // not a failure. The url is kept only for older rows that still carry
      // one; nothing reads it for access.
      const url = getPublicUrl(opts.path) ?? ""
      return { url, path: opts.path, size }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "r2 upload failed"
      console.error("[storage.r2] upload failed:", opts.path, msg)
      return null
    }
  },
}
