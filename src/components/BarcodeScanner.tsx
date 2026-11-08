import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
export function BarcodeScanner({ onScan, onClose }: { onScan: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let disposed = false;
    let controls: { stop: () => void } | undefined;
    const element = video.current;
    async function start() {
      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        const { BarcodeFormat, DecodeHintType } = await import("@zxing/library");
        if (disposed || !element) return;
        const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.UPC_A, BarcodeFormat.EAN_13, BarcodeFormat.EAN_8]]]);
        const reader = new BrowserMultiFormatReader(hints);
        controls = await reader.decodeFromConstraints({ video: { facingMode: { ideal: "environment" } }, audio: false }, element, (result, _error, active) => {
          if (!result || disposed) return;
          disposed = true; active.stop(); onScan(result.getText());
        });
        if (disposed) controls.stop();
      } catch {
        if (!disposed) setError("Camera unavailable or permission denied. Type the barcode below instead.");
      }
    }
    void start();
    return () => { disposed = true; controls?.stop(); const stream = element?.srcObject; if (stream instanceof MediaStream) stream.getTracks().forEach(t => t.stop()); };
  }, [onScan]);
  return <section className="my-3 space-y-2"><video ref={video} autoPlay muted playsInline aria-label="Barcode camera" className="aspect-video w-full rounded-lg bg-muted object-cover" /><p role="status" className="text-sm text-muted-foreground">{error || "Point your camera at the barcode."}</p><Button variant="outline" onClick={onClose}>Close camera</Button></section>;
}