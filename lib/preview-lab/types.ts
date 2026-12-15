export const PREVIEW_LAB_BUCKET = "preview-lab" as const;
export const PREVIEW_MAX_LONG_EDGE = 2048;
export const PREVIEW_JPEG_QUALITY = 0.82;
export const PREVIEW_MAX_BYTES = 5 * 1024 * 1024; // 5 MB (matches bucket limit)

export const RAW_EXTENSIONS = ["cr2", "nef", "arw", "dng"] as const;
export const JPEG_EXTENSIONS = ["jpg", "jpeg"] as const;
export const SUPPORTED_EXTENSIONS = [
  ...RAW_EXTENSIONS,
  ...JPEG_EXTENSIONS,
] as const;

export const FILE_INPUT_ACCEPT =
  ".cr2,.nef,.arw,.dng,.jpg,.jpeg,image/jpeg,image/x-canon-cr2,image/x-nikon-nef,image/x-sony-arw,image/x-adobe-dng";

export type RawExtension = (typeof RAW_EXTENSIONS)[number];
export type JpegExtension = (typeof JPEG_EXTENSIONS)[number];
export type SupportedExtension = (typeof SUPPORTED_EXTENSIONS)[number];

export type SourceKind = "RAW" | "JPEG";

export type ExtractionMethod =
  | "exifr_thumbnail"
  | "embedded_jpeg"
  | "direct_jpeg";

export type PreviewRowStatus =
  | "queued"
  | "processing"
  | "uploading"
  | "uploaded"
  | "process_failed"
  | "upload_failed";

export interface PreviewWorkerRequest {
  id: string;
  file: File;
  maxLongEdge: number;
  quality: number;
}

export interface PreviewWorkerSuccess {
  id: string;
  ok: true;
  fileName: string;
  previewFileName: string;
  sourceKind: SourceKind;
  extension: string;
  extractionMethod: ExtractionMethod;
  originalBytes: number;
  previewBytes: number;
  reductionPercent: number;
  processingTimeMs: number;
  sourceWidth: number;
  sourceHeight: number;
  previewWidth: number;
  previewHeight: number;
  jpegQuality: number;
  maxLongEdge: number;
  previewBuffer: ArrayBuffer;
}

export interface PreviewWorkerFailure {
  id: string;
  ok: false;
  fileName: string;
  error: string;
}

export type PreviewWorkerResponse =
  | PreviewWorkerSuccess
  | PreviewWorkerFailure;

export interface PreviewMetricsRow {
  id: string;
  fileName: string;
  previewFileName: string;
  sourceKind: SourceKind | null;
  extension: string;
  extractionMethod: ExtractionMethod | null;
  originalBytes: number;
  previewBytes: number | null;
  reductionPercent: number | null;
  processingTimeMs: number | null;
  sourceWidth: number | null;
  sourceHeight: number | null;
  previewWidth: number | null;
  previewHeight: number | null;
  jpegQuality: number;
  maxLongEdge: number;
  status: PreviewRowStatus;
  uploadProgress: number; // 0..100
  storageBucket: string;
  storagePath: string | null;
  error: string | null;
  previewBlob: Blob | null;
}
