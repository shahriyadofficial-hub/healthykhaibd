/**
 * Server-only helper that loads the official HealthyKhai PNG symbol as a base64 data URI
 * for `next/og` `ImageResponse` routes without external network fetches.
 * Implements docs/01-BRANDING-DESIGN.md (§1.1) and docs/03-TRD.md (§5.4).
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";

let cachedSymbolDataUri: string | null = null;

/**
 * Reads `public/brand/healthykhai-symbol.png` once per server instance and returns a
 * `data:image/png;base64,...` string safe for `<img src={...} />` inside `ImageResponse`.
 */
export async function getBrandSymbolDataUri(): Promise<string> {
  if (cachedSymbolDataUri) {
    return cachedSymbolDataUri;
  }

  const symbolPath = join(
    process.cwd(),
    "public",
    "brand",
    "healthykhai-symbol.png"
  );
  const buffer = await readFile(symbolPath);
  cachedSymbolDataUri = `data:image/png;base64,${buffer.toString("base64")}`;
  return cachedSymbolDataUri;
}
