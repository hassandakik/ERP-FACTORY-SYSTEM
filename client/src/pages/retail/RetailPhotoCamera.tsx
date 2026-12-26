import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import { pauseSeasonalEffectsForCamera } from "@/lib/seasonalCameraActivity";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog } from "@/i18n/catalog/retail";

/** Live, opt-in capture for desktop webcams and mobile rear cameras. */
export function RetailPhotoCamera({
  onCapture,
  onFallback,
}: {
  onCapture: (file: File) => void;
  onFallback: () => void;
}) {
  const { t } = useModuleTranslation(retailCatalog);

  const video = useRef<HTMLVideoElement>(null);
  const active = useRef(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | undefined;
    let release: (() => void) | undefined;
    active.current = true;
    const stop = () => {
      stopped = true;
      active.current = false;
      stream?.getTracks().forEach((track) => track.stop());
      release?.();
      release = undefined;
      if (video.current) video.current.srcObject = null;
    };
    const interrupt = () => {
      stop();
      setReady(false);
      setError("Camera stopped. Take another photo or upload one.");
    };
    const onVisibility = () => {
      if (document.hidden) interrupt();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", interrupt);
    const open = async () => {
      try {
        const media = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1600 }, height: { ideal: 1200 } },
          audio: false,
        });
        if (stopped || !video.current) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = media;
        release = pauseSeasonalEffectsForCamera();
        video.current.srcObject = stream;
        await video.current.play();
        if (!stopped) setReady(true);
      } catch {
        if (stopped) return;
        stop();
        setError("Camera is unavailable or permission was denied. You can still upload a photo.");
      }
    };
    void open();
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", interrupt);
    };
  }, []);

  const capture = async () => {
    const element = video.current;
    if (!active.current || !element?.videoWidth || !element.videoHeight || capturing) return;
    setCapturing(true);
    try {
      const scale = Math.min(1, 1600 / Math.max(element.videoWidth, element.videoHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(element.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(element.videoHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not capture photo");
      context.drawImage(element, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
      if (!blob) throw new Error("Could not capture photo");
      if (active.current) onCapture(new File([blob], "retail-camera.jpg", { type: "image/jpeg" }));
    } catch {
      if (active.current) setError("Could not capture photo. Try again or upload one.");
    } finally {
      if (active.current) setCapturing(false);
    }
  };

  return (
    <div className="min-w-0 space-y-2">
      <video
        ref={video}
        autoPlay
        muted
        playsInline
        aria-label={t("retail.retailPhotoCamera.liveProductCamera")}
        className="aspect-[4/3] max-h-[40dvh] w-full rounded-lg bg-black object-contain"
      />
      {!ready && !error && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("retail.retailPhotoCamera.openingCamera")}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
          <ErrorHelpButton />
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => void capture()} disabled={!ready || capturing}>
          <Camera className="me-2 h-4 w-4" /> {t("retail.retailPhotoCamera.capturePhoto")}
        </Button>
        <Button type="button" variant="outline" onClick={onFallback}>
          {t("retail.retailPhotoCamera.useDeviceCameraOrFile")}
        </Button>
      </div>
    </div>
  );
}
