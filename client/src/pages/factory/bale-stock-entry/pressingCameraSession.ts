// Extracted from ./useContinuousPressingScannerState.ts: the camera stream, decoder and poll loop of one scanning run.
import { useEffect } from "react";
import { type CameraBarcodeDecoder, createCameraDecoder, hasCameraAccess } from "../pressing-scanner/cameraDecoder";
import { factoryCameraErrorMessage } from "@/pages/factory/scanner/cameraUiErrors";
import { pauseSeasonalEffectsForCamera } from "@/lib/seasonalCameraActivity";
import {
  SCAN_POLL_MS,
  type PressingScannerAssignment,
  type ScreenWakeLock,
  type ScreenWakeLockNavigator,
  type TorchCapabilities,
} from "./ContinuousPressingScannerTypes";
import type { useContinuousPressingScannerCameraState } from "./useContinuousPressingScannerCameraState";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

type CameraState = ReturnType<typeof useContinuousPressingScannerCameraState>;

type CameraSessionDeps = Pick<
  CameraState,
  | "videoRef"
  | "trackRef"
  | "gateRef"
  | "lastCapturedMsRef"
  | "handleRead"
  | "setStatus"
  | "setError"
  | "setTorchAvailable"
  | "setTorchOn"
  | "setEngine"
> & { assignment: PressingScannerAssignment };

/** Mutable resources of one camera run; released together when the run ends. */
interface CameraRun {
  canceled: boolean;
  stream: MediaStream | null;
  screenLock: ScreenWakeLock | null;
  timer: ReturnType<typeof setTimeout> | undefined;
  cameraTrack: MediaStreamTrack | null;
  resumeSeasonalEffects: (() => void) | null;
  decoder: CameraBarcodeDecoder | null;
}

function stopCameraStream(run: CameraRun) {
  run.stream?.getTracks().forEach((track) => track.stop());
  run.stream = null;
  run.resumeSeasonalEffects?.();
  run.resumeSeasonalEffects = null;
}

function createDecodeLoop(run: CameraRun, deps: CameraSessionDeps) {
  const { videoRef, gateRef, handleRead, assignment } = deps;
  const tick = async (detector: CameraBarcodeDecoder) => {
    if (run.canceled) return;
    const video = videoRef.current;
    if (video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      try {
        const matches = await detector.detect(video);
        if (run.canceled) return;
        const value = matches.find((match) => match.rawValue?.trim())?.rawValue ?? null;
        const next = gateRef.current.frame(value, Date.now());
        if (next) void handleRead(next, assignment);
      } catch {
        /* A transient bad frame is not a fatal camera error. */
      }
    }
    if (!run.canceled) run.timer = setTimeout(() => void tick(detector), SCAN_POLL_MS[detector.engine]);
  };
  return tick;
}

function attachVideoTrack(run: CameraRun, deps: CameraSessionDeps, stream: MediaStream, onTrackEnded: () => void) {
  const videoTrack = stream.getVideoTracks()[0] ?? null;
  deps.trackRef.current = videoTrack;
  run.cameraTrack = videoTrack;
  if (!videoTrack) return;
  videoTrack.addEventListener?.("ended", onTrackEnded);
  const capabilities = videoTrack.getCapabilities?.() as TorchCapabilities | undefined;
  deps.setTorchAvailable(Boolean(capabilities?.torch));
  if (capabilities?.focusMode?.includes("continuous")) {
    void videoTrack
      .applyConstraints({
        advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet],
      })
      .catch(() => {
        // Unsupported focus hint: the browser keeps its current camera settings.
      });
  }
}

/** Opens the camera into the preview; false when the run was canceled meanwhile. */
async function openCameraPreview(run: CameraRun, deps: CameraSessionDeps, onTrackEnded: () => void) {
  // Open and focus the camera first. Downloading ZXing on iOS can be
  // slow, but autofocus/preview can start while the decoder loads.
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  });
  run.stream = stream;
  if (run.canceled) {
    stream.getTracks().forEach((track) => track.stop());
    return false;
  }
  run.resumeSeasonalEffects = pauseSeasonalEffectsForCamera();
  if (!deps.videoRef.current) throw new Error(factoryProductionText("factory-production.cameraPreviewIsNot"));
  deps.videoRef.current.srcObject = stream;
  await deps.videoRef.current.play();
  if (run.canceled) return false;
  attachVideoTrack(run, deps, stream, onTrackEnded);
  return true;
}

// Where supported, keep the screen awake during deliberate scanning.
// Browsers may refuse this request; it is never required for scanning.
function keepScreenAwake(run: CameraRun) {
  const wakeLock = (navigator as ScreenWakeLockNavigator).wakeLock;
  if (wakeLock && !document.hidden) {
    void wakeLock
      .request("screen")
      .then((lock) => {
        if (run.canceled)
          void lock.release().catch(() => {
            // The lock may already be released by the browser; scanning has stopped anyway.
          });
        else run.screenLock = lock;
      })
      .catch(() => {
        // Wake lock refused: scanning works without it, the screen may just dim.
      });
  }
}

async function startCamera(run: CameraRun, deps: CameraSessionDeps, onTrackEnded: () => void) {
  const { setStatus, setError } = deps;
  if (!hasCameraAccess()) {
    setStatus("manual");
    setError(factoryProductionText("factory-production.cameraAccessRequiresA"));
    return;
  }
  try {
    if (!(await openCameraPreview(run, deps, onTrackEnded))) return;
    // Native BarcodeDetector when supported, bundled ZXing on iOS.
    run.decoder = await createCameraDecoder();
    if (run.canceled) {
      run.decoder?.dispose();
      return;
    }
    if (!run.decoder) {
      stopCameraStream(run);
      if (deps.videoRef.current) deps.videoRef.current.srcObject = null;
      setStatus("manual");
      setError(factoryProductionText("factory-production.automaticBarcodeDecodingCould"));
      return;
    }
    deps.setEngine(run.decoder.engine);
    setStatus("scanning");
    keepScreenAwake(run);
    void createDecodeLoop(run, deps)(run.decoder);
  } catch (cause) {
    stopCameraStream(run);
    if (!run.canceled) {
      setStatus("error");
      setError(factoryCameraErrorMessage(cause));
    }
  }
}

/** Starts one camera run for the assignment and returns its cleanup. */
function startPressingCameraSession(deps: CameraSessionDeps): () => void {
  const { videoRef, gateRef, trackRef, setStatus, setError, setTorchAvailable, setTorchOn, setEngine } = deps;
  const video = videoRef.current;
  const gate = gateRef.current;
  const run: CameraRun = {
    canceled: false,
    stream: null,
    screenLock: null,
    timer: undefined,
    cameraTrack: null,
    resumeSeasonalEffects: null,
    decoder: null,
  };
  gateRef.current.suspend();
  setStatus("starting");
  setError(null);
  setTorchAvailable(false);
  setTorchOn(false);
  deps.lastCapturedMsRef.current = null;

  const releaseCamera = () => {
    run.canceled = true;
    if (run.timer !== undefined) clearTimeout(run.timer);
    run.cameraTrack?.removeEventListener?.("ended", onTrackEnded);
    stopCameraStream(run);
    void run.screenLock?.release().catch(() => {
      // The lock may already be released by the browser (e.g. tab hidden).
    });
    run.decoder?.dispose();
    run.decoder = null;
    trackRef.current = null;
    if (video) video.srcObject = null;
    gate.suspend();
  };
  const onTrackEnded = () => {
    if (run.canceled) return;
    releaseCamera();
    setEngine(null);
    setTorchAvailable(false);
    setTorchOn(false);
    setStatus("error");
    setError(factoryProductionText("factory-production.cameraInterruptedByA"));
  };
  // pagehide runs before React cleanup on iOS Safari and in the bfcache.
  const onPageHide = () => releaseCamera();
  const onVisibilitySuspend = () => {
    if (document.hidden) releaseCamera();
  };
  window.addEventListener("pagehide", onPageHide);
  document.addEventListener("visibilitychange", onVisibilitySuspend);
  void startCamera(run, deps, onTrackEnded);
  return () => {
    window.removeEventListener("pagehide", onPageHide);
    document.removeEventListener("visibilitychange", onVisibilitySuspend);
    releaseCamera();
    setEngine(null);
  };
}

/** Runs the camera while scanning is running for an assignment. */
export function usePressingCameraSession(
  camera: CameraState,
  assignmentId: PressingScannerAssignment["assignmentId"] | undefined
) {
  const {
    running,
    retryAttempt,
    handleRead,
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
  } = camera;

  useEffect(() => {
    // The assignment is read through a ref: the effect re-runs only when the
    // assignment ID changes (dependency below), not on every object identity.
    const currentAssignment = assignmentRef.current;
    if (!running || !currentAssignment) {
      trackRef.current = null;
      return;
    }
    return startPressingCameraSession({
      assignment: currentAssignment,
      videoRef,
      trackRef,
      gateRef,
      lastCapturedMsRef,
      handleRead,
      setStatus,
      setError,
      setTorchAvailable,
      setTorchOn,
      setEngine,
    });
    // Restart only on assignment, explicit start/stop, tab or browser visibility.
    // Callback is read through a ref so status updates never restart the stream.
  }, [
    running,
    assignmentId,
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
}
