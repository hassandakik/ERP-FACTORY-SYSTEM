/** The partner whose price and profit the reports show is named per company. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { partnerNameIn } from "@shared/partnerName";
import { formatMessage } from "@shared/i18n/messageFormat";
import arabic from "@/i18n/catalog/sales-report.ar.json";
import english from "@/i18n/catalog/sales-report.en.json";
import french from "@/i18n/catalog/sales-report.fr.json";
import { CompaniesTab } from "@/pages/settings/CompaniesTab";
import { renderPage } from "./pageHarness";

const CATALOGS = { en: english, ar: arabic, fr: french } as const;

function profitLabel(language: keyof typeof CATALOGS, company: Parameters<typeof partnerNameIn>[0]) {
  const catalog: Record<string, string> = CATALOGS[language];
  const partner = partnerNameIn(company, language);
  return formatMessage((key) => catalog[key], "sales-report.hassanSProfit", language, { partner });
}

describe("partner name", () => {
  it("names the company's own partner, or just the partner", () => {
    const hassan = { partnerName: "Hassan", partnerNameAr: "حسن" };
    expect(profitLabel("en", hassan)).toBe("Hassan's Profit");
    expect(profitLabel("ar", hassan)).toBe("ربح حسن");
    expect(profitLabel("fr", hassan)).toBe("Bénéfice de Hassan");
    expect(profitLabel("fr", { partnerName: "Ali" })).toBe("Bénéfice d’Ali");
    expect(profitLabel("en", {})).toBe("Partner's Profit");
    expect(profitLabel("ar", null)).toBe("ربح الشريك");
    expect(profitLabel("fr", { partnerName: " " })).toBe("Bénéfice du partenaire");
  });
});

describe("company settings", () => {
  const COMPANY = {
    id: 1,
    name: "Test Co",
    code: "TC",
    active: true,
    companyType: "erp",
    baseCurrency: "USD",
    parentCompanyId: null,
    partnerName: "Omar",
    specialRules: { gc_lshi_position: true },
  };
  const open = (role: string) =>
    renderPage(<CompaniesTab />, {
      role,
      api: (api) => {
        api.get("/api/companies", [COMPANY]);
        api.patch("/api/companies/1", COMPANY);
      },
    });

  it("edits the partner name with the company", async () => {
    const page = open("Admin");
    await page.user.click(await screen.findByTestId("button-edit-company-1"));
    const input = screen.getByTestId("input-partner-name");
    expect(input).toHaveValue("Omar");
    await page.user.clear(input);
    await page.user.type(input, "Ali");
    await page.user.click(screen.getByTestId("button-save-company"));
    await waitFor(() =>
      expect(page.sent("PATCH", "/api/companies/1")).toEqual([expect.objectContaining({ partnerName: "Ali" })])
    );
  });

  it("switches a special rule only after a confirmation", async () => {
    const page = open("Developer");
    await page.user.click(await screen.findByTestId("button-company-rules-1"));
    expect(screen.getByTestId("switch-company-rule-gc_lshi_position")).toBeChecked();
    expect(screen.getByTestId("switch-company-rule-debit_note_items")).not.toBeChecked();
    await page.user.click(screen.getByTestId("switch-company-rule-gc_lshi_position"));
    expect(page.writes()).toEqual([]);
    const confirm = await screen.findByRole("alertdialog");
    await page.user.click(within(confirm).getByRole("button", { name: "Turn off" }));
    await waitFor(() =>
      expect(page.sent("PATCH", "/api/companies/1")).toEqual([{ specialRules: { gc_lshi_position: false } }])
    );
  });

  it("keeps the special rules from an Admin", async () => {
    open("Admin");
    await screen.findByTestId("button-edit-company-1");
    expect(screen.queryByTestId("button-company-rules-1")).toBeNull();
  });
});
