import exifr from "exifr";
import type { ExtractionMethod } from "./types.ts";

export interface ExtractedJpeg {
  bytes: Uint8Array;
  method: ExtractionMethod;
}

/**
 * Checks whether a byte slice begins with a JPEG Start-Of-Image marker (FF D8 FF).
 */
export function isJpegBytes(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  );
}

/**
 * Computes resized dimensions capping the long edge at `maxLongEdge`.
 * Never upscales images that are already within the limit.
 */
export function computeTargetDimensions(
  width: number,
  height: number,
  maxLongEdge: number
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: 1, height: 1 };
  }
  const longEdge = Math.max(width, height);
  if (longEdge <= maxLongEdge) {
    return { width, height };
  }
  const scale = maxLongEdge / longEdge;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Traverses TIFF IFDs (and SubIFDs via tag 0x014A) in a RAW container
 * (CR2, NEF, ARW, DNG) and returns all valid embedded JPEG byte slices
 * referenced by JPEGInterchangeFormat (0x0201/0x0202) or single-strip
 * StripOffsets (0x0111/0x0117).
 */
export function extractTiffEmbeddedJpegs(buffer: ArrayBuffer): Uint8Array[] {
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength < 16) return [];

  const view = new DataView(buffer);
  const b0 = bytes[0];
  const b1 = bytes[1];
  let littleEndian: boolean;
  if (b0 === 0x49 && b1 === 0x49) {
    littleEndian = true; // "II" Intel
  } else if (b0 === 0x4d && b1 === 0x4d) {
    littleEndian = false; // "MM" Motorola
  } else {
    return [];
  }

  const magic = view.getUint16(2, littleEndian);
  if (magic !== 42) return [];

  const firstIfdOffset = view.getUint32(4, littleEndian);
  const queue: number[] = [firstIfdOffset];
  const visited = new Set<number>();
  const candidates: Uint8Array[] = [];

  const readUintValue = (
    type: number,
    count: number,
    valueOffsetField: number
  ): number[] => {
    const typeSize = type === 3 ? 2 : type === 4 || type === 13 ? 4 : 0;
    if (typeSize === 0 || count <= 0 || count > 64) return [];

    const totalBytes = typeSize * count;
    const baseOffset =
      totalBytes <= 4
        ? valueOffsetField
        : view.getUint32(valueOffsetField, littleEndian);

    if (baseOffset < 0 || baseOffset + totalBytes > bytes.byteLength) return [];

    const out: number[] = [];
    for (let i = 0; i < count; i++) {
      const pos = baseOffset + i * typeSize;
      out.push(
        typeSize === 2
          ? view.getUint16(pos, littleEndian)
          : view.getUint32(pos, littleEndian)
      );
    }
    return out;
  };

  let guard = 0;
  while (queue.length > 0 && guard < 64) {
    guard++;
    const ifdOffset = queue.shift()!;
    if (
      ifdOffset <= 0 ||
      ifdOffset + 2 > bytes.byteLength ||
      visited.has(ifdOffset)
    ) {
      continue;
    }
    visited.add(ifdOffset);

    const entryCount = view.getUint16(ifdOffset, littleEndian);
    const entriesEnd = ifdOffset + 2 + entryCount * 12;
    if (entryCount === 0 || entriesEnd + 4 > bytes.byteLength) continue;

    let jpegOffset: number | null = null;
    let jpegLength: number | null = null;
    let stripOffset: number | null = null;
    let stripLength: number | null = null;

    for (let i = 0; i < entryCount; i++) {
      const entryPos = ifdOffset + 2 + i * 12;
      const tag = view.getUint16(entryPos, littleEndian);
      const type = view.getUint16(entryPos + 2, littleEndian);
      const count = view.getUint32(entryPos + 4, littleEndian);
      const valField = entryPos + 8;

      if (tag === 0x0201) {
        // JPEGInterchangeFormat / JpgFromRawStart / PreviewImageStart
        const vals = readUintValue(type, count, valField);
        if (vals.length > 0) jpegOffset = vals[0];
      } else if (tag === 0x0202) {
        // JPEGInterchangeFormatLength / JpgFromRawLength / PreviewImageLength
        const vals = readUintValue(type, count, valField);
        if (vals.length > 0) jpegLength = vals[0];
      } else if (tag === 0x0111) {
        // StripOffsets (CR2 IFD0 and DNG SubIFD full-size JPEG previews)
        const vals = readUintValue(type, count, valField);
        if (vals.length === 1) stripOffset = vals[0];
      } else if (tag === 0x0117) {
        // StripByteCounts
        const vals = readUintValue(type, count, valField);
        if (vals.length === 1) stripLength = vals[0];
      } else if (tag === 0x014a || tag === 0x8769) {
        // SubIFDs (0x014A) or ExifIFD (0x8769)
        const subOffsets = readUintValue(type, count, valField);
        for (const sub of subOffsets) {
          if (sub > 0 && !visited.has(sub)) queue.push(sub);
        }
      }
    }

    const pushIfJpeg = (offset: number | null, length: number | null) => {
      if (offset === null || length === null) return;
      if (offset < 0 || length < 128 || offset + length > bytes.byteLength) {
        return;
      }
      const slice = bytes.subarray(offset, offset + length);
      if (isJpegBytes(slice)) {
        candidates.push(slice);
      }
    };

    pushIfJpeg(jpegOffset, jpegLength);
    pushIfJpeg(stripOffset, stripLength);

    const nextIfdOffset = view.getUint32(entriesEnd, littleEndian);
    if (nextIfdOffset > 0 && !visited.has(nextIfdOffset)) {
      queue.push(nextIfdOffset);
    }
  }

  return candidates;
}

/**
 * Fallback scanner for RAW files whose embedded preview JPEG lives outside
 * standard TIFF IFD pointers (for example inside camera MakerNotes).
 * Walks JPEG segments cleanly so nested EXIF thumbnails don't prematurely
 * terminate the outer JPEG.
 */
export function scanLargestEmbeddedJpeg(buffer: ArrayBuffer): Uint8Array | null {
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  let best: Uint8Array | null = null;

  let i = 0;
  while (i < len - 4) {
    // Look for JPEG SOI followed by a valid JPEG marker (APP0/APP1/DQT/DHT/SOF0/SOF2)
    if (
      bytes[i] === 0xff &&
      bytes[i + 1] === 0xd8 &&
      bytes[i + 2] === 0xff &&
      (bytes[i + 3] === 0xe0 ||
        bytes[i + 3] === 0xe1 ||
        bytes[i + 3] === 0xdb ||
        bytes[i + 3] === 0xc0 ||
        bytes[i + 3] === 0xc4)
    ) {
      const end = walkJpegEnd(bytes, i);
      if (end > i + 128) {
        const slice = bytes.subarray(i, end);
        if (!best || slice.byteLength > best.byteLength) {
          best = slice;
        }
        i = end;
        continue;
      }
    }
    i++;
  }

  return best;
}

/**
 * Walks JPEG marker segments from `start` (pointing at FF D8) until EOI (FF D9).
 * Properly skips over length-prefixed APP/DQT/DHT/SOF segments (so embedded
 * thumbnails inside APP1 do not trigger false EOIs) and entropy-coded SOS data.
 */
function walkJpegEnd(bytes: Uint8Array, start: number): number {
  const len = bytes.byteLength;
  let pos = start + 2; // Skip FF D8
  let inScan = false;

  while (pos < len - 1) {
    if (!inScan) {
      if (bytes[pos] !== 0xff) return -1;
      while (pos < len - 1 && bytes[pos] === 0xff) pos++;
      if (pos >= len) return -1;
      const marker = bytes[pos++];

      if (marker === 0xd9) return pos; // EOI
      if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd8)) continue;

      if (pos + 2 > len) return -1;
      const segLen = (bytes[pos] << 8) | bytes[pos + 1];
      if (segLen < 2 || pos + segLen > len) return -1;
      pos += segLen;

      if (marker === 0xda) {
        // Start Of Scan: entropy-coded data follows until next non-stuffed marker
        inScan = true;
      }
    } else {
      if (bytes[pos] === 0xff) {
        const next = bytes[pos + 1];
        if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) {
          // Byte-stuffed 0xFF or restart marker inside scan data
          pos += 2;
          continue;
        }
        if (next === 0xff) {
          pos++;
          continue;
        }
        if (next === 0xd9) {
          return pos + 2; // EOI reached
        }
        // Another marker (e.g. progressive JPEG next scan)
        inScan = false;
        continue;
      }
      pos++;
    }
  }

  return -1;
}

/**
 * Extracts the best embedded JPEG preview from a RAW file (CR2, NEF, ARW, DNG).
 *
 * 1. Always attempts `exifr.thumbnail()` first.
 * 2. Also checks TIFF IFD / SubIFD embedded preview offsets (e.g. CR2 IFD0,
 *    NEF JpgFromRaw, ARW PreviewImage, DNG SubIFD previews) because `exifr.thumbnail()`
 *    only returns the small IFD1 thumbnail (often 160x120), whereas full preview
 *    evaluation targeting 200-400 KB needs the full-resolution embedded preview.
 * 3. If the best candidate so far is still small (< 64 KB) or missing, falls
 *    back to scanning the buffer for the largest valid embedded JPEG.
 */
export async function extractEmbeddedJpegFromRaw(
  buffer: ArrayBuffer
): Promise<ExtractedJpeg | null> {
  let exifrThumb: Uint8Array | null = null;
  try {
    const extracted = await exifr.thumbnail(buffer);
    if (extracted && extracted.byteLength > 0 && isJpegBytes(extracted)) {
      exifrThumb = new Uint8Array(
        extracted.buffer,
        extracted.byteOffset,
        extracted.byteLength
      );
    }
  } catch {
    // exifr may throw on partial/exotic RAW headers; fall through to TIFF & scan.
  }

  let bestBytes: Uint8Array | null = exifrThumb;
  let method: ExtractionMethod = "exifr_thumbnail";

  const tiffCandidates = extractTiffEmbeddedJpegs(buffer);
  for (const candidate of tiffCandidates) {
    if (!bestBytes || candidate.byteLength > bestBytes.byteLength) {
      bestBytes = candidate;
      method = "embedded_jpeg";
    }
  }

  // If we only found a tiny thumbnail (< 64 KB) or nothing, scan for a larger embedded JPEG.
  if (!bestBytes || bestBytes.byteLength < 65_536) {
    const scanned = scanLargestEmbeddedJpeg(buffer);
    if (scanned && (!bestBytes || scanned.byteLength > bestBytes.byteLength)) {
      bestBytes = scanned;
      method = "embedded_jpeg";
    }
  }

  if (!bestBytes) return null;

  // If the selected slice matches the exact exifr thumbnail size, credit exifr.
  if (exifrThumb && bestBytes.byteLength === exifrThumb.byteLength) {
    method = "exifr_thumbnail";
  }

  return { bytes: bestBytes, method };
}
