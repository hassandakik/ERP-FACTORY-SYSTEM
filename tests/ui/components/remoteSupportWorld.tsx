/**
 * The two outside worlds remote support talks to: the control-session HTTP routes
 * (server/routes/screenFeed*) and the shared /ws socket. Tests render the real indicator,
 * which holds both the controller panels and the controlled tab.
 */
import { act, screen, waitFor } from "@testing-library/react";
import { defined } from "@shared/defined";
import { expect, vi } from "vitest";
import { RemoteSupportIndicator } from "@/components/RemoteSupportIndicator";
import type { RemoteControllerSessionView } from "@/components/RemoteControllerSessionContextHelpers";
import type { FakeApi } from "../fakeApi";
import { renderPage } from "../pageHarness";

export interface SocketMessage {
  type: string;
  requestId?: string;
  command?: Record<string, unknown>;
  [key: string]: unknown;
}
type SocketReply = { ok: boolean; status?: number; code?: string; message?: string; retryAfterMs?: number } | "silent";

export class FakeSocket {
  static OPEN = 1;
  static current: FakeSocket | null = null;
  static sent: SocketMessage[] = [];
  static reply: (message: SocketMessage) => SocketReply = () => ({ ok: true });
  readyState = 0;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    FakeSocket.current = this;
    queueMicrotask(() => {
      this.readyState = 1;
      this.deliver({ type: "realtime:ready" });
    });
  }
  send(data: string) {
    const message = JSON.parse(data) as SocketMessage;
    FakeSocket.sent.push(message);
    if (!message.requestId) return;
    const reply = FakeSocket.reply(message);
    if (reply === "silent") return;
    queueMicrotask(() => this.deliver({ type: "remote-control:response", requestId: message.requestId, ...reply }));
  }
  close() {
    this.readyState = 3;
  }
  deliver(message: object) {
    act(() => this.onmessage?.({ data: JSON.stringify(message) }));
  }
}

export const CONTROL = "/api/screen-feed/control";
export const inFiveMinutes = () => new Date(Date.now() + 300_000).toISOString();
const grant = () => ({ sessionId: "s1", controllerUserId: "1", authorizedAt: "", expiresAt: inFiveMinutes() });

export function buildControlSession(over: Partial<RemoteControllerSessionView> = {}): RemoteControllerSessionView {
  return {
    id: "s1",
    companyId: 1,
    targetUserId: "22",
    targetUsername: "Amina",
    targetTabId: "tab-9",
    targetRoute: "/pos",
    controllerUserId: "1",
    controllerUsername: "Boss",
    controllerRole: "Admin",
    scope: "erp-browser-tab",
    status: "active",
    startedAt: new Date().toISOString(),
    expiresAt: inFiveMinutes(),
    stoppedAt: null,
    stopReason: null,
    capabilities: { mouse: false, keyboard: false, browserTabOnly: true },
    mouseAuthorization: null,
    keyboardAuthorization: null,
    ...over,
  };
}

/** The server's view of one control session; the authorization routes change it as the real ones do. */
export function controlServer(initial: Partial<RemoteControllerSessionView> = {}) {
  const state = { session: buildControlSession(initial) };
  const allow = (kind: "mouse" | "keyboard", on: boolean) => {
    const capabilities = { ...state.session.capabilities, [kind]: on };
    state.session = { ...state.session, capabilities, [`${kind}Authorization`]: on ? grant() : null };
    return { session: state.session };
  };
  return {
    state,
    allow,
    routes: (api: FakeApi) => {
      api.post(`${CONTROL}/tab-heartbeat`, { session: null });
      api.get(`${CONTROL}/sessions/controller-active`, () => ({ sessions: [state.session] }));
      api.post(`${CONTROL}/sessions`, () => ({ session: state.session }));
      api.post(`${CONTROL}/sessions/:id/heartbeat`, () => ({ session: state.session }));
      for (const kind of ["mouse", "keyboard"] as const) {
        api.post(`${CONTROL}/sessions/:id/${kind}-authorization`, () => allow(kind, true));
        api.post(`${CONTROL}/sessions/:id/${kind}-authorization/revoke`, () => allow(kind, false));
      }
      api.post("/api/auth/confirm-password", { ok: true });
    },
  };
}

export type ControlServer = ReturnType<typeof controlServer>;

/** Opens the watch dialog on Amina's tab, with the sidebar slot (current layout) or without it (older layout). */
export function watchTab(server: ControlServer, layout: "sidebar" | "floating", api?: (api: FakeApi) => void) {
  return renderPage(
    <>
      <section
        role="dialog"
        aria-label="Watch Amina"
        data-testid="dialog-watch-user"
        data-watched-user-id="22"
        data-watched-tab-id="tab-9"
      >
        <span data-watch-username="Amina" />
        <img
          alt="Amina's screen"
          data-testid="img-screen-feed"
          data-frame-viewport-width="1000"
          data-frame-viewport-height="600"
          data-frame-viewport-scroll-x="0"
          data-frame-viewport-scroll-y="0"
          data-frame-viewport-visual-scale="1"
        />
        {layout === "sidebar" ? <div data-screen-feed-control-slot="" /> : null}
      </section>
      <RemoteSupportIndicator />
    </>,
    {
      api: (fake) => {
        server.routes(fake);
        api?.(fake);
      },
    }
  );
}

export const commandsSent = (kind: "mouse" | "keyboard") =>
  FakeSocket.sent.filter((message) => message.type === `remote-control:${kind}-command`).map((item) => item.command);

export const resultsSent = (kind: "mouse" | "keyboard") =>
  FakeSocket.sent
    .filter((message) => message.type === `remote-control:${kind}-result`)
    .map(({ commandId, status, reason }) => ({ commandId, status, reason }));

export const deliver = (message: object) => defined(FakeSocket.current, "open socket").deliver(message);

export const screenImage = async () => {
  const image = screen.getByRole("img", { name: "Amina's screen" });
  await waitFor(() => expect(image).toHaveStyle({ cursor: "crosshair" }));
  image.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 600);
  return image;
};

export function openRemoteSupportWorld() {
  // The transport keeps an idle socket between screens, so the current one stays usable.
  FakeSocket.sent = [];
  FakeSocket.reply = () => ({ ok: true });
  vi.stubGlobal("WebSocket", FakeSocket);
  sessionStorage.setItem("remote-support-browser-tab-id", "tab-me");
}
