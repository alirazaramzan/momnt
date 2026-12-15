import { z } from "zod";
import { PREVIEW_MAX_BYTES } from "../preview-lab/types.ts";

/**
 * Validation schema for requesting a signed upload URL in the private
 * `preview-lab` Supabase Storage bucket.
 *
 * Only JPEG previews generated in the browser worker are accepted.
 */
export const createPreviewUploadUrlSchema = z.object({
  previewFileName: z
    .string()
    .trim()
    .min(1, "Preview file name is required")
    .max(160, "Preview file name is too long")
    .refine(
      (name) => /\.(jpe?g)$/i.test(name),
      "Preview file name must end with .jpg or .jpeg"
    ),
  previewBytes: z
    .number()
    .int("Preview size must be a whole number of bytes")
    .positive("Preview file is empty")
    .max(
      PREVIEW_MAX_BYTES,
      "Generated preview exceeds the 5 MB bucket limit"
    ),
  contentType: z.literal("image/jpeg", {
    error: "Only JPEG previews can be uploaded to preview-lab",
  }),
});

export type CreatePreviewUploadUrlInput = z.infer<
  typeof createPreviewUploadUrlSchema
>;

/**
 * Sanitizes a preview file name into a safe storage object leaf name ending
 * with `.jpg` (no slashes, traversal segments, or control characters).
 */
export function sanitizePreviewLeafName(fileName: string): string {
  const leaf = fileName.split(/[/\\]/).pop() ?? "preview.jpg";
  const withoutExt = leaf.replace(/\.[^.]+$/, "");
  const cleaned = withoutExt
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

  return `${cleaned || "preview"}.jpg`;
}
