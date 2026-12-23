/** The controlled employee's tab: the visible indicator, the emergency stop, and which remote input it accepts. */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RemoteSupportIndicator } from "@/components/RemoteSupportIndicator";
import { renderPage } from "../pageHarness";
import {
  CONTROL,
  FakeSocket,
  buildControlSession,
  deliver,
  openRemoteSupportWorld,
  resultsSent,
} from "./remoteSupportWorld";

let aimedAt: Element | null = null;

beforeEach(() => {
  openRemoteSupportWorld();
  aimedAt = null;
  Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => aimedAt });
});
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "elementFromPoint");
});

const opened = vi.fn();
async function controlledTab(capabilities: { mouse?: boolean; keyboard?: boolean }, targetTabId = "tab-me") {
  opened.mockClear();
  const session = buildControlSession({
    targetTabId,
    capabilities: { mouse: false, keyboard: false, browserTabOnly: true, ...capabilities },
  });
  const page = renderPage(
    <>
      <input aria-label="Search items" />
      <input aria-label="Password" type="password" />
      <button data-remote-control-action="view-details" onClick={opened}>
        View
      </button>
      <button onClick={opened}>Delete voucher</button>
      <RemoteSupportIndicator />
    </>,
    {
      api: (api) => {
        api.post(`${CONTROL}/tab-heartbeat`, { session });
        api.post(`${CONTROL}/sessions/:id/stop`, { ok: true });
      },
    }
  );
  await screen.findByTestId("remote-support-active-indicator");
  // The command channel opens just after the indicator appears; anything sent before that is lost.
  if (targetTabId === "tab-me") await waitFor(() => expect(FakeSocket.current?.readyState).toBe(FakeSocket.OPEN));
  return page;
}

let sequence = 0;
const command = (type: string, extra: object = {}) => {
  sequence += 1;
  return { id: `c${sequence}`, sessionId: "s1", type, sequence, createdAt: new Date().toISOString(), ...extra };
};
const mouse = (type: string, extra: object = {}) =>
  deliver({ type: "remote-control:mouse-command", command: command(type, { x: 0.5, y: 0.5, ...extra }) });
const keyboard = (type: string, extra: object = {}) =>
  deliver({ type: "remote-control:keyboard-command", command: command(type, { shiftKey: false, ...extra }) });
const outcomes = (kind: "mouse" | "keyboard") =>
  resultsSent(kind).map(({ status, reason }) => (reason ? `${status}: ${reason}` : status));

describe("Being controlled", () => {
  it("shows who is in control and for how long, and can stop it at once", async () => {
    const page = await controlledTab({ mouse: true });
    const indicator = screen.getByTestId("remote-support-active-indicator");
    expect(indicator).toHaveTextContent(/Boss.*ERP tab only.*Mouse active.*(5:00|4:59)/);
    await page.user.click(screen.getByRole("button", { name: "Stop" }));
    await waitFor(() => expect(indicator).not.toBeInTheDocument());
    expect(page.sent("POST", `${CONTROL}/sessions/s1/stop`)).toEqual([{ reason: "target-emergency-stop" }]);
  });

  it("ignores commands meant for another tab", async () => {
    await controlledTab({ mouse: true, keyboard: true }, "tab-other");
    expect(screen.getByTestId("remote-support-active-indicator")).toHaveTextContent("Mouse and keyboard active");
    expect(FakeSocket.sent).toEqual([]);
  });
});

describe("Remote mouse in this tab", () => {
  it("clicks approved controls, refuses dangerous ones and shows the pointer", async () => {
    await controlledTab({ mouse: true });
    aimedAt = screen.getByRole("button", { name: "View" });
    mouse("pointer-move");
    expect(screen.getByTestId("remote-support-mouse-pointer")).toHaveStyle({
      left: `${window.innerWidth / 2}px`,
      top: `${window.innerHeight / 2}px`,
    });
    mouse("click");
    expect(opened).toHaveBeenCalledTimes(1);
    aimedAt = screen.getByRole("button", { name: "Delete voucher" });
    mouse("click", {
      frameViewport: { width: window.innerWidth, height: window.innerHeight, scrollX: 0, scrollY: 0, visualScale: 1 },
    });
    expect(opened).toHaveBeenCalledTimes(1);
    expect(outcomes("mouse")).toEqual(["executed", "executed", "blocked: protected-element"]);
  });

  it("ignores repeated, old, malformed and foreign commands", async () => {
    await controlledTab({ mouse: true });
    aimedAt = screen.getByRole("button", { name: "View" });
    const again = command("click", { x: 0.5, y: 0.5 });
    deliver({ type: "remote-control:mouse-command", command: again });
    deliver({ type: "remote-control:mouse-command", command: again });
    mouse("click", { createdAt: "2026-06-15T11:59:00.000Z" });
    mouse("double-click");
    mouse("click", { x: "left" });
    mouse("click", { sessionId: "someone-else" });
    deliver({ type: "remote-control:mouse-command", command: null });
    expect(opened).toHaveBeenCalledTimes(1);
    expect(outcomes("mouse")).toEqual(["executed", "ignored: duplicate-command", "ignored: stale-command"]);
  });
});

describe("Remote keyboard in this tab", () => {
  it("types only into the safe field the controller clicked", async () => {
    await controlledTab({ mouse: true, keyboard: true });
    keyboard("insert-text", { text: "rice" });
    aimedAt = screen.getByLabelText("Password");
    mouse("click");
    keyboard("insert-text", { text: "secret" });
    expect(screen.getByLabelText("Password")).toHaveValue("");
    aimedAt = screen.getByLabelText("Search items");
    mouse("click");
    keyboard("insert-text", { text: "rice" });
    keyboard("key", { key: "Backspace" });
    expect(screen.getByLabelText("Search items")).toHaveValue("ric");
    expect(outcomes("keyboard")).toEqual([
      "blocked: no-safe-editable-focus",
      "blocked: no-safe-editable-focus",
      "executed",
      "executed",
    ]);
  });

  it("ignores repeated, old and malformed keys", async () => {
    await controlledTab({ keyboard: true });
    const again = command("insert-text", { text: "x", shiftKey: false });
    deliver({ type: "remote-control:keyboard-command", command: again });
    deliver({ type: "remote-control:keyboard-command", command: again });
    keyboard("key", { key: "Enter", createdAt: "2026-06-15T11:59:00.000Z" });
    keyboard("paste");
    keyboard("key", { sessionId: "someone-else" });
    deliver({ type: "remote-control:keyboard-command", command: [] });
    expect(outcomes("keyboard")).toEqual([
      "blocked: no-safe-editable-focus",
      "ignored: duplicate-command",
      "ignored: stale-command",
    ]);
  });

  it("releases the keyboard when the tab is closed", async () => {
    const page = await controlledTab({ keyboard: true });
    fireEvent.keyDown(document.body, { key: "a" });
    page.unmount();
    expect(FakeSocket.sent.at(-1)).toMatchObject({ type: "remote-control:unbind-keyboard-target", sessionId: "s1" });
  });
});
