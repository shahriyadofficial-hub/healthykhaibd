/**
 * Server-side upload security utilities: magic-byte MIME inspection, JPEG APP1 (EXIF/GPS)
 * segment stripping, file-size enforcement, and SHA-256 content hashing.
 * Reusable across verified photo reviews (T-11) and private diet uploads (T-16).
 * Implements docs/06-SECURITY-ANTIFRAUD.md (§3.1) and AGENTS.md (§4.4).
 */
import "server-only";
import { createHash } from "node:crypto";

/** Default 3 MB upload limit for meal and receipt photos (docs/06-SECURITY-ANTIFRAUD.md §3.1). */
export const DEFAULT_MAX_UPLOAD_BYTES = 3 * 1024 * 1024;

/** Canonical MIME types recognized by HealthyKhai's magic-byte inspector. */
export type AllowedUploadMimeType =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "application/pdf";

/** Public image MIME types permitted for meal photos in `public-media`. */
export type AllowedImageMimeType = "image/jpeg" | "image/png" | "image/webp";

/** Server-assigned safe file extensions (never trust client-supplied filenames). */
export type SafeUploadExtension = "jpg" | "png" | "webp" | "pdf";

/** Strict allow-list for public meal photos (`public-media`). */
export const MEAL_IMAGE_MIME_TYPES: readonly AllowedImageMimeType[] = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

/** Strict allow-list for private receipts and diet charts (`private-uploads`). */
export const RECEIPT_AND_DIET_MIME_TYPES: readonly AllowedUploadMimeType[] = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

/** Machine-readable validation error codes surfaced as HTTP 400 responses. */
export type FileSecurityErrorCode =
  | "EMPTY_FILE"
  | "FILE_TOO_LARGE"
  | "UNSUPPORTED_FILE_TYPE"
  | "MALFORMED_IMAGE";

/**
 * Typed validation error thrown when an uploaded file fails size, magic-byte, or
 * JPEG structural/EXIF safety checks.
 */
export class FileSecurityError extends Error {
  public readonly code: FileSecurityErrorCode;

  constructor(code: FileSecurityErrorCode, message: string) {
    super(message);
    this.name = "FileSecurityError";
    this.code = code;
  }
}

/** Magic-byte detection result independent of client-supplied `file.type` or filename. */
export interface DetectedFileType {
  readonly mimeType: AllowedUploadMimeType;
  readonly extension: SafeUploadExtension;
}

/** Output of `stripJpegExifApp1` containing the cleaned JPEG byte stream. */
export interface StripJpegExifResult {
  readonly buffer: Uint8Array;
  readonly strippedSegments: number;
}

/** Options accepted by `inspectAndSanitizeUpload`. */
export interface InspectUploadOptions {
  readonly file: Blob | Uint8Array;
  readonly allowedMimeTypes: readonly AllowedUploadMimeType[];
  /** Maximum permitted byte size. Defaults to `3 MB` (`DEFAULT_MAX_UPLOAD_BYTES`). */
  readonly maxBytes?: number;
  /** Strip JPEG `APP1` (`FF E1`) EXIF/XMP segments server-side. Defaults to `true`. */
  readonly stripExif?: boolean;
  /** Human-readable field label for clear error messages (e.g. `"Meal photo"`). */
  readonly fieldLabel?: string;
}

/** Fully validated, sanitized upload buffer ready for Supabase Storage upload. */
export interface ValidatedUploadFile {
  readonly buffer: Uint8Array;
  readonly mimeType: AllowedUploadMimeType;
  readonly extension: SafeUploadExtension;
  readonly sizeBytes: number;
  readonly sha256Hex: string;
  readonly exifSegmentsStripped: number;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const RIFF_SIGNATURE = [0x52, 0x49, 0x46, 0x46] as const; // "RIFF"
const WEBP_SIGNATURE = [0x57, 0x45, 0x42, 0x50] as const; // "WEBP"
const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // "%PDF-"

function matchesBytesAt(
  bytes: Uint8Array,
  offset: number,
  signature: readonly number[]
): boolean {
  if (bytes.byteLength < offset + signature.length) {
    return false;
  }
  for (let i = 0; i < signature.length; i++) {
    if (bytes[offset + i] !== signature[i]) {
      return false;
    }
  }
  return true;
}

/**
 * Inspects raw binary header bytes to detect a supported upload format without ever
 * trusting browser-supplied `file.type` or filename extensions (`docs/06-SECURITY-ANTIFRAUD.md` §3.1).
 *
 * Supported signatures:
 * - JPEG: `FF D8 FF`
 * - PNG: `89 50 4E 47 0D 0A 1A 0A`
 * - WebP: `RIFF....WEBP`
 * - PDF: `%PDF-`
 *
 * @param bytes - Raw file bytes.
 * @returns Detected MIME type and canonical safe extension, or `null` if unrecognized.
 */
export function detectFileMagicBytes(bytes: Uint8Array): DetectedFileType | null {
  if (
    bytes.byteLength >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return { mimeType: "image/jpeg", extension: "jpg" };
  }

  if (matchesBytesAt(bytes, 0, PNG_SIGNATURE)) {
    return { mimeType: "image/png", extension: "png" };
  }

  if (
    bytes.byteLength >= 12 &&
    matchesBytesAt(bytes, 0, RIFF_SIGNATURE) &&
    matchesBytesAt(bytes, 8, WEBP_SIGNATURE)
  ) {
    return { mimeType: "image/webp", extension: "webp" };
  }

  if (matchesBytesAt(bytes, 0, PDF_SIGNATURE)) {
    return { mimeType: "application/pdf", extension: "pdf" };
  }

  return null;
}

function isStandaloneJpegMarker(marker: number): boolean {
  return (
    marker === 0x01 || // TEM
    (marker >= 0xd0 && marker <= 0xd7) || // RST0..RST7
    marker === 0xd8 // SOI
  );
}

/**
 * Checks whether a JPEG byte stream contains any `APP1` (`FF E1`) EXIF/XMP metadata
 * segment prior to the Start of Scan (`FF DA`).
 *
 * @param bytes - Raw JPEG bytes.
 * @returns `true` if an `APP1` segment is present, `false` otherwise.
 */
export function hasJpegExifApp1(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return false;
  }

  let pos = 2;
  while (pos < bytes.byteLength) {
    if (bytes[pos] !== 0xff) {
      return false;
    }

    // Per ITU-T T.81 §B.1.1.2, multiple 0xFF fill bytes may precede a marker byte.
    while (pos < bytes.byteLength && bytes[pos] === 0xff) {
      pos++;
    }
    if (pos >= bytes.byteLength) {
      return false;
    }

    const marker = bytes[pos]!;
    pos++;

    if (marker === 0xda || marker === 0xd9) {
      return false;
    }

    if (isStandaloneJpegMarker(marker)) {
      continue;
    }

    if (pos + 2 > bytes.byteLength) {
      return false;
    }

    const segmentLength = (bytes[pos]! << 8) | bytes[pos + 1]!;
    if (segmentLength < 2 || pos + segmentLength > bytes.byteLength) {
      return false;
    }

    if (marker === 0xe1) {
      return true;
    }

    pos += segmentLength;
  }

  return false;
}

/**
 * Strips all JPEG `APP1` (`FF E1`) EXIF/XMP metadata segments from a JPEG buffer before
 * storage so buyer home/hostel GPS coordinates and camera identifiers can never leak
 * into `public-media`, even if a client bypasses browser Canvas compression.
 *
 * Why strict segment validation: rejecting malformed/truncated marker lengths before SOS
 * prevents crafted headers from smuggling unparsed `APP1` payloads past the stripper.
 *
 * @param bytes - Validated JPEG byte stream starting with `FF D8 FF`.
 * @returns Sanitized JPEG buffer with zero `APP1` segments and count of stripped segments.
 * @throws {FileSecurityError} With code `"MALFORMED_IMAGE"` if JPEG framing is truncated or invalid.
 */
export function stripJpegExifApp1(bytes: Uint8Array): StripJpegExifResult {
  if (
    bytes.byteLength < 4 ||
    bytes[0] !== 0xff ||
    bytes[1] !== 0xd8 ||
    bytes[2] !== 0xff
  ) {
    throw new FileSecurityError(
      "MALFORMED_IMAGE",
      "Invalid JPEG header. Please upload a standard JPG, PNG, or WebP photo."
    );
  }

  const keptChunks: Uint8Array[] = [bytes.subarray(0, 2)];
  let pos = 2;
  let strippedSegments = 0;

  while (pos < bytes.byteLength) {
    if (bytes[pos] !== 0xff) {
      throw new FileSecurityError(
        "MALFORMED_IMAGE",
        "Corrupted JPEG segment structure. Please re-save or pick another photo."
      );
    }

    const markerStart = pos;
    while (pos < bytes.byteLength && bytes[pos] === 0xff) {
      pos++;
    }

    if (pos >= bytes.byteLength) {
      throw new FileSecurityError(
        "MALFORMED_IMAGE",
        "Truncated JPEG marker header. Please upload a valid photo."
      );
    }

    const marker = bytes[pos]!;
    pos++;

    // Start of Scan (0xDA): keep scan header + entropy-coded pixel data through EOF verbatim.
    if (marker === 0xda) {
      keptChunks.push(bytes.subarray(markerStart));
      pos = bytes.byteLength;
      break;
    }

    // End of Image (0xD9): keep marker and stop cleanly.
    if (marker === 0xd9) {
      keptChunks.push(bytes.subarray(markerStart, pos));
      break;
    }

    if (isStandaloneJpegMarker(marker)) {
      keptChunks.push(bytes.subarray(markerStart, pos));
      continue;
    }

    if (pos + 2 > bytes.byteLength) {
      throw new FileSecurityError(
        "MALFORMED_IMAGE",
        "Truncated JPEG segment length. Please upload a valid photo."
      );
    }

    const segmentLength = (bytes[pos]! << 8) | bytes[pos + 1]!;
    if (segmentLength < 2 || pos + segmentLength > bytes.byteLength) {
      throw new FileSecurityError(
        "MALFORMED_IMAGE",
        "Invalid JPEG segment length. Please upload a valid photo."
      );
    }

    const segmentEnd = pos + segmentLength;

    if (marker === 0xe1) {
      // Drop APP1 (EXIF GPS/camera metadata and XMP) completely.
      strippedSegments++;
    } else {
      keptChunks.push(bytes.subarray(markerStart, segmentEnd));
    }

    pos = segmentEnd;
  }

  const totalLength = keptChunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const sanitized = new Uint8Array(totalLength);
  let writeOffset = 0;
  for (const chunk of keptChunks) {
    sanitized.set(chunk, writeOffset);
    writeOffset += chunk.byteLength;
  }

  // Ensure stripping APP1 did not leave behind an empty SOI-only stub.
  if (
    sanitized.byteLength < 4 ||
    sanitized[0] !== 0xff ||
    sanitized[1] !== 0xd8 ||
    sanitized[2] !== 0xff
  ) {
    throw new FileSecurityError(
      "MALFORMED_IMAGE",
      "JPEG image contains no valid image data after removing metadata."
    );
  }

  return {
    buffer: sanitized,
    strippedSegments,
  };
}

/**
 * Computes a lowercase 64-character SHA-256 hex digest using Node's native `crypto`.
 *
 * @param bytes - Byte buffer to hash.
 * @returns 64-character lowercase hexadecimal SHA-256 digest.
 */
export function computeSha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function formatMaxMb(maxBytes: number): string {
  const mb = maxBytes / (1024 * 1024);
  return Number.isInteger(mb) ? `${mb}MB` : `${mb.toFixed(1)}MB`;
}

/**
 * Performs complete server-side upload validation:
 * 1. Enforces non-empty payload and `<= maxBytes` size limit before buffering large Blobs.
 * 2. Verifies magic bytes strictly against `allowedMimeTypes` (ignoring `file.type` and extension).
 * 3. Strips JPEG `APP1` (`FF E1`) EXIF/GPS metadata segments when `stripExif` is enabled.
 * 4. Computes SHA-256 over the sanitized bytes so EXIF tweaks cannot evade duplicate detection.
 *
 * @param options - File input, allowed MIME allow-list, size limit, and EXIF policy.
 * @returns Sanitized upload buffer, authoritative MIME type, safe extension, and SHA-256 hex.
 * @throws {FileSecurityError} When size, magic-byte, or JPEG framing checks fail.
 */
export async function inspectAndSanitizeUpload(
  options: InspectUploadOptions
): Promise<ValidatedUploadFile> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_UPLOAD_BYTES;
  const stripExif = options.stripExif ?? true;
  const label = options.fieldLabel ?? "File";

  // Pre-check Blob size before allocating an ArrayBuffer to guard serverless memory.
  if (options.file instanceof Blob) {
    if (options.file.size <= 0) {
      throw new FileSecurityError("EMPTY_FILE", `${label} cannot be empty.`);
    }
    if (options.file.size > maxBytes) {
      throw new FileSecurityError(
        "FILE_TOO_LARGE",
        `${label} exceeds the ${formatMaxMb(maxBytes)} upload limit.`
      );
    }
  }

  const rawBytes =
    options.file instanceof Uint8Array
      ? options.file
      : new Uint8Array(await options.file.arrayBuffer());

  if (rawBytes.byteLength <= 0) {
    throw new FileSecurityError("EMPTY_FILE", `${label} cannot be empty.`);
  }

  if (rawBytes.byteLength > maxBytes) {
    throw new FileSecurityError(
      "FILE_TOO_LARGE",
      `${label} exceeds the ${formatMaxMb(maxBytes)} upload limit.`
    );
  }

  const detected = detectFileMagicBytes(rawBytes);
  if (!detected || !options.allowedMimeTypes.includes(detected.mimeType)) {
    throw new FileSecurityError(
      "UNSUPPORTED_FILE_TYPE",
      `${label} has an unsupported or invalid file format.`
    );
  }

  let finalBytes = rawBytes;
  let exifSegmentsStripped = 0;

  if (detected.mimeType === "image/jpeg" && stripExif) {
    const stripped = stripJpegExifApp1(rawBytes);
    finalBytes = stripped.buffer;
    exifSegmentsStripped = stripped.strippedSegments;
  }

  return {
    buffer: finalBytes,
    mimeType: detected.mimeType,
    extension: detected.extension,
    sizeBytes: finalBytes.byteLength,
    sha256Hex: computeSha256Hex(finalBytes),
    exifSegmentsStripped,
  };
}
