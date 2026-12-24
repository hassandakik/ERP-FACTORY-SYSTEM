/** Holiday decorations: switched off cleanly, never running for people who asked for less motion. */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChristmasLoginEntrance } from "@/components/ChristmasLoginEntrance";
import { ChristmasSleighFlyover } from "@/components/ChristmasSleighFlyover";
import { ChristmasVisualExtras, daysUntilChristmas } from "@/components/ChristmasVisualExtras";
import { GlobalSeasonalDecorations } from "@/components/GlobalSeasonalDecorations";
import { GlobalSnowfall } from "@/components/GlobalSnowfall";
import { SnowfallAnimation } from "@/components/snowfallAnimation";
import { ThemeProvider } from "@/components/ThemeProvider";
import { markChristmasLoginEntrancePending } from "@/lib/christmasLoginEntrance";

let hidden = false;
let bar: HTMLElement;

beforeEach(() => {
  hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  vi.useFakeTimers({ now: new Date(2026, 11, 20, 12) });
  bar = document.createElement("div");
  bar.dataset.slot = "app-top-bar";
  vi.spyOn(bar, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 10, 900, 60));
  document.body.append(bar);
});

afterEach(() => {
  cleanup();
  bar.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const setHidden = (value: boolean) => {
  hidden = value;
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
};
const preferReducedMotion = () =>
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    matches: true,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));

describe("Snowfall", () => {
  const drawing = () => {
    const calls = { arcs: 0, strokes: 0, clears: 0 };
    const context: CanvasRenderingContext2D = Object.assign(Object.create(null), {
      setTransform: () => undefined,
      clearRect: () => (calls.clears += 1),
      beginPath: () => undefined,
      moveTo: () => undefined,
      lineTo: () => undefined,
      stroke: () => (calls.strokes += 1),
      arc: () => (calls.arcs += 1),
      fill: () => undefined,
    });
    return { calls, context, painted: () => calls.arcs + calls.strokes };
  };

  it("draws flakes and crystals while visible, and stops for hidden tabs, printing and unmounting", async () => {
    const { context, painted } = drawing();
    const random = vi.spyOn(Math, "random");
    let step = 0;
    random.mockImplementation(() => (step = (step + 0.37) % 1));
    const animation = new SnowfallAnimation(document.createElement("canvas"), context, "#fff", "full");
    const moving = async () => {
      const before = painted();
      await vi.advanceTimersByTimeAsync(200);
      return painted() > before;
    };
    animation.start();
    expect(await moving()).toBe(true);
    setHidden(true);
    expect(await moving()).toBe(false);
    setHidden(false);
    expect(await moving()).toBe(true);
    window.dispatchEvent(new Event("beforeprint"));
    expect(await moving()).toBe(false);
    window.dispatchEvent(new Event("afterprint"));
    expect(await moving()).toBe(true);
    // Long enough for every flake to leave the bottom and be replaced at the top.
    await vi.advanceTimersByTimeAsync(90_000);
    expect(await moving()).toBe(true);
    animation.destroy();
    expect(await moving()).toBe(false);
  });

  it("resizes its canvas once per frame, to the new window", async () => {
    const { context } = drawing();
    const canvas = document.createElement("canvas");
    const animation = new SnowfallAnimation(canvas, context, "#fff", "subtle");
    animation.start();
    const before = window.innerWidth;
    window.innerWidth = 500;
    window.dispatchEvent(new Event("resize"));
    window.dispatchEvent(new Event("resize"));
    await vi.advanceTimersByTimeAsync(50);
    expect(canvas.style.width).toBe("500px");
    window.dispatchEvent(new Event("resize"));
    animation.destroy();
    window.innerWidth = before;
  });

  it("mounts only when enabled and motion is welcome", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const ui = (enabled: boolean) => (
      <ThemeProvider>
        <GlobalSnowfall enabled={enabled} />
      </ThemeProvider>
    );
    const view = render(ui(true));
    expect(screen.getByTestId("global-christmas-snowfall")).toHaveAttribute("aria-hidden", "true");
    view.rerender(ui(false));
    expect(screen.queryByTestId("global-christmas-snowfall")).not.toBeInTheDocument();
    view.unmount();
    preferReducedMotion();
    render(ui(true));
    expect(screen.queryByTestId("global-christmas-snowfall")).not.toBeInTheDocument();
  });
});

describe("Garlands and theme flags", () => {
  it("marks the page only while on", () => {
    const flags = () => ({ ...document.documentElement.dataset });
    const view = render(<GlobalSeasonalDecorations enabled snowCaps={false} intensity="full" />);
    expect(screen.getByTestId("christmas-atmosphere")).toBeInTheDocument();
    expect(flags()).toMatchObject({
      christmasMode: "on",
      christmasGarlands: "on",
      christmasSnowcaps: "off",
      christmasIntensity: "full",
    });
    view.rerender(<GlobalSeasonalDecorations enabled garlands={false} />);
    expect(screen.queryByTestId("christmas-atmosphere")).not.toBeInTheDocument();
    expect(flags().christmasGarlands).toBe("off");
    view.rerender(<GlobalSeasonalDecorations enabled={false} />);
    expect(flags()).not.toHaveProperty("christmasMode");
  });
});

describe("Sleigh", () => {
  const sleigh = () => screen.queryByTestId("christmas-sleigh-flyover");

  it("flies shortly after loading, lands, and returns every five visible minutes", async () => {
    render(<ChristmasSleighFlyover enabled />);
    await wait(2400);
    expect(sleigh()).not.toBeInTheDocument();
    await wait(200);
    // It flies in its own lane of the shared scene, not pinned to the top bar.
    expect(sleigh()).toBeInTheDocument();
    expect(sleigh()?.parentElement).toHaveClass("christmas-flight-path");
    await wait(11_000);
    expect(sleigh()).not.toBeInTheDocument();
    await wait(60_000);
    setHidden(true);
    await wait(10 * 60_000);
    expect(sleigh()).not.toBeInTheDocument();
    setHidden(false);
    await wait(3 * 60_000);
    expect(sleigh()).not.toBeInTheDocument();
    await wait(50_000);
    expect(sleigh()).toBeInTheDocument();
  });

  it("can be previewed, is cut short by hiding the tab, stays away when off, and needs no top bar", async () => {
    const view = render(<ChristmasSleighFlyover enabled />);
    const preview = () => act(() => void window.dispatchEvent(new Event("christmas:sleigh-preview")));
    preview();
    expect(sleigh()).toBeInTheDocument();
    setHidden(true);
    expect(sleigh()).not.toBeInTheDocument();
    preview();
    expect(sleigh()).not.toBeInTheDocument();
    setHidden(false);
    preview();
    await wait(11_000);
    expect(sleigh()).not.toBeInTheDocument();
    preview();
    view.rerender(<ChristmasSleighFlyover enabled={false} />);
    expect(sleigh()).not.toBeInTheDocument();
    bar.remove();
    view.rerender(<ChristmasSleighFlyover enabled />);
    await wait(2600);
    expect(sleigh()).toBeInTheDocument();
  });
});

describe("Countdown, surprise gift and corner", () => {
  const extras = (props: Partial<React.ComponentProps<typeof ChristmasVisualExtras>> = {}) => (
    <ChristmasVisualExtras enabled countdown={false} gifts={false} ambient={false} intensity="full" {...props} />
  );

  it.each([
    [new Date(2026, 11, 24), 1],
    [new Date(2026, 11, 25), 0],
    [new Date(2026, 11, 26), 364],
    [new Date(2026, 0, 1), 358],
  ])("counts the days from %s", (from, days) => {
    expect(daysUntilChristmas(from)).toBe(days);
  });

  it("shows the countdown in the shared scene and moves on at midnight", async () => {
    vi.setSystemTime(new Date(2026, 11, 23, 23, 59, 30));
    render(extras({ countdown: true }));
    const countdown = () => screen.getByTestId("christmas-countdown");
    expect(countdown()).toHaveTextContent("2 days to Christmas");
    expect(bar).not.toContainElement(countdown());
    await wait(60_000);
    expect(countdown()).toHaveTextContent("1 day to Christmas");
    vi.setSystemTime(new Date(2026, 11, 25));
    setHidden(false);
    expect(countdown()).toHaveTextContent("Merry Christmas!");
  });

  it("offers a gift that opens into a short greeting", async () => {
    const view = render(extras({ gifts: true }));
    const gift = () => screen.queryByTestId("christmas-surprise-gift");
    await wait(30_000);
    fireEvent.click(screen.getByRole("button", { name: "Open a Christmas surprise" }));
    expect(gift()).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Wishing you a wonderful Christmas season!");
    await wait(4500);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    act(() => void window.dispatchEvent(new Event("christmas:gift-preview")));
    expect(gift()).toBeInTheDocument();
    setHidden(true);
    expect(gift()).not.toBeInTheDocument();
    view.rerender(extras({ enabled: false, gifts: true }));
    expect(gift()).not.toBeInTheDocument();
  });

  it("offers no gift to people who asked for less motion", async () => {
    preferReducedMotion();
    render(extras({ gifts: true }));
    await wait(8 * 60_000);
    expect(screen.queryByTestId("christmas-surprise-gift")).not.toBeInTheDocument();
  });

  it("minimises and restores the corner scene", () => {
    render(extras({ ambient: true }));
    fireEvent.click(screen.getByRole("button", { name: "Minimize Christmas corner" }));
    expect(screen.getByTestId("christmas-ambient-corner")).toHaveClass("christmas-ambient-minimized");
    fireEvent.click(screen.getByRole("button", { name: "Show Christmas corner" }));
    expect(screen.getByTestId("christmas-ambient-corner")).not.toHaveClass("christmas-ambient-minimized");
  });
});

describe("Welcome after signing in", () => {
  const entrance = () => screen.queryByTestId("christmas-login-entrance");
  const play = () => screen.getByTestId("christmas-login-play-audio");
  const audio = () => {
    const closed = vi.fn(async () => undefined);
    const param = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() };
    const node = { connect: vi.fn(), start: vi.fn(), stop: vi.fn(), type: "", frequency: param, gain: param };
    vi.stubGlobal(
      "AudioContext",
      class {
        state = "running";
        currentTime = 0;
        destination = {};
        resume = async () => undefined;
        close = closed;
        createGain = () => node;
        createOscillator = () => node;
      }
    );
    return closed;
  };

  it("greets once, plays the jingle, and can be silenced", async () => {
    const closed = audio();
    markChristmasLoginEntrancePending();
    const view = render(<ChristmasLoginEntrance enabled queryStatus="pending" />);
    await wait(10);
    expect(entrance()).not.toBeInTheDocument();
    view.rerender(<ChristmasLoginEntrance enabled queryStatus="success" />);
    await wait(10);
    expect(entrance()).toBeInTheDocument();
    expect(play()).toHaveAccessibleName("Stop the Christmas music");
    fireEvent.click(play());
    expect(closed).toHaveBeenCalledTimes(1);
    expect(entrance()).toBeInTheDocument();
    await wait(10_000);
    expect(entrance()).not.toBeInTheDocument();
    view.unmount();
    render(<ChristmasLoginEntrance enabled queryStatus="success" />);
    await wait(10);
    expect(entrance()).not.toBeInTheDocument();
  });

  it("offers a button when the browser blocks sound, and stops the music when switched off", async () => {
    vi.stubGlobal("AudioContext", undefined);
    markChristmasLoginEntrancePending();
    const view = render(<ChristmasLoginEntrance enabled queryStatus="success" />);
    await wait(10);
    expect(play()).toHaveTextContent("Tap to hear Jingle Bells");
    const closed = audio();
    fireEvent.click(play());
    await wait(10);
    expect(play()).toHaveTextContent("Stop Christmas music");
    view.rerender(<ChristmasLoginEntrance enabled={false} queryStatus="success" />);
    expect(entrance()).not.toBeInTheDocument();
    expect(closed).toHaveBeenCalled();
  });

  it("forgets the sign-in when the feature is off, so switching it on later does not greet", async () => {
    markChristmasLoginEntrancePending();
    const view = render(<ChristmasLoginEntrance enabled={false} queryStatus="success" />);
    await wait(10);
    view.rerender(<ChristmasLoginEntrance enabled queryStatus="success" />);
    await wait(10);
    expect(entrance()).not.toBeInTheDocument();
  });
});
