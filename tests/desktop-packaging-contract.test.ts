/**
 * The desktop installer must contain every file the shell loads at runtime.
 *
 * electron-builder packages only what its `files` list names. main.js loads
 * preload.js, offline.html and the window icon by path, so a file left out of
 * that list builds a clean installer that fails on the user's machine: no
 * preload bridge, or a blank window instead of the offline page.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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

  it("packages the window's top bar and the offline windows with everything they load", () => {
    expect(included).toEqual(expect.arrayContaining(["frame/**/*", "offline/**/*"]));
    for (const page of ["frame/bar.html", "offline/connect.html", "offline/officePair.html"]) {
      const file = path.join(desktopDir, page);
      const loads = [...readFileSync(file, "utf8").matchAll(/(?:src|href)="([^"]+)"/g)].map(([, name]) => name);
      expect(loads.length).toBeGreaterThan(0);
      for (const name of loads) expect(existsSync(path.join(path.dirname(file), name)), `${page}: ${name}`).toBe(true);
    }
  });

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

  it("is on by itself where the build can, except when set up without it or in the office main PC's copy", () => {
    const { parseSettings } = require(path.join(desktopDir, "offline/settings.js")) as {
      parseSettings: (text: string, build: { bundled: boolean }) => { enabled: boolean };
    };
    const office = '"officePc":{"hosts":["192.168.1.5"],"port":5180,"code":"abc"}';
    const on = (text: string) => parseSettings(text, { bundled: true }).enabled;
    expect([on(""), on("{}"), on(`{"enabled":true,${office}}`)]).toEqual([true, true, true]);
    // The switch older versions had in the menu no longer keeps a PC without its copy.
    expect(on('{"enabled":false}')).toBe(true);
    expect([on('{"offlineCopy":false}'), on('{"offlineCopy":false,"enabled":true}'), on(`{${office}}`)]).toEqual([
      false,
      false,
      false,
    ]);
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
