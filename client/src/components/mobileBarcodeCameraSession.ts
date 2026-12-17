// Extracted from ./useMobileBarcodeScannerState.ts
import type { RefObject } from "react";
import {
  createCameraDecoder,
  hasCameraAccess,
  type CameraBarcodeDecoder,
} from "@/pages/factory/pressing-scanner/cameraDecoder";
import { ContinuousScanGate } from "@/pages/factory/pressing-scanner/continuousScanGate";
import { pauseSeasonalEffectsForCamera } from "@/lib/seasonalCameraActivity";

/** The scanner state a camera session reads and reports into. */
export interface MobileBarcodeCameraBindings {
  videoRef: RefObject<HTMLVideoElement | null>;
  trackRef: RefObject<MediaStreamTrack | null>;
  disabledRef: RefObject<boolean>;
  scanHandler: RefObject<(barcode: string) => void>;
  requireStableRescan?: boolean;
  setError: (message: string) => void;
  setLastDetected: (code: string) => void;
  setTorchAvailable: (available: boolean) => void;
  setTorchOn: (on: boolean) => void;
  setOpen: (open: boolean) => void;
}

interface CameraSession {
  bindings: MobileBarcodeCameraBindings;
  canceled: boolean;
  timeout: ReturnType<typeof setTimeout> | undefined;
  stream: MediaStream | undefined;
  decoder: CameraBarcodeDecoder | null;
  cameraTrack: MediaStreamTrack | null;
  resumeSeasonalEffects: (() => void) | null;
  videoElement: HTMLVideoElement | null;
  gate: ContinuousScanGate;
  onTrackEnded: () => void;
}

function resumeSeasonalEffects(session: CameraSession) {
  session.resumeSeasonalEffects?.();
  session.resumeSeasonalEffects = null;
}

function handleTrackEnded(session: CameraSession) {
  if (session.canceled) return;
  const { bindings } = session;
  // iOS may end the camera track after a fold/orientation change while
  // the page stays visible. Pause reads until an explicit retry.
  session.canceled = true;
  if (session.timeout) clearTimeout(session.timeout);
  session.decoder?.dispose();
  session.decoder = null;
  session.stream?.getTracks().forEach((track) => track.stop());
  session.stream = undefined;
  bindings.trackRef.current = null;
  resumeSeasonalEffects(session);
  if (session.videoElement) session.videoElement.srcObject = null;
  bindings.setTorchAvailable(false);
  bindings.setTorchOn(false);
  bindings.setError("Camera interrupted by the browser or screen change. Tap Retry camera to reopen it.");
}

/** Decode one frame; a recognised, non-duplicate code is reported to the page. */
async function decodeFrame(session: CameraSession, video: HTMLVideoElement, decoder: CameraBarcodeDecoder) {
  try {
    const matches = await decoder.detect(video);
    if (session.canceled || session.bindings.disabledRef.current) return;
    const code = session.gate.frame(matches.find((match) => match.rawValue?.trim())?.rawValue, Date.now());
    if (code) {
      session.bindings.setLastDetected(code);
      session.bindings.scanHandler.current(code);
    }
  } catch {
    // A blurry or incomplete frame is normal; try the next frame.
  }
}

async function tick(session: CameraSession): Promise<void> {
  if (session.canceled) return;
  // Pause reads during existing page mutations without stopping the stream
  // or consuming a barcode that has not yet been submitted.
  if (session.bindings.disabledRef.current) {
    session.timeout = setTimeout(() => void tick(session), 90);
    return;
  }
  const video = session.bindings.videoRef.current;
  if (video?.readyState && video.readyState >= 2 && session.decoder) {
    await decodeFrame(session, video, session.decoder);
  } else {
    session.gate.frame(null, Date.now());
  }
  // Schedule only AFTER this decode completes: never overlap expensive
  // ZXing calls, but avoid adding a quarter-second delay to every frame.
  if (!session.canceled)
    session.timeout = setTimeout(() => void tick(session), session.decoder?.engine === "native" ? 70 : 90);
}

function attachCameraTrack(session: CameraSession, track: MediaStreamTrack) {
  session.bindings.trackRef.current = track;
  session.cameraTrack = track;
  session.cameraTrack.addEventListener?.("ended", session.onTrackEnded);
  try {
    const capabilities = track.getCapabilities?.() as MediaTrackCapabilities & { torch?: boolean };
    session.bindings.setTorchAvailable(capabilities?.torch === true);
  } catch {
    /* Flashlight capability is not available on all mobile browsers. */
  }
  if (typeof track.applyConstraints === "function") {
    // Unsupported advanced focus hints are harmless; let the browser
    // retain its current camera settings instead of delaying reads.
    void track
      .applyConstraints({
        advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet],
      })
      .catch(() => {
        // Unsupported focus hint: the browser keeps its current camera settings.
      });
  }
}

function cameraOpenErrorMessage(cause: unknown): string {
  const name = cause instanceof DOMException ? cause.name : "";
  return name === "NotAllowedError" || name === "PermissionDeniedError"
    ? "Camera permission denied. Allow access in your browser settings or enter the code manually."
    : name === "NotFoundError"
      ? "No camera was found on this device. Use manual entry."
      : cause instanceof Error
        ? cause.message
        : "Unable to open camera. Use manual entry.";
}

/** Load the decoder after the preview is running, then start reading frames. */
async function startDecoding(session: CameraSession, acquired: MediaStream) {
  session.decoder = await createCameraDecoder();
  if (session.canceled) {
    session.decoder?.dispose();
    return;
  }
  if (!session.decoder) {
    acquired.getTracks().forEach((cameraTrack) => cameraTrack.stop());
    resumeSeasonalEffects(session);
    session.bindings.setError("Barcode decoding is unavailable on this device. Enter the barcode manually.");
    return;
  }
  void tick(session);
}

async function start(session: CameraSession) {
  if (!hasCameraAccess()) {
    session.bindings.setError("Camera access requires HTTPS and a supported browser. Use the existing manual scanner.");
    return;
  }
  try {
    // Start the video BEFORE importing the ZXing fallback. On iPhones the
    // lazy-loaded decoder can take time to download, but camera preview
    // and automatic focusing can already begin in the meantime.
    const acquired = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    if (session.canceled) {
      acquired.getTracks().forEach((track) => track.stop());
      return;
    }
    session.stream = acquired;
    session.resumeSeasonalEffects = pauseSeasonalEffectsForCamera();
    const video = session.bindings.videoRef.current;
    if (!video) throw new Error("Camera preview could not open.");
    video.srcObject = acquired;
    await video.play();
    if (session.canceled) return;
    const track = acquired.getVideoTracks?.()[0];
    if (track) attachCameraTrack(session, track);
    await startDecoding(session, acquired);
  } catch (cause) {
    resumeSeasonalEffects(session);
    if (session.canceled) return;
    session.bindings.setError(cameraOpenErrorMessage(cause));
  }
}

function release(session: CameraSession) {
  session.canceled = true;
  if (session.timeout) clearTimeout(session.timeout);
  session.cameraTrack?.removeEventListener?.("ended", session.onTrackEnded);
  session.stream?.getTracks().forEach((track) => track.stop());
  session.stream = undefined;
  session.bindings.trackRef.current = null;
  resumeSeasonalEffects(session);
  if (session.videoElement) session.videoElement.srcObject = null;
  session.decoder?.dispose();
  session.decoder = null;
  session.gate.reset();
}

/** Open the camera and read barcodes until the returned teardown runs. */
export function runMobileBarcodeCameraSession(bindings: MobileBarcodeCameraBindings): () => void {
  const session: CameraSession = {
    bindings,
    canceled: false,
    timeout: undefined,
    stream: undefined,
    decoder: null,
    cameraTrack: null,
    resumeSeasonalEffects: null,
    videoElement: bindings.videoRef.current,
    // Re-presenting the same retail item should count again after a brief removal;
    // suppress duplicate frames while leaving different barcodes immediately scannable.
    // A loading rejection arms a second-scan override. Do not treat a short
    // decoding dropout on the same stationary barcode as a second scan.
    gate: new ContinuousScanGate(1200, 2, bindings.requireStableRescan ? 600 : 0),
    onTrackEnded: () => handleTrackEnded(session),
  };
  const onSuspend = () => {
    // pagehide can freeze Safari before React effects run. Release the track
    // synchronously, including on back-forward cache transitions.
    release(session);
    bindings.setOpen(false);
  };
  const onVisibilityChange = () => {
    if (document.hidden) onSuspend();
  };
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("pagehide", onSuspend);
  void start(session);
  return () => {
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("pagehide", onSuspend);
    release(session);
  };
}

/** Flip the flashlight; a browser that rejects the constraint loses the torch control. */
export async function toggleCameraTorch(
  track: MediaStreamTrack | null,
  torchOn: boolean,
  setTorchOn: (on: boolean) => void,
  setTorchAvailable: (available: boolean) => void
): Promise<void> {
  if (!track || typeof track.applyConstraints !== "function") return;
  try {
    const next = !torchOn;
    await track.applyConstraints({
      advanced: [{ torch: next } as MediaTrackConstraintSet],
    });
    setTorchOn(next);
  } catch {
    setTorchAvailable(false);
  }
}
