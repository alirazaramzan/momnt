"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, RotateCcw, Upload } from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  Chip,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { EmptyState } from "@/components/patterns";
import {
  buildMetricsCsv,
  buildPreviewFileName,
  formatBytes,
  formatDurationMs,
  getFileExtension,
} from "@/lib/preview-lab/csv";
import {
  FILE_INPUT_ACCEPT,
  PREVIEW_JPEG_QUALITY,
  PREVIEW_LAB_BUCKET,
  PREVIEW_MAX_LONG_EDGE,
  type PreviewMetricsRow,
} from "@/lib/preview-lab/types";
import { uploadPreviewWithProgress } from "@/lib/preview-lab/upload";
import { PreviewWorkerClient } from "@/lib/preview-lab/worker-client";
import { createPreviewUploadUrl } from "./actions";

function createRowId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function PreviewLabClient() {
  const [rows, setRows] = useState<PreviewMetricsRow[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const workerRef = useRef<PreviewWorkerClient | null>(null);
  const rowsRef = useRef<PreviewMetricsRow[]>(rows);

  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  const getWorker = useCallback(() => {
    if (!workerRef.current) {
      workerRef.current = new PreviewWorkerClient();
    }
    return workerRef.current;
  }, []);

  const updateRow = useCallback(
    (id: string, patch: Partial<PreviewMetricsRow>) => {
      setRows((prev) =>
        prev.map((row) => (row.id === id ? { ...row, ...patch } : row))
      );
    },
    []
  );

  const uploadSinglePreview = useCallback(
    async (
      id: string,
      previewBlob: Blob,
      previewFileName: string
    ): Promise<void> => {
      updateRow(id, {
        status: "uploading",
        uploadProgress: 0,
        error: null,
      });

      const signed = await createPreviewUploadUrl({
        previewFileName,
        previewBytes: previewBlob.size,
        contentType: "image/jpeg",
      });

      if (!signed.ok) {
        updateRow(id, {
          status: "upload_failed",
          uploadProgress: 0,
          error: signed.error,
        });
        return;
      }

      try {
        await uploadPreviewWithProgress({
          signedUrl: signed.signedUrl,
          previewBlob,
          previewFileName,
          onProgress: (percent) => {
            updateRow(id, { uploadProgress: percent });
          },
        });

        updateRow(id, {
          status: "uploaded",
          uploadProgress: 100,
          storageBucket: signed.bucket,
          storagePath: signed.storagePath,
          error: null,
        });
      } catch (err) {
        const message =
          err instanceof Error && err.message
            ? err.message
            : "Upload failed. Retry to upload this preview.";
        updateRow(id, {
          status: "upload_failed",
          uploadProgress: 0,
          error: message,
        });
      }
    },
    [updateRow]
  );

  const processAndUploadFiles = useCallback(
    async (selectedFiles: File[]) => {
      if (selectedFiles.length === 0) return;
      setBannerError(null);

      const newItems = selectedFiles.map((file) => {
        const id = createRowId();
        const row: PreviewMetricsRow = {
          id,
          fileName: file.name,
          previewFileName: buildPreviewFileName(file.name),
          sourceKind: null,
          extension: getFileExtension(file.name),
          extractionMethod: null,
          originalBytes: file.size,
          previewBytes: null,
          reductionPercent: null,
          processingTimeMs: null,
          sourceWidth: null,
          sourceHeight: null,
          previewWidth: null,
          previewHeight: null,
          jpegQuality: PREVIEW_JPEG_QUALITY,
          maxLongEdge: PREVIEW_MAX_LONG_EDGE,
          status: "queued",
          uploadProgress: 0,
          storageBucket: PREVIEW_LAB_BUCKET,
          storagePath: null,
          error: null,
          previewBlob: null,
        };
        return { file, row };
      });

      setRows((prev) => [...prev, ...newItems.map((item) => item.row)]);

      const worker = getWorker();
      const uploadPromises: Promise<void>[] = [];

      // Process files sequentially in the Web Worker to keep peak RAW memory bounded,
      // while letting each completed preview upload immediately.
      for (const { file, row } of newItems) {
        updateRow(row.id, { status: "processing", error: null });

        try {
          const result = await worker.process({
            id: row.id,
            file,
            maxLongEdge: PREVIEW_MAX_LONG_EDGE,
            quality: PREVIEW_JPEG_QUALITY,
          });

          if (!result.ok) {
            updateRow(row.id, {
              status: "process_failed",
              error: result.error,
            });
            continue;
          }

          const previewBlob = new Blob([result.previewBuffer], {
            type: "image/jpeg",
          });

          updateRow(row.id, {
            previewFileName: result.previewFileName,
            sourceKind: result.sourceKind,
            extension: result.extension,
            extractionMethod: result.extractionMethod,
            originalBytes: result.originalBytes,
            previewBytes: result.previewBytes,
            reductionPercent: result.reductionPercent,
            processingTimeMs: result.processingTimeMs,
            sourceWidth: result.sourceWidth,
            sourceHeight: result.sourceHeight,
            previewWidth: result.previewWidth,
            previewHeight: result.previewHeight,
            previewBlob,
            status: "uploading",
            uploadProgress: 0,
            error: null,
          });

          uploadPromises.push(
            uploadSinglePreview(row.id, previewBlob, result.previewFileName)
          );
        } catch (err) {
          const message =
            err instanceof Error && err.message
              ? err.message
              : "Could not process this file in the Web Worker.";
          updateRow(row.id, {
            status: "process_failed",
            error: message,
          });
        }
      }

      await Promise.allSettled(uploadPromises);
    },
    [getWorker, updateRow, uploadSinglePreview]
  );

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target.files;
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    // Reset input so selecting the same file again still triggers onChange.
    event.target.value = "";
    void processAndUploadFiles(files);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length === 0) return;
    void processAndUploadFiles(files);
  };

  const handleRetryRow = (row: PreviewMetricsRow) => {
    if (!row.previewBlob) return;
    void uploadSinglePreview(row.id, row.previewBlob, row.previewFileName);
  };

  const handleRetryAllFailed = () => {
    const failed = rowsRef.current.filter(
      (r) => r.status === "upload_failed" && r.previewBlob !== null
    );
    for (const row of failed) {
      if (row.previewBlob) {
        void uploadSinglePreview(row.id, row.previewBlob, row.previewFileName);
      }
    }
  };

  const handleExportCsv = () => {
    const processed = rows.filter((r) => r.previewBytes !== null);
    if (processed.length === 0) {
      setBannerError("Process at least one image before exporting metrics.");
      return;
    }

    setBannerError(null);
    const csv = buildMetricsCsv(rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const now = new Date();
    const stamp = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0"),
      "-",
      String(now.getHours()).padStart(2, "0"),
      String(now.getMinutes()).padStart(2, "0"),
      String(now.getSeconds()).padStart(2, "0"),
    ].join("");

    const link = document.createElement("a");
    link.href = url;
    link.download = `preview-lab-metrics-${stamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleClear = () => {
    setRows([]);
    setBannerError(null);
  };

  const openFilePicker = () => {
    fileInputRef.current?.click();
  };

  const summary = useMemo(() => {
    const total = rows.length;
    const active = rows.filter(
      (r) =>
        r.status === "queued" ||
        r.status === "processing" ||
        r.status === "uploading"
    ).length;
    const uploaded = rows.filter((r) => r.status === "uploaded").length;
    const failedUploads = rows.filter(
      (r) => r.status === "upload_failed" && r.previewBlob !== null
    ).length;
    const failedProcess = rows.filter(
      (r) => r.status === "process_failed"
    ).length;

    const processed = rows.filter((r) => r.previewBytes !== null);
    const totalOriginalBytes = processed.reduce(
      (sum, r) => sum + r.originalBytes,
      0
    );
    const totalPreviewBytes = processed.reduce(
      (sum, r) => sum + (r.previewBytes ?? 0),
      0
    );
    const avgReduction =
      processed.length > 0
        ? processed.reduce((sum, r) => sum + (r.reductionPercent ?? 0), 0) /
          processed.length
        : 0;
    const avgProcessingMs =
      processed.length > 0
        ? processed.reduce((sum, r) => sum + (r.processingTimeMs ?? 0), 0) /
          processed.length
        : 0;

    // Uploadable count excludes files that failed local processing
    const uploadableRows = rows.filter((r) => r.status !== "process_failed");
    const overallUploadPercent =
      uploadableRows.length > 0
        ? Math.round(
            uploadableRows.reduce((sum, r) => {
              if (r.status === "uploaded") return sum + 100;
              if (r.status === "uploading") return sum + r.uploadProgress;
              return sum;
            }, 0) / uploadableRows.length
          )
        : 0;

    return {
      total,
      active,
      uploaded,
      failedUploads,
      failedProcess,
      processedCount: processed.length,
      uploadableCount: uploadableRows.length,
      totalOriginalBytes,
      totalPreviewBytes,
      avgReduction,
      avgProcessingMs,
      overallUploadPercent,
    };
  }, [rows]);

  const progressFillClass =
    summary.uploadableCount > 0 &&
    summary.uploaded === summary.uploadableCount &&
    summary.failedUploads === 0
      ? "bg-verified"
      : summary.active === 0 && summary.failedUploads > 0
        ? "bg-alert"
        : "bg-midnight";

  return (
    <div className="space-y-8">
      {/* File selection card */}
      <Card>
        <CardContent className="p-6 space-y-6">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={[
              "rounded-[2px] border border-dashed p-6 transition-colors",
              isDragging
                ? "border-midnight bg-mist/60"
                : "border-border bg-chalk",
            ].join(" ")}
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <p className="font-sans text-base font-semibold text-midnight">
                  Select RAW or JPEG files
                </p>
                <p className="font-sans text-sm text-slate leading-relaxed">
                  Accepts CR2, NEF, ARW, DNG, and JPEG files. Each file is
                  processed off the main thread in a Web Worker (max{" "}
                  {PREVIEW_MAX_LONG_EDGE} px long edge, JPEG quality{" "}
                  {PREVIEW_JPEG_QUALITY}), and only the preview is uploaded to
                  the private {PREVIEW_LAB_BUCKET} bucket.
                </p>
              </div>

              <div className="shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept={FILE_INPUT_ACCEPT}
                  onChange={handleFileChange}
                  className="sr-only"
                  aria-label="Select RAW or JPEG files"
                />
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  className="min-h-[44px] w-full sm:w-auto"
                  onClick={openFilePicker}
                >
                  <Upload
                    className="size-4 shrink-0"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  Select files
                </Button>
              </div>
            </div>
          </div>

          {bannerError && (
            <div
              role="alert"
              className="rounded-[2px] border border-alert bg-chalk px-4 py-3 text-sm text-alert"
            >
              {bannerError}
            </div>
          )}

          {/* Batch actions */}
          {rows.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
              <p className="font-sans text-xs text-slate tabular-nums">
                {summary.uploaded} of {summary.uploadableCount} previews
                uploaded
                {summary.failedUploads > 0
                  ? ` · ${summary.failedUploads} upload failed`
                  : ""}
                {summary.failedProcess > 0
                  ? ` · ${summary.failedProcess} unreadable`
                  : ""}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                {summary.failedUploads > 0 && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="min-h-[44px] sm:min-h-[36px]"
                    onClick={handleRetryAllFailed}
                  >
                    <RotateCcw
                      className="size-3.5 shrink-0"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    Retry failed ({summary.failedUploads})
                  </Button>
                )}

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="min-h-[44px] sm:min-h-[36px]"
                  disabled={summary.processedCount === 0}
                  onClick={handleExportCsv}
                >
                  <Download
                    className="size-3.5 shrink-0"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  Export CSV
                </Button>

                <Button
                  type="button"
                  variant="quiet"
                  size="sm"
                  className="min-h-[44px] sm:min-h-[36px]"
                  disabled={summary.active > 0}
                  onClick={handleClear}
                >
                  Clear list
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Overall upload progress + summary metrics */}
      {rows.length > 0 && (
        <Card>
          <CardContent className="p-6 space-y-6">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-4 text-sm">
                <span className="font-sans font-medium text-midnight">
                  Preview upload progress
                </span>
                <span className="font-sans text-slate tabular-nums">
                  {summary.overallUploadPercent}% ({summary.uploaded}/
                  {summary.uploadableCount})
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Overall preview upload progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={summary.overallUploadPercent}
                className="h-2 w-full rounded-[2px] bg-mist overflow-hidden"
              >
                <div
                  className={`h-full transition-[width] duration-200 ease-out ${progressFillClass}`}
                  style={{ width: `${summary.overallUploadPercent}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-border">
              <div className="space-y-1">
                <p className="font-sans text-xs text-slate">Total original</p>
                <p className="font-sans text-lg font-semibold text-midnight tabular-nums">
                  {formatBytes(summary.totalOriginalBytes)}
                </p>
              </div>
              <div className="space-y-1">
                <p className="font-sans text-xs text-slate">Total preview</p>
                <p className="font-sans text-lg font-semibold text-midnight tabular-nums">
                  {formatBytes(summary.totalPreviewBytes)}
                </p>
              </div>
              <div className="space-y-1">
                <p className="font-sans text-xs text-slate">
                  Average reduction
                </p>
                <p className="font-sans text-lg font-semibold text-midnight tabular-nums">
                  {summary.processedCount > 0
                    ? `${summary.avgReduction.toFixed(1)}%`
                    : "—"}
                </p>
              </div>
              <div className="space-y-1">
                <p className="font-sans text-xs text-slate">
                  Average processing time
                </p>
                <p className="font-sans text-lg font-semibold text-midnight tabular-nums">
                  {summary.processedCount > 0
                    ? formatDurationMs(summary.avgProcessingMs)
                    : "—"}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Results table or empty state */}
      {rows.length === 0 ? (
        <EmptyState
          message="Select RAW or JPEG files above to generate 2048 px previews, upload them to private storage, and export metrics."
          actionLabel="Select files"
          onAction={openFilePicker}
        />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>File</TableHead>
                <TableHead>Original size</TableHead>
                <TableHead>Preview size</TableHead>
                <TableHead>Reduction</TableHead>
                <TableHead>Processing time</TableHead>
                <TableHead>Upload</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const dimsCaption =
                  row.sourceWidth &&
                  row.sourceHeight &&
                  row.previewWidth &&
                  row.previewHeight
                    ? `${row.sourceWidth}×${row.sourceHeight} → ${row.previewWidth}×${row.previewHeight}`
                    : null;

                return (
                  <TableRow key={row.id}>
                    <TableCell className="min-w-[200px]">
                      <div className="space-y-0.5">
                        <p className="font-sans text-sm font-medium text-midnight break-all">
                          {row.fileName}
                        </p>
                        <p className="font-sans text-xs text-slate tabular-nums">
                          {[
                            row.sourceKind
                              ? `${row.sourceKind} (${row.extension.toUpperCase()})`
                              : row.extension
                                ? row.extension.toUpperCase()
                                : null,
                            dimsCaption,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "Waiting for worker"}
                        </p>
                      </div>
                    </TableCell>

                    <TableCell className="whitespace-nowrap">
                      {formatBytes(row.originalBytes)}
                    </TableCell>

                    <TableCell className="whitespace-nowrap">
                      {row.previewBytes !== null
                        ? formatBytes(row.previewBytes)
                        : "—"}
                    </TableCell>

                    <TableCell className="whitespace-nowrap">
                      {row.reductionPercent !== null
                        ? `${row.reductionPercent.toFixed(1)}%`
                        : "—"}
                    </TableCell>

                    <TableCell className="whitespace-nowrap">
                      {row.processingTimeMs !== null
                        ? formatDurationMs(row.processingTimeMs)
                        : "—"}
                    </TableCell>

                    <TableCell className="min-w-[180px]">
                      <RowUploadCell row={row} onRetry={handleRetryRow} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}

function RowUploadCell({
  row,
  onRetry,
}: {
  row: PreviewMetricsRow;
  onRetry: (row: PreviewMetricsRow) => void;
}) {
  if (row.status === "queued") {
    return (
      <Chip variant="neutral" size="sm">
        Queued
      </Chip>
    );
  }

  if (row.status === "processing") {
    return (
      <Chip variant="brass-outline" size="sm" dot>
        Processing
      </Chip>
    );
  }

  if (row.status === "uploading") {
    return (
      <div className="space-y-1.5 min-w-[140px]">
        <div className="flex items-center justify-between text-xs text-slate tabular-nums">
          <span>Uploading</span>
          <span>{row.uploadProgress}%</span>
        </div>
        <div
          role="progressbar"
          aria-label={`Upload progress for ${row.fileName}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={row.uploadProgress}
          className="h-1.5 w-full rounded-[2px] bg-mist overflow-hidden"
        >
          <div
            className="h-full bg-midnight transition-[width] duration-150 ease-out"
            style={{ width: `${row.uploadProgress}%` }}
          />
        </div>
      </div>
    );
  }

  if (row.status === "uploaded") {
    return (
      <div className="space-y-1">
        <Chip variant="verified" size="sm" dot>
          Uploaded
        </Chip>
        {row.storagePath && (
          <p className="font-sans text-[11px] text-slate truncate max-w-[200px]" title={row.storagePath}>
            {row.storagePath.split("/").pop()}
          </p>
        )}
      </div>
    );
  }

  if (row.status === "upload_failed") {
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Chip variant="alert" size="sm" dot>
            Upload failed
          </Chip>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="min-h-[32px]"
            onClick={() => onRetry(row)}
          >
            <RotateCcw
              className="size-3 shrink-0"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            Retry upload
          </Button>
        </div>
        {row.error && (
          <p className="font-sans text-xs text-alert leading-snug" role="alert">
            {row.error}
          </p>
        )}
      </div>
    );
  }

  // process_failed
  return (
    <div className="space-y-1">
      <Chip variant="alert" size="sm" dot>
        Failed
      </Chip>
      {row.error && (
        <p className="font-sans text-xs text-alert leading-snug" role="alert">
          {row.error}
        </p>
      )}
    </div>
  );
}
