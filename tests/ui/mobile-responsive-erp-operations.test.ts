import { readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";

/**
 * Mobile Wave 3 ERP operational stylesheets. The rendered side (the ERP shell's
 * route attribute and phone stylesheet, hub tab rows, container rows and
 * filters, All Daybook filters and the landscape-phone alternatives on data
 * pages) is exercised in tests/ui/mobile-layout-rendered.test.tsx and
 * tests/ui/app-shell-skip-navigation.test.tsx.
 */
/** A stylesheet with its relative @import files inlined, as the bundler sees it. */
function stylesheetWithImports(path: string): string {
  const absolute = resolve(process.cwd(), path);
  return readFileSync(absolute, "utf8").replace(/@import\s+["'](\.{1,2}\/[^"']+\.css)["'];?/g, (_match, file: string) =>
    stylesheetWithImports(relative(process.cwd(), resolve(dirname(absolute), file)))
  );
}
const stylesheet = stylesheetWithImports;

const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

describe("Mobile Wave 3 ERP operational stylesheets", () => {
  it("scopes phone rules to portrait and short landscape phones without !important", () => {
    const css = stylesheet("client/src/styles/mobile/erp-mobile-operations.css");
    // One media list covers portrait phones and short coarse-pointer landscape phones.
    expect(css).toContain("@media (max-width: 767px), (hover: none) and (pointer: coarse) and (max-height: 500px)");
    // Specific selectors, not !important, give the rules their weight (comments may mention it).
    expect(withoutComments(css)).not.toContain("!important");
    // Touch floors are owned by the shared mobile stylesheet (one rule for every shell).
    const compat = stylesheet("client/src/styles/mobile/mobile-browser-compat.css");
    expect(compat).toContain("--mobile-control-min-height: 2.75rem");
    expect(css).toContain("min-width: 44px");
  });

  it("declares the landscape-phone variant pages use instead of route-scoped overrides", () => {
    const indexCss = stylesheet("client/src/index.css");
    expect(indexCss).toContain("@custom-variant phone-land {");
    expect(indexCss).toContain("@media (hover: none) and (pointer: coarse) and (max-height: 500px) {\n    &:is(&) {");
    expect(stylesheet("client/src/styles/mobile/erp-mobile-operations.css")).not.toContain('[class~="md:hidden"]');
  });

  it("keeps business rules out of the ERP mobile stylesheet", () => {
    const css = stylesheet("client/src/styles/mobile/erp-mobile-operations.css");
    for (const forbidden of ["useMutation(", "debitAmount =", "creditAmount =", "costPerKg =", 'fetch("/api/']) {
      expect(css).not.toContain(forbidden);
    }
  });
});
