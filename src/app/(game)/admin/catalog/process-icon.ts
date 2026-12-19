// Turns any picture into a square skill icon (PNG, transparent background kept).
// Pixel art stays crisp: no smoothing when scaling.
export const ICON_SIZE = 128;
const MAX_INPUT_PIXELS = 25_000_000;

export async function processIcon(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Không đọc được ảnh này (dùng PNG, JPG hoặc WebP).");
  }
  if (bitmap.width * bitmap.height > MAX_INPUT_PIXELS) {
    bitmap.close();
    throw new Error("Ảnh quá lớn, hãy thu nhỏ ảnh trước.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = ICON_SIZE;
  canvas.height = ICON_SIZE;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  // Fit inside the square, centered.
  const scale = Math.min(ICON_SIZE / bitmap.width, ICON_SIZE / bitmap.height);
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  ctx.drawImage(bitmap, Math.floor((ICON_SIZE - w) / 2), Math.floor((ICON_SIZE - h) / 2), w, h);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Không tạo được icon."))), "image/png"),
  );
}
