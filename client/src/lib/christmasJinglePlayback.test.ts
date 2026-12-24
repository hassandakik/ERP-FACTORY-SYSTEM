import { afterEach, describe, expect, it, vi } from "vitest";
import { startChristmasJingle } from "./christmasJingle";

const close = vi.fn(async () => undefined);
const startNote = vi.fn();
let allowSound: boolean;

class FakeAudio {
  state = "suspended";
  currentTime = 0;
  destination = {};
  close = close;
  async resume() {
    if (!allowSound) return new Promise<void>(() => undefined);
    this.state = "running";
  }
  private param = () => ({
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
  });
  createGain = () => ({ gain: this.param(), connect: vi.fn() });
  createOscillator = () => ({
    type: "",
    frequency: this.param(),
    connect: vi.fn(),
    start: startNote,
    stop: vi.fn(),
  });
}

const speech = { speaking: true, speak: vi.fn(), cancel: vi.fn() };
function browser(sound: boolean) {
  allowSound = sound;
  vi.useFakeTimers();
  vi.stubGlobal("AudioContext", FakeAudio);
  vi.stubGlobal("speechSynthesis", speech);
  vi.stubGlobal("SpeechSynthesisUtterance", class {});
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("playing the Christmas greeting", () => {
  it("plays once with the spoken greeting and ends after ten seconds", async () => {
    browser(true);
    const playback = await startChristmasJingle();
    expect(playback.started).toBe(true);
    expect(startNote.mock.calls.length).toBeGreaterThan(60);
    await vi.advanceTimersByTimeAsync(7_800);
    expect(speech.speak).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_300);
    expect(close).toHaveBeenCalledTimes(1);
    expect(speech.cancel).toHaveBeenCalledTimes(1);
    playback.stop();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("stops when the page is hidden", async () => {
    browser(true);
    await startChristmasJingle();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(close).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(speech.speak).not.toHaveBeenCalled();
    expect((await startChristmasJingle()).started).toBe(false);
    hidden.mockRestore();
  });

  it("stays silent when the browser blocks or lacks sound", async () => {
    browser(false);
    const waiting = startChristmasJingle();
    await vi.advanceTimersByTimeAsync(600);
    expect((await waiting).started).toBe(false);
    expect(close).toHaveBeenCalledTimes(1);
    vi.stubGlobal("AudioContext", undefined);
    expect((await startChristmasJingle()).started).toBe(false);
  });
});
