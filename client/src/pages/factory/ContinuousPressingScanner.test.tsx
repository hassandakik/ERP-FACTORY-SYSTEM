import { defined } from "@shared/defined";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CameraBarcodeDecoder } from "./pressing-scanner/cameraDecoder";

const camera = vi.hoisted(() => ({
  frames: [] as string[],
  dispose: vi.fn(),
  decoder: null as CameraBarcodeDecoder | null,
}));
vi.mock("./pressing-scanner/cameraDecoder", () => ({
  hasCameraAccess: () => true,
  createCameraDecoder: async () => camera.decoder,
}));

import {
  ContinuousPressingScanner,
  type PressingScanCapture,
  type PressingScanOutcome,
} from "./bale-stock-entry/ContinuousPressingScanner";

const assignment = {
  assignmentId: 4,
  machineId: 2,
  machineCode: "PRESS-02",
  machineName: "Press 02",
  machineActive: true,
};
let stopTrack: ReturnType<typeof vi.fn>;
let getUserMedia: ReturnType<typeof vi.fn>;

beforeEach(() => {
  camera.frames = [];
  camera.dispose.mockReset();
  camera.decoder = {
    engine: "zxing",
    detect: async () => {
      const value = camera.frames.shift();
      return value ? [{ rawValue: value }] : [];
    },
    dispose: camera.dispose,
  };
  stopTrack = vi.fn();
  const track = {
    stop: stopTrack,
    getCapabilities: () => ({ torch: true }),
    applyConstraints: vi.fn(async () => undefined),
  };
  getUserMedia = vi.fn(async () => ({ getTracks: () => [track], getVideoTracks: () => [track] }));
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
  Object.defineProperty(HTMLMediaElement.prototype, "play", {
    configurable: true,
    value: vi.fn(async () => undefined),
  });
  Object.defineProperty(HTMLMediaElement.prototype, "readyState", { configurable: true, get: () => 2 });
  Object.defineProperty(document, "hidden", { configurable: true, value: false });
});
afterEach(() => vi.restoreAllMocks());

async function startScanner(
  onBarcode = vi.fn(async (_capture: PressingScanCapture): Promise<PressingScanOutcome> => ({
    kind: "confirmed",
    message: "Pressing completed and saved",
    confirmedAt: "2026-10-27T09:26:15.000Z",
    timezoneName: "UTC",
  }))
) {
  const view = render(<ContinuousPressingScanner assignment={assignment} active onBarcode={onBarcode} />);
  fireEvent.click(screen.getByRole("button", { name: /start scanner/i }));
  await waitFor(() => expect(screen.getByText("Camera live")).toBeInTheDocument());
  return { ...view, onBarcode };
}

describe("ContinuousPressingScanner camera lifecycle", () => {
  it("keeps the camera open across reads, submits each different barcode once and shows the engine", async () => {
    const { onBarcode } = await startScanner();
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("pressing-decoder-engine")).toHaveTextContent("bundled ZXing");
    camera.frames.push("REF300208", "REF300208", "REF300208", "REF300209");
    await waitFor(() => expect(onBarcode).toHaveBeenCalledTimes(2), { timeout: 3000 });
    expect(onBarcode.mock.calls.map(([c]) => c.barcode)).toEqual(["REF300208", "REF300209"]);
    const [firstRead] = defined(onBarcode.mock.calls[0], "first barcode call");
    expect(firstRead).toMatchObject({ assignmentId: 4, machineId: 2 });
    expect(Date.parse(firstRead.deviceCapturedAt)).not.toBeNaN();
    // The stream was never torn down between the two reads.
    expect(stopTrack).not.toHaveBeenCalled();
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByText("Pressing completed and saved")).toBeInTheDocument());
    expect(screen.getByText(/Server confirmed:/)).toBeInTheDocument();
    expect(screen.getByText(/Time since previous read: \d+ seconds/)).toBeInTheDocument();
  });

  it("releases the camera and decoder when the page goes to the background and on unmount", async () => {
    const { unmount } = await startScanner();
    await act(async () => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => expect(stopTrack).toHaveBeenCalledTimes(1));
    expect(camera.dispose).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Paused in background")).toBeInTheDocument();
    await act(async () => {
      Object.defineProperty(document, "hidden", { configurable: true, value: false });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
    unmount();
    expect(stopTrack).toHaveBeenCalledTimes(2);
    expect(camera.dispose).toHaveBeenCalledTimes(2);
  });

  it("stops the camera when the tab is no longer active and when the scanner is stopped", async () => {
    const onBarcode = vi.fn(async (_capture: PressingScanCapture): Promise<PressingScanOutcome> => ({
      kind: "queued",
      message: "Saved on this device",
    }));
    const { rerender } = render(<ContinuousPressingScanner assignment={assignment} active onBarcode={onBarcode} />);
    fireEvent.click(screen.getByRole("button", { name: /start scanner/i }));
    await waitFor(() => expect(screen.getByText("Camera live")).toBeInTheDocument());
    rerender(<ContinuousPressingScanner assignment={assignment} active={false} onBarcode={onBarcode} />);
    await waitFor(() => expect(stopTrack).toHaveBeenCalledTimes(1));
    rerender(<ContinuousPressingScanner assignment={assignment} active onBarcode={onBarcode} />);
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: /stop scanner/i }));
    await waitFor(() => expect(stopTrack).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Camera stopped")).toBeInTheDocument();
  });

  it("falls back to manual entry when no decoder can start, and manual reads still submit", async () => {
    camera.decoder = null;
    const onBarcode = vi.fn(async (_capture: PressingScanCapture): Promise<PressingScanOutcome> => ({
      kind: "rejected",
      message: "This reference is not an active factory bale",
    }));
    render(<ContinuousPressingScanner assignment={assignment} active onBarcode={onBarcode} />);
    fireEvent.click(screen.getByRole("button", { name: /start scanner/i }));
    await waitFor(() => expect(screen.getByText("Manual mode")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent("Use manual entry below");
    fireEvent.change(screen.getByLabelText("Manual item barcode"), { target: { value: "  ref300210 " } });
    fireEvent.click(screen.getByRole("button", { name: /read barcode/i }));
    await waitFor(() => expect(onBarcode).toHaveBeenCalledTimes(1));
    expect(onBarcode.mock.calls[0]?.[0].barcode).toBe("ref300210");
    await waitFor(() => expect(screen.getByText("This reference is not an active factory bale")).toBeInTheDocument());
  });

  it("does not show a confirmation for a queued or rejected outcome", async () => {
    const onBarcode = vi.fn(async (_capture: PressingScanCapture): Promise<PressingScanOutcome> => ({
      kind: "queued",
      message: "Saved on this device. Waiting for server confirmation — NOT yet counted.",
    }));
    await startScanner(onBarcode);
    camera.frames.push("REF300300");
    await waitFor(() => expect(screen.getByText(/NOT yet counted/)).toBeInTheDocument(), { timeout: 3000 });
    expect(screen.queryByText(/Server confirmed:/)).not.toBeInTheDocument();
  });
  it("releases the pressing camera on Safari pagehide and restarts on pageshow", async () => {
    await startScanner();
    await act(async () => window.dispatchEvent(new Event("pagehide")));
    expect(stopTrack).toHaveBeenCalledTimes(1);
    await act(async () => window.dispatchEvent(new Event("pageshow")));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
  });

  it("shows Retry camera when a folded screen ends the pressing stream", async () => {
    let ended: (() => void) | undefined;
    const track = {
      stop: stopTrack,
      getCapabilities: () => ({ torch: true }),
      applyConstraints: vi.fn(async () => undefined),
      addEventListener: vi.fn((name: string, handler: () => void) => {
        if (name === "ended") ended = handler;
      }),
      removeEventListener: vi.fn(),
    };
    getUserMedia.mockImplementation(async () => ({
      getTracks: () => [track],
      getVideoTracks: () => [track],
    }));
    await startScanner();
    await waitFor(() => expect(ended).toBeTypeOf("function"));
    await act(async () => ended?.());
    expect(screen.getByRole("alert")).toHaveTextContent(/Camera interrupted/);
    fireEvent.click(screen.getByRole("button", { name: /Retry camera/i }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
  });

  it("opens straight into the camera for workers, without scanner settings or manual entry", async () => {
    const onBarcode = vi.fn(async (_capture: PressingScanCapture): Promise<PressingScanOutcome> => ({
      kind: "confirmed",
      message: "ok",
    }));
    render(<ContinuousPressingScanner assignment={assignment} active simpleControls onBarcode={onBarcode} />);
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1));
    for (const name of [/start scanner/i, /stop scanner/i, /light on/i, /scanner sound/i, /scanner vibration/i]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByLabelText("Manual item barcode")).not.toBeInTheDocument();
    expect(screen.queryByTestId("pressing-decoder-engine")).not.toBeInTheDocument();
  });

  it("shows who already scanned a duplicate and vibrates the warning pattern", async () => {
    const vibrate = vi.fn();
    Object.defineProperty(navigator, "vibrate", { configurable: true, value: vibrate });
    await startScanner(
      vi.fn(async (_capture: PressingScanCapture): Promise<PressingScanOutcome> => ({
        kind: "duplicate",
        message: "Already confirmed",
        scannedBy: "Ali",
      }))
    );
    camera.frames.push("DUP-1");
    expect(await screen.findByTestId("pressing-camera-scan-status")).toHaveTextContent("ALREADY SCANNED");
    expect(screen.getByTestId("pressing-duplicate-user")).toHaveTextContent("Scanned by: Ali");
    expect(screen.queryByText(/Server confirmed:/)).not.toBeInTheDocument();
    expect(vibrate).toHaveBeenCalledWith([90, 70, 100]);
  });

  it("turns the camera light on through the video track", async () => {
    const applyConstraints = vi.fn(async () => undefined);
    const track = { stop: stopTrack, getCapabilities: () => ({ torch: true }), applyConstraints };
    getUserMedia.mockImplementation(async () => ({ getTracks: () => [track], getVideoTracks: () => [track] }));
    await startScanner();
    fireEvent.click(await screen.findByRole("button", { name: /light on/i }));
    await waitFor(() => expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: true }] }));
    expect(await screen.findByRole("button", { name: /light off/i })).toBeInTheDocument();
  });

  it("keeps focus, screen and sound going during a run and releases them afterwards", async () => {
    const applyConstraints = vi.fn(async () => {
      throw new Error("unsupported");
    });
    const track = { stop: stopTrack, getCapabilities: () => ({ focusMode: ["continuous"] }), applyConstraints };
    getUserMedia.mockImplementation(async () => ({ getTracks: () => [track], getVideoTracks: () => [track] }));
    const release = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: async () => ({ release }) } });
    const tones: number[] = [];
    const closed = vi.fn(async () => undefined);
    class FakeAudio {
      state = "running";
      currentTime = 0;
      destination = {};
      resume = async () => undefined;
      close = closed;
      createGain = () => ({
        gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect: vi.fn(),
      });
      createOscillator = () => {
        const frequency = { value: 0 };
        return { type: "", frequency, connect: vi.fn(), start: () => tones.push(frequency.value), stop: vi.fn() };
      };
    }
    vi.stubGlobal("AudioContext", FakeAudio);
    const { onBarcode, unmount } = await startScanner();
    expect(applyConstraints).toHaveBeenCalledWith({ advanced: [{ focusMode: "continuous" }] });
    camera.frames.push("REF-A");
    await waitFor(() => expect(tones).toEqual([880]), { timeout: 3000 });
    onBarcode.mockRejectedValueOnce(new Error("lost"));
    camera.frames.push("REF-B");
    expect(await screen.findByText(/has NOT been confirmed/, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(tones).toEqual([880, 240]);
    unmount();
    await waitFor(() => expect(release).toHaveBeenCalledTimes(1));
    expect(closed).toHaveBeenCalledTimes(1);
    Reflect.deleteProperty(navigator, "wakeLock");
    vi.unstubAllGlobals();
  });

  it("explains a refused camera and offers another try", async () => {
    getUserMedia.mockRejectedValueOnce(new DOMException("denied", "NotAllowedError"));
    render(<ContinuousPressingScanner assignment={assignment} active onBarcode={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /start scanner/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/permission|blocked|allow/i);
    fireEvent.click(screen.getByRole("button", { name: /Retry camera/i }));
    await waitFor(() => expect(screen.getByText("Camera live")).toBeInTheDocument());
  });
});
