import { useSyncExternalStore } from "react";
import { shellText } from "@/i18n/catalog/shell";

export interface BrowserPushAccount {
  readonly userId: string;
  readonly generation: number;
}

interface PushAccountBinding {
  userId: string;
  endpointHash: string;
}

export interface BrowserPushStatus {
  subscribed: boolean;
  deviceCount: number;
}

const BINDING_KEY = "dakzo-push-account-v1";
let activeAccount: BrowserPushAccount | null = null;
let accountGeneration = 0;
const accountListeners = new Set<() => void>();

/** Only the authenticated session lifecycle may change push ownership. */
export function setAuthenticatedBrowserPushAccount(userId: string | null): BrowserPushAccount | null {
  if ((activeAccount?.userId ?? null) === userId) return activeAccount;
  accountGeneration += 1;
  activeAccount = userId ? Object.freeze({ userId, generation: accountGeneration }) : null;
  for (const listener of accountListeners) listener();
  return activeAccount;
}

export function getBrowserPushAccount(): BrowserPushAccount | null {
  return activeAccount;
}

function subscribeAccount(listener: () => void): () => void {
  accountListeners.add(listener);
  return () => {
    accountListeners.delete(listener);
  };
}

export function useBrowserPushAccount(): BrowserPushAccount | null {
  return useSyncExternalStore(subscribeAccount, getBrowserPushAccount, () => null);
}

export class BrowserPushAccountChangedError extends Error {
  readonly code = "PUSH_ACCOUNT_CHANGED";
  constructor() {
    super(shellText("shell.couldNotCheckPush"));
  }
}

export function isBrowserPushAccountCurrent(account: BrowserPushAccount): boolean {
  return activeAccount === account;
}

export function assertBrowserPushAccount(account: BrowserPushAccount): void {
  if (!isBrowserPushAccountCurrent(account)) throw new BrowserPushAccountChangedError();
}

/** Pin the request across both local account changes and cross-tab session-cookie changes. */
export async function fetchBrowserPush(
  account: BrowserPushAccount,
  url: string,
  init?: RequestInit
): Promise<Response> {
  assertBrowserPushAccount(account);
  const headers = new Headers(init?.headers);
  headers.set("X-Expected-Push-User-Id", account.userId);
  const response = await fetch(url, { ...init, headers, credentials: "include" });
  assertBrowserPushAccount(account);
  if (response.status === 409) {
    const body: unknown = await response
      .clone()
      .json()
      .catch(() => null);
    assertBrowserPushAccount(account);
    if (body && typeof body === "object" && "code" in body && body.code === "PUSH_ACCOUNT_CHANGED") {
      throw new BrowserPushAccountChangedError();
    }
  }
  return response;
}

function readBinding(): PushAccountBinding | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(BINDING_KEY) ?? "null");
    if (
      value &&
      typeof value === "object" &&
      "userId" in value &&
      typeof value.userId === "string" &&
      "endpointHash" in value &&
      typeof value.endpointHash === "string"
    ) {
      return { userId: value.userId, endpointHash: value.endpointHash };
    }
  } catch {
    // Ownership is confirmed against the server when browser storage is unavailable.
  }
  return null;
}

export function clearBrowserPushBinding(account: BrowserPushAccount): void {
  assertBrowserPushAccount(account);
  try {
    localStorage.removeItem(BINDING_KEY);
  } catch {
    // Browser storage is optional; it never grants server-side access.
  }
}

async function endpointHash(endpoint: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function rememberBrowserPushSubscription(
  account: BrowserPushAccount,
  subscription: PushSubscription
): Promise<void> {
  assertBrowserPushAccount(account);
  const binding = { userId: account.userId, endpointHash: await endpointHash(subscription.endpoint) };
  assertBrowserPushAccount(account);
  try {
    localStorage.setItem(BINDING_KEY, JSON.stringify(binding));
  } catch {
    // The next account check can still verify the subscription against the server.
  }
}

/**
 * Sign-in check: reconcile only when this browser actually holds a push
 * subscription. Without one there is nothing to confirm or revoke, so the
 * device-list request on every application start is skipped.
 */
export async function reconcileBrowserPushSubscriptionOnSignIn(account: BrowserPushAccount): Promise<void> {
  assertBrowserPushAccount(account);
  const registration = await navigator.serviceWorker?.getRegistration("/");
  const subscription = (await registration?.pushManager?.getSubscription()) ?? null;
  if (!subscription) return;
  await reconcileBrowserPushAccount(account);
}

/** Reconcile an existing subscription only. Enrolment and browser consent stay in the Enable action. */
export async function reconcileBrowserPushAccount(account: BrowserPushAccount): Promise<BrowserPushStatus> {
  assertBrowserPushAccount(account);
  const registration = await navigator.serviceWorker?.getRegistration("/");
  assertBrowserPushAccount(account);
  let subscription = (await registration?.pushManager?.getSubscription()) ?? null;
  assertBrowserPushAccount(account);
  const binding = readBinding();
  const revoke = async () => {
    assertBrowserPushAccount(account);
    await subscription?.unsubscribe();
    assertBrowserPushAccount(account);
    subscription = null;
    clearBrowserPushBinding(account);
  };
  const hash = subscription ? await endpointHash(subscription.endpoint) : null;
  assertBrowserPushAccount(account);

  try {
    // Verify the expected session user before revoking anything locally. Another tab
    // can switch the session cookie before this tab's authenticated query updates.
    const response = await fetchBrowserPush(account, "/api/notifications/push/devices", { cache: "no-store" });
    if (!response.ok) throw new Error(shellText("shell.couldNotCheckPush"));
    const devices: unknown = await response.json();
    assertBrowserPushAccount(account);
    if (!Array.isArray(devices) || devices.some((device) => !device || typeof device.endpointHash !== "string")) {
      throw new Error(shellText("shell.couldNotCheckPush"));
    }
    const subscribed = subscription !== null && devices.some((device) => device.endpointHash === hash);
    if (subscribed && subscription) {
      await rememberBrowserPushSubscription(account, subscription);
    } else if (subscription) {
      // A browser endpoint can outlive disable-all, an expired login or a different account.
      await revoke();
    }
    return { subscribed, deviceCount: devices.length };
  } catch (error) {
    // An unbound endpoint cannot safely be attributed to this account while offline.
    // A previously confirmed binding for this same endpoint survives transient server failures.
    if (
      !(error instanceof BrowserPushAccountChangedError) &&
      isBrowserPushAccountCurrent(account) &&
      subscription &&
      (binding?.userId !== account.userId || binding.endpointHash !== hash)
    )
      await revoke();
    throw error;
  }
}
