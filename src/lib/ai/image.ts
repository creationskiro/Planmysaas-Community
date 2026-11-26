// ────────────────────────────────────────────────────────────────────────────
// OpenAI image generation — the only place in the codebase that talks to the
// images endpoints.
//
// Two calls, deliberately separated:
//
//   generateImage()  → POST /v1/images/generations
//                      Used for the FIRST image of a run (the art-direction
//                      probes). Nothing to anchor to yet.
//
//   editImage()      → POST /v1/images/edits  (multipart)
//                      Changes an existing image. NOT used by the visuals
//                      worker: the editing model holds so tightly to its input
//                      that asking it for a different page of the same product
//                      returns the same page with a new title. Kept because it
//                      is the correct client for an actual edit ("make this
//                      screen's sidebar lighter"), which is a feature the
//                      gallery will want.
//
// Why raw fetch and not the SDK: the rest of src/lib/ai talks to OpenAI with
// fetch + withRetry (see router.ts), and images are a two-endpoint surface.
// Adding an SDK dependency for that is not worth the install.
// ────────────────────────────────────────────────────────────────────────────

import { withRetry } from "./retry"
import { recordUsage } from "./usage"

/** Quality tiers the images API accepts. `high` is the floor for anything with
 *  readable text in it — OpenAI's prompting guide names quality as the setting
 *  that decides whether small UI labels come out legible. */
export type ImageQuality = "low" | "medium" | "high" | "xhigh" | "max"

export const IMAGE_MODELS = {
  /** Fastest high-quality generation. Every screen the visuals worker draws
   *  goes through this one. */
  fast: process.env.OPENAI_IMAGE_MODEL_FAST ?? "gpt-image-2.5-flare",
  /** Editing precision — the model to reach for when changing an image that
   *  already exists, rather than drawing a new one. */
  precise: process.env.OPENAI_IMAGE_MODEL_PRECISE ?? "gpt-image-2.5-sunburst",
} as const

/** $ per 1M output image tokens, for the run cost we record against a job.
 *  Both 2.5 models bill at the same rate; override if that changes. */
const OUTPUT_USD_PER_MTOK = Number(process.env.OPENAI_IMAGE_OUTPUT_USD_PER_MTOK ?? 30)
const INPUT_USD_PER_MTOK = Number(process.env.OPENAI_IMAGE_INPUT_USD_PER_MTOK ?? 8)

export interface ImageResult {
  /** Decoded PNG/WebP bytes, ready for storage.put(). */
  bytes: Buffer
  mime: string
  model: string
  /** Estimated dollars for this single image, from the usage the API returns. */
  costUsd: number
  inputTokens: number
  outputTokens: number
}

export interface GenerateImageOptions {
  prompt: string
  /** "WIDTHxHEIGHT", multiples of 16, ratio within 1:3..3:1. */
  size?: string
  quality?: ImageQuality
  model?: string
  /** png keeps text edges cleanest; webp is ~4x smaller for a gallery. */
  format?: "png" | "webp" | "jpeg"
  /** "transparent" needs png or webp — jpeg has no alpha and the API rejects
   *  the pair. Worth asking for on anything that sits on a page surface: a
   *  cut-out icon survives a background colour change, a baked-in one becomes
   *  a visible black square the first time a section is lightened. */
  background?: "transparent" | "opaque" | "auto"
  label?: string
}

function assertKey(): string {
  const key = process.env.OPENAI_API_KEY
  if (!key) throw new Error("OPENAI_API_KEY is not set — image generation is unavailable")
  return key
}

function costOf(usage: any): { costUsd: number; inputTokens: number; outputTokens: number } {
  const input = usage?.input_tokens ?? 0
  const output = usage?.output_tokens ?? 0
  return {
    inputTokens: input,
    outputTokens: output,
    costUsd: (input / 1_000_000) * INPUT_USD_PER_MTOK + (output / 1_000_000) * OUTPUT_USD_PER_MTOK,
  }
}

function decode(json: any, model: string, format: string, label?: string): ImageResult {
  const b64 = json?.data?.[0]?.b64_json
  if (!b64) throw new Error(`image response carried no b64_json (${JSON.stringify(json).slice(0, 200)})`)
  const cost = costOf(json?.usage)
  // Images bill in image tokens, same shape as text — but at $30/1M output,
  // a single screen costs more than a whole Sonnet section, so it belongs in
  // the same ledger as everything else rather than in a field on a job row.
  recordUsage({
    provider: "openai",
    model,
    purpose: label ?? "image.generate",
    input:  cost.inputTokens,
    output: cost.outputTokens,
    costUsdOverride: cost.costUsd,
  })
  return {
    bytes: Buffer.from(b64, "base64"),
    mime: format === "png" ? "image/png" : format === "webp" ? "image/webp" : "image/jpeg",
    model,
    ...cost,
  }
}

/** A failed image call must carry its HTTP status so withRetry can tell a 429
 *  (worth retrying) from a 400 bad prompt (never worth retrying). */
async function throwForStatus(res: Response, label: string): Promise<never> {
  const body = await res.text().catch(() => "")
  const err: any = new Error(`[${label}] images API ${res.status}: ${body.slice(0, 400)}`)
  err.status = res.status
  throw err
}

export async function generateImage(opts: GenerateImageOptions): Promise<ImageResult> {
  const key = assertKey()
  const model = opts.model ?? IMAGE_MODELS.fast
  const format = opts.format ?? "png"
  const label = opts.label ?? "image.generate"

  return withRetry(async () => {
    const res = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        prompt: opts.prompt,
        size: opts.size ?? "1536x1024",
        quality: opts.quality ?? "high",
        output_format: format,
        ...(opts.background ? { background: opts.background } : {}),
        n: 1,
      }),
    })
    if (!res.ok) await throwForStatus(res, label)
    return decode(await res.json(), model, format, label)
  }, { label, max: 3, baseMs: 2000 })
}

export interface EditImageOptions extends GenerateImageOptions {
  /** Style anchors. Order matters: the prompt refers to them as "Image 1",
   *  "Image 2", … which is how OpenAI's guide says to assign a reference its
   *  role. Keep this to one or two — more dilutes the anchor. */
  references: { bytes: Buffer; mime: string; filename: string }[]
}

export async function editImage(opts: EditImageOptions): Promise<ImageResult> {
  const key = assertKey()
  const model = opts.model ?? IMAGE_MODELS.precise
  const format = opts.format ?? "png"
  const label = opts.label ?? "image.edit"
  if (opts.references.length === 0) throw new Error("editImage needs at least one reference image")

  return withRetry(async () => {
    const form = new FormData()
    form.append("model", model)
    form.append("prompt", opts.prompt)
    form.append("size", opts.size ?? "1536x1024")
    form.append("quality", opts.quality ?? "high")
    form.append("output_format", format)
    form.append("n", "1")
    for (const ref of opts.references) {
      form.append("image[]", new Blob([new Uint8Array(ref.bytes)], { type: ref.mime }), ref.filename)
    }

    const res = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: form,
    })
    if (!res.ok) await throwForStatus(res, label)
    return decode(await res.json(), model, format, label)
  }, { label, max: 3, baseMs: 2000 })
}

export function imageGenerationConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY)
}
