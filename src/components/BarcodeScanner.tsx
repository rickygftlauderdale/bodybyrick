import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { normalizeGtin } from "@/lib/food-diary";

const FALLBACK = "You can still take a photo of the barcode or type the numbers.";
const TIP = "Hold steady 4-8 inches away, fill the frame with the bars, and use good light.";
const INVALID = "That doesn't look like a valid UPC/EAN (8, 12 or 13 digits, include leading zeros).";
const PHOTO_FAIL = "We couldn't read a barcode in that photo. Try again closer, or type the numbers.";

export function cameraErrorText(e: unknown): string {
  const name = e && typeof e === "object" && "name" in e ? String((e as { name: unknown }).name) : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "Camera access is off. On iPhone: Settings > Safari > Camera > set to Ask or Allow, then reload this page (if you opened it from the Home Screen icon, also allow the camera for that site in Safari).";
  if (name === "NotFoundError" || name === "DevicesNotFoundError") return "No camera was found.";
  if (name === "NotReadableError" || name === "AbortError") return "The camera is busy. Close other apps or tabs using it and try again.";
  return "Camera couldn't start.";
}

async function zxingReader() {
  const { BrowserMultiFormatReader } = await import("@zxing/browser");
  const { BarcodeFormat, DecodeHintType } = await import("@zxing/library");
  const hints = new Map<unknown, unknown>([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.UPC_A, BarcodeFormat.EAN_13, BarcodeFormat.EAN_8]], [DecodeHintType.TRY_HARDER, true]]);
  return new BrowserMultiFormatReader(hints as never);
}

async function openCamera(): Promise<MediaStream> {
  const tries: MediaStreamConstraints[] = [
    { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
    { video: { facingMode: "environment" }, audio: false },
    { video: true, audio: false },
  ];
  let last: unknown;
  for (const c of tries) {
    try { return await navigator.mediaDevices.getUserMedia(c); }
    catch (e) { last = e; if ((e as { name?: string })?.name !== "OverconstrainedError") throw e; }
  }
  throw last;
}

type Detector = { detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> };
async function nativeDetector(): Promise<Detector | null> {
  const BD = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector;
  if (!BD) return null;
  try {
    const f = (await BD.getSupportedFormats?.()) ?? [];
    if (!["ean_13", "upc_a", "ean_8"].every(x => f.includes(x))) return null;
    return new BD({ formats: ["ean_13", "upc_a", "ean_8"] });
  } catch { return null; }
}

export function BarcodeScanner({ onScan, onClose }: { onScan: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const scanRef = useRef(onScan); scanRef.current = onScan;
  const [error, setError] = useState("");
  const [tip, setTip] = useState(false);
  const [live, setLive] = useState(false);
  const [typed, setTyped] = useState("");
  const [typedError, setTypedError] = useState("");
  const [photoMsg, setPhotoMsg] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);

  useEffect(() => {
    let disposed = false, raf = 0, tipTimer: ReturnType<typeof setTimeout> | undefined;
    let stream: MediaStream | null = null; let controls: { stop: () => void } | undefined;
    const element = video.current;
    const stopAll = () => { controls?.stop(); cancelAnimationFrame(raf); stream?.getTracks().forEach(t => t.stop()); const s = element?.srcObject; if (s && typeof (s as MediaStream).getTracks === "function") (s as MediaStream).getTracks().forEach(t => t.stop()); };
    const hit = (text: string) => { if (disposed || !normalizeGtin(text)) return false; disposed = true; clearTimeout(tipTimer); stopAll(); scanRef.current(text); return true; };
    async function start() {
      if (typeof window === "undefined" || !window.isSecureContext || !navigator.mediaDevices?.getUserMedia) { setError(`This browser can't open the live camera here. ${FALLBACK}`); return; }
      try {
        stream = await openCamera();
        if (disposed || !element) { stream.getTracks().forEach(t => t.stop()); return; }
        const track = stream.getVideoTracks?.()[0];
        try { const caps = track?.getCapabilities?.() as { focusMode?: string[] } | undefined; if (caps?.focusMode?.includes("continuous")) await track!.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }); } catch { /* optional */ }
        element.srcObject = stream; element.muted = true; element.playsInline = true;
        try { await element.play(); } catch { /* autoplay may resolve later */ }
        if (disposed) return;
        setLive(true); tipTimer = setTimeout(() => { if (!disposed) setTip(true); }, 12000);
        const detector = await nativeDetector();
        if (detector) {
          let busy = false;
          const loop = async () => {
            if (disposed) return;
            if (!busy && element.readyState >= 2) { busy = true; try { for (const r of await detector.detect(element)) if (hit(r.rawValue)) return; } catch { /* keep scanning */ } busy = false; }
            raf = requestAnimationFrame(() => void loop());
          };
          void loop(); return;
        }
        const reader = await zxingReader();
        if (disposed) return;
        controls = await reader.decodeFromVideoElement(element, (result) => { if (result) hit(result.getText()); });
        if (disposed) controls.stop();
      } catch (e) {
        if (!disposed) { stopAll(); setLive(false); setError(`${cameraErrorText(e)} ${FALLBACK}`); }
      }
    }
    void start();
    return () => { disposed = true; clearTimeout(tipTimer); stopAll(); };
  }, []);

  async function onPhoto(file: File | undefined) {
    if (!file) return; setPhotoMsg(""); setPhotoBusy(true);
    const url = URL.createObjectURL(file);
    try {
      const reader = await zxingReader();
      const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const attempts: (() => Promise<{ getText: () => string }>)[] = [() => reader.decodeFromImageElement(img), () => reader.decodeFromImageUrl(url)];
      attempts.push(async () => {
        const scale = Math.min(1, 1600 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const c = document.createElement("canvas"); c.width = Math.max(1, Math.round((img.naturalWidth || 1) * scale)); c.height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
        c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
        return reader.decodeFromCanvas(c);
      });
      for (const a of attempts) { try { const t = (await a()).getText(); if (normalizeGtin(t)) { scanRef.current(t); return; } } catch { /* next */ } }
      setPhotoMsg(PHOTO_FAIL);
    } catch { setPhotoMsg(PHOTO_FAIL); }
    finally { URL.revokeObjectURL(url); setPhotoBusy(false); }
  }

  function submitTyped() {
    const code = typed.trim();
    if (!normalizeGtin(code)) { setTypedError(INVALID); return; }
    setTypedError(""); scanRef.current(code);
  }

  return <section aria-label="Barcode scanner" className="my-3 space-y-3 rounded-lg border border-primary p-3">
    <video ref={video} autoPlay muted playsInline aria-label="Barcode camera" className={`aspect-video w-full rounded-lg bg-muted object-cover ${error ? "hidden" : ""}`} />
    <p role="status" className="text-sm text-muted-foreground">{error || (live ? "Point your camera at the barcode." : "Starting camera…")}</p>
    {tip && !error && <p className="text-sm text-warning">{TIP}</p>}
    <input ref={fileRef} type="file" accept="image/*" className="hidden" aria-label="Barcode photo" onChange={e => { void onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
    <Button type="button" variant="secondary" className="h-12 w-full text-base" disabled={photoBusy} onClick={() => fileRef.current?.click()}><Camera className="mr-2 h-5 w-5" />{photoBusy ? "Reading photo…" : "Take a photo of the barcode"}</Button>
    {photoMsg && <p role="alert" className="text-sm text-warning">{photoMsg}</p>}
    <form className="space-y-1" onSubmit={e => { e.preventDefault(); submitTyped(); }}>
      <label htmlFor="barcode-typed" className="text-sm font-medium">Type the numbers under the barcode</label>
      <div className="flex gap-2"><Input id="barcode-typed" aria-label="Barcode numbers" inputMode="numeric" pattern="[0-9]*" value={typed} onChange={e => { setTyped(e.target.value.replace(/\D/g, "")); setTypedError(""); }} /><Button type="submit" disabled={!typed}>Find</Button></div>
      {typedError && <p role="alert" className="text-sm text-warning">{typedError}</p>}
    </form>
    <Button type="button" variant="outline" onClick={onClose}>Close scanner</Button>
  </section>;
}
