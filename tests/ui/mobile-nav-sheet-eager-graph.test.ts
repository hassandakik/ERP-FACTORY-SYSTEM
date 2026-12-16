// @vitest-environment node
import { defined } from "@shared/defined";
import path from "node:path";
import { build, type Metafile } from "esbuild";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const NAV_SHEETS = ["ErpMobileNavSheet", "PropertiesMobileNavSheet"];
const TRANSLATOR = /client\/src\/components\/ApplicationInterfaceTranslator(Helpers)?\.tsx?$/;

/** Modules a sheet loads eagerly: its static-import closure, stopping at dynamic import(). */
async function eagerModules(sheet: string): Promise<string[]> {
  const result = await build({
    entryPoints: [path.join(ROOT, "client/src/components", `${sheet}.tsx`)],
    bundle: true,
    write: false,
    metafile: true,
    splitting: true,
    format: "esm",
    outdir: path.join(ROOT, ".esbuild-graph-probe"),
    packages: "external",
    alias: { "@": path.join(ROOT, "client/src"), "@shared": path.join(ROOT, "shared") },
    loader: { ".png": "empty", ".svg": "empty", ".css": "empty", ".json": "json" },
    logLevel: "silent",
  });
  const inputs: Metafile["inputs"] = result.metafile.inputs;
  const entry = Object.keys(inputs).find((key) => key.endsWith(`components/${sheet}.tsx`));
  const seen = new Set<string>();
  const queue = entry ? [entry] : [];
  while (queue.length) {
    const current = defined(queue.pop(), "queue.pop()");
    if (seen.has(current)) continue;
    seen.add(current);
    for (const edge of inputs[current]?.imports ?? []) {
      if (edge.kind === "import-statement" && !edge.external) queue.push(edge.path);
    }
  }
  return [...seen];
}

// The interface translator chunk is ~2.3 MB. The phone "More" sheets only need
// it to search translated page names, so they must not load it eagerly.
describe("mobile nav sheets load the interface translator on demand", () => {
  it.each(NAV_SHEETS)(
    "%s does not load the interface translator eagerly",
    async (sheet) => {
      const modules = await eagerModules(sheet);
      expect(modules.length).toBeGreaterThan(5);
      expect(modules.filter((module) => TRANSLATOR.test(module))).toEqual([]);
    },
    60_000
  );
});
