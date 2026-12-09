/**
 * Safe-area padding is applied once, by #root, at every size where the phone
 * layout is used. Chromium emulation reports zero insets, so no browser harness
 * can see a missing or doubled inset; this pins the stylesheet instead.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import postcss, { type AtRule, type Rule } from "postcss";
import { describe, expect, it } from "vitest";

import { ERP_PHONE_LAYOUT_QUERY, MOBILE_QUERY } from "@/lib/breakpoints";

const root = path.resolve(import.meta.dirname, "../..");
const read = (relative: string) => readFileSync(path.join(root, relative), "utf8");

function rootPaddingByMedia(css: string): Map<string, Record<string, string>> {
  const result = new Map<string, Record<string, string>>();
  postcss.parse(css).walkRules((rule: Rule) => {
    if (!rule.selectors.includes("#root")) return;
    const media = rule.parent?.type === "atrule" ? (rule.parent as AtRule).params : "";
    const declarations = result.get(media) ?? {};
    rule.walkDecls(/^padding-/, (decl) => {
      declarations[decl.prop] = decl.value;
    });
    result.set(media, declarations);
  });
  return result;
}

describe("safe-area insets", () => {
  const padding = rootPaddingByMedia(read("client/src/styles/foundation/index-mobile-responsive.css"));

  it("pads all four insets on portrait phones", () => {
    expect(padding.get(MOBILE_QUERY)).toEqual({
      "padding-top": "env(safe-area-inset-top)",
      "padding-bottom": "env(safe-area-inset-bottom)",
      "padding-left": "env(safe-area-inset-left)",
      "padding-right": "env(safe-area-inset-right)",
    });
  });

  it("pads the notch side on landscape phones, which are wider than the portrait breakpoint", () => {
    const landscapeQuery = ERP_PHONE_LAYOUT_QUERY.split(", ")[1];
    expect(landscapeQuery).toBe("(hover: none) and (pointer: coarse) and (max-height: 500px)");
    expect(padding.get(landscapeQuery)).toEqual({
      "padding-left": "env(safe-area-inset-left)",
      "padding-right": "env(safe-area-inset-right)",
    });
  });

  it("does not pad the bottom inset again in the bottom navigation bars inside #root", () => {
    for (const file of [
      "client/src/components/ErpMobileBottomNav.tsx",
      "client/src/components/PropertiesMobileBottomNav.tsx",
    ]) {
      const source = read(file);
      const nav = source.slice(
        source.indexOf("<nav"),
        source.indexOf(">", source.indexOf("className=", source.indexOf("<nav")))
      );
      expect(nav, file).toContain("shrink-0");
      expect(nav, file).not.toContain("safe-area-inset-bottom");
    }
  });
});
