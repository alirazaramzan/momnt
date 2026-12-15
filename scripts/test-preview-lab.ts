import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import {
  buildMetricsCsv,
  buildPreviewFileName,
  computeReductionPercent,
  escapeCsvField,
  formatBytes,
  formatDurationMs,
} from "../lib/preview-lab/csv.ts";
import {
  computeTargetDimensions,
  extractEmbeddedJpegFromRaw,
  extractTiffEmbeddedJpegs,
} from "../lib/preview-lab/raw-extract.ts";
import {
  PREVIEW_LAB_BUCKET,
  PREVIEW_MAX_BYTES,
  type PreviewMetricsRow,
} from "../lib/preview-lab/types.ts";
import {
  createPreviewUploadUrlSchema,
  sanitizePreviewLeafName,
} from "../lib/validators/preview-lab.ts";

/**
 * Builds a minimal valid-looking JPEG byte buffer (SOI + APP0 + payload + EOI)
 * of the requested approximate size for container extraction tests.
 */
function makeFakeJpeg(payloadLen: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(payloadLen + 20));
  // SOI
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  // APP0 JFIF marker (length 16)
  bytes[2] = 0xff;
  bytes[3] = 0xe0;
  bytes[4] = 0x00;
  bytes[5] = 0x10;
  bytes[6] = 0x4a; // J
  bytes[7] = 0x46; // F
  bytes[8] = 0x49; // I
  bytes[9] = 0x46; // F
  bytes[10] = 0x00;
  // Fill middle with non-0xFF bytes so EOI scan is unambiguous
  for (let i = 18; i < bytes.length - 2; i++) {
    bytes[i] = (i * 37) % 250;
  }
  // EOI
  bytes[bytes.length - 2] = 0xff;
  bytes[bytes.length - 1] = 0xd9;
  return bytes;
}

/**
 * Builds a synthetic TIFF-based RAW container (CR2/NEF/DNG style) containing:
 *  - IFD0 pointing via StripOffsets/StripByteCounts to a large embedded JPEG preview
 *  - IFD1 pointing via JPEGInterchangeFormat/Length to a small thumbnail JPEG
 */
function makeSyntheticTiffRaw(largeJpeg: Uint8Array, smallThumb: Uint8Array): ArrayBuffer {
  const ifd0Offset = 8;
  // IFD0 has 2 entries: 2 + 2*12 + 4 = 30 bytes (ends at 38)
  const ifd1Offset = 40;
  // IFD1 has 2 entries: 2 + 2*12 + 4 = 30 bytes (ends at 70)
  const thumbOffset = 80;
  const largeOffset = thumbOffset + smallThumb.byteLength + 16;
  const totalLen = largeOffset + largeJpeg.byteLength;

  const buf = new ArrayBuffer(totalLen);
  const view = new DataView(buf);
  const out = new Uint8Array(buf);

  // Little-endian TIFF header ("II", 42, IFD0 offset)
  out[0] = 0x49;
  out[1] = 0x49;
  view.setUint16(2, 42, true);
  view.setUint32(4, ifd0Offset, true);

  // IFD0: 2 entries -> StripOffsets (0x0111) + StripByteCounts (0x0117)
  view.setUint16(ifd0Offset, 2, true);
  // Entry 0: StripOffsets (LONG, count 1, value = largeOffset)
  view.setUint16(ifd0Offset + 2, 0x0111, true);
  view.setUint16(ifd0Offset + 4, 4, true);
  view.setUint32(ifd0Offset + 6, 1, true);
  view.setUint32(ifd0Offset + 10, largeOffset, true);
  // Entry 1: StripByteCounts (LONG, count 1, value = largeJpeg.byteLength)
  view.setUint16(ifd0Offset + 14, 0x0117, true);
  view.setUint16(ifd0Offset + 16, 4, true);
  view.setUint32(ifd0Offset + 18, 1, true);
  view.setUint32(ifd0Offset + 22, largeJpeg.byteLength, true);
  // Next IFD -> IFD1
  view.setUint32(ifd0Offset + 26, ifd1Offset, true);

  // IFD1: 2 entries -> JPEGInterchangeFormat (0x0201) + Length (0x0202)
  view.setUint16(ifd1Offset, 2, true);
  view.setUint16(ifd1Offset + 2, 0x0201, true);
  view.setUint16(ifd1Offset + 4, 4, true);
  view.setUint32(ifd1Offset + 6, 1, true);
  view.setUint32(ifd1Offset + 10, thumbOffset, true);

  view.setUint16(ifd1Offset + 14, 0x0202, true);
  view.setUint16(ifd1Offset + 16, 4, true);
  view.setUint32(ifd1Offset + 18, 1, true);
  view.setUint32(ifd1Offset + 22, smallThumb.byteLength, true);
  // Next IFD = 0
  view.setUint32(ifd1Offset + 26, 0, true);

  out.set(smallThumb, thumbOffset);
  out.set(largeJpeg, largeOffset);
  return buf;
}

test("createPreviewUploadUrlSchema accepts valid preview metadata and rejects invalid inputs", () => {
  const valid = createPreviewUploadUrlSchema.safeParse({
    previewFileName: "img-0014-preview.jpg",
    previewBytes: 285_400,
    contentType: "image/jpeg",
  });
  assert.equal(valid.success, true);

  const nonJpegMime = createPreviewUploadUrlSchema.safeParse({
    previewFileName: "img-0014.cr2",
    previewBytes: 285_400,
    contentType: "image/x-canon-cr2",
  });
  assert.equal(nonJpegMime.success, false);

  const tooLarge = createPreviewUploadUrlSchema.safeParse({
    previewFileName: "img-0014-preview.jpg",
    previewBytes: PREVIEW_MAX_BYTES + 1,
    contentType: "image/jpeg",
  });
  assert.equal(tooLarge.success, false);

  const zeroBytes = createPreviewUploadUrlSchema.safeParse({
    previewFileName: "img-0014-preview.jpg",
    previewBytes: 0,
    contentType: "image/jpeg",
  });
  assert.equal(zeroBytes.success, false);
});

test("sanitizePreviewLeafName strips directory traversal and normalizes filename", () => {
  assert.equal(
    sanitizePreviewLeafName("../../secret/IMG 014 (Final).JPG"),
    "img-014-final.jpg"
  );
  assert.equal(buildPreviewFileName("DSC_9021.NEF"), "dsc_9021-preview.jpg");
});

test("computeTargetDimensions caps long edge at 2048 without upscaling", () => {
  assert.deepEqual(computeTargetDimensions(6000, 4000, 2048), {
    width: 2048,
    height: 1365,
  });
  assert.deepEqual(computeTargetDimensions(4000, 6000, 2048), {
    width: 1365,
    height: 2048,
  });
  assert.deepEqual(computeTargetDimensions(1600, 1067, 2048), {
    width: 1600,
    height: 1067,
  });
});

test("extractEmbeddedJpegFromRaw prefers full-size IFD preview over small thumbnail", async () => {
  const smallThumb = makeFakeJpeg(4_000);
  const largePreview = makeFakeJpeg(120_000);
  const syntheticRaw = makeSyntheticTiffRaw(largePreview, smallThumb);

  const candidates = extractTiffEmbeddedJpegs(syntheticRaw);
  assert.equal(candidates.length, 2);

  const extracted = await extractEmbeddedJpegFromRaw(syntheticRaw);
  assert.ok(extracted);
  assert.equal(extracted.bytes.byteLength, largePreview.byteLength);
  assert.equal(extracted.method, "embedded_jpeg");
});

test("CSV serializer outputs RFC-4180 metrics ready for Python SSIM/PSNR scripts", () => {
  assert.equal(escapeCsvField('mehndi, "01"'), '"mehndi, ""01"""');
  assert.equal(formatBytes(312 * 1024), "312.0 KB");
  assert.equal(formatDurationMs(142.4), "142 ms");
  assert.equal(Math.round(computeReductionPercent(25_000_000, 300_000) * 10) / 10, 98.8);

  const sampleRow: PreviewMetricsRow = {
    id: "row-1",
    fileName: "IMG_0014, Mehndi.CR2",
    previewFileName: "img_0014-mehndi-preview.jpg",
    sourceKind: "RAW",
    extension: "cr2",
    extractionMethod: "embedded_jpeg",
    originalBytes: 25_000_000,
    previewBytes: 310_000,
    reductionPercent: 98.76,
    processingTimeMs: 184.2,
    sourceWidth: 5472,
    sourceHeight: 3648,
    previewWidth: 2048,
    previewHeight: 1365,
    jpegQuality: 0.82,
    maxLongEdge: 2048,
    status: "uploaded",
    uploadProgress: 100,
    storageBucket: PREVIEW_LAB_BUCKET,
    storagePath: "user-1/1710000-img_0014-mehndi-preview.jpg",
    error: null,
    previewBlob: null,
  };

  const csv = buildMetricsCsv([sampleRow]);
  const lines = csv.trim().split("\r\n");
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith("file_name,preview_file_name,file_type,"));
  assert.ok(lines[1].startsWith('"IMG_0014, Mehndi.CR2",img_0014-mehndi-preview.jpg,RAW,CR2,'));
  assert.ok(lines[1].includes(",98.76,184.2,5472,3648,2048,1365,0.82,2048,uploaded,preview-lab,"));
});

test("preview-lab private storage bucket enforces photographer-only RLS", async (t) => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    t.skip("Supabase env vars not loaded");
    return;
  }

  const demoPassword = "MomntDemoPassword123!";
  const photographerClient = createClient(url, anonKey);
  const { data: phAuth, error: phSignInErr } =
    await photographerClient.auth.signInWithPassword({
      email: "sara.khan.demo@momnt.example",
      password: demoPassword,
    });
  assert.equal(phSignInErr, null, `Photographer sign-in failed: ${phSignInErr?.message}`);
  const phUserId = phAuth.user!.id;

  const sampleJpeg = makeFakeJpeg(1024);
  const ownPath = `${phUserId}/rls-smoke-${Date.now()}-preview.jpg`;

  // 1. Photographer can mint a signed upload URL and upload to their own folder
  const { data: signed, error: signErr } = await photographerClient.storage
    .from(PREVIEW_LAB_BUCKET)
    .createSignedUploadUrl(ownPath, { upsert: true });
  assert.equal(signErr, null, `createSignedUploadUrl failed: ${signErr?.message}`);
  assert.ok(signed?.signedUrl);

  const formData = new FormData();
  formData.append("cacheControl", "3600");
  formData.append("", new Blob([sampleJpeg], { type: "image/jpeg" }), "preview.jpg");
  const putRes = await fetch(signed!.signedUrl, {
    method: "PUT",
    headers: { "x-upsert": "true" },
    body: formData,
  });
  assert.equal(putRes.ok, true, `Signed PUT failed with HTTP ${putRes.status}`);

  // 2. Bucket is private: unauthenticated public URL must NOT serve the file
  const publicUrl = `${url}/storage/v1/object/public/${PREVIEW_LAB_BUCKET}/${ownPath}`;
  const publicRes = await fetch(publicUrl);
  assert.equal(publicRes.ok, false, "Private bucket must not serve files publicly");

  // 3. Photographer CANNOT upload into another photographer's folder
  const otherFolderPath = `d0000000-0004-4000-8000-000000000002/forbidden-preview.jpg`;
  const { error: crossFolderErr } = await photographerClient.storage
    .from(PREVIEW_LAB_BUCKET)
    .createSignedUploadUrl(otherFolderPath, { upsert: true });
  assert.ok(crossFolderErr, "Photographer must be blocked from another photographer's folder");

  // 4. Client role CANNOT upload to preview-lab even into their own folder
  const clientUser = createClient(url, anonKey);
  const { data: clAuth, error: clSignInErr } =
    await clientUser.auth.signInWithPassword({
      email: "amina.demo@momnt.example",
      password: demoPassword,
    });
  assert.equal(clSignInErr, null, `Client sign-in failed: ${clSignInErr?.message}`);
  const { error: clientUploadErr } = await clientUser.storage
    .from(PREVIEW_LAB_BUCKET)
    .createSignedUploadUrl(`${clAuth.user!.id}/client-preview.jpg`, { upsert: true });
  assert.ok(clientUploadErr, "Client accounts must be blocked from uploading to preview-lab");

  // Clean up test object
  const { error: cleanupErr } = await photographerClient.storage
    .from(PREVIEW_LAB_BUCKET)
    .remove([ownPath]);
  assert.equal(cleanupErr, null, `Cleanup failed: ${cleanupErr?.message}`);
});
