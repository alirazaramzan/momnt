/// <reference lib="webworker" />

import {
  buildPreviewFileName,
  computeReductionPercent,
  getFileExtension,
} from "./csv";
import {
  computeTargetDimensions,
  extractEmbeddedJpegFromRaw,
  isJpegBytes,
} from "./raw-extract";
import {
  JPEG_EXTENSIONS,
  RAW_EXTENSIONS,
  type ExtractionMethod,
  type PreviewWorkerRequest,
  type PreviewWorkerResponse,
  type SourceKind,
} from "./types";

const RAW_SET = new Set<string>(RAW_EXTENSIONS);
const JPEG_SET = new Set<string>(JPEG_EXTENSIONS);

async function processFile(
  request: PreviewWorkerRequest
): Promise<PreviewWorkerResponse> {
  const { id, file, maxLongEdge, quality } = request;
  const startedAt = performance.now();

  try {
    const ext = getFileExtension(file.name);
    const isRaw = RAW_SET.has(ext);
    const isJpeg =
      JPEG_SET.has(ext) || (!isRaw && file.type.toLowerCase() === "image/jpeg");

    if (!isRaw && !isJpeg) {
      return {
        id,
        ok: false,
        fileName: file.name,
        error:
          "Unsupported format. Select CR2, NEF, ARW, DNG, or JPEG files.",
      };
    }

    const originalBuffer = await file.arrayBuffer();
    const originalBytes = originalBuffer.byteLength;
    if (originalBytes === 0) {
      return {
        id,
        ok: false,
        fileName: file.name,
        error: "This file is empty. Select a valid RAW or JPEG image.",
      };
    }

    let sourceKind: SourceKind;
    let extractionMethod: ExtractionMethod;
    let sourceBlob: Blob;

    if (isRaw) {
      sourceKind = "RAW";
      const extracted = await extractEmbeddedJpegFromRaw(originalBuffer);
      if (!extracted) {
        return {
          id,
          ok: false,
          fileName: file.name,
          error:
            "No embedded JPEG preview was found in this RAW file.",
        };
      }
      extractionMethod = extracted.method;
      // Copy slice into its own ArrayBuffer so Blob creation is strictly typed
      const copy = new Uint8Array(extracted.bytes.byteLength);
      copy.set(extracted.bytes);
      sourceBlob = new Blob([copy], { type: "image/jpeg" });
    } else {
      sourceKind = "JPEG";
      extractionMethod = "direct_jpeg";
      const header = new Uint8Array(originalBuffer, 0, Math.min(4, originalBytes));
      if (!isJpegBytes(header)) {
        return {
          id,
          ok: false,
          fileName: file.name,
          error:
            "This file does not appear to be a valid JPEG image.",
        };
      }
      sourceBlob = new Blob([originalBuffer], { type: "image/jpeg" });
    }

    if (typeof OffscreenCanvas === "undefined") {
      return {
        id,
        ok: false,
        fileName: file.name,
        error:
          "This browser does not support OffscreenCanvas inside a Web Worker. Use Chrome.",
      };
    }

    const bitmap = await createImageBitmap(sourceBlob);
    let previewBlob: Blob;
    let sourceWidth: number;
    let sourceHeight: number;
    let targetWidth: number;
    let targetHeight: number;

    try {
      sourceWidth = bitmap.width;
      sourceHeight = bitmap.height;
      const target = computeTargetDimensions(
        sourceWidth,
        sourceHeight,
        maxLongEdge
      );
      targetWidth = target.width;
      targetHeight = target.height;

      const canvas = new OffscreenCanvas(targetWidth, targetHeight);
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        return {
          id,
          ok: false,
          fileName: file.name,
          error: "Could not initialize a 2D canvas context in the worker.",
        };
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);

      previewBlob = await canvas.convertToBlob({
        type: "image/jpeg",
        quality,
      });
    } finally {
      bitmap.close();
    }

    const previewBuffer = await previewBlob.arrayBuffer();
    const previewBytes = previewBuffer.byteLength;
    const processingTimeMs = performance.now() - startedAt;

    return {
      id,
      ok: true,
      fileName: file.name,
      previewFileName: buildPreviewFileName(file.name),
      sourceKind,
      extension: ext || "jpg",
      extractionMethod,
      originalBytes,
      previewBytes,
      reductionPercent: computeReductionPercent(originalBytes, previewBytes),
      processingTimeMs,
      sourceWidth,
      sourceHeight,
      previewWidth: targetWidth,
      previewHeight: targetHeight,
      jpegQuality: quality,
      maxLongEdge,
      previewBuffer,
    };
  } catch (err) {
    const message =
      err instanceof Error && err.message
        ? err.message
        : "Could not decode or resize this image.";
    return {
      id,
      ok: false,
      fileName: file.name,
      error: message,
    };
  }
}

self.addEventListener(
  "message",
  async (event: MessageEvent<PreviewWorkerRequest>) => {
    const result = await processFile(event.data);
    if (result.ok) {
      self.postMessage(result, [result.previewBuffer]);
    } else {
      self.postMessage(result);
    }
  }
);
