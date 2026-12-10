import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const z = vi.hoisted(() => ({ video: vi.fn(), image: vi.fn(), url: vi.fn(), canvas: vi.fn(), stop: vi.fn() }));
vi.mock("@zxing/library", () => ({ BarcodeFormat: { UPC_A: 1, EAN_13: 2, EAN_8: 3 }, DecodeHintType: { POSSIBLE_FORMATS: 10, TRY_HARDER: 11 } }));
vi.mock("@zxing/browser", () => ({ BrowserMultiFormatReader: class { hints: unknown; constructor(h: unknown) { this.hints = h; } decodeFromVideoElement = z.video; decodeFromImageElement = z.image; decodeFromImageUrl = z.url; decodeFromCanvas = z.canvas; } }));
import { BarcodeScanner, cameraErrorText } from "@/components/BarcodeScanner";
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
    expect(gum.mock.calls[0]?.[0]).toEqual({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    expect(track.stop).toHaveBeenCalled();
    expect(track.applyConstraints).toHaveBeenCalledWith({ advanced: [{ focusMode: "continuous" }] });
  });
  it("retries from a Start camera tap after permission failure", async () => {
    let calls = 0; const gum = cam(async () => { calls++; if (calls === 1) return denied(); return stream; });
    z.video.mockResolvedValue({ stop: z.stop });
    const view = render(<BarcodeScanner onScan={vi.fn()} onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Start camera" }));
    await waitFor(() => expect(gum).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("Barcode camera").hasAttribute("webkit-playsinline")).toBe(true);
    view.unmount(); expect(track.stop).toHaveBeenCalled();
  });
  it("offers a gesture retry when video has not started after four seconds", async () => {
    vi.useFakeTimers(); cam(async () => stream); z.video.mockResolvedValue({ stop: z.stop });
    try {
      render(<BarcodeScanner onScan={vi.fn()} onClose={vi.fn()} />);
      await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
      expect(screen.getByRole("button", { name: "Start camera" })).toBeTruthy();
      expect(screen.getByLabelText("Barcode numbers")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Take a photo of the barcode" })).toBeTruthy();
    } finally { cleanup(); vi.useRealTimers(); }
  });
  it.each([["NotFoundError", "No camera was found."], ["NotReadableError", "The camera is busy."], ["NotAllowedError", "Camera access is off."]])("distinguishes %s", (name, text) => expect(cameraErrorText({ name })).toContain(text));
  it("unsupported browser leaves both fallback paths available", async () => {
    Object.defineProperty(window, "isSecureContext", { value: false, configurable: true });
    render(<BarcodeScanner onScan={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByText(/This browser can't open the live camera here/)).toBeTruthy();
    expect(screen.getByLabelText("Barcode numbers")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Take a photo of the barcode" })).toBeTruthy();
  });

});
