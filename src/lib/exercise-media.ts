export const VIDEO_LIMIT = 50 * 1024 * 1024;
export const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime", "video/ogg", "video/x-m4v"];
export function validateVideo(file: { size: number; type: string }) {
  if (!VIDEO_TYPES.includes(file.type)) throw new Error("Choose an MP4, WebM, MOV, Ogg or M4V video.");
  if (file.size > VIDEO_LIMIT) throw new Error("Choose a video smaller than 50 MB.");
}
export function videoLink(value: string): { url: string; embed: string; thumbnail?: string } | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return null;
    const host = url.hostname.replace(/^www\./, "");
    if (host === "youtube.com" || host === "youtu.be") {
      const id = host === "youtu.be" ? url.pathname.slice(1) : url.searchParams.get("v");
      if (!id || !/^[\w-]{11}$/.test(id)) return null;
      return { url: `https://www.youtube.com/watch?v=${id}`, embed: `https://www.youtube-nocookie.com/embed/${id}`, thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` };
    }
    if (host === "vimeo.com" || host === "player.vimeo.com") {
      const id = url.pathname.match(/^(?:\/video)?\/(\d+)\/?$/)?.[1];
      if (!id) return null;
      return { url: `https://vimeo.com/${id}`, embed: `https://player.vimeo.com/video/${id}` };
    }
  } catch { return null; }
  return null;
}