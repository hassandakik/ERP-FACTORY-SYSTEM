/**
 * Keyed module catalogs: English is bundled with the module, Arabic and French
 * load on demand, `{name}` parameters and plural forms are resolved by the
 * shared formatter, and a key missing in a language shows English.
 */
import { act, render, screen, waitFor } from "@testing-library/react";
import { APPLICATION_LANGUAGE_STORAGE_KEY } from "@shared/applicationLanguageContract";
import { defineModuleCatalog, translateModuleText, useModuleTranslation } from "@/i18n/moduleCatalog";
import { translateApplicationText, loadApplicationTranslationCatalog } from "@/i18n/applicationTranslations";

function makeCatalog() {
  return defineModuleCatalog(
    "demo",
    {
      "demo.title": "Sales today",
      "demo.lines_one": "{count} line",
      "demo.lines_other": "{count} lines",
      "demo.englishOnly": "Only English",
    } as const,
    {
      ar: async () => ({
        default: {
          "demo.title": "مبيعات اليوم",
          "demo.lines_zero": "لا توجد بنود",
          "demo.lines_one": "بند واحد",
          "demo.lines_two": "بندان",
          "demo.lines_few": "{count} بنود",
          "demo.lines_many": "{count} بندًا",
          "demo.lines_other": "{count} بند",
        },
      }),
      fr: async () => ({
        default: {
          "demo.title": "Ventes du jour",
          "demo.lines_one": "{count} ligne",
          "demo.lines_other": "{count} lignes",
        },
      }),
    }
  );
}

function Demo({ catalog, count }: { catalog: ReturnType<typeof makeCatalog>; count: number }) {
  const { t } = useModuleTranslation(catalog);
  return (
    <div>
      <h1>{t("demo.title")}</h1>
      <p data-testid="lines">{t("demo.lines", { count })}</p>
      <p data-testid="fallback">{t("demo.englishOnly")}</p>
    </div>
  );
}

afterEach(() => localStorage.clear());

describe("module translation catalogs", () => {
  it("renders English without loading any other language", () => {
    const catalog = makeCatalog();
    render(<Demo catalog={catalog} count={1} />);
    expect(screen.getByRole("heading")).toHaveTextContent("Sales today");
    expect(screen.getByTestId("lines")).toHaveTextContent("1 line");
    expect(catalog.isLoaded("ar")).toBe(false);
  });

  it("loads Arabic on demand and uses every Arabic plural form", async () => {
    localStorage.setItem(APPLICATION_LANGUAGE_STORAGE_KEY, "ar");
    const catalog = makeCatalog();
    const { rerender } = render(<Demo catalog={catalog} count={0} />);
    await waitFor(() => expect(screen.getByRole("heading")).toHaveTextContent("مبيعات اليوم"));
    const seen: string[] = [];
    for (const count of [0, 1, 2, 5, 11, 100]) {
      rerender(<Demo catalog={catalog} count={count} />);
      seen.push(screen.getByTestId("lines").textContent ?? "");
    }
    expect(seen).toEqual(["لا توجد بنود", "بند واحد", "بندان", "5 بنود", "11 بندًا", "100 بند"]);
    expect(screen.getByTestId("fallback")).toHaveTextContent("Only English");
  });

  it("translates outside React once the language file is loaded", async () => {
    const catalog = makeCatalog();
    expect(translateModuleText(catalog, "demo.lines", "fr", { count: 3 })).toBe("3 lines");
    await act(() => catalog.load("fr"));
    expect(translateModuleText(catalog, "demo.lines", "fr", { count: 3 })).toBe("3 lignes");
    expect(translateModuleText(catalog, "demo.lines", "fr", { count: 0 })).toBe("0 ligne");
  });

  it("fills parameters in the application catalog", async () => {
    expect(translateApplicationText("stockEntryHistory.pageFailed", "en", { page: 3, status: 500 })).toBe(
      "Stock entry history page 3 failed: 500"
    );
    await loadApplicationTranslationCatalog("fr");
    expect(translateApplicationText("stockEntryHistory.invalidPage", "fr", { page: 2 })).toContain("page 2");
  });
});
