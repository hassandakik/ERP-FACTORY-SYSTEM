import { defined } from "@shared/defined";
import React from "react";
import { createHash, webcrypto } from "node:crypto";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("@/lib/queryClient", () => ({
  apiRequest: async (method: string, url: string, body: unknown) => {
    const response = await fetch(url, { method, body: JSON.stringify(body) });
    if (!response.ok) throw new Error("Request failed");
    return response;
  },
  queryClient: { cancelQueries: async () => undefined, clear: () => undefined },
  resetCsrfToken: () => undefined,
}));
vi.mock("@/lib/offline/offlineReadCache", () => ({
  wipeColdStartAccess: async () => undefined,
  revokeOfflineReadScope: () => undefined,
}));
vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => ({ selectedCompany: { id: 1 } }) }));

import { PushNotificationControl } from "@/components/PushNotificationControl";
import { useAuthenticatedUser } from "@/app/useAuthenticatedUser";
import {
  getBrowserPushAccount,
  reconcileBrowserPushAccount,
  reconcileBrowserPushSubscriptionOnSignIn,
  rememberBrowserPushSubscription,
  setAuthenticatedBrowserPushAccount,
} from "@/lib/browserPushAccount";

const endpoint = "https://fcm.googleapis.com/fcm/send/browser-one";
const endpointHash = createHash("sha256").update(endpoint).digest("hex");
const vapidKey = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString("base64url");
let client: QueryClient;
let browserSubscription: PushSubscription | null;
let deviceHashes: string[];
let subscribeResponse: number;
type NetworkFn = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
let network: Mock<NetworkFn>;
let subscribe: ReturnType<typeof vi.fn>;
let permissionPrompt: ReturnType<typeof vi.fn>;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function makeSubscription(subscriptionEndpoint = endpoint): PushSubscription {
  const subscription: Partial<PushSubscription> = {
    endpoint: subscriptionEndpoint,
    unsubscribe: async () => {
      if (browserSubscription === subscription) browserSubscription = null;
      return true;
    },
    toJSON: () => ({
      endpoint: subscriptionEndpoint,
      keys: { p256dh: vapidKey, auth: Buffer.alloc(16, 1).toString("base64url") },
    }),
  };
  return subscription as PushSubscription;
}

function signIn(id: string) {
  client.setQueryData(["/api/auth/me"], { id, username: id, role: "Admin", currentCompanyId: 1 });
}

function wrapper({ children }: { children: React.ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function AuthenticatedPushControl() {
  const { user } = useAuthenticatedUser({ managePushAccount: true });
  return (
    <>
      <output data-testid="authenticated-account">{user?.id}</output>
      <PushNotificationControl />
    </>
  );
}

function SecondaryAuthConsumer() {
  const { user } = useAuthenticatedUser();
  return <output data-testid="secondary-account">{user?.id}</output>;
}

function AccountPage({ secondary }: { secondary: boolean }) {
  useAuthenticatedUser({ managePushAccount: true });
  return (
    <>
      {secondary && <SecondaryAuthConsumer />}
      <PushNotificationControl />
    </>
  );
}

beforeEach(() => {
  setAuthenticatedBrowserPushAccount(null);
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  signIn("user-a");
  localStorage.clear();
  deviceHashes = [];
  subscribeResponse = 200;
  browserSubscription = makeSubscription();
  subscribe = vi.fn(async () => {
    browserSubscription = makeSubscription();
    return browserSubscription;
  });
  permissionPrompt = vi.fn(async () => "granted");
  const registration = { pushManager: { getSubscription: async () => browserSubscription, subscribe } };
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("Notification", { permission: "granted", requestPermission: permissionPrompt });
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("isSecureContext", true);
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { getRegistration: async () => registration, ready: Promise.resolve(registration) },
  });
  network = vi.fn<NetworkFn>(async (input) => {
    const url = String(input);
    if (url === "/api/notifications/push/config") return json({ enabled: true, publicKey: vapidKey });
    if (url === "/api/notifications/push/devices") {
      return json(deviceHashes.map((hash, index) => ({ id: index + 1, endpointHash: hash })));
    }
    if (url === "/api/notifications/push/preferences") {
      return json({ muteAll: false, muteErp: false, muteFactory: false });
    }
    if (url === "/api/notifications/push/subscribe") return json({ ok: subscribeResponse === 200 }, subscribeResponse);
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal("fetch", network);
});

afterEach(() => {
  cleanup();
  client.clear();
  Reflect.deleteProperty(navigator, "serviceWorker");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("browser push account ownership", () => {
  it("keeps the root's active snapshot when a secondary auth consumer mounts and unmounts", async () => {
    deviceHashes = [endpointHash];
    const subscription = browserSubscription;
    const { rerender } = render(<AccountPage secondary={false} />, { wrapper });
    await screen.findByRole("button", { name: "Disable" });
    const rootAccount = getBrowserPushAccount();

    rerender(<AccountPage secondary={true} />);
    expect(await screen.findByTestId("secondary-account")).toHaveTextContent("user-a");
    expect(getBrowserPushAccount()).toBe(rootAccount);
    rerender(<AccountPage secondary={false} />);

    expect(getBrowserPushAccount()).toBe(rootAccount);
    expect(screen.getByRole("button", { name: "Disable" })).toBeEnabled();
    expect(browserSubscription).toBe(subscription);
  });

  it("invalidates pending push work when the authoritative auth owner unmounts", async () => {
    deviceHashes = [endpointHash];
    const owner = renderHook(() => useAuthenticatedUser({ managePushAccount: true }), { wrapper });
    renderHook(() => useAuthenticatedUser(), { wrapper });
    await waitFor(() => expect(getBrowserPushAccount()?.userId).toBe("user-a"));
    const rootAccount = defined(getBrowserPushAccount(), "getBrowserPushAccount()");

    owner.unmount();

    expect(getBrowserPushAccount()).toBeNull();
    await expect(reconcileBrowserPushAccount(rootAccount)).rejects.toMatchObject({ code: "PUSH_ACCOUNT_CHANGED" });
  });

  it("does not reuse A's pending permission consent after B signs in", async () => {
    browserSubscription = null;
    let grant: ((permission: string) => void) | undefined;
    permissionPrompt.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          grant = resolve;
        })
    );
    render(<AuthenticatedPushControl />, { wrapper });
    const enable = await screen.findByRole("button", { name: "Enable" });
    await waitFor(() => expect(enable).toBeEnabled());
    act(() => enable.click());
    await waitFor(() => expect(permissionPrompt).toHaveBeenCalledTimes(1));

    const nextEndpoint = "https://fcm.googleapis.com/fcm/send/account-b-device";
    const nextSubscription = makeSubscription(nextEndpoint);
    browserSubscription = nextSubscription;
    deviceHashes = [createHash("sha256").update(nextEndpoint).digest("hex")];
    act(() => signIn("user-b"));
    await screen.findByRole("button", { name: "Disable" });
    await act(async () => {
      defined(grant, "grant")("granted");
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Disable" })).toBeEnabled());

    expect(browserSubscription).toBe(nextSubscription);
    expect(subscribe).not.toHaveBeenCalled();
    expect(network.mock.calls.filter(([url]) => url === "/api/notifications/push/subscribe")).toHaveLength(0);
  });

  it("does not reconcile A after A's cancelled config response arrives during B's session", async () => {
    browserSubscription = null;
    const respond = defined(network.getMockImplementation(), "network.getMockImplementation()");
    let releaseConfig: ((response: Response) => void) | undefined;
    let pendingConfig = true;
    network.mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === "/api/notifications/push/config" && pendingConfig) {
        pendingConfig = false;
        return new Promise<Response>((resolve) => {
          releaseConfig = resolve;
        });
      }
      return respond(input, init);
    });
    render(<AuthenticatedPushControl />, { wrapper });
    await waitFor(() => expect(releaseConfig).toBeDefined());
    const nextEndpoint = "https://fcm.googleapis.com/fcm/send/account-b-device";
    const nextSubscription = makeSubscription(nextEndpoint);
    browserSubscription = nextSubscription;
    deviceHashes = [createHash("sha256").update(nextEndpoint).digest("hex")];
    act(() => signIn("user-b"));
    await screen.findByRole("button", { name: "Disable" });
    const readsBefore = network.mock.calls.filter(([url]) => url === "/api/notifications/push/devices").length;

    await act(async () => {
      defined(releaseConfig, "releaseConfig")(json({ enabled: true, publicKey: vapidKey }));
    });

    expect(browserSubscription).toBe(nextSubscription);
    expect(network.mock.calls.filter(([url]) => url === "/api/notifications/push/devices")).toHaveLength(readsBefore);
  });

  it("pins every ownership check and registration to the account that initiated it", async () => {
    browserSubscription = null;
    render(<AuthenticatedPushControl />, { wrapper });
    const enable = await screen.findByRole("button", { name: "Enable" });
    await waitFor(() => expect(enable).toBeEnabled());
    await act(async () => enable.click());
    await screen.findByRole("button", { name: "Disable" });

    const operations = network.mock.calls.filter(([url]) =>
      [
        "/api/notifications/push/config",
        "/api/notifications/push/devices",
        "/api/notifications/push/subscribe",
      ].includes(String(url))
    );
    expect(operations.some(([url]) => url === "/api/notifications/push/subscribe")).toBe(true);
    for (const [, init] of operations) {
      expect(new Headers((init as RequestInit | undefined)?.headers).get("X-Expected-Push-User-Id")).toBe("user-a");
    }
  });

  it("does not revoke a subscription on a server-reported account mismatch", async () => {
    const subscription = browserSubscription;
    const respond = defined(network.getMockImplementation(), "network.getMockImplementation()");
    network.mockImplementation((input: RequestInfo | URL, init?: RequestInit) =>
      String(input) === "/api/notifications/push/devices"
        ? Promise.resolve(json({ code: "PUSH_ACCOUNT_CHANGED", message: "Could not check push settings" }, 409))
        : respond(input, init)
    );
    render(<AuthenticatedPushControl />, { wrapper });

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not check push settings");
    expect(browserSubscription).toBe(subscription);
    expect(subscribe).not.toHaveBeenCalled();
  });

  it("does not let a late previous-account registration overwrite the new account's binding", async () => {
    browserSubscription = null;
    const previousAccount = defined(
      setAuthenticatedBrowserPushAccount("late-user-a"),
      "...atedBrowserPushAccount('late-user-a')"
    );
    await reconcileBrowserPushAccount(previousAccount);
    const previousSubscription = makeSubscription();
    browserSubscription = previousSubscription;
    const digest = webcrypto.subtle.digest.bind(webcrypto.subtle);
    let held = false;
    let release: (() => void) | undefined;
    vi.spyOn(webcrypto.subtle, "digest").mockImplementation(async (algorithm, data) => {
      const hash = await digest(algorithm, data);
      if (!held) {
        held = true;
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      return hash;
    });
    const previousRegistration = rememberBrowserPushSubscription(previousAccount, previousSubscription);
    await waitFor(() => expect(held).toBe(true));

    const nextAccount = defined(
      setAuthenticatedBrowserPushAccount("late-user-b"),
      "...atedBrowserPushAccount('late-user-b')"
    );
    await reconcileBrowserPushAccount(nextAccount);
    const nextEndpoint = "https://fcm.googleapis.com/fcm/send/browser-two";
    const nextSubscription = makeSubscription(nextEndpoint);
    browserSubscription = nextSubscription;
    await rememberBrowserPushSubscription(nextAccount, nextSubscription);
    defined(release, "release")();
    await expect(previousRegistration).rejects.toMatchObject({ code: "PUSH_ACCOUNT_CHANGED" });
    deviceHashes = [createHash("sha256").update(nextEndpoint).digest("hex")];

    await reconcileBrowserPushAccount(nextAccount);

    expect(browserSubscription).toBe(nextSubscription);
  });

  it("revokes an old account's subscription when a new account mounts, with the bell closed", async () => {
    signIn("user-b");
    renderHook(() => useAuthenticatedUser({ managePushAccount: true }), { wrapper });

    await waitFor(() => expect(browserSubscription).toBeNull());
    expect(permissionPrompt).not.toHaveBeenCalled();
    expect(subscribe).not.toHaveBeenCalled();
  });

  it("preserves a subscription confirmed for this account and revokes it on an account change", async () => {
    deviceHashes = [endpointHash];
    const { result } = renderHook(() => useAuthenticatedUser({ managePushAccount: true }), { wrapper });
    await waitFor(() =>
      expect(network.mock.calls.some(([url]) => url === "/api/notifications/push/devices")).toBe(true)
    );
    await waitFor(() => expect(result.current.user?.id).toBe("user-a"));
    expect(browserSubscription).not.toBeNull();

    deviceHashes = [];
    act(() => signIn("user-b"));
    await waitFor(() => expect(browserSubscription).toBeNull());
    expect(subscribe).not.toHaveBeenCalled();
  });

  it("shows Enable after another device revoked this browser on the server", async () => {
    render(<AuthenticatedPushControl />, { wrapper });

    await waitFor(() => expect(screen.getByRole("button", { name: "Enable" })).toBeEnabled());
    expect(browserSubscription).toBeNull();
    expect(permissionPrompt).not.toHaveBeenCalled();
  });

  it("shows Disable only for this account's active server subscription", async () => {
    deviceHashes = [endpointHash];
    render(<AuthenticatedPushControl />, { wrapper });

    expect(await screen.findByRole("button", { name: "Disable" })).toBeEnabled();
    expect(browserSubscription).not.toBeNull();
    expect(permissionPrompt).not.toHaveBeenCalled();
  });

  it("removes a newly created browser subscription if server registration fails", async () => {
    browserSubscription = null;
    subscribeResponse = 503;
    render(<AuthenticatedPushControl />, { wrapper });
    const enable = await screen.findByRole("button", { name: "Enable" });
    await waitFor(() => expect(enable).toBeEnabled());

    await act(async () => enable.click());

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not register this device");
    expect(browserSubscription).toBeNull();
    expect(permissionPrompt).toHaveBeenCalledTimes(1);
  });
});

describe("sign-in push reconciliation", () => {
  it("skips the device list request when this browser holds no push subscription", async () => {
    browserSubscription = null;
    const account = setAuthenticatedBrowserPushAccount("user-a");
    if (!account) throw new Error("expected a signed-in push account");
    await reconcileBrowserPushSubscriptionOnSignIn(account);
    expect(network).not.toHaveBeenCalled();
  });

  it("still reconciles and revokes an unknown subscription at sign-in", async () => {
    const account = setAuthenticatedBrowserPushAccount("user-a");
    if (!account) throw new Error("expected a signed-in push account");
    const unsubscribe = vi.spyOn(browserSubscription as PushSubscription, "unsubscribe");
    await reconcileBrowserPushSubscriptionOnSignIn(account);
    expect(network).toHaveBeenCalledWith("/api/notifications/push/devices", expect.anything());
    expect(unsubscribe).toHaveBeenCalled();
  });
});
