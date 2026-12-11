// Browser-only: makes a photo small enough to upload through a Server Action
// (Vercel rejects request bodies over 4.5MB, and phone photos are often
// bigger). Large photos are scaled to at most MAX_SIDE pixels and re-encoded
// as JPEG, which is plenty for product photos. Small files pass through.

const MAX_SIDE = 1600;
const TARGET_BYTES = 1.5 * 1024 * 1024;
const PASS_THROUGH_BYTES = 900 * 1024;

export async function shrinkImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  if (file.size <= PASS_THROUGH_BYTES && /^image\/(jpeg|png|webp)$/.test(file.type)) return file;

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file; // Not a format this browser can read: let the server explain.
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  // White behind transparent PNGs, since JPEG has no transparency.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  let blob: Blob | null = null;
  for (const quality of [0.85, 0.75, 0.65, 0.5]) {
    blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= TARGET_BYTES) break;
  }
  if (!blob || blob.size >= file.size) return file;
  const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
  return new File([blob], name, { type: "image/jpeg", lastModified: Date.now() });
}

export async function shrinkImages(files: File[]): Promise<File[]> {
  return Promise.all(files.map(shrinkImage));
}
