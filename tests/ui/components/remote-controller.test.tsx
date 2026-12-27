/** Controlling an employee's tab: starting the session, granting mouse and keyboard, sending input, and stopping. */
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { respond } from "../pageHarness";
import {
  CONTROL,
  FakeSocket,
  commandsSent,
  controlServer,
  deliver,
  openRemoteSupportWorld,
  screenImage,
  watchTab,
} from "./remoteSupportWorld";

const session = (action: string) => `${CONTROL}/sessions/s1/${action}`;
const needsPassword = respond(428, { code: "PASSWORD_CONFIRMATION_REQUIRED", message: "Confirm your password" });
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(openRemoteSupportWorld);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Preparing the session", () => {
  it("starts a 15 minute session for exactly the watched tab", async () => {
    const page = watchTab(controlServer(), "sidebar", (api) => api.get(/controller-active/, { sessions: [] }));
    expect(await screen.findByTestId("remote-mouse-controller-overlay")).toBeInTheDocument();
    expect(page.sent("POST", `${CONTROL}/sessions`)).toEqual([
      { targetUserId: "22", targetUsername: "Amina", tabId: "tab-9", durationMinutes: 15 },
    ]);
    expect(screen.queryByTestId("remote-control-session-watchdog")).not.toBeInTheDocument();
  });

  it.each([
    ["TARGET_ALREADY_CONTROLLED", "Another controller already owns this support session."],
    ["TARGET_TAB_UNAVAILABLE", "Waiting for the selected employee ERP tab to register for control."],
  ])("backs off when the server answers %s", async (code, text) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const page = watchTab(controlServer(), "sidebar", (api) => {
      api.get(/controller-active/, { sessions: [] });
      api.post(`${CONTROL}/sessions`, respond(409, { code, message: "conflict" }));
    });
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByTestId("remote-control-session-watchdog")).toHaveTextContent("Control reconnecting");
    await advance(14_000);
    expect(page.sent("POST", `${CONTROL}/sessions`)).toHaveLength(1);
    await advance(4000);
    expect(page.sent("POST", `${CONTROL}/sessions`)).toHaveLength(2);
    await advance(24_000);
    expect(page.sent("POST", `${CONTROL}/sessions`)).toHaveLength(2);
  });

  it("shows any other failure, including a session for a different tab", async () => {
    watchTab(controlServer({ targetTabId: "tab-other" }), "sidebar");
    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent("Remote control unavailable");
    expect(notice).toHaveTextContent("Remote control session did not bind to the selected ERP tab.");
  });

  it("keeps the session alive and starts a new one when the heartbeat is refused", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let ended = false;
    const server = controlServer();
    const page = watchTab(server, "sidebar", (api) => {
      api.get(/controller-active/, () => ({ sessions: ended ? [] : [server.state.session] }));
      api.post(session("heartbeat"), () => (ended ? respond(404, { message: "Session ended." }) : {}));
    });
    await screen.findByTestId("remote-mouse-controller-overlay");
    await advance(8000);
    expect(page.sent("POST", session("heartbeat")).length).toBeGreaterThan(0);
    const started = page.sent("POST", `${CONTROL}/sessions`).length;
    ended = true;
    await advance(9000);
    expect(page.sent("POST", `${CONTROL}/sessions`).length).toBeGreaterThan(started);
  });
});

describe("Mouse and keyboard together (sidebar layout)", () => {
  const toggle = () => screen.findByRole("switch", { name: "Mouse & keyboard control" });

  it("grants both with one switch and revokes both with it", async () => {
    const page = watchTab(controlServer(), "sidebar");
    expect(screen.queryByTestId("input-remote-keyboard-capture")).not.toBeInTheDocument();
    await page.user.click(await toggle());
    await waitFor(async () => expect(await toggle()).toBeChecked());
    expect(page.sent("POST", session("mouse-authorization"))).toEqual([{}]);
    expect(page.sent("POST", session("keyboard-authorization"))).toEqual([{}]);
    expect(await screen.findByTestId("input-remote-keyboard-capture")).toBeInTheDocument();
    await page.user.click(await toggle());
    await waitFor(async () => expect(await toggle()).not.toBeChecked());
    expect(page.sent("POST", session("keyboard-authorization/revoke"))).toEqual([{}]);
    expect(page.sent("POST", session("mouse-authorization/revoke"))).toEqual([{}]);
  });

  it("asks for the password when the server wants it, then grants both", async () => {
    const server = controlServer();
    let confirmed = false;
    const page = watchTab(server, "sidebar", (api) => {
      api.post(session("mouse-authorization"), () => (confirmed ? server.allow("mouse", true) : needsPassword));
      api.post("/api/auth/confirm-password", ({ body }) => {
        confirmed = JSON.stringify(body) === JSON.stringify({ password: "right" });
        return confirmed ? { ok: true } : respond(401, { message: "Wrong password" });
      });
    });
    await page.user.click(await toggle());
    await page.user.type(await screen.findByTestId("input-remote-mouse-password"), "right");
    await page.user.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(async () => expect(await toggle()).toBeChecked());
    expect(screen.queryByTestId("input-remote-mouse-password")).not.toBeInTheDocument();
  });

  it("takes the mouse back when the keyboard is refused", async () => {
    const page = watchTab(controlServer(), "sidebar", (api) =>
      api.post(session("keyboard-authorization"), respond(403, { message: "Keyboard not allowed" }))
    );
    await page.user.click(await toggle());
    expect(await screen.findByText("Keyboard not allowed")).toBeInTheDocument();
    expect(page.sent("POST", session("mouse-authorization/revoke"))).toEqual([{}]);
    expect(await toggle()).not.toBeChecked();
  });

  it("says so when control cannot be switched off", async () => {
    const server = controlServer();
    server.allow("mouse", true);
    server.allow("keyboard", true);
    const page = watchTab(server, "sidebar", (api) =>
      api.post(session("keyboard-authorization/revoke"), respond(500, { message: "Try again" }))
    );
    await waitFor(async () => expect(await toggle()).toBeChecked());
    await page.user.click(await toggle());
    expect(await screen.findByText("Try again")).toBeInTheDocument();
    expect(await toggle()).toBeChecked();
  });
});

describe("Separate panels (older layout)", () => {
  it("requires the mouse before the keyboard, and stops each one", async () => {
    const page = watchTab(controlServer(), "floating");
    const enableKeyboard = await screen.findByTestId("button-enable-remote-keyboard");
    expect(enableKeyboard).toBeDisabled();
    expect(screen.getAllByText("Mouse control required").length).toBeGreaterThan(0);
    await page.user.click(screen.getByTestId("button-enable-remote-mouse"));
    await waitFor(() => expect(enableKeyboard).toBeEnabled());
    await page.user.click(enableKeyboard);
    expect(await screen.findByText("Keyboard active")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-disable-remote-keyboard"));
    await screen.findByTestId("button-enable-remote-keyboard");
    await page.user.click(screen.getByTestId("button-disable-remote-mouse"));
    await screen.findByTestId("button-enable-remote-mouse");
    expect(
      page
        .writes()
        .map((write) => write.path)
        .filter((path) => path.includes("authorization"))
    ).toEqual([
      session("mouse-authorization"),
      session("keyboard-authorization"),
      session("keyboard-authorization/revoke"),
      session("mouse-authorization/revoke"),
    ]);
  });

  it.each(["mouse", "keyboard"] as const)("asks for the password for the %s, and reports a wrong one", async (kind) => {
    const server = controlServer();
    if (kind === "keyboard") server.allow("mouse", true);
    let confirmed = false;
    const page = watchTab(server, "floating", (api) => {
      api.post(session(`${kind}-authorization`), () => (confirmed ? server.allow(kind, true) : needsPassword));
      api.post("/api/auth/confirm-password", () =>
        confirmed ? { ok: true } : respond(403, { message: "Wrong password" })
      );
    });
    const enable = await screen.findByTestId(`button-enable-remote-${kind}`);
    await waitFor(() => expect(enable).toBeEnabled());
    await page.user.click(enable);
    await page.user.type(await screen.findByTestId(`input-remote-${kind}-password`), "pw");
    await page.user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText("Wrong password")).toBeInTheDocument();
    confirmed = true;
    await page.user.click(screen.getByRole("button", { name: "Confirm" }));
    expect(await screen.findByTestId(`button-disable-remote-${kind}`)).toBeInTheDocument();
    expect(page.sent("POST", "/api/auth/confirm-password")).toEqual([{ password: "pw" }, { password: "pw" }]);
  });

  it.each(["mouse", "keyboard"] as const)("shows why the %s was not enabled or stopped", async (kind) => {
    const server = controlServer();
    server.allow("mouse", kind === "keyboard");
    let refused = true;
    const page = watchTab(server, "floating", (api) => {
      api.post(session(`${kind}-authorization`), () =>
        refused ? respond(403, { message: "Not permitted" }) : server.allow(kind, true)
      );
      // Answers after the typing field has taken the focus back, as a real server does.
      api.post(session(`${kind}-authorization/revoke`), async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
        return respond(500, { message: "Could not stop" });
      });
    });
    const enable = await screen.findByTestId(`button-enable-remote-${kind}`);
    await waitFor(() => expect(enable).toBeEnabled());
    await page.user.click(enable);
    expect(await screen.findByText("Not permitted")).toBeInTheDocument();
    refused = false;
    await page.user.click(enable);
    await page.user.click(await screen.findByTestId(`button-disable-remote-${kind}`));
    expect(await screen.findByText("Could not stop")).toBeInTheDocument();
  });
});

function controlling() {
  const server = controlServer();
  server.allow("mouse", true);
  server.allow("keyboard", true);
  return watchTab(server, "sidebar");
}

describe("Typing remotely", () => {
  const capture = () => screen.findByTestId("input-remote-keyboard-capture");

  it("sends a key pressed the moment the field appears", async () => {
    const pressed = new Promise<void>((done) => {
      const watcher = new MutationObserver(() => {
        const field = screen.queryByTestId("input-remote-keyboard-capture");
        if (!field) return;
        watcher.disconnect();
        field.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true }));
        done();
      });
      watcher.observe(document, { childList: true, subtree: true });
    });
    controlling();
    await capture();
    await pressed;
    await waitFor(() => expect(commandsSent("keyboard")).toEqual([{ type: "insert-text", text: "a" }]));
  });

  it("sends typed text in one batch, special keys on their own, and blocks clipboard use", async () => {
    const page = controlling();
    const field = await capture();
    await page.user.type(field, "rice{Enter}");
    await waitFor(() =>
      expect(commandsSent("keyboard")).toEqual([
        { type: "insert-text", text: "rice" },
        { type: "key", key: "Enter", shiftKey: false },
      ])
    );
    fireEvent.input(field, { target: { value: "x".repeat(32) } });
    fireEvent.compositionStart(field);
    fireEvent.keyDown(field, { key: "k" });
    fireEvent.input(field, { target: { value: "nope" } });
    fireEvent.compositionEnd(field, { data: "ك" });
    fireEvent.keyDown(field, { key: "Unidentified" });
    await waitFor(() =>
      expect(commandsSent("keyboard").slice(2)).toEqual([
        { type: "insert-text", text: "x".repeat(32) },
        { type: "insert-text", text: "ك" },
      ])
    );
    fireEvent.keyDown(field, { key: "v", ctrlKey: true });
    expect(await screen.findByRole("alert")).toHaveTextContent("Clipboard shortcuts and paste are blocked.");
    expect(fireEvent.paste(field)).toBe(false);
    expect(commandsSent("keyboard")).toHaveLength(4);
  });

  it("keeps the field focused while control is on", async () => {
    controlling();
    const field = await capture();
    await waitFor(() => expect(field).toHaveFocus());
    act(() => field.blur());
    await waitFor(() => expect(field).toHaveFocus());
    act(() => field.blur());
    fireEvent.pointerDown(document.body);
    fireEvent.focus(window);
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() => expect(field).toHaveFocus());
  });

  it("explains what happened to a key in the watched tab", async () => {
    controlling();
    await capture();
    // The field is drawn a moment before it starts listening for results.
    await waitFor(() =>
      expect(FakeSocket.sent).toContainEqual(
        expect.objectContaining({ type: "remote-control:bind-keyboard-controller", sessionId: "s1" })
      )
    );
    const result = (status: string, reason: string | null, sessionId = "s1") =>
      deliver({ type: "remote-control:keyboard-result", result: { commandId: "k", sessionId, status, reason } });
    result("blocked", "form-submit-blocked", "other");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    result("blocked", "form-submit-blocked");
    expect(screen.getByRole("alert")).toHaveTextContent("Form submission is blocked remotely.");
    result("ignored", "something-new");
    expect(screen.getByRole("alert")).toHaveTextContent("That field is protected and cannot be edited remotely.");
    result("executed", null);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("retries after a rate limit, but stops and asks again when permission has run out", async () => {
    const page = controlling();
    const field = await capture();
    let attempts = 0;
    FakeSocket.reply = (message) => {
      if (message.type !== "remote-control:keyboard-command") return { ok: true };
      attempts += 1;
      return attempts === 1 ? { ok: false, status: 429, message: "slow", retryAfterMs: 50 } : { ok: true };
    };
    await page.user.type(field, "a");
    await waitFor(() => expect(attempts).toBe(2));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    FakeSocket.reply = () => ({ ok: false, status: 428, message: "Authorize again" });
    await page.user.type(field, "b");
    expect(await screen.findByRole("alert")).toHaveTextContent("Authorize again");
    expect(commandsSent("keyboard")).toHaveLength(3);
  });
});

describe("Using the mouse remotely", () => {
  const mouseResult = (status: string, reason: string | null) =>
    deliver({ type: "remote-control:mouse-result", result: { commandId: "m", sessionId: "s1", status, reason } });

  it("sends clicks at the aimed point, joins wheel steps, and drops older pointer moves", async () => {
    controlling();
    await screen.findByTestId("input-remote-keyboard-capture");
    const image = await screenImage();
    const frameViewport = { width: 1000, height: 600, scrollX: 0, scrollY: 0, visualScale: 1 };
    fireEvent.click(image, { clientX: 500, clientY: 300 });
    fireEvent.click(image, { clientX: 500, clientY: 300, button: 2 });
    await waitFor(() => expect(commandsSent("mouse")).toEqual([{ type: "click", x: 0.5, y: 0.5, frameViewport }]));
    fireEvent.wheel(image, { clientX: 250, clientY: 300, deltaY: 40 });
    fireEvent.wheel(image, { clientX: 250, clientY: 300, deltaY: 60 });
    await waitFor(() =>
      expect(commandsSent("mouse")[1]).toEqual({
        type: "scroll",
        x: 0.25,
        y: 0.5,
        deltaX: 0,
        deltaY: 100,
        frameViewport,
      })
    );
    const move = (clientX: number) =>
      image.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX, clientY: 300 }));
    move(100);
    move(750);
    await waitFor(() => expect(commandsSent("mouse")[2]).toEqual({ type: "pointer-move", x: 0.75, y: 0.5 }));
  });

  it("explains refused clicks and clears the message after one that worked", async () => {
    controlling();
    await screen.findByTestId("input-remote-keyboard-capture");
    // Mouse results are heard only once the screen takes mouse input.
    await screenImage();
    mouseResult("blocked", "protected-element");
    expect(screen.getByRole("alert")).toHaveTextContent("That control is protected and cannot be activated remotely.");
    expect(screen.getByText("Blocked")).toBeInTheDocument();
    mouseResult("ignored", "odd");
    expect(screen.getByRole("alert")).toHaveTextContent("Action ignored: odd");
    mouseResult("ignored", null);
    expect(screen.getByRole("alert")).toHaveTextContent("Action ignored.");
    mouseResult("executed", null);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("Executed")).toBeInTheDocument();
  });

  it("stays quiet while rate limited, and shows a real refusal", async () => {
    controlling();
    await screen.findByTestId("input-remote-keyboard-capture");
    const image = await screenImage();
    FakeSocket.reply = () => ({ ok: false, status: 429, message: "slow", retryAfterMs: 60 });
    fireEvent.click(image, { clientX: 500, clientY: 300 });
    await waitFor(() => expect(commandsSent("mouse")).toHaveLength(1));
    FakeSocket.reply = () => ({ ok: false, status: 403, message: "Mouse revoked" });
    fireEvent.click(image, { clientX: 10, clientY: 10 });
    expect(await screen.findByRole("alert")).toHaveTextContent("Mouse revoked");
    expect(commandsSent("mouse")).toHaveLength(2);
  });
});
