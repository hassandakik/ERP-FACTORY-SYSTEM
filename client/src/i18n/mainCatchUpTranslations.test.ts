import { describe, expect, it } from "vitest";
import { isMainCatchUpText, mainCatchUpTranslations, translateMainCatchUpText } from "./mainCatchUpTranslations";

describe("Main catch-up translations", () => {
  it("provides unique English keys with Arabic and French text for every entry", () => {
    const english = mainCatchUpTranslations.map((entry) => entry.en);
    expect(new Set(english).size).toBe(english.length);
    for (const entry of mainCatchUpTranslations) {
      expect(entry.en.trim()).toBe(entry.en);
      expect(entry.ar.trim()).not.toBe("");
      expect(entry.fr.trim()).not.toBe("");
      expect(entry.ar).not.toBe(entry.en);
    }
  });

  it("keeps template placeholders aligned across languages", () => {
    for (const entry of mainCatchUpTranslations) {
      const placeholders = entry.en.split("${").length - 1;
      for (const text of [entry.ar, entry.fr]) {
        expect(text).not.toContain("${");
        for (let index = 0; index < placeholders; index += 1) expect(text).toContain(`{{${index}}}`);
        expect(text).not.toContain(`{{${placeholders}}}`);
      }
    }
  });

  it("translates exact interface text while preserving surrounding whitespace", () => {
    expect(isMainCatchUpText("Upload file")).toBe(true);
    expect(translateMainCatchUpText("Upload file", "ar")).toBe("رفع ملف");
    expect(translateMainCatchUpText("  Upload file ", "fr")).toBe("  Téléverser un fichier ");
    expect(translateMainCatchUpText("Upload file", "en")).toBe("Upload file");
    expect(translateMainCatchUpText("Not a catalogued phrase", "fr")).toBeNull();
  });

  it("translates the 2026-12-09 catch-up text, including server refusals rendered with their values", () => {
    expect(translateMainCatchUpText("Search tickets", "fr")).toBe("Rechercher des tickets");
    expect(translateMainCatchUpText("Approve Stock Transfer Orders", "ar")).toBe("الموافقة على أوامر تحويل المخزون");
    expect(translateMainCatchUpText("Credit handover balance mismatch: 4512", "fr")).toBe(
      "Écart de solde de passation de crédit : 4512"
    );
    expect(translateMainCatchUpText("Review evidence required for MSCU1234567", "ar")).toBe(
      "أدلة المراجعة مطلوبة لـ MSCU1234567"
    );
  });

  it("translates currency-view and draft safeguards in both supported interface languages", () => {
    expect(translateMainCatchUpText("Original USD workbook", "fr")).toBe("Classeur d’origine en USD");
    expect(translateMainCatchUpText("Monetary display currency", "ar")).toBe("عملة عرض المبالغ");
    expect(translateMainCatchUpText("Invalid draft currency or exchange rate.", "fr")).toBe(
      "Devise du brouillon ou taux de change non valide."
    );
    expect(translateMainCatchUpText("An approved exchange rate is required to open this draft.", "ar")).toBe(
      "يلزم سعر صرف معتمد لفتح هذه المسودة."
    );
  });

  it("translates offline preparation, online order and EUR wallet funding text", () => {
    expect(translateMainCatchUpText("Save offline draft", "fr")).toBe("Enregistrer le brouillon hors ligne");
    expect(translateMainCatchUpText("Online orders", "ar")).toBe("الطلبات عبر الإنترنت");
    expect(translateMainCatchUpText("Payment voucher ID 4512", "fr")).toBe("ID de la pièce de paiement 4512");
  });

  it("translates server refusals for payments, transfers and goods receipts with their accounting meaning", () => {
    expect(
      translateMainCatchUpText(
        "FX transfer #42 has an inconsistent stored rate and USD settlement; review required",
        "fr"
      )
    ).toBe(
      "Le taux enregistré du transfert de change n° 42 ne concorde pas avec son règlement USD ; vérification requise"
    );
    expect(translateMainCatchUpText("Supplier return voucher is unbalanced", "ar")).toBe("سند مرتجع المورد غير متوازن");
    expect(translateMainCatchUpText("POS users cannot change the location of an existing sale.", "ar")).toBe(
      "لا يمكن لمستخدمي نقطة البيع تغيير موقع عملية بيع قائمة."
    );
  });

  it("translates rendered template messages with their captured values", () => {
    expect(isMainCatchUpText("Barcode image missing for BJR-123")).toBe(true);
    expect(translateMainCatchUpText("Barcode image missing for BJR-123", "fr")).toContain("BJR-123");
    expect(translateMainCatchUpText("Barcode image missing for BJR-123", "ar")).toContain("BJR-123");
  });
});
