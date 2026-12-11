/**
 * The named-chunk groups in vite.config.ts. A named group is all-or-nothing:
 * every module it captures loads with it. The former ui-vendor and form-vendor
 * groups made the login page load every Radix primitive and lucide icon used
 * anywhere in the app, plus react-hook-form and zod's locale catalogs.
 */
import { describe, expect, it } from "vitest";

type Group = {
  name: string;
  test: RegExp;
  priority?: number;
  entriesAware?: boolean;
};

async function chunkGroups(): Promise<Group[]> {
  const config = (await import("../vite.config")).default as {
    build: { rollupOptions: { output: { codeSplitting?: { groups?: Group[] } } } };
  };
  return config.build.rollupOptions.output.codeSplitting?.groups ?? [];
}

const groupFor = (groups: Group[], id: string) =>
  [...groups].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0)).find((group) => group.test.test(id))?.name;

describe("vite named chunk groups", () => {
  it("does not force UI kits or form libraries into one all-or-nothing chunk", async () => {
    const groups = await chunkGroups();
    expect(groups.length).toBeGreaterThan(0);
    for (const id of [
      "/repo/node_modules/@radix-ui/react-dialog/dist/index.mjs",
      "/repo/node_modules/@floating-ui/dom/dist/floating-ui.dom.mjs",
      "/repo/node_modules/lucide-react/dist/esm/icons/x.js",
      "/repo/node_modules/react-hook-form/dist/index.esm.mjs",
      "/repo/node_modules/@hookform/resolvers/zod/dist/zod.mjs",
      "/repo/node_modules/class-variance-authority/dist/index.mjs",
    ]) {
      expect(groupFor(groups, id), id).toBeUndefined();
    }
    expect(groups.map((group) => group.name)).not.toEqual(expect.arrayContaining(["ui-vendor"]));
    expect(groups.map((group) => group.name)).not.toEqual(expect.arrayContaining(["form-vendor"]));
  });

  it("splits zod by the chunks that use it", async () => {
    const zod = (await chunkGroups()).find((group) => group.name === "zod-vendor");
    expect(zod?.entriesAware).toBe(true);
  });

  it("gives React the highest priority so no lazy vendor group can capture it", async () => {
    const groups = await chunkGroups();
    const react = groups.find((group) => group.name === "react-vendor");
    expect(react).toBeDefined();
    expect(Math.max(...groups.map((group) => group.priority ?? 0))).toBe(react?.priority);
    expect(groupFor(groups, "/repo/node_modules/react/cjs/react.production.js")).toBe("react-vendor");
    expect(groupFor(groups, "/repo/node_modules/@fortune-sheet/react/dist/index.esm.js")).toBe("fortune-sheet-vendor");
    expect(groupFor(groups, "/repo/node_modules/exceljs/dist/exceljs.min.js")).toBe("exceljs-vendor");
  });
});
