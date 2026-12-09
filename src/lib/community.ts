export const COMMUNITY_PHOTO_MAX_BYTES = 10 * 1024 * 1024;
export const COMMUNITY_PHOTO_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

export function formatDisplayName(name: string | null | undefined, email?: string | null): string {
  const clean = (name || "").trim();
  if (clean && !clean.includes("@")) {
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0]} ${parts[parts.length - 1]![0]!.toUpperCase()}.`;
    return parts[0]!;
  }
  const local = (clean.includes("@") ? clean : email || "").split("@")[0]?.trim();
  return local || "Member";
}

export function timeAgo(iso: string, now = Date.now()): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function validateCheckinFile(file: { type: string; size: number }): string | null {
  if (!COMMUNITY_PHOTO_MIMES.has(file.type.toLowerCase())) {
    return "Please choose a JPG, PNG, WebP, or HEIC photo.";
  }
  if (file.size > COMMUNITY_PHOTO_MAX_BYTES) {
    return "Photo must be 10 MB or smaller.";
  }
  return null;
}

export function communityPhotoPath(userId: string, mimeType: string, id: string = crypto.randomUUID()): string {
  const ext =
    mimeType === "image/png" ? "png" :
    mimeType === "image/webp" ? "webp" :
    mimeType === "image/heic" ? "heic" :
    mimeType === "image/heif" ? "heif" : "jpg";
  return `${userId}/${id}.${ext}`;
}