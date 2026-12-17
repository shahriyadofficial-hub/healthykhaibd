/**
 * Client-side HTML5 Canvas image compressor targeting <= 600KB for Dhaka 4G uploads.
 * Re-encoding through Canvas strips device & home/hostel GPS EXIF metadata before upload.
 * Implements docs/02-PRD.md (§3), docs/03-TRD.md (§5), and docs/06-SECURITY-ANTIFRAUD.md (§3.1).
 */

/**
 * Machine-readable error codes surfaced to mobile upload UIs for clear retry guidance.
 */
export type ImageCompressErrorCode =
  | "NOT_BROWSER"
  | "UNSUPPORTED_TYPE"
  | "INPUT_TOO_LARGE"
  | "DECODE_FAILED"
  | "CANVAS_UNAVAILABLE"
  | "ENCODE_FAILED"
  | "TARGET_SIZE_EXCEEDED";

/**
 * Typed error thrown by `compressImageForUpload` when client compression cannot proceed.
 */
export class ImageCompressError extends Error {
  public readonly code: ImageCompressErrorCode;

  constructor(code: ImageCompressErrorCode, message: string) {
    super(message);
    this.name = "ImageCompressError";
    this.code = code;
  }
}

/**
 * Optional compression tuning parameters. Defaults follow docs/03-TRD.md (§5).
 */
export interface ImageCompressOptions {
  /** Maximum width or height in pixels. Defaults to `1200`. */
  maxDimension?: number;
  /** Desired byte ceiling before stopping quality reduction. Defaults to `450 * 1024`. */
  targetBytes?: number;
  /** Hard byte ceiling allowed on return. Defaults to `600 * 1024`. */
  maxBytes?: number;
  /** Reject raw inputs larger than this to protect low-RAM Android WebViews. Defaults to `25MB`. */
  maxInputBytes?: number;
  /** Preferred output MIME type (`image/webp` falls back to `image/jpeg` if unsupported). */
  preferredFormat?: "image/webp" | "image/jpeg";
  /** Starting encoder quality (`0.1`–`0.95`). Defaults to `0.82`. */
  initialQuality?: number;
}

/**
 * Compressed output ready for `FormData` upload to `/api/reviews` or `/api/diet/upload`.
 */
export interface CompressedImageResult {
  readonly file: File;
  readonly blob: Blob;
  readonly width: number;
  readonly height: number;
  readonly originalBytes: number;
  readonly compressedBytes: number;
  readonly mimeType: "image/webp" | "image/jpeg";
  /** Always true because Canvas rasterization drops all EXIF/GPS segments. */
  readonly exifStripped: true;
}

const DEFAULT_MAX_DIMENSION = 1200;
const DEFAULT_TARGET_BYTES = 450 * 1024;
const DEFAULT_MAX_BYTES = 600 * 1024;
const DEFAULT_MAX_INPUT_BYTES = 25 * 1024 * 1024;
const ALLOWED_INPUT_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

function loadImageElement(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(
        new ImageCompressError(
          "DECODE_FAILED",
          "Could not read this photo. Please upload a standard JPG, PNG, or WebP image."
        )
      );
    };

    img.src = objectUrl;
  });
}

function encodeCanvasBlob(
  canvas: HTMLCanvasElement,
  mimeType: "image/webp" | "image/jpeg",
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(
            new ImageCompressError(
              "ENCODE_FAILED",
              "Failed to compress photo in this browser. Please try another image."
            )
          );
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

function fitDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxDimension: number
): { width: number; height: number } {
  const longest = Math.max(naturalWidth, naturalHeight);
  if (longest <= maxDimension) {
    return { width: naturalWidth, height: naturalHeight };
  }
  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(naturalWidth * scale)),
    height: Math.max(1, Math.round(naturalHeight * scale)),
  };
}

/**
 * Compresses and resizes a user-selected image using an offscreen HTML5 Canvas,
 * targeting `<= 450KB` (hard cap `<= 600KB`) and stripping all EXIF/GPS metadata.
 * Automatically falls back from WebP to JPEG on browsers/WebViews lacking WebP encoding.
 *
 * @param file - Raw browser `File` or `Blob` selected from `<input type="file">`.
 * @param options - Optional dimension, byte ceiling, and format overrides.
 * @returns Compressed `File` + metadata with `exifStripped: true`.
 * @throws {ImageCompressError} With structured `code` when decoding/compression fails.
 */
export async function compressImageForUpload(
  file: File,
  options: ImageCompressOptions = {}
): Promise<CompressedImageResult> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new ImageCompressError(
      "NOT_BROWSER",
      "Image compression can only run in a browser environment."
    );
  }

  const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const targetBytes = options.targetBytes ?? DEFAULT_TARGET_BYTES;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxInputBytes = options.maxInputBytes ?? DEFAULT_MAX_INPUT_BYTES;
  const initialQuality = options.initialQuality ?? 0.82;
  let activeFormat: "image/webp" | "image/jpeg" = options.preferredFormat ?? "image/webp";

  if (file.type && !ALLOWED_INPUT_MIME_TYPES.has(file.type.toLowerCase())) {
    throw new ImageCompressError(
      "UNSUPPORTED_TYPE",
      "Only JPG, PNG, or WebP photos are supported."
    );
  }

  if (file.size <= 0) {
    throw new ImageCompressError("DECODE_FAILED", "Selected image file is empty.");
  }

  if (file.size > maxInputBytes) {
    throw new ImageCompressError(
      "INPUT_TOO_LARGE",
      "Photo is too large to process on mobile. Please choose an image under 25MB."
    );
  }

  const img = await loadImageElement(file);
  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;

  if (!naturalWidth || !naturalHeight) {
    throw new ImageCompressError("DECODE_FAILED", "Image dimensions could not be determined.");
  }

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new ImageCompressError(
      "CANVAS_UNAVAILABLE",
      "Your browser blocked canvas image processing."
    );
  }

  // First pass caps longest edge at `maxDimension` (1200px); second pass scales down if a dense photo still exceeds 600KB.
  const dimensionSteps = [maxDimension, Math.round(maxDimension * 0.72)];
  const qualitySteps = [initialQuality, 0.72, 0.62, 0.52, 0.42];

  let bestBlob: Blob | null = null;
  let bestWidth = naturalWidth;
  let bestHeight = naturalHeight;
  let bestMime: "image/webp" | "image/jpeg" = activeFormat;

  for (const dimCap of dimensionSteps) {
    const { width, height } = fitDimensions(naturalWidth, naturalHeight, dimCap);
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    for (const quality of qualitySteps) {
      let encoded = await encodeCanvasBlob(canvas, activeFormat, quality);

      // Older iOS/Android in-app WebViews silently fall back to huge PNG when asked for WebP.
      if (activeFormat === "image/webp" && encoded.type !== "image/webp") {
        activeFormat = "image/jpeg";
        encoded = await encodeCanvasBlob(canvas, activeFormat, quality);
      }

      const resolvedMime: "image/webp" | "image/jpeg" =
        encoded.type === "image/webp" ? "image/webp" : "image/jpeg";

      if (!bestBlob || encoded.size < bestBlob.size) {
        bestBlob = encoded;
        bestWidth = width;
        bestHeight = height;
        bestMime = resolvedMime;
      }

      if (encoded.size <= targetBytes) {
        bestBlob = encoded;
        bestWidth = width;
        bestHeight = height;
        bestMime = resolvedMime;
        break;
      }
    }

    if (bestBlob && bestBlob.size <= maxBytes) {
      break;
    }
  }

  if (!bestBlob || bestBlob.size > maxBytes) {
    throw new ImageCompressError(
      "TARGET_SIZE_EXCEEDED",
      "Photo could not be compressed under 600KB. Please crop or pick a clearer, smaller photo."
    );
  }

  // Always emit a sanitized server-safe filename so raw device filenames are never reused.
  const extension = bestMime === "image/webp" ? "webp" : "jpg";
  const compressedFile = new File([bestBlob], `hk-upload-${Date.now()}.${extension}`, {
    type: bestMime,
    lastModified: Date.now(),
  });

  return {
    file: compressedFile,
    blob: bestBlob,
    width: bestWidth,
    height: bestHeight,
    originalBytes: file.size,
    compressedBytes: bestBlob.size,
    mimeType: bestMime,
    exifStripped: true,
  };
}
