import { afterEach, describe, expect, it, vi } from "vitest";
import {
  decideBackAction,
  handleBackButton,
  hasOpenOverlay,
  installBackButtonHandler,
  isRootPath,
  type BackButtonEnvironment,
  type NativeAppPlugin,
} from "./nativeBackButton";

const exitApp = vi.fn(async () => undefined);
const historyBack = vi.fn();
const baseEnvironment = (): BackButtonEnvironment => ({
  app: { addListener: vi.fn(async () => ({ remove: vi.fn() })), exitApp } as NativeAppPlugin,
  doc: document,
  history: { back: historyBack },
  location: { pathname: "/stock" },
});

afterEach(() => {
  document.body.innerHTML = "";
  window.document.documentElement.dir = "ltr";
  window.removeEventListener("workspace:system-back", preventWorkspaceBack);
  vi.clearAllMocks();
});

function preventWorkspaceBack(event: Event) {
  event.preventDefault();
}

describe("native Android Back", () => {
  it("prefers the shared workspace Back pipeline before native fallback", () => {
    window.addEventListener("workspace:system-back", preventWorkspaceBack);
    const env = baseEnvironment();
    expect(handleBackButton({ canGoBack: true }, env)).toBe("workspace");
    expect(historyBack).not.toHaveBeenCalled();
    expect(exitApp).not.toHaveBeenCalled();
  });

  it("closes the focused top overlay before navigating or exiting", () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.dataset.state = "open";
    const button = document.createElement("button");
    const close = vi.fn((event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        dialog.remove();
      }
    });
    button.addEventListener("keydown", close);
    dialog.append(button);
    document.body.append(dialog);
    button.focus();

    expect(hasOpenOverlay(document)).toBe(true);
    expect(handleBackButton({ canGoBack: true }, baseEnvironment())).toBe("close-overlay");
    expect(close).toHaveBeenCalledTimes(1);
    expect(dialog.isConnected).toBe(false);
    expect(historyBack).not.toHaveBeenCalled();
    expect(exitApp).not.toHaveBeenCalled();
  });

  it("uses browser history when the native WebView can go back", () => {
    expect(handleBackButton({ canGoBack: true }, baseEnvironment())).toBe("history-back");
    expect(historyBack).toHaveBeenCalledTimes(1);
    expect(exitApp).not.toHaveBeenCalled();
  });

  it("exits only when there is no overlay and no previous native history", () => {
    expect(handleBackButton({ canGoBack: false }, baseEnvironment())).toBe("exit");
    expect(exitApp).toHaveBeenCalledTimes(1);
    expect(historyBack).not.toHaveBeenCalled();
  });

  it("recognizes only the application entry routes as native roots", () => {
    expect(isRootPath("/")).toBe(true);
    expect(isRootPath("/login/")).toBe(true);
    expect(isRootPath("/stock")).toBe(false);
    expect(decideBackAction({ hasOpenOverlay: false, canGoBack: true, pathname: "/login" })).toBe("exit");
  });

  it("subscribes to the Capacitor backButton event", async () => {
    let listener: ((event: { canGoBack: boolean }) => void) | undefined;
    const app: NativeAppPlugin = {
      addListener: vi.fn(async (_name, callback) => {
        listener = callback;
        return { remove: vi.fn() };
      }),
      exitApp,
    };
    const env = { ...baseEnvironment(), app };
    const handle = await installBackButtonHandler(env);
    expect(app.addListener).toHaveBeenCalledWith("backButton", expect.any(Function));
    listener?.({ canGoBack: false });
    expect(exitApp).toHaveBeenCalledTimes(1);
    await handle.remove();
  });
});
