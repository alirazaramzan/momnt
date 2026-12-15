import type { PreviewMetricsRow } from "./types.ts";

/**
 * Formats a byte count into a readable string with tabular-friendly numbers.
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

/**
 * Formats processing duration in milliseconds or seconds.
 */
export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "0 ms";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

/**
 * Computes percentage size reduction from original to preview bytes.
 * Positive values mean the preview is smaller than the original.
 */
export function computeReductionPercent(
  originalBytes: number,
  previewBytes: number
): number {
  if (!Number.isFinite(originalBytes) || originalBytes <= 0) return 0;
  return ((originalBytes - previewBytes) / originalBytes) * 100;
}

/**
 * Builds a clean preview filename ending in `-preview.jpg` from any source filename.
 */
export function buildPreviewFileName(originalName: string): string {
  const leaf = originalName.split(/[/\\]/).pop() ?? "image";
  const withoutExt = leaf.replace(/\.[^.]+$/, "");
  const cleaned = withoutExt
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

  return `${cleaned || "image"}-preview.jpg`;
}

/**
 * Extracts a lowercase file extension (without the leading dot), or "" if absent.
 */
export function getFileExtension(fileName: string): string {
  const leaf = fileName.split(/[/\\]/).pop() ?? "";
  const dot = leaf.lastIndexOf(".");
  if (dot <= 0 || dot === leaf.length - 1) return "";
  return leaf.slice(dot + 1).toLowerCase();
}

/**
 * Escapes a single CSV field per RFC 4180.
 */
export function escapeCsvField(
  value: string | number | null | undefined
): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const METRICS_CSV_HEADERS = [
  "file_name",
  "preview_file_name",
  "file_type",
  "extension",
  "extraction_method",
  "original_bytes",
  "original_kb",
  "preview_bytes",
  "preview_kb",
  "reduction_percent",
  "processing_time_ms",
  "source_width",
  "source_height",
  "preview_width",
  "preview_height",
  "jpeg_quality",
  "max_long_edge_px",
  "upload_status",
  "storage_bucket",
  "storage_path",
] as const;

/**
 * Serializes preview lab rows into an RFC 4180 CSV string suitable for Python
 * SSIM / PSNR evaluation scripts (`csv.DictReader` / `pandas.read_csv`).
 */
export function buildMetricsCsv(rows: PreviewMetricsRow[]): string {
  const lines: string[] = [METRICS_CSV_HEADERS.join(",")];

  for (const row of rows) {
    const uploadStatus =
      row.status === "uploaded"
        ? "uploaded"
        : row.status === "upload_failed"
          ? "upload_failed"
          : row.status === "process_failed"
            ? "process_failed"
            : "pending";

    const values: Array<string | number | null> = [
      row.fileName,
      row.previewFileName,
      row.sourceKind ?? "",
      row.extension.toUpperCase(),
      row.extractionMethod ?? "",
      row.originalBytes,
      (row.originalBytes / 1024).toFixed(2),
      row.previewBytes,
      row.previewBytes !== null ? (row.previewBytes / 1024).toFixed(2) : "",
      row.reductionPercent !== null ? row.reductionPercent.toFixed(2) : "",
      row.processingTimeMs !== null ? row.processingTimeMs.toFixed(1) : "",
      row.sourceWidth,
      row.sourceHeight,
      row.previewWidth,
      row.previewHeight,
      row.jpegQuality.toFixed(2),
      row.maxLongEdge,
      uploadStatus,
      row.storageBucket,
      row.storagePath ?? "",
    ];

    lines.push(values.map(escapeCsvField).join(","));
  }

  return lines.join("\r\n") + "\r\n";
}
