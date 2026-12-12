// Extracted from ./ContinuousPressingScanner.tsx to keep that module under the source-size cap.
import type {
  PressingScanCapture,
  PressingScanOutcome,
  PressingScannerAssignment,
} from "./ContinuousPressingScannerTypes";
import { usePressingCameraSession } from "./pressingCameraSession";
import { useContinuousPressingScannerCameraState } from "./useContinuousPressingScannerCameraState";

type CameraState = ReturnType<typeof useContinuousPressingScannerCameraState>;

function scanOutcomeBadgeColor(last: CameraState["last"]): string {
  return last?.outcome === "confirmed"
    ? "bg-success-soft text-success-soft-foreground border-success"
    : last?.outcome === "rejected" || last?.outcome === "duplicate"
      ? "bg-destructive-soft text-destructive-soft-foreground border-destructive"
      : "bg-muted text-foreground border-slate-400";
}

/** Torch toggle and manual-entry submit for the current render's camera state. */
function scannerControls(camera: CameraState, assignment: PressingScannerAssignment | null) {
  const { trackRef, torchAvailable, torchOn, setTorchOn, setTorchAvailable, running, gateRef, manualCode } = camera;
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
    camera.setManualCode("");
    void camera.handleRead(barcode, assignment);
  };
  return { toggleTorch, submitManual };
}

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
  const camera = useContinuousPressingScannerCameraState(simpleControls, assignment, onBarcode, active);
  usePressingCameraSession(camera, assignment?.assignmentId);
  const { toggleTorch, submitManual } = scannerControls(camera, assignment);

  const activeStatus = camera.running ? camera.status : "idle";
  const badgeColor = scanOutcomeBadgeColor(camera.last);
  return {
    activeStatus,
    assignment,
    badgeColor,
    engine: camera.engine,
    error: camera.error,
    last: camera.last,
    manualCode: camera.manualCode,
    requested: camera.requested,
    running: camera.running,
    setLast: camera.setLast,
    setManualCode: camera.setManualCode,
    setRequested: camera.setRequested,
    setRetryAttempt: camera.setRetryAttempt,
    setSound: camera.setSound,
    setVibration: camera.setVibration,
    simpleControls,
    sound: camera.sound,
    submitManual,
    toggleTorch,
    torchAvailable: camera.torchAvailable,
    torchOn: camera.torchOn,
    unlockAudio: camera.unlockAudio,
    usable: camera.usable,
    vibration: camera.vibration,
    videoRef: camera.videoRef,
    visible: camera.visible,
  };
}
