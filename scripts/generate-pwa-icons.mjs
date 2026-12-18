/**
 * Generates PWA home-screen, maskable, and iOS touch icons from the official
 * HealthyKhai app icon asset using Sharp (`node scripts/generate-pwa-icons.mjs`).
 */
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const SOURCE_ICON = path.resolve(
  process.cwd(),
  "public",
  "brand",
  "healthykhai-app-icon.png"
);
const OUTPUT_DIR = path.resolve(process.cwd(), "public", "icons");
const CANVAS_BG = "#FAF9F6";

async function generateIcons() {
  await fs.mkdir(OUTPUT_DIR, { recursive: true });

  await sharp(SOURCE_ICON)
    .resize(192, 192, { fit: "contain", background: CANVAS_BG })
    .png({ compressionLevel: 9 })
    .toFile(path.join(OUTPUT_DIR, "icon-192.png"));

  await sharp(SOURCE_ICON)
    .resize(512, 512, { fit: "contain", background: CANVAS_BG })
    .png({ compressionLevel: 9 })
    .toFile(path.join(OUTPUT_DIR, "icon-512.png"));

  await sharp(SOURCE_ICON)
    .resize(180, 180, { fit: "contain", background: CANVAS_BG })
    .png({ compressionLevel: 9 })
    .toFile(path.join(OUTPUT_DIR, "apple-touch-180.png"));

  // Maskable icon places the artwork inside the safe 80% center zone on Warm Alabaster (#FAF9F6).
  const innerSize = Math.round(512 * 0.8);
  const innerBuffer = await sharp(SOURCE_ICON)
    .resize(innerSize, innerSize, { fit: "contain", background: CANVAS_BG })
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: 512,
      height: 512,
      channels: 4,
      background: CANVAS_BG,
    },
  })
    .composite([{ input: innerBuffer, gravity: "center" }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(OUTPUT_DIR, "maskable-512.png"));

  console.log("Generated PWA icons in public/icons/");
}

generateIcons().catch((error) => {
  console.error("Failed to generate PWA icons:", error);
  process.exit(1);
});
