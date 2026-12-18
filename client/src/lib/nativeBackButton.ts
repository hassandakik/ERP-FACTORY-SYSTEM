import { installIosWorkspaceBack } from "./ios-workspace-back";
import { requestSystemBack } from "./system-back";

/**
 * Android hardware Back for the Capacitor app.
 *
 * Without a listener, Capacitor's App plugin lets Back finish the activity, so
 * one press in a dialog or three screens deep closes the app and loses unsaved
 * input. With a listener the app decides: close the open dialog, sheet, menu or
 * popover first, then go back in history, and only leave the app at the root.
 */

export type BackAction = "workspace" | "close-overlay" | "history-back" | "exit";

export type BackState = {
  hasOpenOverlay: boolean;
  canGoBack: boolean;
  pathname: string;
};

const ROOT_PATHS = new Set(["", "/", "/login"]);

export function isRootPath(pathname: string): boolean {
  return ROOT_PATHS.has(pathname.replace(/\/+$/, ""));
}

export function decideBackAction(state: BackState): BackAction {
  if (state.hasOpenOverlay) return "close-overlay";
  if (state.canGoBack && !isRootPath(state.pathname)) return "history-back";
  return "exit";
}

/** Radix (dialog, alert dialog, sheet, drawer, menus, select, popover) marks open layers this way. */
const OPEN_OVERLAY_SELECTOR = [
  '[role="dialog"][data-state="open"]',
  '[role="alertdialog"][data-state="open"]',
  '[role="menu"][data-state="open"]',
  '[role="listbox"][data-state="open"]',
  "[data-radix-popper-content-wrapper]",
].join(",");

export function hasOpenOverlay(doc: Document): boolean {
  return doc.querySelector(OPEN_OVERLAY_SELECTOR) !== null;
}

/**
 * Closes the top layer the same way the Escape key does, so each overlay's own
 * rules apply (a form that blocks Escape while it has unsaved input stays open).
 */
export function closeTopOverlay(doc: Document): void {
  const target = doc.activeElement ?? doc.body;
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true })
  );
}

type BackButtonEvent = { canGoBack: boolean };
type ListenerHandle = { remove: () => Promise<void> | void };

export type NativeAppPlugin = {
  addListener: (event: "backButton", listener: (event: BackButtonEvent) => void) => Promise<ListenerHandle>;
  exitApp: () => Promise<void>;
};

export type BackButtonEnvironment = {
  app: NativeAppPlugin;
  doc: Document;
  history: Pick<History, "back">;
  location: Pick<Location, "pathname">;
};

export function handleBackButton(event: BackButtonEvent, env: BackButtonEnvironment): BackAction {
  if (requestSystemBack()) return "workspace";
  const action = decideBackAction({
    hasOpenOverlay: hasOpenOverlay(env.doc),
    canGoBack: event.canGoBack,
    pathname: env.location.pathname,
  });
  if (action === "close-overlay") closeTopOverlay(env.doc);
  else if (action === "history-back") env.history.back();
  else void env.app.exitApp();
  return action;
}

export function installBackButtonHandler(env: BackButtonEnvironment): Promise<ListenerHandle> {
  return env.app.addListener("backButton", (event) => {
    handleBackButton(event, env);
  });
}

/** Called once at start-up; does nothing in a browser. */
export async function installNativeBackButton(): Promise<void> {
  const { Capacitor } = await import("@capacitor/core");
  if (!Capacitor.isNativePlatform()) return;
  if (Capacitor.getPlatform() === "ios") {
    installIosWorkspaceBack(document);
    return;
  }
  if (Capacitor.getPlatform() !== "android") return;
  const { App } = await import("@capacitor/app");
  await installBackButtonHandler({ app: App, doc: document, history: window.history, location: window.location });
}
