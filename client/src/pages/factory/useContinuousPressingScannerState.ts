// Extracted from ./ContinuousPressingScanner.tsx to keep that module under the source-size cap.
import { useEffect } from "react";
import { type CameraBarcodeDecoder, createCameraDecoder, hasCameraAccess } from "./pressing-scanner/cameraDecoder";
import { factoryCameraErrorMessage } from "@/factory/scanner/cameraUiErrors";
import { pauseSeasonalEffectsForCamera } from "@/lib/seasonalCameraActivity";
import {
  SCAN_POLL_MS,
  type PressingScanCapture,
  type PressingScanOutcome,
  type PressingScannerAssignment,
  type ScreenWakeLock,
  type ScreenWakeLockNavigator,
  type TorchCapabilities,
} from "./ContinuousPressingScannerTypes";
import { useContinuousPressingScannerCameraState } from "./useContinuousPressingScannerCameraState";

export function useContinuousPressingScannerState({
  assignment,
  active,
  onBarcode,
  simpleControls = false,
}: {
  assignment: PressingScannerAssignment | null;
  active: boolean;
  onBarcode: (capture: PressingScanCapture) => Promise<PressingScanOutcome>;
  simpleControls?: boolean;
}) {
  const continuousPressingScannerCameraState = useContinuousPressingScannerCameraState(
    simpleControls,
    assignment,
    onBarcode,
    active
  );
  const {
    requested,
    setRequested,
    retryAttempt,
    setRetryAttempt,
    visible,
    status,
    setStatus,
    error,
    setError,
    last,
    setLast,
    manualCode,
    setManualCode,
    sound,
    setSound,
    vibration,
    setVibration,
    torchAvailable,
    setTorchAvailable,
    torchOn,
    setTorchOn,
    engine,
    setEngine,
    videoRef,
    trackRef,
    gateRef,
    lastCapturedMsRef,
    assignmentRef,
    usable,
    running,
    unlockAudio,
    handleRead,
  } = continuousPressingScannerCameraState;

  useEffect(() => {
    // The assignment is read through a ref: the effect re-runs only when the
    // assignment ID changes (dependency below), not on every object identity.
    const currentAssignment = assignmentRef.current;
    const video = videoRef.current;
    const gate = gateRef.current;
    if (!running || !currentAssignment) {
      trackRef.current = null;
      return;
    }
    let canceled = false;
    let stream: MediaStream | null = null;
    let screenLock: ScreenWakeLock | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cameraTrack: MediaStreamTrack | null = null;
    let resumeSeasonalEffects: (() => void) | null = null;
    gateRef.current.suspend();
    setStatus("starting");
    setError(null);
    setTorchAvailable(false);
    setTorchOn(false);
    lastCapturedMsRef.current = null;

    let decoder: CameraBarcodeDecoder | null = null;
    const releaseCamera = () => {
      canceled = true;
      if (timer !== undefined) clearTimeout(timer);
      cameraTrack?.removeEventListener?.("ended", onTrackEnded);
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
      resumeSeasonalEffects?.();
      resumeSeasonalEffects = null;
      void screenLock?.release().catch(() => {});
      decoder?.dispose();
      decoder = null;
      trackRef.current = null;
      if (video) video.srcObject = null;
      gate.suspend();
    };
    const onTrackEnded = () => {
      if (canceled) return;
      releaseCamera();
      setEngine(null);
      setTorchAvailable(false);
      setTorchOn(false);
      setStatus("error");
      setError("Camera interrupted by a screen change or iOS. Tap Retry camera to restart scanning.");
    };
    // pagehide runs before React cleanup on iOS Safari and in the bfcache.
    const onPageHide = () => releaseCamera();
    const onVisibilitySuspend = () => {
      if (document.hidden) releaseCamera();
    };
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibilitySuspend);
    const tick = async (detector: CameraBarcodeDecoder) => {
      if (canceled) return;
      const video = videoRef.current;
      if (video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        try {
          const matches = await detector.detect(video);
          if (canceled) return;
          const value = matches.find((match) => match.rawValue?.trim())?.rawValue ?? null;
          const next = gateRef.current.frame(value, Date.now());
          if (next) void handleRead(next, currentAssignment);
        } catch {
          /* A transient bad frame is not a fatal camera error. */
        }
      }
      if (!canceled) timer = setTimeout(() => void tick(detector), SCAN_POLL_MS[detector.engine]);
    };

    const start = async () => {
      if (!hasCameraAccess()) {
        setStatus("manual");
        setError(
          "Camera access requires a supported browser and a secure (HTTPS) connection. Manual entry stays available."
        );
        return;
      }
      try {
        // Open and focus the camera first. Downloading ZXing on iOS can be
        // slow, but autofocus/preview can start while the decoder loads.
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (canceled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        resumeSeasonalEffects = pauseSeasonalEffectsForCamera();
        if (!videoRef.current) throw new Error("Camera preview is not ready");
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        if (canceled) return;
        const videoTrack = stream.getVideoTracks()[0] ?? null;
        trackRef.current = videoTrack;
        cameraTrack = videoTrack;
        if (videoTrack) {
          videoTrack.addEventListener?.("ended", onTrackEnded);
          const capabilities = videoTrack.getCapabilities?.() as TorchCapabilities | undefined;
          setTorchAvailable(Boolean(capabilities?.torch));
          if (capabilities?.focusMode?.includes("continuous")) {
            void videoTrack
              .applyConstraints({
                advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet],
              })
              .catch(() => {});
          }
        }
        // Native BarcodeDetector when supported, bundled ZXing on iOS.
        decoder = await createCameraDecoder();
        if (canceled) {
          decoder?.dispose();
          return;
        }
        if (!decoder) {
          stream?.getTracks().forEach((track) => track.stop());
          stream = null;
          resumeSeasonalEffects?.();
          resumeSeasonalEffects = null;
          if (videoRef.current) videoRef.current.srcObject = null;
          setStatus("manual");
          setError("Automatic barcode decoding could not start in this browser. Use manual entry below.");
          return;
        }
        setEngine(decoder.engine);
        setStatus("scanning");
        // Where supported, keep the screen awake during deliberate scanning.
        // Browsers may refuse this request; it is never required for scanning.
        const wakeLock = (navigator as ScreenWakeLockNavigator).wakeLock;
        if (wakeLock && !document.hidden) {
          void wakeLock
            .request("screen")
            .then((lock) => {
              if (canceled) void lock.release().catch(() => {});
              else screenLock = lock;
            })
            .catch(() => {});
        }
        void tick(decoder);
      } catch (cause) {
        stream?.getTracks().forEach((track) => track.stop());
        stream = null;
        resumeSeasonalEffects?.();
        resumeSeasonalEffects = null;
        if (!canceled) {
          setStatus("error");
          setError(factoryCameraErrorMessage(cause));
        }
      }
    };
    void start();
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibilitySuspend);
      releaseCamera();
      setEngine(null);
    };
    // Restart only on assignment, explicit start/stop, tab or browser visibility.
    // Callback is read through a ref so status updates never restart the stream.
  }, [
    running,
    assignment?.assignmentId,
    handleRead,
    retryAttempt,
    setStatus,
    setError,
    setTorchAvailable,
    setTorchOn,
    setEngine,
    videoRef,
    trackRef,
    gateRef,
    lastCapturedMsRef,
    assignmentRef,
  ]);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track || !torchAvailable) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      setTorchAvailable(false);
      setTorchOn(false);
    }
  };
  const submitManual = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!assignment || !running) return;
    const barcode = gateRef.current.manual(manualCode, Date.now());
    if (!barcode) return;
    setManualCode("");
    void handleRead(barcode, assignment);
  };

  const activeStatus = running ? status : "idle";
  const badgeColor =
    last?.outcome === "confirmed"
      ? "bg-emerald-100 text-emerald-900 border-emerald-400"
      : last?.outcome === "rejected" || last?.outcome === "duplicate"
        ? "bg-red-100 text-red-900 border-red-400"
        : "bg-slate-100 text-slate-900 border-slate-400 dark:bg-slate-800 dark:text-slate-100";
  return {
    activeStatus,
    assignment,
    badgeColor,
    engine,
    error,
    last,
    manualCode,
    requested,
    running,
    setLast,
    setManualCode,
    setRequested,
    setRetryAttempt,
    setSound,
    setVibration,
    simpleControls,
    sound,
    submitManual,
    toggleTorch,
    torchAvailable,
    torchOn,
    unlockAudio,
    usable,
    vibration,
    videoRef,
    visible,
  };
}
