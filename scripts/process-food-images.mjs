/**
 * Converts raw generated Bangladeshi homemade healthy dish photos into optimized
 * `.webp` hero cards (`max 1080px`, `q=72`) and square `320x320` craving thumbnails.
 */
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const SOURCES = [
  {
    slug: "grilled-chicken-red-rice",
    src: "C:\\Users\\Study\\.gemini\\antigravity\\brain\\193eab0c-552a-43be-b5e1-3aa49ba65d5d\\grilled_chicken_red_rice_1797591429377.jpg",
  },
  {
    slug: "bhuna-khichuri-egg",
    src: "C:\\Users\\Study\\.gemini\\antigravity\\brain\\193eab0c-552a-43be-b5e1-3aa49ba65d5d\\bhuna_khichuri_egg_1797591528424.jpg",
  },
  {
    slug: "rui-fish-curry",
    src: "C:\\Users\\Study\\.gemini\\antigravity\\brain\\193eab0c-552a-43be-b5e1-3aa49ba65d5d\\rui_fish_curry_1797591595268.jpg",
  },
  {
    slug: "dal-sabzi-thali",
    src: "C:\\Users\\Study\\.gemini\\antigravity\\brain\\193eab0c-552a-43be-b5e1-3aa49ba65d5d\\dal_sabzi_thali_1797591745405.jpg",
  },
  {
    slug: "chickpea-chaat",
    src: "C:\\Users\\Study\\.gemini\\antigravity\\brain\\193eab0c-552a-43be-b5e1-3aa49ba65d5d\\chickpea_chaat_1797591454599.jpg",
  },
  {
    slug: "oats-fruit-bowl",
    src: "C:\\Users\\Study\\.gemini\\antigravity\\brain\\193eab0c-552a-43be-b5e1-3aa49ba65d5d\\oats_fruit_bowl_1797591533210.jpg",
  },
  {
    slug: "lentil-soup",
    src: "C:\\Users\\Study\\.gemini\\antigravity\\brain\\193eab0c-552a-43be-b5e1-3aa49ba65d5d\\lentil_soup_1797591414096.jpg",
  },
  {
    slug: "yogurt-fruit-bowl",
    src: "C:\\Users\\Study\\.gemini\\antigravity\\brain\\193eab0c-552a-43be-b5e1-3aa49ba65d5d\\yogurt_fruit_bowl_1797591498445.jpg",
  },
  {
    slug: "chicken-shorba",
    src: "C:\\Users\\Study\\.gemini\\antigravity\\brain\\193eab0c-552a-43be-b5e1-3aa49ba65d5d\\chicken_shorba_1797591559575.jpg",
  },
];

const OUT_DIR = path.resolve(process.cwd(), "public", "images", "food");
const THUMB_DIR = path.join(OUT_DIR, "thumb");

async function run() {
  await fs.mkdir(THUMB_DIR, { recursive: true });

  for (const item of SOURCES) {
    await sharp(item.src)
      .resize(1080, 1080, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 72 })
      .toFile(path.join(OUT_DIR, `${item.slug}.webp`));

    await sharp(item.src)
      .resize(320, 320, { fit: "cover" })
      .webp({ quality: 74 })
      .toFile(path.join(THUMB_DIR, `${item.slug}.webp`));
  }
  console.log(`Processed ${SOURCES.length} food images into public/images/food/`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
