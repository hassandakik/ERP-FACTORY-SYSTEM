// Extracted from ./MobileBarcodeScanner.tsx
import { useEffect, useRef, useState } from "react";
import { useOptionalApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { runMobileBarcodeCameraSession, toggleCameraTorch } from "./mobileBarcodeCameraSession";

export interface CameraScanFeedback {
  type: "success" | "duplicate" | "warn" | "error";
  referenceNumber: string;
  message: string;
}

export interface MobileBarcodeScannerProps {
  /** Server-confirmed result, displayed above the camera preview. */
  feedback?: CameraScanFeedback | null;
  onScan: (barcode: string) => void;
  disabled?: boolean;
  /** Loading overrides require a deliberate second camera presentation. */
  requireStableRescan?: boolean;
  /** A page's existing manual/hardware handler is always the authority. */
  className?: string;
}

export function useMobileBarcodeScannerState({
  onScan,
  disabled = false,
  feedback = null,
  requireStableRescan = false,
}: Pick<MobileBarcodeScannerProps, "onScan" | "disabled" | "feedback" | "requireStableRescan">) {
  // Shared scanner: tolerate rendering outside the language provider.
  const language = useOptionalApplicationLanguage()?.language ?? "en";
  const [open, setOpen] = useState(false);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [lastDetected, setLastDetected] = useState("");
  const [visibleFeedback, setVisibleFeedback] = useState<CameraScanFeedback | null>(null);
  const seenFeedbackRef = useRef<CameraScanFeedback | null>(null);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scanHandler = useRef(onScan);
  const disabledRef = useRef(disabled);
  scanHandler.current = onScan;
  disabledRef.current = disabled;

  // Page-level banners/toasts sit behind the camera dialog. Surface the latest
  // server result inside that dialog, without closing or pausing the camera.
  // An old result from manual scanning is never replayed when the camera opens.
  useEffect(() => {
    if (!open || !feedback || seenFeedbackRef.current === feedback) return;
    seenFeedbackRef.current = feedback;
    setVisibleFeedback(feedback);
    const timer = setTimeout(() => setVisibleFeedback(null), 2700);
    return () => clearTimeout(timer);
  }, [open, feedback]);

  useEffect(() => {
    if (!open) return;
    return runMobileBarcodeCameraSession({
      videoRef,
      trackRef,
      disabledRef,
      scanHandler,
      requireStableRescan,
      setError,
      setLastDetected,
      setTorchAvailable,
      setTorchOn,
      setOpen,
    });
  }, [open, retryAttempt, requireStableRescan]);

  const toggleTorch = () => toggleCameraTorch(trackRef.current, torchOn, setTorchOn, setTorchAvailable);
  return {
    language,
    setOpen,
    open,
    setRetryAttempt,
    setError,
    error,
    setLastDetected,
    lastDetected,
    setVisibleFeedback,
    visibleFeedback,
    seenFeedbackRef,
    setTorchAvailable,
    torchAvailable,
    setTorchOn,
    torchOn,
    videoRef,
    toggleTorch,
  };
}
