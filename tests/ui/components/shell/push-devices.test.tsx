/** Turning phone and desktop push on and off for this browser, and for every device. */
import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PushNotificationControl } from "@/components/PushNotificationControl";
import { setAuthenticatedBrowserPushAccount } from "@/lib/browserPushAccount";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const ENDPOINT = "https://push.example.com/device-1";
const KEYS = { p256dh: "device-key", auth: "device-auth" };

let held: PushSubscription | null;
let permission: NotificationPermission;
let revoked: number;

function deviceSubscription(): PushSubscription {
  const value: Partial<PushSubscription> = {
    endpoint: ENDPOINT,
    toJSON: () => ({ endpoint: ENDPOINT, keys: KEYS }),
    unsubscribe: async () => {
      revoked += 1;
      held = null;
      return true;
    },
  };
  return value as PushSubscription;
}

beforeEach(() => {
  held = null;
  permission = "granted";
  revoked = 0;
  const pushManager = {
    getSubscription: async () => held,
    subscribe: async () => {
      held = deviceSubscription();
      return held;
    },
  };
  vi.stubGlobal("Notification", { requestPermission: async () => permission });
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal(
    "navigator",
    new Proxy(navigator, {
      has: (target, key) => key === "serviceWorker" || Reflect.has(target, key),
      get: (target, key) => {
        if (key === "serviceWorker")
          return { ready: Promise.resolve({ pushManager }), getRegistration: async () => ({ pushManager }) };
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    })
  );
});

afterEach(() => {
  setAuthenticatedBrowserPushAccount(null);
  vi.unstubAllGlobals();
});

function devices(options: RenderPageOptions = {}) {
  const page = renderPage(<PushNotificationControl />, {
    ...options,
    api: (api) => {
      api.get("/api/notifications/push/config", { enabled: true, publicKey: "BAEC" });
      api.get("/api/notifications/push/devices", []);
      api.get("/api/notifications/push/preferences", { muteAll: false, muteErp: false, muteFactory: false });
      api.post("/api/notifications/push/subscribe", { ok: true });
      api.post("/api/notifications/push/unsubscribe", { ok: true });
      api.post("/api/notifications/push/disable-all", { ok: true });
      options.api?.(api);
    },
  });
  setAuthenticatedBrowserPushAccount(page.session.user.id);
  return page;
}

async function enable(page: ReturnType<typeof devices>) {
  const button = await screen.findByRole("button", { name: "Enable" });
  await waitFor(() => expect(button).toBeEnabled());
  await page.user.click(button);
}

describe("Push notifications on this device", () => {
  it("registers this browser and removes it again", async () => {
    const page = devices();
    await enable(page);
    expect(await screen.findByText("1 registered device(s)")).toBeInTheDocument();
    expect(page.sent("POST", "/api/notifications/push/subscribe")).toEqual([{ endpoint: ENDPOINT, keys: KEYS }]);

    await page.user.click(screen.getByRole("button", { name: "Disable" }));
    expect(await screen.findByRole("button", { name: "Enable" })).toBeInTheDocument();
    expect(page.sent("POST", "/api/notifications/push/unsubscribe")).toEqual([{ endpoint: ENDPOINT }]);
    expect(revoked).toBe(1);
  });

  it("keeps push on when the server cannot remove the device", async () => {
    const page = devices({
      api: (api) => api.post("/api/notifications/push/unsubscribe", respond(500, { message: "down" })),
    });
    await enable(page);
    await page.user.click(await screen.findByRole("button", { name: "Disable" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not remove this device from the server");
    expect(screen.getByRole("button", { name: "Disable" })).toBeInTheDocument();
    expect(revoked).toBe(0);
  });

  it("explains a blocked permission and registers nothing", async () => {
    permission = "denied";
    const page = devices();
    await enable(page);
    expect(await screen.findByRole("alert")).toHaveTextContent("Notifications are blocked.");
    expect(page.writes()).toEqual([]);
  });

  it("disables every device, or says that it could not", async () => {
    let broken = true;
    const page = devices({
      api: (api) =>
        api.post("/api/notifications/push/disable-all", () =>
          broken ? respond(500, { message: "down" }) : { ok: true }
        ),
    });
    await enable(page);
    await page.user.click(await screen.findByRole("button", { name: "Disable all devices" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not disable all devices");
    broken = false;
    await page.user.click(screen.getByRole("button", { name: "Disable all devices" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Disable all devices" })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Enable" })).toBeInTheDocument();
    expect(page.sent("POST", "/api/notifications/push/disable-all")).toEqual([{}, {}]);
  });

  it("says when this browser cannot receive push", async () => {
    vi.stubGlobal("isSecureContext", false);
    devices();
    expect(await screen.findByText("Web Push is not available in this browser or context.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enable" })).toBeDisabled();
  });

  it("stays hidden when push is turned off on the server", async () => {
    const page = devices({
      api: (api) => api.get("/api/notifications/push/config", { enabled: false, publicKey: null }),
    });
    await waitFor(() => expect(page.api.callsTo("GET", "/api/notifications/push/config")).toHaveLength(1));
    expect(screen.queryByTestId("push-device-controls")).not.toBeInTheDocument();
  });
});
