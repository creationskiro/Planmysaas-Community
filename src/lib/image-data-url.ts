/**
 * Raster-only image data URLs (avatars, workspace logos, feedback
 * screenshots).
 *
 * These routes used to accept anything starting with "data:image/", which
 * includes "data:image/svg+xml": an SVG is a document that can carry
 * <script>. Reported 2026-10-14 (profile picture SVG upload). Our pages
 * render these through <img>, where an SVG's scripts never run, but an
 * image field has no reason to hold active content, so only PNG, JPEG, WebP
 * and GIF are stored, and the decoded bytes must really be that format (a
 * renamed SVG with a "image/png" label is refused too).
 */

const RASTER: Record<string, (b: Buffer) => boolean> = {
  "image/png":  b => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  "image/jpeg": b => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/webp": b => b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP",
  "image/gif":  b => b.length > 6 && (b.toString("ascii", 0, 6) === "GIF87a" || b.toString("ascii", 0, 6) === "GIF89a"),
}

const DATA_URL = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/

/** null when the value is a real PNG/JPEG/WebP/GIF data URL; otherwise why not. */
export function rasterImageDataUrlError(value: string): string | null {
  const m = DATA_URL.exec(value)
  if (!m) return "Use a PNG, JPEG, WebP or GIF image."
  const mime = m[1] === "image/jpg" ? "image/jpeg" : m[1]
  const head = Buffer.from(m[2].slice(0, 64), "base64")
  return RASTER[mime](head) ? null : "That file isn't a valid PNG, JPEG, WebP or GIF image."
}
