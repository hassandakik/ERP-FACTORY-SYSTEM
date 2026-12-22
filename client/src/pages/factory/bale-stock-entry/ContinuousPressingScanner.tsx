import {
  Camera,
  CameraOff,
  Flashlight,
  FlashlightOff,
  Keyboard,
  RotateCcw,
  Volume2,
  VolumeX,
  Vibrate,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { renderLastScan } from "./pressingScanResult";
import type {
  PressingScanCapture,
  PressingScanOutcome,
  PressingScannerAssignment,
} from "./ContinuousPressingScannerTypes";
import { useContinuousPressingScannerState } from "./useContinuousPressingScannerState";
export type {
  PressingScanCapture,
  PressingScanOutcome,
  PressingScannerAssignment,
} from "./ContinuousPressingScannerTypes";
export function ContinuousPressingScanner(props: {
  assignment: PressingScannerAssignment | null;
  active: boolean;
  onBarcode: (capture: PressingScanCapture) => Promise<PressingScanOutcome>;
  simpleControls?: boolean;
}) {
  const state = useContinuousPressingScannerState(props);
  const {
    activeStatus,
    assignment,
    engine,
    error,
    manualCode,
    running,
    setManualCode,
    simpleControls,
    submitManual,
    usable,
  } = state;
  return (
    <Card className="overflow-hidden" data-testid="continuous-pressing-scanner" data-date-navigation-ignore="">
      {renderScannerHeader(state)}
      <CardContent className="space-y-3">
        {!usable && (
          <p className="rounded-md border border-warning-soft-border bg-warning-soft p-3 text-sm" role="status">
            {assignment?.machineActive === false
              ? "Pressing access is inactive."
              : "Open Pressing Scan with an authorized Factory account."}
          </p>
        )}
        {renderCameraFeed(state)}
        {error && running && (
          <p role="alert" className="rounded-md bg-warning-soft p-3 text-sm text-warning-soft-foreground">
            {simpleControls && activeStatus === "manual"
              ? "Camera scanning is unavailable on this device. Close and reopen the camera, or allow camera access in your browser."
              : error}
          </p>
        )}
        {renderCameraRetry(state)}
        {!simpleControls && running && (
          <form onSubmit={submitManual} className="flex flex-wrap items-center gap-2">
            <Keyboard className="h-4 w-4 shrink-0 text-muted-foreground" />
            <Input
              aria-label="Manual item barcode"
              placeholder="Manual barcode entry"
              autoComplete="off"
              className="min-w-[150px] flex-1"
              maxLength={120}
              value={manualCode}
              onChange={(event) => setManualCode(event.target.value)}
            />
            <Button type="submit" variant="secondary" disabled={!manualCode.trim()}>
              Read barcode
            </Button>
          </form>
        )}
        {renderScannerControls(state)}
        {renderLastScan(state)}
        {!simpleControls && running && engine && (
          <p className="text-xs text-muted-foreground" data-testid="pressing-decoder-engine">
            Decoder: {engine === "native" ? "browser native BarcodeDetector" : "bundled ZXing (cross-platform)"}.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

type ScannerState = ReturnType<typeof useContinuousPressingScannerState>;
function renderScannerHeader(state: ScannerState) {
  const { activeStatus, requested, visible } = state;
  return (
    <CardHeader className="pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Camera className="h-5 w-5" /> Continuous Camera Scanner
        </CardTitle>
        <Badge variant={activeStatus === "scanning" ? "default" : "secondary"}>
          {activeStatus === "scanning"
            ? "Camera live"
            : activeStatus === "starting"
              ? "Starting"
              : activeStatus === "manual"
                ? "Manual mode"
                : requested && !visible
                  ? "Paused in background"
                  : "Camera stopped"}
        </Badge>
      </div>
    </CardHeader>
  );
}
function renderCameraFeed(state: ScannerState) {
  const { activeStatus, last, running, videoRef } = state;
  return (
    running &&
    activeStatus !== "manual" &&
    activeStatus !== "error" && (
      <div className="relative overflow-hidden rounded-xl bg-black">
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          aria-label="Rear camera barcode preview"
          className="aspect-[4/3] max-h-[440px] w-full object-cover"
        />
        <div
          className={
            "pointer-events-none absolute inset-[16%] rounded-md border-2 " +
            (last?.outcome === "confirmed"
              ? "border-success"
              : last?.outcome === "duplicate" || last?.outcome === "rejected"
                ? "border-destructive"
                : "border-white/70")
          }
          aria-hidden="true"
        >
          <div className="absolute start-0 end-0 top-1/2 border-t border-white/50" />
        </div>
        {activeStatus === "starting" && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-sm text-white">
            Connecting to phone camera…
          </div>
        )}
      </div>
    )
  );
}
function renderCameraRetry(state: ScannerState) {
  const { activeStatus, requested, running, setRetryAttempt, simpleControls } = state;
  return (
    simpleControls &&
    requested &&
    running &&
    (activeStatus === "error" || activeStatus === "manual") && (
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        onClick={() => setRetryAttempt((attempt) => attempt + 1)}
        data-testid="button-pressing-simple-camera-retry"
      >
        <RotateCcw className="me-2 h-4 w-4" /> Retry camera
      </Button>
    )
  );
}
function renderScannerControls(state: ScannerState) {
  const { activeStatus, requested, setLast, setRequested, setRetryAttempt, simpleControls, unlockAudio, usable } =
    state;
  return (
    !simpleControls && (
      <div className="flex flex-wrap gap-2">
        {!requested ? (
          <Button
            type="button"
            disabled={!usable}
            onClick={() => {
              unlockAudio();
              setLast(null);
              setRequested(true);
            }}
          >
            <Camera className="me-2 h-4 w-4" />
            Start scanner
          </Button>
        ) : (
          <Button type="button" variant="destructive" onClick={() => setRequested(false)}>
            <CameraOff className="me-2 h-4 w-4" />
            Stop scanner
          </Button>
        )}
        {requested && (activeStatus === "error" || activeStatus === "manual") && (
          <Button type="button" variant="outline" onClick={() => setRetryAttempt((n) => n + 1)}>
            <RotateCcw className="me-2 h-4 w-4" />
            Retry camera
          </Button>
        )}
        {renderTorch(state)}
        {renderFeedback(state)}{" "}
      </div>
    )
  );
}
function renderTorch(state: ScannerState) {
  const { requested, toggleTorch, torchAvailable, torchOn } = state;
  return (
    requested &&
    torchAvailable && (
      <Button type="button" variant="outline" onClick={() => void toggleTorch()}>
        {torchOn ? <FlashlightOff className="me-2 h-4 w-4" /> : <Flashlight className="me-2 h-4 w-4" />}
        {torchOn ? "Light off" : "Light on"}
      </Button>
    )
  );
}
function renderFeedback(state: ScannerState) {
  const { setSound, setVibration, sound, unlockAudio, vibration } = state;
  return (
    <>
      {" "}
      <Button
        type="button"
        variant="outline"
        aria-label={sound ? "Disable scanner sound" : "Enable scanner sound"}
        onClick={() => {
          if (!sound) unlockAudio();
          setSound((v) => !v);
        }}
      >
        {sound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
      </Button>
      <Button
        type="button"
        variant="outline"
        aria-label={vibration ? "Disable scanner vibration" : "Enable scanner vibration"}
        onClick={() => setVibration((v) => !v)}
      >
        <Vibrate className={vibration ? "h-4 w-4" : "h-4 w-4 opacity-40"} />
      </Button>
    </>
  );
}
