// Turns raw character art (white background) into transparent, trimmed PNG sprites.
//
// Usage:  node scripts/process-sprites.mjs <input-image> <character-id> [<input-image> <character-id> ...]
// Output: public/sprites/<character-id>.png
//
// The background is removed by flood-filling near-white pixels from the image border,
// so white pixels inside the character (eyes, robes) are kept.
import sharp from "sharp";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const OUT_DIR = path.join(process.cwd(), "public", "sprites");
const TARGET_HEIGHT = 384; // final sprite height in px (rendered with image-rendering: pixelated)
const WHITE_THRESHOLD = 225; // r, g and b all above this counts as background

async function processSprite(input, id) {
  const { data, info } = await sharp(input)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const isBg = (i) =>
    data[i * 4] > WHITE_THRESHOLD &&
    data[i * 4 + 1] > WHITE_THRESHOLD &&
    data[i * 4 + 2] > WHITE_THRESHOLD;

  // Flood fill from every border pixel.
  const visited = new Uint8Array(width * height);
  const stack = [];
  for (let x = 0; x < width; x++) stack.push(x, (height - 1) * width + x);
  for (let y = 0; y < height; y++) stack.push(y * width, y * width + width - 1);
  while (stack.length) {
    const i = stack.pop();
    if (visited[i] || !isBg(i)) continue;
    visited[i] = 1;
    data[i * 4 + 3] = 0;
    const x = i % width;
    const y = (i - x) / width;
    if (x > 0) stack.push(i - 1);
    if (x < width - 1) stack.push(i + 1);
    if (y > 0) stack.push(i - width);
    if (y < height - 1) stack.push(i + width);
  }

  await mkdir(OUT_DIR, { recursive: true });
  const out = path.join(OUT_DIR, `${id}.png`);
  const trimmed = await sharp(data, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer()
    .then((buf) => sharp(buf).trim().toBuffer());
  await sharp(trimmed)
    .resize({ height: TARGET_HEIGHT, kernel: sharp.kernel.nearest })
    .png()
    .toFile(out);
  console.log(`✓ ${id} → ${path.relative(process.cwd(), out)}`);
}

const args = process.argv.slice(2);
if (args.length === 0 || args.length % 2 !== 0) {
  console.error("Usage: node scripts/process-sprites.mjs <input> <id> [<input> <id> ...]");
  process.exit(1);
}
for (let i = 0; i < args.length; i += 2) await processSprite(args[i], args[i + 1]);
