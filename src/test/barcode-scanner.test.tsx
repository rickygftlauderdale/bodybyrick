import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const z = vi.hoisted(() => ({ video: vi.fn(), image: vi.fn(), url: vi.fn(), canvas: vi.fn(), stop: vi.fn() }));
vi.mock("@zxing/library", () => ({ BarcodeFormat: { UPC_A: 1, EAN_13: 2, EAN_8: 3 }, DecodeHintType: { POSSIBLE_FORMATS: 10, TRY_HARDER: 11 } }));
vi.mock("@zxing/browser", () => ({ BrowserMultiFormatReader: class { hints: unknown; constructor(h: unknown) { this.hints = h; } decodeFromVideoElement = z.video; decodeFromImageElement = z.image; decodeFromImageUrl = z.url; decodeFromCanvas = z.canvas; } }));
import { BarcodeScanner } from "@/components/BarcodeScanner";
const track = { stop: vi.fn(), getCapabilities: () => ({ focusMode: ["continuous"] }), applyConstraints: vi.fn(async () => {}) };
const stream = { getTracks: () => [track], getVideoTracks: () => [track] };
function cam(impl: () => Promise<unknown>) { const gum = vi.fn((_c?: unknown) => impl()); Object.defineProperty(window, "isSecureContext", { value: true, configurable: true }); Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: gum }, configurable: true }); return gum; }
const denied = () => Promise.reject(Object.assign(new Error("x"), { name: "NotAllowedError" }));
class FakeImage { onload: (() => void) | null = null; naturalWidth = 3000; naturalHeight = 2000; set src(_v: string) { setTimeout(() => this.onload?.()); } }
beforeEach(() => { vi.clearAllMocks(); (globalThis as { Image: unknown }).Image = FakeImage; URL.createObjectURL = vi.fn(() => "blob:x"); URL.revokeObjectURL = vi.fn(); HTMLMediaElement.prototype.play = vi.fn(async () => {}); HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: vi.fn() })) as never; });
afterEach(cleanup);
const ok = (t: string) => ({ getText: () => t });
describe("BarcodeScanner", () => {
  it("permission denied shows iPhone settings help and keeps photo + typed fallbacks", async () => {
    cam(denied); render(<BarcodeScanner onScan={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByText(/Settings > Safari > Camera/)).toBeTruthy();
    expect(screen.getByText(/You can still take a photo of the barcode/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Take a photo of the barcode" })).toBeTruthy();
    expect(screen.getByLabelText("Barcode numbers")).toBeTruthy();
    expect(screen.getByLabelText("Barcode photo").hasAttribute("capture")).toBe(false);
  });
  it("typed valid codes call onScan; invalid codes show validation and do not", async () => {
    cam(denied); const onScan = vi.fn(); render(<BarcodeScanner onScan={onScan} onClose={vi.fn()} />);
    const input = screen.getByLabelText("Barcode numbers"), find = screen.getByRole("button", { name: "Find" });
    fireEvent.change(input, { target: { value: "036000291452" } }); fireEvent.click(find);
    fireEvent.change(input, { target: { value: "710779770171" } }); fireEvent.click(find);
    expect(onScan.mock.calls).toEqual([["036000291452"], ["710779770171"]]);
    fireEvent.change(input, { target: { value: "036000291453" } }); fireEvent.click(find);
    expect(screen.getByText(/doesn't look like a valid UPC\/EAN/)).toBeTruthy();
    expect(onScan).toHaveBeenCalledTimes(2);
  });
  it("photo fallback decodes a barcode, and reports a failed read", async () => {
    cam(denied); const onScan = vi.fn(); render(<BarcodeScanner onScan={onScan} onClose={vi.fn()} />);
    const file = new File(["x"], "b.jpg", { type: "image/jpeg" });
    z.image.mockResolvedValueOnce(ok("710779770171"));
    fireEvent.change(screen.getByLabelText("Barcode photo"), { target: { files: [file] } });
    await waitFor(() => expect(onScan).toHaveBeenCalledWith("710779770171"));
    z.image.mockRejectedValue(new Error("none")); z.url.mockRejectedValue(new Error("none")); z.canvas.mockRejectedValue(new Error("none"));
    fireEvent.change(screen.getByLabelText("Barcode photo"), { target: { files: [file] } });
    expect(await screen.findByText(/couldn't read a barcode in that photo/)).toBeTruthy();
    expect(z.canvas).toHaveBeenCalled(); expect(onScan).toHaveBeenCalledTimes(1);
  });
  it("live camera asks for 1280x720, decodes once and stops tracks", async () => {
    const gum = cam(async () => stream); const onScan = vi.fn();
    z.video.mockImplementation(async (_el: unknown, cb: (r: unknown) => void) => { cb(ok("123")); cb(ok("710779770171")); cb(ok("710779770171")); return { stop: z.stop }; });
    render(<BarcodeScanner onScan={onScan} onClose={vi.fn()} />);
    await waitFor(() => expect(onScan).toHaveBeenCalledTimes(1));
    expect(onScan).toHaveBeenCalledWith("710779770171");
    expect(gum.mock.calls[0]![0]).toEqual({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    expect(track.stop).toHaveBeenCalled();
    expect(track.applyConstraints).toHaveBeenCalledWith({ advanced: [{ focusMode: "continuous" }] });
  });
});
