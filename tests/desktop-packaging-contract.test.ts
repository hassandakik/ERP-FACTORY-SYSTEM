/**
 * The desktop installer must contain every file the shell loads at runtime.
 *
 * electron-builder packages only what its `files` list names. main.js loads
 * preload.js, offline.html and the window icon by path, so a file left out of
 * that list builds a clean installer that fails on the user's machine: no
 * preload bridge, or a blank window instead of the offline page.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { buildSync } from "esbuild";
import { createRequire, isBuiltin } from "node:module";
import path from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const desktopDir = path.resolve(import.meta.dirname, "../desktop");
const builderConfig = require(path.join(desktopDir, "electron-builder.config.js")) as {
  files: string[];
  directories: { output: string };
  win: { icon: string };
  appx: { identityName: string; publisher: string; applicationId: string };
};
const manifest = require(path.join(desktopDir, "package.json")) as {
  main: string;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};

const included = builderConfig.files.filter((entry) => !entry.startsWith("!"));
const excluded = builderConfig.files.filter((entry) => entry.startsWith("!")).map((entry) => entry.slice(1));

describe("desktop installer contents", () => {
  it.each(["main.js", "mainMenu.js", "updates.js", "preload.js", "offline.html", "package.json"])(
    "packages %s, and it exists",
    (file) => {
      expect(included).toContain(file);
      expect(existsSync(path.join(desktopDir, file))).toBe(true);
    }
  );

  it("starts from the packaged main process file", () => {
    expect(manifest.main).toBe("main.js");
    expect(included).toContain(manifest.main);
  });

  it("packages the generated icons the window and the installer use", () => {
    expect(included).toContain("icons/**/*");
    expect(builderConfig.win.icon).toBe("icons/icon.ico");
  });

  it("keeps build output and build tooling out of the installer", () => {
    expect(excluded).toEqual(expect.arrayContaining(["dist/**/*", "scripts/**/*"]));
    expect(builderConfig.directories.output).toBe("dist");
  });

  it("packages the updater as its only runtime dependency", () => {
    expect(Object.keys(manifest.dependencies)).toEqual(["electron-updater"]);
    expect(Object.keys(manifest.devDependencies)).toEqual(expect.arrayContaining(["electron", "electron-builder"]));
  });

  it("keeps the Microsoft Store identity the published listing is bound to", () => {
    expect(builderConfig.appx.identityName).toBe("HassanDakik.HMDERPFACTORYSYSTEM");
    expect(builderConfig.appx.publisher).toBe("CN=3D500DA2-F04D-4D3C-A10F-89F31D7C393E");
    expect(builderConfig.appx.applicationId).toBe("HMDERPFactorySystem");
  });
});

describe("desktop offline copy", () => {
  it("packages the staged server's node_modules, which electron-builder otherwise leaves out", () => {
    const fixture = mkdtempSync(path.join(tmpdir(), "erp-desktop-config-"));
    try {
      for (const file of ["electron-builder.config.js", "package.json"]) {
        cpSync(path.join(desktopDir, file), path.join(fixture, file));
      }
      mkdirSync(path.join(fixture, "build/erp-server"), { recursive: true });
      const config = require(path.join(fixture, "electron-builder.config.js")) as { extraResources: unknown[] };
      expect(config.extraResources).toEqual([
        { from: "build/erp-server", to: "erp-server" },
        expect.objectContaining({ from: "build/erp-server/node_modules", to: "erp-server/node_modules" }),
      ]);
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });

  it("tells the updater which database schema the version works with", () => {
    const fixture = mkdtempSync(path.join(tmpdir(), "erp-desktop-schema-"));
    try {
      for (const file of ["electron-builder.config.js", "package.json"]) {
        cpSync(path.join(desktopDir, file), path.join(fixture, file));
      }
      const migrations = path.join(fixture, "build/erp-server/migrations");
      mkdirSync(path.join(migrations, "manifest"), { recursive: true });
      for (const file of ["0009_old.sql", "0010_new.sql"]) writeFileSync(path.join(migrations, file), "");
      const config = require(path.join(fixture, "electron-builder.config.js")) as { win: { releaseInfo: unknown } };
      expect(config.win.releaseInfo).toEqual({ vendor: { schemaVersion: "0010_new" } });
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });

  it("creates the PC database as UTF-8 and reachable from this PC only", () => {
    const { databaseOptions } = require(path.join(desktopDir, "offline/databaseOptions.js")) as {
      databaseOptions: (input: unknown) => { initdbFlags: string[]; postgresFlags: string[]; port: number };
    };
    const options = databaseOptions({ databaseDir: "/data", password: "p", port: 55439 });
    expect(options.initdbFlags).toEqual(expect.arrayContaining(["--encoding=UTF8", "--builtin-locale=C.UTF-8"]));
    expect(options.postgresFlags).toEqual(["-c", "listen_addresses=127.0.0.1"]);
    expect(options.port).toBe(55439);
  });
});

describe("the offline copy menu", () => {
  const { offlineCopyMenu } = require(path.join(desktopDir, "offline/menu.js")) as {
    offlineCopyMenu: (context: unknown) => { submenu: { label?: string; checked?: boolean }[] }[];
  };
  const labels = (localMode: unknown) =>
    offlineCopyMenu({ localMode }).flatMap((menu) => menu.submenu.map((item) => item.label));

  it("is absent from an online-only build and starts as one switch", () => {
    expect(labels({ available: false, enabled: false })).toEqual([]);
    expect(labels({ available: true, enabled: false })).toEqual(["Use this PC offline"]);
    expect(labels({ available: true, enabled: true })).toContain("Status…");
  });
});

describe("working in the offline copy", () => {
  it("saves work as soon as the copy is on, unless the PC is set to view only", () => {
    const { parseSettings } = require(path.join(desktopDir, "offline/settings.js")) as {
      parseSettings: (text: string) => { enabled: boolean; entries: boolean };
    };
    expect(parseSettings('{"enabled":true}')).toMatchObject({ enabled: true, entries: true });
    expect(parseSettings('{"enabled":true,"entries":false}')).toMatchObject({ enabled: true, entries: false });
    for (const text of ["", "null", '{"entries":true}'])
      expect(parseSettings(text)).toMatchObject({ enabled: false, entries: false });
  });

  it("is on by itself where the build can, except when turned off or in the office main PC's copy", () => {
    const { parseSettings } = require(path.join(desktopDir, "offline/settings.js")) as {
      parseSettings: (text: string, build: { bundled: boolean }) => { enabled: boolean };
    };
    const office = '"officePc":{"hosts":["192.168.1.5"],"port":5180,"code":"abc"}';
    const on = (text: string) => parseSettings(text, { bundled: true }).enabled;
    expect([on(""), on("{}"), on(`{"enabled":true,${office}}`)]).toEqual([true, true, true]);
    expect([on('{"enabled":false}'), on(`{${office}}`)]).toEqual([false, false]);
  });

  function openPage(hostname: string) {
    const stopped: string[] = [];
    class Navigator {
      get onLine() {
        return false;
      }
    }
    const page = {
      Navigator,
      navigator: new Navigator(),
      location: { hostname },
      process: { platform: "win32", env: {} },
      window: {
        addEventListener: (type: string, listener: (event: unknown) => void) =>
          listener({ stopImmediatePropagation: () => stopped.push(type) }),
      },
      require: () => ({
        contextBridge: {
          exposeInMainWorld: () => undefined,
          executeInMainWorld: ({ func }: { func: () => void }) => func(),
        },
      }),
    };
    const preload = buildSync({
      entryPoints: [path.join(desktopDir, "preload.js")],
      bundle: true,
      platform: "node",
      external: ["electron"],
      write: false,
    });
    runInNewContext(preload.outputFiles[0].text, page);
    return { onLine: page.navigator.onLine, stopped };
  }

  it("keeps the PC's own pages working when Windows reports no network", () => {
    expect(openPage("127.0.0.1")).toEqual({ onLine: true, stopped: ["offline"] });
    expect(openPage("www.hmdinternationalgroup.com")).toEqual({ onLine: false, stopped: [] });
  });
});

describe("turning the offline copy on and off", () => {
  const { toggleOfflineUse, statusText } = require(path.join(desktopDir, "offline/toggle.js")) as {
    toggleOfflineUse: (deps: unknown) => Promise<boolean>;
    statusText: (localMode: unknown) => string;
  };

  function run(mode: Record<string, unknown>, response: number) {
    const calls: string[] = [];
    const localMode = {
      enabled: false,
      entries: false,
      everConnected: () => true,
      status: () => null,
      setEnabled: (on: boolean) => calls.push(`save ${on}`),
      stop: async () => calls.push("stop"),
      ...mode,
    };
    const app = { relaunch: () => calls.push("relaunch"), exit: () => calls.push("exit") };
    const dialog = { showMessageBox: async () => ({ response }) };
    return toggleOfflineUse({ app, dialog, localMode, getMainWindow: () => null }).then(() => calls);
  }

  it("saves the choice and stops the local database before restarting", async () => {
    expect(await run({}, 0)).toEqual(["save true", "stop", "relaunch", "exit"]);
    expect(await run({ enabled: true }, 0)).toEqual(["save false", "stop", "relaunch", "exit"]);
  });

  it("changes nothing when cancelled", async () => {
    expect(await run({}, 1)).toEqual([]);
  });

  it("stays on while entries may not have reached the cloud", async () => {
    const waiting = { outbox: [{ status: "pending", count: 2 }], conflicts: [] };
    expect(await run({ enabled: true, entries: true, status: () => waiting }, 0)).toEqual([]);
    expect(await run({ enabled: true, entries: true }, 0)).toEqual([]);
  });

  it("can be turned off again before the PC was ever connected", async () => {
    const calls = await run({ enabled: true, entries: true, everConnected: () => false }, 0);
    expect(calls).toEqual(["save false", "stop", "relaunch", "exit"]);
  });

  it("reports a problem before anything else", () => {
    expect(statusText({ problem: () => "PC_AGENT_STOPPED", status: () => ({ copyComplete: true }) })).toContain(
      "problem"
    );
    expect(statusText({ problem: () => null, status: () => ({ copyComplete: true }) })).toContain("ready");
    const during = { problem: () => null, status: () => null, progress: () => ({ done: 45, total: 590 }) };
    expect(statusText(during)).toContain("45 of 590");
    expect(statusText({ problem: () => "PC_SYNC_CLOUD_REFUSED", status: () => ({ needsLogin: true }) })).toContain(
      "Sign in to the ERP"
    );
    expect(
      statusText({ problem: () => "PC_SYNC_TWO_FACTOR_REQUIRED", status: () => ({ needsLogin: true }) })
    ).toContain("two-step");
    expect(statusText({ problem: () => "OFFLINE_PC_SYNC_DISABLED", status: () => null })).toContain("does not offer");
  });
});

describe("when the cloud cannot be reached", () => {
  const { createCloudWatch } = require("../desktop/offline/cloudWatch.js");
  const cloudUrl = "https://cloud.example";
  const localUrl = "http://127.0.0.1:5179";

  function watchFixture({ online = false, ready = true, response = 1 } = {}) {
    const state = { online, ready, url: `${cloudUrl}/sales` };
    const showMessageBox = vi.fn(async () => ({ response }));
    const watch = createCloudWatch({
      cloudUrl,
      copy: { enabled: () => true, ready: () => state.ready, url: () => localUrl, refresh: async () => state.ready },
      getMainWindow: () => ({
        webContents: { getURL: () => state.url },
        loadURL: (url: string) => {
          state.url = url;
        },
      }),
      dialog: { showMessageBox },
      probe: async () => {
        if (!state.online) throw new Error("ERR_INTERNET_DISCONNECTED");
      },
    });
    return { state, showMessageBox, watch };
  }

  it("moves a page opened without internet to the PC's copy, also when the copy is ready later", async () => {
    const now = watchFixture();
    await now.watch.opened();
    expect(now.state.url).toBe(localUrl);

    const later = watchFixture({ ready: false });
    await later.watch.opened();
    expect(later.state.url).toBe(`${cloudUrl}/sales`);
    later.state.ready = true;
    await later.watch.copyReady();
    expect(later.state.url).toBe(localUrl);
  });

  it("stays on the cloud while it answers", async () => {
    const { state, showMessageBox, watch } = watchFixture({ online: true });
    await watch.opened();
    await watch.copyReady();
    await watch.check();
    await watch.check();
    expect(state.url).toBe(`${cloudUrl}/sales`);
    expect(showMessageBox).not.toHaveBeenCalled();
  });

  it("asks once per outage before replacing a page in use, and respects the answer", async () => {
    const stay = watchFixture();
    for (let i = 0; i < 4; i += 1) await stay.watch.check();
    expect(stay.showMessageBox).toHaveBeenCalledTimes(1);
    expect(stay.state.url).toBe(`${cloudUrl}/sales`);
    stay.state.online = true;
    await stay.watch.check();
    stay.state.online = false;
    await stay.watch.check();
    await stay.watch.check();
    expect(stay.showMessageBox).toHaveBeenCalledTimes(2);

    const move = watchFixture({ response: 0 });
    await move.watch.check();
    expect(move.state.url).toBe(`${cloudUrl}/sales`);
    await move.watch.check();
    expect(move.state.url).toBe(localUrl);
  });
});

describe("desktop local server staged assets", () => {
  it("renders a loading report from the staged working directory with packaged fonts", () => {
    const repo = path.resolve(desktopDir, "..");
    const fixture = mkdtempSync(path.join(tmpdir(), "erp-desktop-loading-pdf-"));
    try {
      const paths = [
        "desktop/scripts/stage-local-server.mjs",
        "package.json",
        "package-lock.json",
        "server/fonts/loading-report",
        "vendor/secure-deepmerge",
        "scripts/db",
        "scripts/pc-sync",
        "server/schema",
        "server/edge",
        "server/lib/databaseSsl.mjs",
        "server/offline/pcLocal/peopleSessions.mjs",
        "server/offline/pcSync/tablePolicy.mjs",
        "config/pc-sync-table-policy.json",
      ];
      for (const item of paths) {
        mkdirSync(path.dirname(path.join(fixture, item)), { recursive: true });
        cpSync(path.join(repo, item), path.join(fixture, item), { recursive: true });
      }
      for (const item of ["migrations", "dist", "bin"]) {
        mkdirSync(path.join(fixture, item), { recursive: true });
      }
      const renderer = path.join(repo, "server/routes/factory/invoice-loading/reportPdf.ts");
      const built = buildSync({
        metafile: true,
        stdin: {
          contents: `
            import { renderSessionLoadingReportPdf } from ${JSON.stringify(renderer)};
            const pdf = await renderSessionLoadingReportPdf({
              pdfTitle: "Loading report",
              session: { id: 7, invoiceId: 15, status: "OPEN", notes: "Café · 货品" },
              sessionBales: [],
              remainingBales: [],
            });
            process.stdout.write(pdf);
          `,
          resolveDir: repo,
        },
        outfile: path.join(fixture, "dist/index.js"),
        tsconfig: path.join(repo, "tsconfig.json"),
        platform: "node",
        format: "esm",
        bundle: true,
        packages: "external",
      });
      writeFileSync(path.join(fixture, "dist/server-build-meta.json"), JSON.stringify(built.metafile));
      // The staging script normally provisions npm packages for the target OS.
      // Stub npm so this packaging regression runs offline and tests its real copy allowlist.
      const windows = process.platform === "win32";
      writeFileSync(
        path.join(fixture, "bin", windows ? "npm.cmd" : "npm"),
        windows ? "@exit /b 0\r\n" : "#!/bin/sh\nexit 0\n",
        { mode: 0o755 }
      );
      const pathKey = Object.keys(process.env).find((key) => key.toUpperCase() === "PATH") || "PATH";
      execFileSync(process.execPath, [path.join(fixture, "desktop/scripts/stage-local-server.mjs")], {
        env: { ...process.env, [pathKey]: [path.join(fixture, "bin"), process.env[pathKey]].join(path.delimiter) },
        stdio: "pipe",
      });
      const staged = path.join(fixture, "desktop", "build", "erp-server");
      // Only what the server loads is installed on the PC; screen-building packages are not.
      const { dependencies } = require(path.join(staged, "package.json")) as { dependencies: Record<string, string> };
      expect(Object.keys(dependencies)).toContain("pdfkit");
      expect(Object.keys(dependencies)).not.toContain("react");
      // Bundling follows every import, so a file that was not staged fails here.
      const bundled = buildSync({
        metafile: true,
        entryPoints: ["scripts/pc-sync/local/run-agent.mjs", "scripts/db/migrate.mjs"],
        absWorkingDir: staged,
        outdir: "unused",
        write: false,
        platform: "node",
        format: "esm",
        bundle: true,
        packages: "external",
        logLevel: "silent",
      });
      expect(bundled.errors).toEqual([]);
      const imported = Object.values(bundled.metafile.outputs).flatMap((output) => output.imports);
      const packages = imported.map((entry) => entry.path).filter((name) => !isBuiltin(name));
      expect(packages).toContain("pg");
      expect(packages.filter((name) => !(name in dependencies))).toEqual([]);
      // The patched deepmerge must be files on the user's PC, not npm's link to this machine.
      const patched = path.join(staged, "node_modules/deepmerge/package.json");
      expect((require(patched) as { name: string }).name).toBe("@hmd-internal/secure-deepmerge");
      rmSync(path.join(staged, "node_modules"), { recursive: true });
      symlinkSync(path.join(repo, "node_modules"), path.join(staged, "node_modules"), "junction");
      const pdf = execFileSync(process.execPath, ["dist/index.js"], { cwd: staged, stdio: "pipe" });
      expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
      expect(existsSync(path.join(staged, "server/fonts/loading-report/DejaVu-LICENSE.txt"))).toBe(true);
      expect(existsSync(path.join(staged, "server/fonts/loading-report/NotoSansCJK-LICENSE.txt"))).toBe(true);
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  });
});
