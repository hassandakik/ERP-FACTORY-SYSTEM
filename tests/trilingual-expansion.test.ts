import { hasColumn } from "./helpers/schemaManifest";
import { describe, expect, it } from "vitest";
import {
  FACTORY_CATALOG_LANGUAGES,
  factorySearchValues,
  resolveFactoryLocalizedText,
} from "../shared/factoryBilingualContract";

describe("translation phases 8, 5 and 6", () => {
  it("supports French in the shared Factory resolver with safe fallback", () => {
    expect(FACTORY_CATALOG_LANGUAGES).toEqual(["en", "ar", "fr"]);
    expect(
      resolveFactoryLocalizedText({ english: "English", arabic: "Arabic", french: "Français", articleCode: "A1" }, "fr")
    ).toBe("Français");
    expect(
      resolveFactoryLocalizedText({ english: "English", arabic: "Arabic", french: null, articleCode: "A1" }, "fr")
    ).toBe("English");
  });

  it("searches across English Arabic and French catalog values", () => {
    expect(
      factorySearchValues({
        articleCode: "A1",
        name: "English",
        nameAr: "Arabic",
        nameFr: "Français",
        categoryName: "Category",
        categoryNameAr: "فئة",
        categoryNameFr: "Catégorie",
      })
    ).toEqual(expect.arrayContaining(["A1", "English", "Arabic", "Français", "Category", "فئة", "Catégorie"]));
  });

  // The interface translator leaving business values alone is exercised by
  // tests/ui/application-interface-translator-runtime.test.ts; the French catalog
  // routes and workbook by tests/factory-french-catalog-routes-coverage.test.ts;
  // the manager dialog by tests/ui/trilingual-surfaces-behavior.test.tsx.
  it("stores French catalog names and descriptions", () => {
    expect(hasColumn("factory_categories", "name_fr")).toBe(true);
    expect(hasColumn("factory_bale_products", "name_fr")).toBe(true);
    expect(hasColumn("factory_bale_products", "description_fr")).toBe(true);
  });
});
