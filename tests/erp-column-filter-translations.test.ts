import { describe, expect, it } from "vitest";
import { translateApprovedInterfaceText } from "../client/src/components/ApplicationInterfaceTranslatorHelpers";
import { translateErpColumnFilterText } from "../client/src/i18n/erpColumnFilterTranslations";

describe("ERP column filter translations", () => {
  it("translates its own phrases between every language", () => {
    expect(translateErpColumnFilterText("Sales Value", "fr")).toBe("Valeur des ventes");
    expect(translateErpColumnFilterText("Valeur des ventes", "en")).toBe("Sales Value");
    expect(translateErpColumnFilterText("قيمة المبيعات", "fr")).toBe("Valeur des ventes");
  });

  it("leaves every other text to the catalogs after it", () => {
    expect(translateErpColumnFilterText("Paramètres inconnus", "en")).toBeNull();
    expect(translateErpColumnFilterText("Paramètres inconnus", "fr")).toBeNull();
  });

  it("lets French text from another catalog return to English", () => {
    expect(translateApprovedInterfaceText("Valeur des ventes", "en")).toBe("Sales Value");
    expect(translateApprovedInterfaceText("start - BC today", "en")).toBe("start - PO today");
  });
});
