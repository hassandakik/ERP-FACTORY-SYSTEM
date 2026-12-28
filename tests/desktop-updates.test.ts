/**
 * Automatic updates of the Windows app: when a downloaded version may be
 * installed, and that the PC's database is closed first.
 */
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { createUpdates } = require(path.resolve(import.meta.dirname, "../desktop/updates.js")) as {
  createUpdates: (deps: unknown) => { start(): void; checkNow(): Promise<unknown> };
};

type Local = { enabled?: boolean; status?: { cloudSchema: string | null } | null; problem?: string | null };

class FakeUpdater extends EventEmitter {
  autoDownload = false;
  autoInstallOnAppQuit = true;
  checks = 0;
  constructor(private readonly calls: string[]) {
    super();
  }
  async checkForUpdates() {
    this.checks += 1;
    return { isUpdateAvailable: false, updateInfo: { version: "1.0.0" } };
  }
  quitAndInstall() {
    this.calls.push("install");
  }
}

function setup(local: Local, answer = 1) {
  const calls: string[] = [];
  const shown: string[] = [];
  const updater = new FakeUpdater(calls);
  const app = Object.assign(new EventEmitter(), { getVersion: () => "1.0.0" });
  const state = { enabled: true, status: { cloudSchema: "0001_a" }, problem: null, ...local };
  const updates = createUpdates({
    app,
    updater,
    localMode: {
      enabled: state.enabled,
      status: () => state.status,
      problem: () => state.problem,
      stop: async () => calls.push("database closed"),
    },
    dialog: {
      showMessageBox: async (_window: unknown, options: { message: string }) => {
        shown.push(options.message);
        return { response: answer };
      },
    },
    getMainWindow: () => ({}),
  });
  updates.start();
  const download = async (schemaVersion?: string) => {
    updater.emit("update-downloaded", { version: "1.1.0", vendor: { schemaVersion } });
    await new Promise((resolve) => setTimeout(resolve, 5));
  };
  return { app, updater, updates, calls, shown, state, download };
}

describe("installing a downloaded version", () => {
  it("closes the PC's database before the installer starts", async () => {
    const run = setup({}, 0);
    await run.download("0001_a");
    expect(run.shown).toEqual(["Version 1.1.0 is ready to install."]);
    expect(run.calls).toEqual(["database closed", "install"]);
  });

  it("otherwise installs when the app is closed, but not when the app restarts itself", async () => {
    const run = setup({});
    await run.download("0001_a");
    expect(run.calls).toEqual([]);
    expect(run.updater.autoInstallOnAppQuit).toBe(false); // app.exit() gives no before-quit
    run.app.emit("before-quit");
    expect(run.updater.autoInstallOnAppQuit).toBe(true);
  });

  it("waits while the cloud still has another database schema", async () => {
    const run = setup({});
    await run.download("0002_b");
    run.app.emit("before-quit");
    expect(run.shown).toEqual([]);
    expect(run.updater.autoInstallOnAppQuit).toBe(false);

    run.state.status = { cloudSchema: "0002_b" };
    await run.updates.checkNow();
    expect(run.shown).toEqual(["Version 1.1.0 is ready to install."]);
  });

  it("waits just after the start, until the offline copy has reported", async () => {
    const run = setup({ status: null });
    await run.download("0001_a");
    run.app.emit("before-quit");
    expect(run.shown).toEqual([]);
    expect(run.updater.autoInstallOnAppQuit).toBe(false);
  });

  it("never waits on a PC that works online only, or whose offline copy cannot start", async () => {
    for (const local of [{ enabled: false }, { status: null, problem: "PC_AGENT_START_FAILED" }]) {
      const run = setup(local);
      await run.download("0002_b");
      expect(run.shown).toHaveLength(1);
    }
  });
});

it("says so when there is nothing newer", async () => {
  const run = setup({});
  await run.updates.checkNow();
  expect(run.shown).toEqual(["You have the latest version."]);
});

describe("opening the app while its new version is still being installed", () => {
  const { INSTALLER, waitForInstaller } = require(
    path.resolve(import.meta.dirname, "../desktop/offline/installerRunning.js"),
  ) as {
    INSTALLER: string;
    waitForInstaller: (deps: {
      running: () => Promise<boolean>;
      pause: (ms: number) => Promise<void>;
      now: () => number;
    }) => Promise<void>;
  };

  async function waited(running: (time: number) => boolean) {
    let time = 0;
    await waitForInstaller({
      running: async () => running(time),
      pause: async (ms) => {
        time += ms;
      },
      now: () => time,
    });
    return time;
  }

  it("starts the PC database only once the installer has ended", async () => {
    expect(await waited((time) => time < 40_000)).toBe(40_000);
    expect(await waited(() => false)).toBe(0);
  });

  it("does not wait forever for an installer left open", async () => {
    expect(await waited(() => true)).toBe(5 * 60 * 1000);
  });

  it("looks for the installer by the name it is published under", () => {
    const config = require(path.resolve(import.meta.dirname, "../desktop/electron-builder.config.js")) as {
      nsis: { artifactName: string };
    };
    expect(config.nsis.artifactName.startsWith(`${INSTALLER}-`)).toBe(true);
  });
});
