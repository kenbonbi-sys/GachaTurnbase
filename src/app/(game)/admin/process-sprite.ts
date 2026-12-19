// Browser-side version of scripts/process-sprites.mjs: turns any picture into a sprite
// that matches the existing ones (optional white-background removal, trimmed,
// 384px tall, pixel-art scaling). Runs on a <canvas>, so no extra library is needed.

export const SPRITE_HEIGHT = 384;
export const MAX_SPRITE_WIDTH = 2048; // the server refuses wider PNGs
const MAX_INPUT_PIXELS = 25_000_000; // bigger pictures would freeze the tab
const WHITE_THRESHOLD = 225; // r, g and b all above this counts as background

export async function processSprite(file: File, removeWhite: boolean): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Không đọc được ảnh này (dùng PNG, JPG hoặc WebP).");
  }
  const { width, height } = bitmap;
  if (width * height > MAX_INPUT_PIXELS) {
    bitmap.close();
    throw new Error("Ảnh quá lớn, hãy thu nhỏ ảnh trước (tối đa khoảng 5000x5000).");
  }
  const src = document.createElement("canvas");
  src.width = width;
  src.height = height;
  const ctx = src.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const img = ctx.getImageData(0, 0, width, height);
  const data = img.data;

  if (removeWhite) {
    // Flood fill from every border pixel, so white inside the character (eyes, robes) is kept.
    const isBg = (i: number) =>
      data[i * 4] > WHITE_THRESHOLD && data[i * 4 + 1] > WHITE_THRESHOLD && data[i * 4 + 2] > WHITE_THRESHOLD;
    const visited = new Uint8Array(width * height);
    const stack: number[] = [];
    for (let x = 0; x < width; x++) stack.push(x, (height - 1) * width + x);
    for (let y = 0; y < height; y++) stack.push(y * width, y * width + width - 1);
    while (stack.length) {
      const i = stack.pop()!;
      if (visited[i] || !isBg(i)) continue;
      visited[i] = 1;
      data[i * 4 + 3] = 0;
      const x = i % width;
      if (x > 0) stack.push(i - 1);
      if (x < width - 1) stack.push(i + 1);
      if (i >= width) stack.push(i - width);
      if (i < width * (height - 1)) stack.push(i + width);
    }
    ctx.putImageData(img, 0, 0);
  }

  // Trim to the visible pixels.
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) throw new Error("Ảnh trống sau khi xóa nền. Thử bỏ chọn \"Xóa nền trắng\".");
  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;

  const outH = SPRITE_HEIGHT;
  const outW = Math.max(1, Math.round((cropW * outH) / cropH));
  if (outW > MAX_SPRITE_WIDTH) throw new Error("Ảnh quá ngang so với chiều cao, hãy cắt bớt hai bên.");
  const out = document.createElement("canvas");
  out.width = outW;
  out.height = outH;
  const octx = out.getContext("2d")!;
  octx.imageSmoothingEnabled = false; // same as kernel.nearest in the Node script
  octx.drawImage(src, minX, minY, cropW, cropH, 0, 0, outW, outH);

  return new Promise((resolve, reject) =>
    out.toBlob((b) => (b ? resolve(b) : reject(new Error("Không tạo được ảnh PNG."))), "image/png"),
  );
}
