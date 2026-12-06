import { PUBLIC_BUCKET, createSignedUpload, getPublicUrl, publicUrlToPath, removeFromBucket } from "./supabase-storage";

export const VIDEO_MAX_SECONDS = 10;
export const VIDEO_MAX_BYTES = 50 * 1024 * 1024;
export const VIDEO_TYPES: Record<string, string> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

const VIDEO_DIR = "products/videos/";

// Hands the browser a signed URL to upload a product video to, plus the
// public URL the file will be served from once uploaded.
export async function startVideoUpload(contentType: string) {
  const ext = VIDEO_TYPES[contentType];
  if (!ext) throw new Error("Only MP4, WEBM, or MOV videos are allowed");
  const path = `${VIDEO_DIR}${crypto.randomUUID()}.${ext}`;
  const signedUrl = await createSignedUpload(PUBLIC_BUCKET, path);
  return { signedUrl, publicUrl: getPublicUrl(PUBLIC_BUCKET, path) };
}

// A submitted videoUrl must point at a file we issued an upload URL for —
// never an arbitrary external link.
export function isOwnVideoUrl(url: string): boolean {
  const path = publicUrlToPath(PUBLIC_BUCKET, url);
  return !!path && path.startsWith(VIDEO_DIR) && !path.includes("..");
}

export async function removeVideo(url: string): Promise<void> {
  if (!isOwnVideoUrl(url)) return;
  const path = publicUrlToPath(PUBLIC_BUCKET, url);
  if (path) await removeFromBucket(PUBLIC_BUCKET, path);
}
