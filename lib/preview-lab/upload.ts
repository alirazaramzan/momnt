export interface UploadPreviewOptions {
  signedUrl: string;
  previewBlob: Blob;
  previewFileName: string;
  onProgress: (percent: number) => void;
}

/**
 * Uploads a single generated JPEG preview to a Supabase Storage signed upload
 * URL using XMLHttpRequest so the UI can show real byte-level upload progress.
 *
 * Matches Supabase Storage's `uploadToSignedUrl` multipart format (PUT with
 * FormData containing `cacheControl` and the JPEG file under key `""`).
 */
export function uploadPreviewWithProgress({
  signedUrl,
  previewBlob,
  previewFileName,
  onProgress,
}: UploadPreviewOptions): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", signedUrl, true);
    xhr.setRequestHeader("x-upsert", "true");

    xhr.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(100, Math.round((event.loaded / event.total) * 100));
        onProgress(pct);
      }
    });

    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
        return;
      }

      let message = `Upload failed (HTTP ${xhr.status}). Retry to upload this preview.`;
      try {
        const parsed = JSON.parse(xhr.responseText) as {
          message?: string;
          error?: string;
        };
        const detail = parsed.message || parsed.error;
        if (detail) {
          message = `${detail}. Retry to upload this preview.`;
        }
      } catch {
        // Non-JSON error body; keep status-based message.
      }
      reject(new Error(message));
    });

    xhr.addEventListener("error", () => {
      reject(
        new Error(
          "Network error while uploading preview. Check your connection and retry."
        )
      );
    });

    xhr.addEventListener("abort", () => {
      reject(new Error("Upload was interrupted. Retry to upload this preview."));
    });

    const formData = new FormData();
    formData.append("cacheControl", "3600");
    formData.append(
      "",
      new File([previewBlob], previewFileName, { type: "image/jpeg" })
    );

    xhr.send(formData);
  });
}
