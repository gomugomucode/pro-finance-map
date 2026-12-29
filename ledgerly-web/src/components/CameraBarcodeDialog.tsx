import { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  getBarcodeDetector,
  selectBarcodeFormats,
  singleBarcode,
  stopCamera,
} from "@/lib/camera-barcode";

// Mounted only after the user requests camera access. Frames stay on-device.
export function CameraBarcodeDialog({
  onClose,
  onCode,
}: {
  onClose: () => void;
  onCode: (code: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const [status, setStatus] = useState("Checking camera support…");
  const [running, setRunning] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cleanup = () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      stopCamera(stream);
      stream = null;
    };
    const fail = (message: string) => {
      if (!cancelled) {
        setStatus(message);
        setRunning(false);
        cleanup();
      }
    };
    async function run() {
      try {
        const Detector = getBarcodeDetector();
        if (!window.isSecureContext || !Detector || !navigator.mediaDevices?.getUserMedia) {
          fail(
            "Camera scanning is unavailable in this browser. Use a USB scanner or enter the barcode manually.",
          );
          return;
        }
        const formats = selectBarcodeFormats(await Detector.getSupportedFormats());
        if (cancelled) return;
        if (!formats.length) {
          fail("This browser has no supported retail barcode formats. Enter the code manually.");
          return;
        }
        const detector = new Detector({ formats });
        const acquired = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
        if (cancelled) {
          stopCamera(acquired);
          return;
        }
        stream = acquired;
        const video = videoRef.current;
        if (!video) {
          cleanup();
          return;
        }
        video.srcObject = stream;
        await video.play();
        if (cancelled) return;
        setRunning(true);
        setStatus("Point the camera at one barcode.");
        const begin = Date.now();
        const tick = async () => {
          if (cancelled) return;
          if (Date.now() - begin > 60_000) {
            fail("Camera scan timed out. Close and reopen to try again.");
            return;
          }
          try {
            if (video.readyState >= 2) {
              const code = singleBarcode(await detector.detect(video));
              if (cancelled) return;
              if (code) {
                cleanup();
                onCodeRef.current(code);
                return;
              }
            }
            timer = setTimeout(() => void tick(), 180);
          } catch {
            fail("Unable to read the camera. Close and enter the code manually.");
          }
        };
        void tick();
      } catch {
        fail(
          "Camera access failed or was denied. Check device permissions, or enter the barcode manually.",
        );
      }
    }
    const visibility = () => {
      if (document.hidden) fail("Camera stopped because this tab was hidden. Reopen to scan.");
    };
    document.addEventListener("visibilitychange", visibility);
    void run();
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      cleanup();
    };
  }, []);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Scan product barcode</DialogTitle>
          <DialogDescription>
            Camera frames are processed on your device, not uploaded.
          </DialogDescription>
        </DialogHeader>
        <video
          ref={videoRef}
          muted
          playsInline
          aria-label="Barcode camera preview"
          className={running ? "w-full rounded-lg bg-black aspect-video object-contain" : "hidden"}
        />
        <p role="status" className="text-sm break-words">
          {status}
        </p>
        <Button variant="outline" onClick={onClose}>
          Close camera
        </Button>
      </DialogContent>
    </Dialog>
  );
}
