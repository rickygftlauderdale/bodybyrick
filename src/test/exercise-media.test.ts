import { describe, expect, it } from "vitest";
import { validateVideo, VIDEO_LIMIT, videoLink } from "@/lib/exercise-media";
describe("exercise videos", () => {
  it("only accepts video MIME types", () => { expect(() => validateVideo({size: 20, type: "image/png"})).toThrow(); expect(() => validateVideo({size: 20, type: "video/mp4"})).not.toThrow(); });
  it("caps each upload at 50 MB", () => { expect(VIDEO_LIMIT).toBe(50 * 1024 * 1024); expect(() => validateVideo({size: VIDEO_LIMIT + 1, type: "video/mp4"})).toThrow(); });
  it("supports YouTube and Vimeo but rejects other hosts", () => { expect(videoLink("https://youtu.be/dQw4w9WgXcQ")?.embed).toContain("youtube-nocookie.com"); expect(videoLink("https://vimeo.com/123456")?.embed).toBe("https://player.vimeo.com/video/123456"); expect(videoLink("https://evil.example/video")).toBeNull(); expect(videoLink("http://vimeo.com/123456")).toBeNull(); });
});