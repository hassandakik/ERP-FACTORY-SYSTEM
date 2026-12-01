/**
 * Factory document language: names on invoices and loading lists come from the
 * frozen bale/product snapshot in the requested language, then the other
 * language, then the article code; unknown languages render English.
 */
import { describe, expect, it } from "vitest";
import {
  FACTORY_DOCUMENT_LABELS,
  isArabicFactoryDocument,
  parseFactoryDocumentLanguage,
  resolveFactoryDocumentProductName,
} from "../server/services/factoryDocumentLanguage";

describe("Factory document language", () => {
  it("prefers the frozen snapshot in the requested language, then the other language, then the article code", () => {
    const frozen = { articleCode: "HMD10001", baleName: "Shirts", baleNameAr: "قمصان", productName: "Old name" };
    expect(resolveFactoryDocumentProductName(frozen, "ar")).toBe("قمصان");
    expect(resolveFactoryDocumentProductName(frozen, "en")).toBe("Shirts");
    expect(resolveFactoryDocumentProductName({ articleCode: "HMD10001", productName: "Jeans" }, "ar")).toBe("Jeans");
    expect(resolveFactoryDocumentProductName({ articleCode: "HMD10001", nameAr: "جينز" }, "en")).toBe("جينز");
    expect(resolveFactoryDocumentProductName({ articleCode: "HMD10001" }, "ar")).toBe("HMD10001");
  });

  it("renders unknown languages in English and labels Arabic documents in Arabic", () => {
    expect(parseFactoryDocumentLanguage("ar")).toBe("ar");
    expect(parseFactoryDocumentLanguage("de")).toBe("en");
    expect(isArabicFactoryDocument("ar")).toBe(true);
    expect(isArabicFactoryDocument("fr")).toBe(false);
    expect(FACTORY_DOCUMENT_LABELS.en.loadingList).toBe("Loading List");
    expect(FACTORY_DOCUMENT_LABELS.ar.loadingList).not.toBe("Loading List");
  });
});
