import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { rewriteCssColorMix } from "../build/cssColorMixRewrite";
import { cssColorMixPlugin } from "../build/viteCssColorMixPlugin";

/** A stylesheet that uses the same color-mix() shapes the app's one-off stylesheets use. */
const sidebarCss = `
.nav { background: color-mix(in srgb, hsl(var(--primary)) 14%, transparent); }
.nav:hover { background: color-mix(in srgb, hsl(var(--sidebar-accent)) 72%, transparent); }
.nav:focus-visible { outline-color: color-mix(in srgb, hsl(var(--primary)) 30%, transparent); }
.panel { background: color-mix(in srgb, hsl(var(--sidebar)) 93%, #d5c2fa 7%); }
`;

describe("build-time color-mix rewrite", () => {
  it("turns mixes with transparent into slash-alpha hsl that html2canvas can parse", () => {
    expect(rewriteCssColorMix("color-mix(in srgb, hsl(var(--primary)) 30%, transparent)")).toBe(
      "hsl(var(--primary) / 0.3)"
    );
    expect(rewriteCssColorMix("color-mix(in srgb, hsl(var(--sidebar-accent)) 72%, transparent)")).toBe(
      "hsl(var(--sidebar-accent) / 0.72)"
    );
    expect(rewriteCssColorMix("color-mix(in srgb, transparent, hsl(var(--primary)) 14%)")).toBe(
      "hsl(var(--primary) / 0.14)"
    );
  });

  it("mixes literal colors in sRGB", () => {
    expect(rewriteCssColorMix("color-mix(in srgb, #ff0000 50%, #0000ff 50%)")).toBe("rgb(128, 0, 128)");
    expect(rewriteCssColorMix("color-mix(in srgb, red 40%, transparent)")).toBe("rgba(255, 0, 0, 0.4)");
  });

  it("keeps the dominant CSS variable when two theme tokens are mixed", () => {
    expect(rewriteCssColorMix("color-mix(in srgb, hsl(var(--sidebar)) 94%, hsl(var(--primary)) 6%)")).toBe(
      "hsl(var(--sidebar))"
    );
    expect(rewriteCssColorMix("color-mix(in srgb, hsl(var(--primary)) 74%, #173d8f)")).toBe("hsl(var(--primary))");
  });

  it("keeps the requested opacity when the colour is a bare CSS variable", () => {
    expect(rewriteCssColorMix("color-mix(in srgb, var(--card-accent) 18%, transparent)")).toBe(
      "rgb(from var(--card-accent) r g b / 0.18)"
    );
    expect(rewriteCssColorMix("color-mix(in srgb, transparent, var(--x) 27%)")).toBe("rgb(from var(--x) r g b / 0.27)");
    expect(rewriteCssColorMix("color-mix(in srgb, var(--x) 100%, transparent)")).toBe("var(--x)");
  });

  it("adds alpha to channel variables wrapped in rgb() and hsl()", () => {
    expect(rewriteCssColorMix("color-mix(in srgb, rgb(var(--card-accent-c)) 18%, transparent)")).toBe(
      "rgb(var(--card-accent-c) / 0.18)"
    );
    expect(rewriteCssColorMix("color-mix(in srgb, hsl(var(--pt-accent-c)) 48%, transparent)")).toBe(
      "hsl(var(--pt-accent-c) / 0.48)"
    );
  });

  it("keeps app stylesheets in shapes html2canvas can read after the rewrite", () => {
    const root = join(__dirname, "..", "client", "src");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (entry.name.endsWith(".css")) {
          const rewritten = rewriteCssColorMix(readFileSync(path, "utf8"));
          if (/\bfrom\s+var\(/.test(rewritten)) offenders.push(path.slice(root.length + 1));
        }
      }
    };
    walk(root);
    // A bare var() mixed with transparent becomes relative colour syntax, which screen capture cannot
    // parse. Use a channel variable instead: rgb(var(--x-c)) or hsl(var(--x-c)).
    expect(offenders).toEqual([]);
  });

  it("rewrites every color-mix() in a stylesheet", () => {
    expect(sidebarCss).toMatch(/color-mix\s*\(/i);
    const rewritten = rewriteCssColorMix(sidebarCss);
    expect(rewritten).not.toMatch(/color-mix\s*\(/i);
    expect(rewritten).toContain("hsl(var(--primary) / 0.14)");
    expect(rewritten).toContain("hsl(var(--sidebar-accent) / 0.72)");
    expect(rewritten).toContain("hsl(var(--primary) / 0.3)");
    expect(rewritten).toContain("hsl(var(--sidebar))");
  });

  it("leaves CSS without color-mix unchanged", () => {
    const css = ".card { background: hsl(var(--sidebar)); }";
    expect(rewriteCssColorMix(css)).toBe(css);
  });

  it("is wired as a Vite CSS transform so capture never sees color-mix at runtime", () => {
    const plugin = cssColorMixPlugin();
    const transform = plugin.transform;
    if (typeof transform !== "function") throw new Error("expected a transform hook");
    // The hook reads nothing from its plugin context or transform options.
    const context = {} as ThisParameterType<typeof transform>;
    const options = {} as Parameters<typeof transform>[2];

    expect(transform.call(context, "body{color:red}", "/app.css", options)).toBeNull();
    expect(
      transform.call(context, "body{color:color-mix(in srgb, red 50%, transparent)}", "/app.ts", options)
    ).toBeNull();

    const result = transform.call(
      context,
      "body{color:color-mix(in srgb, hsl(var(--primary)) 40%, transparent)}",
      "/client/src/styles/pos-shell.css",
      options
    );
    expect(result).toEqual({
      code: "body{color:hsl(var(--primary) / 0.4)}",
      map: null,
    });
  });
});
