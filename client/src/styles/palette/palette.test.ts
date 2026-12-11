/**
 * The one-off stylesheets in client/src/styles take their fixed colours from the family palettes in
 * this folder instead of inline hex or rgb() literals. Literals inside color-mix() and url() stay
 * inline: build/cssColorMixRewrite.ts resolves color-mix() at build time and needs real values.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postcss from "postcss";
import { describe, expect, it } from "vitest";

const projectRoot = process.cwd();
const stylesDir = join(projectRoot, "client/src/styles");
const paletteDir = join(stylesDir, "palette");
const families = ["pos", "christmas", "shell"] as const;
type Family = (typeof families)[number];

const shellFiles = new Set(["premium-shell-navigation.css", "erp-unified-theme.css", "properties-unified-pages.css"]);
const familyOf = (file: string): Family | null =>
  file.startsWith("pos-") ? "pos" : file.startsWith("christmas-") ? "christmas" : shellFiles.has(file) ? "shell" : null;

const stylesheets = readdirSync(stylesDir).filter((file) => file.endsWith(".css"));
const tokenPattern = /--(pos|christmas|shell)-[0-9a-f]{6}(?:-a\d{3})?/g;
const literalPattern = /#[0-9a-f]{3,8}\b|\brgba?\(/i;

/** Drops the arguments of url() and color-mix(), where literal colours are allowed. */
function withoutExemptFunctions(value: string): string {
  let result = value;
  for (;;) {
    const match = /\b(?:url|color-mix)\(/i.exec(result);
    if (!match) return result;
    let depth = 0;
    let end = match.index + match[0].length - 1;
    for (; end < result.length; end += 1) {
      if (result[end] === "(") depth += 1;
      if (result[end] === ")" && --depth === 0) break;
    }
    result = `${result.slice(0, match.index)}EXEMPT${result.slice(end + 1)}`;
  }
}

function declarationValues(css: string): string[] {
  const values: string[] = [];
  postcss.parse(css).walkDecls((decl) => {
    values.push(decl.value);
  });
  return values;
}

function paletteTokens(family: Family): Map<string, string> {
  const tokens = new Map<string, string>();
  postcss.parse(readFileSync(join(paletteDir, `${family}.css`), "utf8")).walkDecls((decl) => {
    tokens.set(decl.prop, decl.value);
  });
  return tokens;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe("one-off stylesheet palettes", () => {
  it("keeps hex and rgb() literals out of the one-off stylesheets", () => {
    const offenders = stylesheets.flatMap((file) =>
      declarationValues(readFileSync(join(stylesDir, file), "utf8"))
        .map(withoutExemptFunctions)
        .filter((value) => literalPattern.test(value))
        .map((value) => `${file}: ${value}`)
    );
    expect(offenders).toEqual([]);
  });

  it("uses only tokens from the stylesheet's own family palette, and every token is used", () => {
    const used = new Map<Family, Set<string>>(families.map((family) => [family, new Set()]));
    for (const file of stylesheets) {
      const css = readFileSync(join(stylesDir, file), "utf8");
      for (const [token, family] of css.matchAll(tokenPattern)) {
        expect(familyOf(file), `${file} uses ${token}`).toBe(family);
        used.get(family as Family)?.add(token);
      }
    }
    for (const family of families) {
      const defined = paletteTokens(family);
      expect(
        [...(used.get(family) ?? [])].filter((token) => !defined.has(token)),
        `${family} undefined`
      ).toEqual([]);
      expect(
        [...defined.keys()].filter((token) => !used.get(family)?.has(token)),
        `${family} unused`
      ).toEqual([]);
    }
  });

  it("names each token after its colour", () => {
    for (const family of families) {
      for (const [token, value] of paletteTokens(family)) {
        const match = /^--[a-z]+-([0-9a-f]{6})(?:-a(\d{3}))?$/.exec(token);
        expect(match, token).not.toBeNull();
        const [, hex, alpha] = match ?? [];
        const rgb = value.startsWith("#")
          ? value.length <= 5
            ? [...value.slice(1, 4)].map((c) => Number.parseInt(c + c, 16))
            : [1, 3, 5].map((at) => Number.parseInt(value.slice(at, at + 2), 16))
          : (value.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
        expect(rgb.map((channel) => channel.toString(16).padStart(2, "0")).join(""), token).toBe(hex);
        const valueAlpha = value.startsWith("#")
          ? value.length === 5 || value.length === 9
            ? Number.parseInt(value.length === 5 ? value[4] + value[4] : value.slice(7), 16) / 255
            : 1
          : Number((value.match(/[\d.]+/g) ?? [])[3] ?? 1);
        expect(Math.round(valueAlpha * 1000), token).toBe(alpha === undefined ? 1000 : Number(alpha));
      }
    }
  });

  it("loads each family palette wherever that family's stylesheets are imported", () => {
    const missing: string[] = [];
    for (const path of sourceFiles(join(projectRoot, "client/src"))) {
      const source = readFileSync(path, "utf8");
      for (const [, file] of source.matchAll(/import "@\/styles\/([a-z0-9-]+\.css)";/g)) {
        const family = familyOf(file);
        const css = readFileSync(join(stylesDir, file), "utf8");
        if (family === null || !new RegExp(tokenPattern.source).test(css)) continue;
        const paletteImport = `import "@/styles/palette/${family}.css";`;
        const at = source.indexOf(paletteImport);
        if (at === -1 || at > source.indexOf(`import "@/styles/${file}";`)) {
          missing.push(`${path.slice(projectRoot.length + 1)} imports ${file} without ${family} palette first`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
