// Extracted from ./useContinuousPressingScannerState.ts
import { useCallback, useEffect, useRef, useState } from "react";
import { type CameraDecoderEngine } from "../pressing-scanner/cameraDecoder";
import { ContinuousScanGate } from "../pressing-scanner/continuousScanGate";
import {
  type AudioContextLike,
  type PressingScanCapture,
  type PressingScanOutcome,
  type PressingScannerAssignment,
  type ScanFeedback,
  type ScannerStatus,
  type WebkitAudio,
} from "./ContinuousPressingScannerTypes";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

type UseContinuousPressingScannerCameraStateSimpleControls = Exclude<
  {
    assignment: PressingScannerAssignment | null;
    active: boolean;
    onBarcode: (capture: PressingScanCapture) => Promise<PressingScanOutcome>;
    simpleControls?: boolean;
  }["simpleControls"],
  undefined
>;

type UseContinuousPressingScannerCameraStateAssignment = {
  assignment: PressingScannerAssignment | null;
  active: boolean;
  onBarcode: (capture: PressingScanCapture) => Promise<PressingScanOutcome>;
  simpleControls?: boolean;
}["assignment"];

type UseContinuousPressingScannerCameraStateOnBarcode = {
  assignment: PressingScannerAssignment | null;
  active: boolean;
  onBarcode: (capture: PressingScanCapture) => Promise<PressingScanOutcome>;
  simpleControls?: boolean;
}["onBarcode"];

type UseContinuousPressingScannerCameraStateActive = {
  assignment: PressingScannerAssignment | null;
  active: boolean;
  onBarcode: (capture: PressingScanCapture) => Promise<PressingScanOutcome>;
  simpleControls?: boolean;
}["active"];

export function useContinuousPressingScannerCameraState(
  simpleControls: UseContinuousPressingScannerCameraStateSimpleControls,
  assignment: UseContinuousPressingScannerCameraStateAssignment,
  onBarcode: UseContinuousPressingScannerCameraStateOnBarcode,
  active: UseContinuousPressingScannerCameraStateActive
) {
  // The worker's "Open Camera" action mounts this scanner and begins capture.
  // The parent "Close Camera" unmounts it, releasing the camera stream.
  const [requested, setRequested] = useState(simpleControls);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [visible, setVisible] = useState(() => typeof document === "undefined" || !document.hidden);
  const [status, setStatus] = useState<ScannerStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<{
    barcode: string;
    at: string;
    outcome: ScanFeedback;
    message: string;
    intervalSeconds: number | null;
    confirmedAt?: string;
    timezoneName?: string;
    weightKg?: string;
    machineName?: string;
    confirmationId?: number;
    productionDate?: string;
    scannedBy?: string;
  } | null>(null);
  const [manualCode, setManualCode] = useState("");
  const [sound, setSound] = useState(true);
  const [vibration, setVibration] = useState(true);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [engine, setEngine] = useState<CameraDecoderEngine | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const audioRef = useRef<AudioContextLike | null>(null);
  const gateRef = useRef(new ContinuousScanGate(1500, 3));
  const lastGateAssignmentId = useRef(assignment?.assignmentId);
  useEffect(() => {
    if (lastGateAssignmentId.current !== assignment?.assignmentId) {
      // Switching stations is a new scanning context, unlike a screen-size
      // interruption that should retain the brief duplicate cooldown.
      lastGateAssignmentId.current = assignment?.assignmentId;
      gateRef.current.reset();
    }
  }, [assignment?.assignmentId]);
  // The camera must keep decoding DIFFERENT barcodes during slow HTTP.
  // All captures are persisted individually in IndexedDB before submission.
  const inFlightRef = useRef(0);
  const latestCaptureRef = useRef(0);
  const lastCapturedMsRef = useRef<number | null>(null);
  const onBarcodeRef = useRef(onBarcode);
  const assignmentRef = useRef(assignment);
  const soundRef = useRef(sound);
  const vibrationRef = useRef(vibration);
  onBarcodeRef.current = onBarcode;
  assignmentRef.current = assignment;
  soundRef.current = sound;
  vibrationRef.current = vibration;

  useEffect(() => {
    const changed = () => setVisible(!document.hidden);
    const pageHidden = () => setVisible(false);
    document.addEventListener("visibilitychange", changed);
    window.addEventListener("pagehide", pageHidden);
    window.addEventListener("pageshow", changed);
    return () => {
      document.removeEventListener("visibilitychange", changed);
      window.removeEventListener("pagehide", pageHidden);
      window.removeEventListener("pageshow", changed);
    };
  }, []);

  const usable = !!assignment?.machineActive && active;
  const running = usable && requested && visible;
  // Audio is initialized as part of an explicit user gesture; browsers that
  // prohibit audio, especially iOS, degrade to the visible feedback.
  const unlockAudio = buildUnlockAudio(audioRef);
  const feedback = useCallback((kind: PressingScanOutcome["kind"]) => {
    const failed = kind === "duplicate" || kind === "rejected";
    const frequency = kind === "confirmed" ? 880 : failed ? 240 : 530;
    const context = audioRef.current;
    if (soundRef.current && context && context.state === "running") {
      try {
        const tone = context.createOscillator();
        const gain = context.createGain();
        tone.type = "sine";
        tone.frequency.value = frequency;
        gain.gain.setValueAtTime(0.001, context.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.135);
        tone.connect(gain);
        gain.connect(context.destination);
        tone.start();
        tone.stop(context.currentTime + 0.14);
      } catch {
        /* Audio feedback is optional. */
      }
    }
    if (vibrationRef.current && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(failed ? [90, 70, 100] : [45]);
      } catch {
        /* Vibration is not available on all mobile browsers. */
      }
    }
  }, []);
  useEffect(
    () => () => {
      // Closing the tab or unmounting must not leave an AudioContext running.
      void audioRef.current?.close().catch(() => {
        // The context may already be closed; nothing else holds it after unmount.
      });
      audioRef.current = null;
    },
    []
  );

  const handleRead = useCallback(
    async (barcode: string, machine: PressingScannerAssignment) => {
      // Cap work in progress to avoid unlimited promise growth on a damaged network.
      // A rejected capacity warning is never presented as a saved or queued scan.
      if (inFlightRef.current >= 32) {
        setLast({
          barcode,
          at: new Date().toISOString(),
          outcome: "rejected",
          message: factoryProductionText("factory-production.tooManyReadsIn"),
          intervalSeconds: null,
        });
        feedback("rejected");
        return;
      }
      inFlightRef.current += 1;
      const sequence = ++latestCaptureRef.current;
      const deviceCapturedAt = new Date().toISOString();
      const now = Date.parse(deviceCapturedAt);
      const intervalSeconds =
        lastCapturedMsRef.current === null ? null : Math.max(0, Math.round((now - lastCapturedMsRef.current) / 1000));
      lastCapturedMsRef.current = now;
      setLast({
        barcode,
        at: deviceCapturedAt,
        outcome: "processing",
        message: factoryProductionText("factory-production.checkingBarcode"),
        intervalSeconds,
      });
      try {
        const result = await onBarcodeRef.current({
          barcode,
          deviceCapturedAt,
          assignmentId: machine.assignmentId,
          machineId: machine.machineId,
        });
        if (sequence === latestCaptureRef.current)
          setLast({
            barcode,
            at: deviceCapturedAt,
            outcome: result.kind,
            message: result.message,
            intervalSeconds,
            confirmedAt: result.confirmedAt,
            timezoneName: result.timezoneName,
            weightKg: result.weightKg,
            machineName: result.machineName,
            confirmationId: result.confirmationId,
            productionDate: result.productionDate,
            scannedBy: result.scannedBy,
          });
        feedback(result.kind);
      } catch {
        if (sequence === latestCaptureRef.current)
          setLast({
            barcode,
            at: deviceCapturedAt,
            outcome: "rejected",
            message: factoryProductionText("factory-production.unableToValidateBarcode"),
            intervalSeconds,
          });
        feedback("rejected");
      } finally {
        inFlightRef.current -= 1;
      }
    },
    [feedback]
  );
  return {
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
  };
}

function buildUnlockAudio(audioRef: React.RefObject<AudioContextLike | null>) {
  return () => {
    if (audioRef.current) {
      void audioRef.current.resume().catch(() => {
        // Audio refused: scanning falls back to visible feedback.
      });
      return;
    }
    try {
      const Ctor = window.AudioContext ?? (window as WebkitAudio).webkitAudioContext;
      if (!Ctor) return;
      const context = new Ctor();
      audioRef.current = context;
      void context.resume().catch(() => {
        // Audio refused: scanning falls back to visible feedback.
      });
    } catch {
      /* Visual feedback remains available. */
    }
  };
}
