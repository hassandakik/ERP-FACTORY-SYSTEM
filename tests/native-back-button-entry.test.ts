import path from "node:path";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");

// The Android hardware Back button handler (client/src/lib/nativeBackButton.ts)
// must be wired from the app entry, and only loaded on demand.
describe("hardware Back button entry wiring", () => {
  it("loads the Back button handler from the app entry, on demand", async () => {
    // Parse main.tsx alone (every import external) and read its import edges.
    const result = await build({
      entryPoints: [path.join(root, "client/src/main.tsx")],
      bundle: true,
      write: false,
      metafile: true,
      format: "esm",
      logLevel: "silent",
      plugins: [
        {
          name: "entry-only",
          setup(pluginBuild) {
            pluginBuild.onResolve({ filter: /.*/ }, (args) =>
              args.kind === "entry-point" ? undefined : { path: args.path, external: true }
            );
          },
        },
      ],
    });
    const entry = Object.values(result.metafile.inputs).find((input) =>
      input.imports.some((edge) => edge.path === "./lib/nativeBackButton")
    );
    expect(entry?.imports.find((edge) => edge.path === "./lib/nativeBackButton")?.kind).toBe("dynamic-import");
  });
});
