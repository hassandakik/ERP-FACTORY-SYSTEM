/**
 * Interface text added on 2026-12-01 and 2026-12-02 renders in Arabic and French
 * through the live interface translator: the Factory price-comparison filter bar
 * (rendered from its real component), FX wallet payment and Bulk Stock Correction
 * controls, and messages the API returns, including templated ones.
 */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { translateInterfaceTree } from "@/components/ApplicationInterfaceTranslator";
import { FactoryComparisonFilters } from "@/pages/factory/document-price-comparison/FactoryComparisonFilterBar";
import { defaultComparisonFilters } from "@/pages/factory/document-price-comparison/factoryComparisonFilters";
import { translateMainCatchUpText } from "@/i18n/mainCatchUpTranslations";

afterEach(cleanup);

describe("catch-up interface text", () => {
  it("translates the rendered Factory comparison filter bar", () => {
    const { container } = render(
      <FactoryComparisonFilters
        rows={[]}
        visibleCount={0}
        filters={defaultComparisonFilters()}
        onChange={vi.fn()}
        names={new Map()}
      />
    );
    translateInterfaceTree(container, "fr");
    expect(container.querySelector("section")?.getAttribute("aria-label")).toBe("Filtres de comparaison");
    expect(container.textContent).toContain("Effacer tous les filtres");
    expect(container.querySelector("input")?.getAttribute("placeholder")).toBe("Article / référence / catégorie");

    translateInterfaceTree(container, "ar");
    expect(container.querySelector("section")?.getAttribute("aria-label")).toBe("عوامل تصفية المقارنة");
    expect(container.textContent).toContain("مسح جميع عوامل التصفية");
  });

  it("translates FX wallet payment and Bulk Stock Correction controls", () => {
    const surface = document.createElement("section");
    surface.innerHTML = `
      <button>Pay EUR directly</button>
      <button>Find original vouchers</button>
      <h2>Bulk Stock Correction</h2>
    `;
    document.body.appendChild(surface);
    translateInterfaceTree(surface, "ar");
    expect(surface.textContent).toContain("الدفع باليورو مباشرة");
    expect(surface.textContent).toContain("البحث عن السندات الأصلية");
    expect(surface.textContent).toContain("تصحيح المخزون المجمّع");
    surface.remove();
  });

  it("translates API messages, keeping the values captured from templates", () => {
    expect(translateMainCatchUpText("Broker statement is unavailable", "fr")).toBe(
      "Le relevé du courtier est indisponible"
    );
    expect(translateMainCatchUpText("WhatsApp rejected the request (HTTP 503).", "ar")).toBe(
      "رفض واتساب الطلب (HTTP 503)."
    );
    expect(translateMainCatchUpText("Enter a valid positive price for HMD10001", "fr")).toBe(
      "Saisissez un prix positif valide pour HMD10001"
    );
    expect(translateMainCatchUpText("3 processed; some payments need attention", "ar")).toBe(
      "تمت معالجة 3؛ بعض المدفوعات تحتاج إلى مراجعة"
    );
  });
});
