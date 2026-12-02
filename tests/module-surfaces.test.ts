/**
 * The shared interface dictionary translates the reviewed POS, Properties,
 * Supplier Partner, settings, ERP and Factory labels into Arabic and French,
 * and every reviewed entry carries both. Which attributes the runtime translator
 * touches and which business values it leaves alone is exercised in
 * tests/ui/application-interface-translator-runtime.test.ts.
 */
import { describe, expect, it } from "vitest";
import {
  sharedInterfaceTranslations,
  translateSharedInterfaceText,
} from "../client/src/i18n/sharedInterfaceTranslations";

const SURFACES: Record<string, string[]> = {
  "POS, properties, supplier partner and settings": [
    "Point of Sale",
    "Checkout",
    "Properties",
    "Rent Payments",
    "Supplier Partner",
    "User Management",
    "Permissions",
    "POS Settings",
  ],
  "ERP inventory, tracking, containers and sales": [
    "Location Inventory",
    "Stock Movements",
    "Transfer Orders",
    "Container Tracking",
    "Containers on the Way",
    "Sales Orders",
    "Purchase Orders",
    "Customers",
    "Suppliers",
  ],
  "remaining Factory vocabulary": [
    "Raw Stock",
    "Mix Batches",
    "Bale Products",
    "Offloading",
    "Customer Proformas",
    "Sheets & Sacks",
    "Workers",
    "Recalculate",
  ],
};

describe("translation phases 12, 9 and 11", () => {
  for (const [surface, labels] of Object.entries(SURFACES)) {
    it(`translates ${surface} labels into Arabic and French`, () => {
      for (const label of labels) {
        for (const language of ["ar", "fr"] as const) {
          const translated = translateSharedInterfaceText(label, language);
          expect(translated, `${label} (${language})`).toBeTruthy();
          expect(translated, `${label} (${language})`).not.toBe(label);
        }
      }
    });
  }

  it("contains Arabic and French translations for every reviewed entry", () => {
    expect(sharedInterfaceTranslations.length).toBeGreaterThan(140);
    for (const entry of sharedInterfaceTranslations) {
      expect(entry.ar?.trim(), entry.en).toBeTruthy();
      expect(entry.fr?.trim(), entry.en).toBeTruthy();
    }
  });
});
