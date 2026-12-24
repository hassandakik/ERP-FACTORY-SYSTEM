/**
 * The pressing camera when something gets in the way: no camera at all, a
 * worker who stops while it is still opening, a frame that cannot be read, and
 * a phone that will not keep its screen on. Uses the browser's own detector.
 */
import { act, screen, waitFor } from "@testing-library/react";
import { ContinuousPressingScanner } from "@/pages/factory/bale-stock-entry/ContinuousPressingScanner";
import type {
  PressingScanCapture,
  PressingScanOutcome,
} from "@/pages/factory/bale-stock-entry/ContinuousPressingScanner";
import { onTestFinished, vi } from "vitest";
import { renderPage } from "../../pageHarness";
import { fakeCamera } from "../camera";

const assignment = { assignmentId: 4, machineId: 2, machineCode: "P2", machineName: "Press 02", machineActive: true };

function open(simpleControls = false) {
  const read: string[] = [];
  const onBarcode = async (capture: PressingScanCapture): Promise<PressingScanOutcome> => {
    read.push(capture.barcode);
    return { kind: "confirmed", message: "Pressing completed and saved" };
  };
  const page = renderPage(
    <ContinuousPressingScanner assignment={assignment} active simpleControls={simpleControls} onBarcode={onBarcode} />,
    { appMode: "factory" }
  );
  return { page, read };
}
function define(name: "mediaDevices" | "wakeLock", value: unknown) {
  const before = Object.getOwnPropertyDescriptor(navigator, name);
  Object.defineProperty(navigator, name, { configurable: true, value });
  onTestFinished(() => {
    if (before) Object.defineProperty(navigator, name, before);
    else Reflect.deleteProperty(navigator, name);
  });
}
/** A camera that opens only when told to, counting how often it was released. */
function slowCamera() {
  const stop = vi.fn<() => void>();
  let release: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => (release = resolve));
  const getUserMedia = vi.fn(async () => {
    await opened;
    return { getTracks: () => [{ stop }], getVideoTracks: () => [] };
  });
  define("mediaDevices", { getUserMedia });
  return { stop, getUserMedia, ready: () => act(async () => release()) };
}
const start = (page: ReturnType<typeof open>["page"]) =>
  page.user.click(screen.getByRole("button", { name: /start scanner/i }));

describe("Pressing camera", () => {
  it("explains that a camera is needed and still takes a typed barcode", async () => {
    define("mediaDevices", undefined);
    const { page, read } = open();
    await start(page);
    expect(await screen.findByRole("alert")).toHaveTextContent("Camera access requires a supported browser");
    expect(screen.getByText("Manual mode")).toBeInTheDocument();
    await page.user.type(screen.getByLabelText("Manual item barcode"), "REF-1");
    await page.user.click(screen.getByRole("button", { name: "Read barcode" }));
    await waitFor(() => expect(read).toEqual(["REF-1"]));
  });

  it("tells a camera-only worker to reopen it instead of offering manual entry", async () => {
    define("mediaDevices", undefined);
    open(true);
    expect(await screen.findByRole("alert")).toHaveTextContent("Close and reopen the camera");
    expect(screen.queryByLabelText("Manual item barcode")).toBeNull();
  });

  it("releases a camera that opens after the worker already stopped", async () => {
    fakeCamera();
    const camera = slowCamera();
    const { page } = open();
    await start(page);
    expect(await screen.findByText("Starting")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /stop scanner/i }));
    expect(camera.stop).not.toHaveBeenCalled();
    await camera.ready();
    await waitFor(() => expect(camera.stop).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Camera stopped")).toBeInTheDocument();
  });

  it("stays stopped when the decoder is ready only after the worker stopped", async () => {
    fakeCamera();
    let supported: (formats: string[]) => void = () => undefined;
    const formats = new Promise<string[]>((resolve) => (supported = resolve));
    const getSupportedFormats = vi.fn(() => formats);
    vi.stubGlobal(
      "BarcodeDetector",
      class {
        static getSupportedFormats = getSupportedFormats;
        detect = async () => [{ rawValue: "TOO-LATE" }];
      }
    );
    const { page, read } = open();
    await start(page);
    await waitFor(() => expect(getSupportedFormats).toHaveBeenCalled());
    await page.user.click(screen.getByRole("button", { name: /stop scanner/i }));
    await act(async () => supported(["code_128"]));
    expect(screen.getByText("Camera stopped")).toBeInTheDocument();
    expect(read).toEqual([]);
  });

  it("does not report an error for a camera refused after the worker stopped", async () => {
    let refuse: (reason: Error) => void = () => undefined;
    const answer = new Promise<never>((_resolve, reject) => (refuse = reject));
    define("mediaDevices", { getUserMedia: () => answer });
    const { page } = open();
    await start(page);
    await page.user.click(await screen.findByRole("button", { name: /stop scanner/i }));
    await act(async () => refuse(new DOMException("denied", "NotAllowedError")));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Camera stopped")).toBeInTheDocument();
  });

  it("skips a frame it cannot read and blank codes, then reads the next label", async () => {
    fakeCamera();
    const frames: Array<() => Array<{ rawValue: string }>> = [
      () => {
        throw new Error("frame lost");
      },
      () => [{ rawValue: "  " }],
      () => [{ rawValue: "REF-8" }],
    ];
    vi.stubGlobal(
      "BarcodeDetector",
      class {
        detect = async () => frames.shift()?.() ?? [];
      }
    );
    define("wakeLock", { request: async () => Promise.reject(new Error("battery saver")) });
    const { page, read } = open();
    await start(page);
    await waitFor(() => expect(read).toEqual(["REF-8"]), { timeout: 4000 });
    expect(screen.getByText("Camera live")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("lets the screen sleep again when the lock arrives after stopping", async () => {
    fakeCamera();
    const release = vi.fn(async () => undefined);
    let grant: (lock: { release: typeof release }) => void = () => undefined;
    const lock = new Promise<{ release: typeof release }>((resolve) => (grant = resolve));
    define("wakeLock", { request: () => lock });
    const { page } = open();
    await start(page);
    await screen.findByText("Camera live");
    await page.user.click(screen.getByRole("button", { name: /stop scanner/i }));
    expect(release).not.toHaveBeenCalled();
    await act(async () => grant({ release }));
    expect(release).toHaveBeenCalledTimes(1);
  });
});
