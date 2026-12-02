/**
 * The Factory theme stylesheet (client/src/styles/factory-unified-theme.css,
 * with its imported palettes) applied in jsdom: it recolours the blue/violet
 * families to the Factory hue only while the document is in the Factory shell
 * (data-app-shell="factory"), leaves the ERP and Properties shells on the
 * default palette (the Container Loading stripes included), and the Factory
 * shell hook switches the document into and out of Factory mode.
 */
import fs from "node:fs";
import path from "node:path";
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useDocumentAppShell } from "@/hooks/use-document-app-shell";

const STYLES = path.resolve("client/src/styles");

/** The theme with its @import lines replaced by the imported files. */
function themeCss(): string {
  return fs
    .readFileSync(path.join(STYLES, "factory-unified-theme.css"), "utf8")
    .replace(/@import\s+"\.\/([^"]+)";/g, (_line, file: string) => fs.readFileSync(path.join(STYLES, file), "utf8"));
}

const rootValue = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

afterEach(() => {
  delete document.documentElement.dataset.appShell;
  document.head.innerHTML = "";
});

describe("Factory unified theme", () => {
  it("recolours the brand families to the Factory hue only in the Factory shell", () => {
    const style = document.createElement("style");
    style.textContent = themeCss();
    document.head.appendChild(style);

    for (const shell of ["erp", "properties"]) {
      document.documentElement.dataset.appShell = shell;
      expect(rootValue("--factory-hue"), shell).toBe("");
      expect(rootValue("--color-blue-600"), shell).toBe("");
    }

    const stripes = document.createElement("div");
    stripes.className = "factory-container-stripes";
    document.body.appendChild(stripes);
    expect(getComputedStyle(stripes).backgroundImage).not.toContain("--factory-hue");

    document.documentElement.dataset.appShell = "factory";
    expect(rootValue("--factory-hue")).toBe("217");
    // Container Loading artwork follows the Factory hue too.
    expect(getComputedStyle(stripes).backgroundImage).toMatch(
      /repeating-linear-gradient\(\s*90deg,\s*hsl\(var\(--factory-hue\)/
    );
    stripes.remove();
    for (const family of ["blue", "indigo", "purple", "violet", "sky", "fuchsia"]) {
      expect(rootValue(`--color-${family}-600`), family).toBe("var(--factory-color-600)");
    }
  });

  it("puts the document into Factory mode while the Factory shell is mounted", () => {
    const { unmount } = renderHook(() => useDocumentAppShell("factory"));
    expect(document.documentElement.dataset.appShell).toBe("factory");
    unmount();
    expect(document.documentElement.dataset.appShell).toBeUndefined();
  });
});
