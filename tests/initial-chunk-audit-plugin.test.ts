/**
 * The production build's startup-boundary gate: the initial-chunk audit plugin
 * fails the build when heavy libraries or deferred overlays reach the entry's
 * or an authenticated shell's static chunk graph, and passes (reporting each
 * graph's size) when they sit behind a dynamic import. The plugin is driven
 * with a synthetic Rollup bundle; vite.config.ts registers it for builds.
 */
import { describe, expect, it, vi } from "vitest";
import { initialChunkAuditPlugin } from "../build/viteInitialChunkAuditPlugin";

type Chunk = { name: string; isEntry?: boolean; imports?: string[]; modules: string[] };

function bundle(chunks: Record<string, Chunk>) {
  return Object.fromEntries(
    Object.entries(chunks).map(([fileName, chunk]) => [
      fileName,
      {
        type: "chunk",
        fileName,
        name: chunk.name,
        isEntry: chunk.isEntry ?? false,
        imports: chunk.imports ?? [],
        code: "x".repeat(2048),
        modules: Object.fromEntries(chunk.modules.map((id) => [id, {}])),
      },
    ])
  );
}

function run(chunks: Record<string, Chunk>) {
  const context = { error: vi.fn(), info: vi.fn(), emitFile: vi.fn() };
  const plugin = initialChunkAuditPlugin();
  (plugin.generateBundle as (this: unknown, options: unknown, bundle: unknown) => void).call(
    context,
    {},
    bundle(chunks)
  );
  return context;
}

describe("initial chunk audit plugin", () => {
  it("is a build-only plugin that the application build registers", async () => {
    expect(initialChunkAuditPlugin().apply).toBe("build");
    const config = (await import("../vite.config")).default as { plugins: unknown[] };
    const names = config.plugins.flat(Infinity as 1).map((plugin) => (plugin as { name?: string } | null)?.name);
    expect(names).toContain("erp-wave2-initial-chunk-audit");
  });

  it("fails the build when a heavy library is statically reachable from the entry", () => {
    const result = run({
      "index.js": { name: "index", isEntry: true, imports: ["vendor.js"], modules: ["/repo/client/src/main.tsx"] },
      "vendor.js": { name: "vendor", modules: ["/repo/node_modules/exceljs/dist/exceljs.js"] },
    });
    expect(result.error).toHaveBeenCalledTimes(1);
    expect(result.error.mock.calls[0][0]).toContain(
      "entry:index -> index.js -> vendor.js: /repo/node_modules/exceljs/dist/exceljs.js"
    );
  });

  it("fails the build when a deferred overlay is in an authenticated shell's static graph", () => {
    const result = run({
      "index.js": { name: "index", isEntry: true, modules: ["/repo/client/src/main.tsx"] },
      "shell.js": {
        name: "ErpShell",
        imports: ["chat.js"],
        modules: ["/repo/client/src/app/ErpShell.tsx"],
      },
      "chat.js": { name: "chat", modules: ["/repo/client/src/components/ChatWidget.tsx"] },
    });
    expect(result.error).toHaveBeenCalledTimes(1);
    expect(result.error.mock.calls[0][0]).toContain("shell:ErpShell -> shell.js -> chat.js");
  });

  it("fails the build when the Drizzle schema is in an authenticated shell's static graph", () => {
    const result = run({
      "index.js": { name: "index", isEntry: true, modules: ["/repo/client/src/main.tsx"] },
      "shell.js": { name: "ErpShell", imports: ["schema.js"], modules: ["/repo/client/src/app/ErpShell.tsx"] },
      "schema.js": { name: "schema", modules: ["/repo/shared/schema/common.ts"] },
    });
    expect(result.error).toHaveBeenCalledTimes(1);
    expect(result.error.mock.calls[0][0]).toContain(
      "shell:ErpShell -> shell.js -> schema.js: /repo/shared/schema/common.ts"
    );
  });

  it.each(["backendMessagesPhase7Translations.json", "wave8ReleaseTranslations.json"])(
    "keeps the deferred translator catalog %s out of startup",
    (catalog) => {
      const catalogPath = `/repo/client/src/i18n/data/${catalog}`;
      const chunks = {
        "index.js": { name: "index", isEntry: true, modules: ["/repo/client/src/main.tsx"] },
        "shell.js": { name: "ErpShell", modules: ["/repo/client/src/app/ErpShell.tsx"] },
        "translator.js": {
          name: "ApplicationInterfaceTranslator",
          imports: ["catalog.js"],
          modules: ["/repo/client/src/components/ApplicationInterfaceTranslator.tsx"],
        },
        "catalog.js": { name: "interface-translator-catalogs", modules: [catalogPath] },
      };
      expect(run(chunks).error).not.toHaveBeenCalled();
      const leaked = run({
        ...chunks,
        "shell.js": { ...chunks["shell.js"], imports: ["catalog.js"] },
      });
      expect(leaked.error).toHaveBeenCalledTimes(1);
      expect(leaked.error.mock.calls[0][0]).toContain(`shell:ErpShell -> shell.js -> catalog.js: ${catalogPath}`);
    }
  );

  it("keeps the complete release history off the authenticated startup graph", () => {
    const chunks = {
      "index.js": { name: "index", isEntry: true, modules: ["/repo/client/src/main.tsx"] },
      "shell.js": { name: "PropertiesShell", modules: ["/repo/client/src/app/PropertiesShell.tsx"] },
      "history.js": {
        name: "ReleaseHistoryList",
        modules: ["/repo/client/src/components/sidebar/ReleaseHistoryList.tsx", "/repo/client/src/lib/releaseHistory.json"],
      },
    };
    expect(run(chunks).error).not.toHaveBeenCalled();
    const leaked = run({ ...chunks, "shell.js": { ...chunks["shell.js"], imports: ["history.js"] } });
    expect(leaked.error).toHaveBeenCalledTimes(1);
    expect(leaked.error.mock.calls[0][0]).toContain("releaseHistory.json");
  });

  it("passes, and reports the static graph size, when heavy code is only dynamically imported", () => {
    const result = run({
      "index.js": { name: "index", isEntry: true, imports: ["shared.js"], modules: ["/repo/client/src/main.tsx"] },
      "shared.js": { name: "shared", modules: ["/repo/client/src/lib/utils.ts"] },
      // Reached only through import(): not in any static graph.
      "excel.js": { name: "excel", modules: ["/repo/node_modules/exceljs/dist/exceljs.js"] },
    });
    expect(result.error).not.toHaveBeenCalled();
    expect(result.info).toHaveBeenCalledWith("[wave2] entry:index static graph: 2 chunk(s), ~4 KiB JS");
    const [asset] = result.emitFile.mock.calls[0];
    expect(asset).toMatchObject({ type: "asset", fileName: "wave2-initial-chunk-audit.json" });
    expect(JSON.parse(asset.source).report).toEqual([
      { label: "entry:index", entryFile: "index.js", staticChunkCount: 2, staticJsKiB: 4, violations: [] },
    ]);
  });
});
