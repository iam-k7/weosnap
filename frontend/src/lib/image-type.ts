// Vercel functions reject request bodies over 4.5 MB; the browser downsizes before upload.
/** Private Storage bucket for every image version (see DATABASE.md). */
export const IMAGE_BUCKET = "project-images";

export const MAX_UPLOAD_BYTES = 4_400_000;

export type ImageKind = "jpeg" | "png" | "webp";

/** Detect the real image type from magic bytes. Never trust the file name or Content-Type. */
export function sniffImageType(b: Uint8Array): ImageKind | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "png";
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}
