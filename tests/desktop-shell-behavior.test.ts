/**
 * Behaviour of the Electron desktop shell (desktop/main.js, desktop/preload.js).
 *
 * The shell is a thin wrapper around the hosted ERP, so what matters is what it
 * refuses: Node access from the page, navigation to other origins, and popups
 * to look-alike hosts. These tests load the real main-process file against a
 * recording stand-in for the `electron` module and drive the handlers it
 * registers. scripts/verify-desktop-shell-launch.cjs covers the same shell in
 * a real Electron process.
 */
import { createRequire } from "node:module";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defined } from "@shared/defined";

const require = createRequire(import.meta.url);
const Module = require("node:module") as { _load: (request: string, ...rest: unknown[]) => unknown };

const DESKTOP_DIR = path.resolve(import.meta.dirname, "../desktop");
const MAIN_PATH = path.join(DESKTOP_DIR, "main.js");
const PRELOAD_PATH = path.join(DESKTOP_DIR, "preload.js");
const APP_ORIGIN = "https://www.hmdinternationalgroup.com";

const userData = mkdtempSync(path.join(tmpdir(), "desktop-shell-behavior-"));
writeFileSync(path.join(userData, "offline-pc.json"), '{"offlineCopy":false}');
afterAll(() => rmSync(userData, { recursive: true, force: true }));

type Handler = (...args: unknown[]) => unknown;

/** The slice of BrowserWindow options the shell tests read back. */
interface BrowserWindowOptions {
  title?: string;
  show?: boolean;
  webPreferences?: Record<string, unknown>;
}

/** An Electron menu template entry as the shell builds it. */
interface MenuEntry {
  label?: string;
  submenu?: MenuEntry[];
  click?: () => void;
}

function emitter() {
  const handlers = new Map<string, Handler[]>();
  return {
    on: vi.fn((event: string, handler: Handler) => {
      handlers.set(event, [...(handlers.get(event) ?? []), handler]);
    }),
    once: vi.fn((event: string, handler: Handler) => {
      handlers.set(event, [...(handlers.get(event) ?? []), handler]);
    }),
    emit(event: string, ...args: unknown[]) {
      for (const handler of handlers.get(event) ?? []) handler(...args);
    },
    has: (event: string) => (handlers.get(event) ?? []).length > 0,
  };
}

function createElectronStub() {
  const windows: BrowserWindow[] = [];
  const views: WebContentsView[] = [];
  const ipcEvents = emitter();
  let zoom = 1;
  let fullScreen = false;

  /** The ERP page: a view below the window's own top bar. */
  class WebContentsView {
    events = emitter();
    windowOpenHandler: Handler | null = null;
    setBounds = vi.fn();
    setBackgroundColor = vi.fn();
    webContents = {
      on: this.events.on,
      loadURL: vi.fn(),
      loadFile: vi.fn(),
      focus: vi.fn(),
      close: vi.fn(),
      setWindowOpenHandler: vi.fn((handler: Handler) => {
        this.windowOpenHandler = handler;
      }),
      openDevTools: vi.fn(),
      reload: vi.fn(),
      reloadIgnoringCache: vi.fn(),
      getURL: vi.fn(() => "https://www.hmdinternationalgroup.com/"),
      getZoomFactor: vi.fn(() => zoom),
      setZoomFactor: vi.fn((value: number) => {
        zoom = value;
      }),
    };
    options: BrowserWindowOptions;
    constructor(options: BrowserWindowOptions) {
      this.options = options;
      views.push(this);
    }
  }

  class BrowserWindow {
    static getAllWindows = vi.fn(() => windows);
    options: BrowserWindowOptions;
    events = emitter();
    show = vi.fn();
    focus = vi.fn();
    isDestroyed = vi.fn(() => false);
    getContentBounds = vi.fn(() => ({ x: 0, y: 0, width: 1200, height: 800 }));
    setFullScreen = vi.fn((value: boolean) => {
      fullScreen = value;
    });
    isFullScreen = vi.fn(() => fullScreen);
    on = this.events.on;
    once = this.events.once;
    contentView = { addChildView: vi.fn() };
    webContents = { loadFile: vi.fn(), send: vi.fn() };
    constructor(options: BrowserWindowOptions) {
      this.options = options;
      windows.push(this);
    }
  }

  const appEvents = emitter();
  let ready: () => void = () => undefined;
  const whenReady = new Promise<void>((resolve) => {
    ready = resolve;
  });
  const menu = { template: null as MenuEntry[] | null, popup: vi.fn() };

  const electron = {
    app: {
      on: appEvents.on,
      setName: vi.fn(),
      getVersion: vi.fn(() => "9.9.9"),
      quit: vi.fn(),
      whenReady: vi.fn(() => whenReady),
      // The offline copy reads its settings from here. It is off in these tests, also on
      // a machine where the ERP server is staged into desktop/build.
      getPath: vi.fn(() => userData),
      isPackaged: false,
    },
    BrowserWindow,
    WebContentsView,
    Menu: {
      buildFromTemplate: vi.fn((template: unknown) => {
        menu.template = template as MenuEntry[];
        return { built: template, popup: menu.popup };
      }),
      setApplicationMenu: vi.fn(),
    },
    shell: { openExternal: vi.fn() },
    dialog: { showMessageBox: vi.fn() },
    nativeTheme: {},
    contextBridge: { exposeInMainWorld: vi.fn() },
    ipcRenderer: { send: vi.fn(), invoke: vi.fn(), on: vi.fn() },
    ipcMain: { handle: vi.fn(), on: ipcEvents.on, removeListener: vi.fn() },
    safeStorage: { isEncryptionAvailable: vi.fn(() => false), encryptString: vi.fn(), decryptString: vi.fn() },
  };

  return {
    electron,
    windows,
    views,
    ipcEvents,
    appEvents,
    menu,
    zoom: () => zoom,
    async becomeReady() {
      ready();
      await whenReady;
      await Promise.resolve();
    },
  };
}

type Stub = ReturnType<typeof createElectronStub>;

const originalLoad = Module._load;
const originalArgv = process.argv;
let stub: Stub;

function loadShellFile(file: string) {
  delete require.cache[file];
  return require(file);
}

async function startShell(argv: string[] = []) {
  process.argv = ["electron", ".", ...argv];
  loadShellFile(MAIN_PATH);
  await stub.becomeReady();
  const view = defined(stub.views[0], "stub.views[0]");
  return { win: defined(stub.windows[0], "stub.windows[0]"), view, page: view.webContents };
}

/** The application menu holds one submenu; the top bar opens the same items. */
function menuItem(label: string) {
  const [group] = defined(stub.menu.template, "stub.menu.template");
  const item = defined(group.submenu, "group.submenu").find((entry) => entry.label === label);
  expect(item, `${label} must exist`).toBeTruthy();
  return item as MenuEntry & { click: () => void };
}

beforeEach(() => {
  stub = createElectronStub();
  Module._load = function patchedLoad(request: string, ...rest: unknown[]) {
    if (request === "electron") return stub.electron;
    return originalLoad.call(this, request, ...rest);
  };
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  Module._load = originalLoad;
  process.argv = originalArgv;
  delete require.cache[MAIN_PATH];
  delete require.cache[PRELOAD_PATH];
  vi.restoreAllMocks();
});

describe("desktop shell window", () => {
  it("opens one isolated window on the production origin and nowhere else", async () => {
    const { view, page } = await startShell();

    expect(stub.windows).toHaveLength(1);
    expect(page.loadURL).toHaveBeenCalledTimes(1);
    expect(page.loadURL).toHaveBeenCalledWith(APP_ORIGIN);
    expect(view.options.webPreferences).toEqual({
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
    });
  });

  it("stays hidden until the page is ready, then shows and focuses", async () => {
    const { win } = await startShell();

    expect(win.options.show).toBe(false);
    expect(win.show).not.toHaveBeenCalled();
    win.events.emit("ready-to-show");
    expect(win.show).toHaveBeenCalledTimes(1);
    expect(win.focus).toHaveBeenCalledTimes(1);
  });

  it("shows the page under its own top bar, and alone in full screen", async () => {
    const { win, view } = await startShell();

    expect(win.options.title).toBe("ERP Warehouse");
    expect(win.webContents.loadFile).toHaveBeenCalledWith(path.join(DESKTOP_DIR, "frame", "bar.html"));
    expect(win.options.webPreferences).toMatchObject({ contextIsolation: true, nodeIntegration: false, sandbox: true });
    expect(view.setBounds).toHaveBeenLastCalledWith({ x: 0, y: 44, width: 1200, height: 756 });
    win.setFullScreen(true);
    win.events.emit("enter-full-screen");
    expect(view.setBounds).toHaveBeenLastCalledWith({ x: 0, y: 0, width: 1200, height: 800 });
  });

  it("takes clicks from its own top bar only", async () => {
    const { win, page } = await startShell();

    stub.ipcEvents.emit("frame:action", { sender: page }, "reload");
    stub.ipcEvents.emit("frame:action", { sender: win.webContents }, "anything else");
    expect(page.reload).not.toHaveBeenCalled();
    stub.ipcEvents.emit("frame:action", { sender: win.webContents }, "reload");
    expect(page.reload).toHaveBeenCalledTimes(1);
    stub.ipcEvents.emit("frame:action", { sender: win.webContents }, "menu");
    expect(stub.menu.popup).toHaveBeenCalledWith({ window: win });
  });

  it("does not open developer tools on a normal start", async () => {
    const { page } = await startShell();
    expect(page.openDevTools).not.toHaveBeenCalled();
  });

  it("opens developer tools when started with --dev", async () => {
    const { page } = await startShell(["--dev"]);
    expect(page.openDevTools).toHaveBeenCalledTimes(1);
  });
});

describe("desktop shell load failures", () => {
  it("shows the bundled offline page when the main page cannot load", async () => {
    const { view, page } = await startShell();

    view.events.emit("did-fail-load", {}, -106, "ERR_INTERNET_DISCONNECTED", APP_ORIGIN, true);

    expect(page.loadFile).toHaveBeenCalledTimes(1);
    expect(page.loadFile).toHaveBeenCalledWith(path.join(DESKTOP_DIR, "offline.html"));
  });

  it("ignores an aborted load, which is what a superseding navigation reports", async () => {
    const { view, page } = await startShell();

    view.events.emit("did-fail-load", {}, -3, "ERR_ABORTED", APP_ORIGIN, true);

    expect(page.loadFile).not.toHaveBeenCalled();
  });

  it("does not replace the running application when only an embedded frame fails", async () => {
    const { view, page } = await startShell();

    view.events.emit("did-fail-load", {}, -105, "ERR_NAME_NOT_RESOLVED", "https://maps.example.com/embed", false);

    expect(page.loadFile).not.toHaveBeenCalled();
  });
});

describe("desktop shell popups", () => {
  it.each([
    [`${APP_ORIGIN}/vouchers/print/12`, "allow"],
    [`${APP_ORIGIN}/`, "allow"],
  ])("allows a same-origin popup: %s", async (url, action) => {
    const { view } = await startShell();

    expect(defined(view.windowOpenHandler, "view.windowOpenHandler")({ url })).toEqual({ action });
    expect(stub.electron.shell.openExternal).not.toHaveBeenCalled();
  });

  it.each([
    "https://www.hmdinternationalgroup.com.example.net/login",
    "https://hmdinternationalgroup.com.evil.test/",
    "https://www.hmdinternationalgroup.com@evil.test/",
    "http://www.hmdinternationalgroup.com/",
    "https://www.hmdinternationalgroup.com:8443/",
    "https://example.com/",
  ])("hands a different web origin to the system browser and denies the popup: %s", async (url) => {
    const { view } = await startShell();

    expect(defined(view.windowOpenHandler, "view.windowOpenHandler")({ url })).toEqual({ action: "deny" });
    expect(stub.electron.shell.openExternal).toHaveBeenCalledTimes(1);
    expect(stub.electron.shell.openExternal).toHaveBeenCalledWith(url);
  });

  it.each([
    "file:///C:/Windows/System32/cmd.exe",
    "javascript:alert(1)",
    "ms-msdt:/id PCWDiagnostic",
    "smb://attacker.test/share",
    "data:text/html,<script>alert(1)</script>",
  ])("denies a non-web scheme without passing it to the operating system: %s", async (url) => {
    const { view } = await startShell();

    expect(defined(view.windowOpenHandler, "view.windowOpenHandler")({ url })).toEqual({ action: "deny" });
    expect(stub.electron.shell.openExternal).not.toHaveBeenCalled();
  });

  it.each(["", "not a url", "//missing-scheme"])("denies an unparseable popup target: %j", async (url) => {
    const { view } = await startShell();

    expect(defined(view.windowOpenHandler, "view.windowOpenHandler")({ url })).toEqual({ action: "deny" });
    expect(stub.electron.shell.openExternal).not.toHaveBeenCalled();
  });
});

describe("desktop shell in-window navigation", () => {
  function navigate(url: string) {
    const contents = emitter();
    stub.appEvents.emit("web-contents-created", {}, contents);
    const event = { preventDefault: vi.fn() };
    contents.emit("will-navigate", event, url);
    return event;
  }

  it.each([`${APP_ORIGIN}/factory/dispatch`, "https://hmdinternationalgroup.com/login"])(
    "lets the window navigate within the application hosts: %s",
    async (url) => {
      await startShell();

      const event = navigate(url);

      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(stub.electron.shell.openExternal).not.toHaveBeenCalled();
    }
  );

  it.each([
    "https://www.hmdinternationalgroup.com.example.net/login",
    "https://accounts.example.com/oauth",
    "http://example.com/",
  ])("blocks navigation to another host and opens it in the system browser: %s", async (url) => {
    await startShell();

    const event = navigate(url);

    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(stub.electron.shell.openExternal).toHaveBeenCalledWith(url);
  });

  it.each(["file:///etc/passwd", "ms-msdt:/id PCWDiagnostic", "javascript:alert(1)"])(
    "blocks navigation to a non-web scheme without passing it to the operating system: %s",
    async (url) => {
      await startShell();

      const event = navigate(url);

      expect(event.preventDefault).toHaveBeenCalledTimes(1);
      expect(stub.electron.shell.openExternal).not.toHaveBeenCalled();
    }
  );

  it("blocks a malformed navigation target instead of throwing in the main process", async () => {
    await startShell();

    let event: { preventDefault: ReturnType<typeof vi.fn> } | undefined;
    expect(() => {
      event = navigate("not a url");
    }).not.toThrow();

    expect(event?.preventDefault).toHaveBeenCalledTimes(1);
    expect(stub.electron.shell.openExternal).not.toHaveBeenCalled();
  });
});

describe("desktop shell lifecycle", () => {
  it("quits when the last window closes", async () => {
    await startShell();

    stub.appEvents.emit("window-all-closed");

    expect(stub.electron.app.quit).toHaveBeenCalledTimes(1);
  });

  it("recreates the window on activate only when none is open", async () => {
    await startShell();

    stub.appEvents.emit("activate");
    expect(stub.windows).toHaveLength(1);

    stub.windows.length = 0;
    stub.appEvents.emit("activate");
    expect(stub.windows).toHaveLength(1);
    expect(stub.views[0].webContents.loadURL).toHaveBeenCalledWith(APP_ORIGIN);
  });

  it("survives menu actions after the window has been closed", async () => {
    const { win, page } = await startShell();
    win.events.emit("closed");

    for (const label of ["Reload", "Force reload", "Zoom in", "Zoom out", "Reset zoom", "Full screen"]) {
      expect(() => menuItem(label).click(), label).not.toThrow();
    }
    expect(page.reload).not.toHaveBeenCalled();
    expect(page.setZoomFactor).not.toHaveBeenCalled();
  });
});

describe("desktop shell menu", () => {
  it("is one menu, without the offline items in an online-only build", async () => {
    await startShell();

    const [group, ...others] = defined(stub.menu.template, "stub.menu.template");
    expect(others).toEqual([]);
    const labels = defined(group.submenu, "group.submenu").flatMap((entry) => entry.label ?? []);
    expect(labels).toEqual([
      ...["Reload", "Force reload", "Zoom in", "Zoom out", "Reset zoom", "Full screen"],
      ...["Check for updates…", "Open in browser", "About ERP Warehouse", "Exit"],
    ]);
  });

  it("reloads, force-reloads and exits from the menu", async () => {
    const { page } = await startShell();

    menuItem("Reload").click();
    menuItem("Force reload").click();
    menuItem("Exit").click();

    expect(page.reload).toHaveBeenCalledTimes(1);
    expect(page.reloadIgnoringCache).toHaveBeenCalledTimes(1);
    expect(stub.electron.app.quit).toHaveBeenCalledTimes(1);
  });

  it("zooms in steps of 10% and never past 300%", async () => {
    await startShell();
    const zoomIn = menuItem("Zoom in");

    zoomIn.click();
    expect(stub.zoom()).toBeCloseTo(1.1, 5);

    for (let i = 0; i < 40; i += 1) zoomIn.click();
    expect(stub.zoom()).toBe(3);
  });

  it("zooms out in steps of 10% and never below 50%", async () => {
    await startShell();
    const zoomOut = menuItem("Zoom out");

    zoomOut.click();
    expect(stub.zoom()).toBeCloseTo(0.9, 5);

    for (let i = 0; i < 40; i += 1) zoomOut.click();
    expect(stub.zoom()).toBe(0.5);
  });

  it("resets zoom to 100%", async () => {
    await startShell();

    menuItem("Zoom in").click();
    menuItem("Reset zoom").click();

    expect(stub.zoom()).toBe(1);
  });

  it("toggles fullscreen on and off", async () => {
    const { win } = await startShell();
    const toggle = menuItem("Full screen");

    toggle.click();
    expect(win.setFullScreen).toHaveBeenLastCalledWith(true);
    toggle.click();
    expect(win.setFullScreen).toHaveBeenLastCalledWith(false);
  });

  it("shows the running version in About and opens the site", async () => {
    const { win } = await startShell();

    menuItem("About ERP Warehouse").click();
    menuItem("Open in browser").click();

    const [parent, options] = stub.electron.dialog.showMessageBox.mock.calls[0];
    expect(parent).toBe(win);
    expect(options.detail).toContain("Version: 9.9.9");
    expect(options.detail).toContain(APP_ORIGIN);
    expect(stub.electron.shell.openExternal).toHaveBeenCalledWith(APP_ORIGIN);
  });
});

describe("desktop preload bridge", () => {
  it("exposes only the platform and version, never an IPC or Node handle", () => {
    vi.stubGlobal("location", { hostname: "www.hmdinternationalgroup.com" });
    loadShellFile(PRELOAD_PATH);
    vi.unstubAllGlobals();

    const { exposeInMainWorld } = stub.electron.contextBridge;
    expect(exposeInMainWorld).toHaveBeenCalledTimes(1);
    const [name, api] = exposeInMainWorld.mock.calls[0];
    expect(name).toBe("electronAPI");
    expect(Object.keys(api).sort()).toEqual(["platform", "version"]);
    expect(api.platform).toBe(process.platform);
    expect(typeof api.version).toBe("string");
    for (const value of Object.values(api)) expect(typeof value).not.toBe("function");
  });
});
