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
import { createRequire } from "node:module";
import path from "node:path";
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
  it.each(["main.js", "mainMenu.js", "preload.js", "offline.html", "package.json"])(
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
    expect(excluded).toEqual(expect.arrayContaining(["node_modules/**/*", "dist/**/*", "scripts/**/*"]));
    expect(builderConfig.directories.output).toBe("dist");
  });

  it("needs no runtime dependencies, since node_modules is not packaged", () => {
    expect(manifest.dependencies).toEqual({});
    expect(Object.keys(manifest.devDependencies)).toEqual(expect.arrayContaining(["electron", "electron-builder"]));
  });

  it("keeps the Microsoft Store identity the published listing is bound to", () => {
    expect(builderConfig.appx.identityName).toBe("HassanDakik.HMDERPFACTORYSYSTEM");
    expect(builderConfig.appx.publisher).toBe("CN=3D500DA2-F04D-4D3C-A10F-89F31D7C393E");
    expect(builderConfig.appx.applicationId).toBe("HMDERPFactorySystem");
  });
});

/** The paths stage-local-server.mjs copies into the desktop app. */
function stagedPaths(): string[] {
  const source = readFileSync(path.join(desktopDir, "scripts/stage-local-server.mjs"), "utf8");
  const list = /for \(const item of \[([\s\S]*?)\]\)/.exec(source)?.[1] ?? "";
  return [...list.matchAll(/^\s*"([^"]+)",/gm)].map((match) => String(match[1]));
}

/** Every repository file the entry files reach through relative imports. */
function importedFiles(entries: string[]): string[] {
  const repo = path.resolve(desktopDir, "..");
  const seen = new Set<string>();
  const queue = [...entries];
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    const source = readFileSync(path.join(repo, file), "utf8");
    for (const match of source.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)["'](\.[^"']+)["']/g)) {
      queue.push(path.posix.join(path.posix.dirname(file), String(match[1])));
    }
  }
  return [...seen];
}

describe("desktop offline copy", () => {
  it("stages every file the sync agent and the migration runner import", () => {
    const staged = stagedPaths();
    expect(staged).toContain("dist");
    const files = importedFiles(["scripts/pc-sync/local/run-agent.mjs", "scripts/db/migrate.mjs"]);
    expect(files.length).toBeGreaterThan(10);
    expect(files.filter((file) => !staged.some((item) => file === item || file.startsWith(`${item}/`)))).toEqual([]);
  });

  it("packages the staged server's node_modules, which electron-builder otherwise leaves out", () => {
    const source = readFileSync(path.join(desktopDir, "electron-builder.config.js"), "utf8");
    expect(source).toContain('{ from: "build/erp-server/node_modules", to: "erp-server/node_modules" }');
  });

  it("creates the PC database as UTF-8 whatever the PC's language settings are", () => {
    const source = readFileSync(path.join(desktopDir, "offline/localMode.js"), "utf8");
    expect(source).toContain("'--encoding=UTF8'");
    expect(source).toContain("initdbFlags: INITDB_FLAGS");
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
    expect(labels({ available: true, enabled: true })).toContain("Connect this PC…");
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

  it("reports a problem before anything else", () => {
    expect(statusText({ problem: () => "PC_AGENT_STOPPED", status: () => ({ copyComplete: true }) })).toContain(
      "problem"
    );
    expect(statusText({ problem: () => null, status: () => ({ copyComplete: true }) })).toContain("ready");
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
      ];
      for (const item of paths) {
        mkdirSync(path.dirname(path.join(fixture, item)), { recursive: true });
        cpSync(path.join(repo, item), path.join(fixture, item), { recursive: true });
      }
      for (const item of [
        "migrations",
        "scripts/db",
        "scripts/pc-sync",
        "server/schema",
        "server/edge",
        "dist",
        "bin",
      ]) {
        mkdirSync(path.join(fixture, item), { recursive: true });
      }
      for (const item of [
        "server/lib/databaseSsl.mjs",
        "server/offline/pcSync/tablePolicy.mjs",
        "config/pc-sync-table-policy.json",
        "server/edge/customerCreateEnvelope.mjs",
        "server/edge/ensureCloudEventSchema.mjs",
        "server/edge/pcRecordMap.mjs",
      ]) {
        mkdirSync(path.dirname(path.join(fixture, item)), { recursive: true });
        writeFileSync(path.join(fixture, item), "");
      }
      const renderer = path.join(repo, "server/routes/factory/invoice-loading/reportPdf.ts");
      buildSync({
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
      // The patched deepmerge must be files on the user's PC, not npm's link to this machine.
      const patched = path.join(staged, "node_modules/deepmerge/package.json");
      expect(readFileSync(patched, "utf8")).toContain("@hmd-internal/secure-deepmerge");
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
