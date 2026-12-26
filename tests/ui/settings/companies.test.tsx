/** Companies: creating, editing, finding and permanently deleting them. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { CompaniesTab } from "@/pages/settings/CompaniesTab";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const LIST = "/api/companies";
const base = { active: true, companyType: "erp", baseCurrency: "USD", displayCurrency: null, parentCompanyId: null };
const COMPANIES = [
  { ...base, id: 1, name: "Test Co", code: "TC" },
  { ...base, id: 2, name: "Plant", code: "PL", companyType: "factory", parentCompanyId: 1, displayCurrency: "CFA" },
  { ...base, id: 3, name: "Houses", code: "HO", companyType: "properties" },
  { ...base, id: 4, name: "Shop", code: "SH", companyType: "retail" },
  { ...base, id: 5, name: "Partner", code: "PA", companyType: "supplier_partner" },
  { ...base, id: 6, name: "Old", code: "OLD", active: false },
  { ...base, id: 7, name: "Legacy Plant", code: "LP", companyType: "factory_v2" },
];

function open(options: RenderPageOptions = {}) {
  return renderPage(<CompaniesTab />, {
    role: "Developer",
    ...options,
    api: (api) => {
      api.get(LIST, COMPANIES);
      options.api?.(api);
    },
  });
}

describe("companies", () => {
  it("lists active companies with their type and parent, and searches by name or code", async () => {
    const page = open();
    expect(await screen.findByTestId("text-company-parent-2")).toHaveTextContent("Parent: Test Co (TC)");
    expect(screen.getByTestId("card-company-2")).toHaveTextContent("Factory");
    expect(screen.getByTestId("card-company-2")).toHaveTextContent("USD · CFA");
    expect(screen.getByTestId("text-company-type-3")).toHaveTextContent("Properties");
    expect(screen.queryByTestId("text-company-parent-3")).toBeNull();
    expect(screen.getByTestId("text-company-type-4")).toHaveTextContent("Retail");
    expect(screen.getByTestId("text-company-type-5")).toHaveTextContent("Supplier Partner");
    expect(screen.queryByTestId("card-company-6")).toBeNull();
    await page.user.type(screen.getByTestId("input-company-search"), "sh");
    expect(screen.queryByTestId("card-company-1")).toBeNull();
    expect(screen.getByTestId("card-company-4")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-show-inactive-companies"));
    expect(screen.getByText("No inactive companies match the search.")).toBeInTheDocument();
  });

  it("groups company types, combines legacy factories and filters the directory", async () => {
    const page = open();
    const factory = await screen.findByTestId("company-group-factory");
    expect(within(factory).getByTestId("card-company-2")).toBeInTheDocument();
    expect(within(factory).getByTestId("card-company-7")).toBeInTheDocument();
    expect(
      within(factory)
        .getAllByTestId(/text-company-name-/)
        .map((name) => name.textContent)
    ).toEqual(["Legacy Plant", "Plant"]);
    expect(within(screen.getByTestId("company-group-erp")).getByTestId("card-company-1")).toBeInTheDocument();
    expect(within(screen.getByTestId("company-group-retail")).getByTestId("card-company-4")).toBeInTheDocument();
    expect(within(screen.getByTestId("company-group-properties")).getByTestId("card-company-3")).toBeInTheDocument();
    expect(
      within(screen.getByTestId("company-group-supplier_partner")).getByTestId("card-company-5")
    ).toBeInTheDocument();

    await page.user.click(screen.getByTestId("filter-company-type-factory"));
    expect(screen.getByTestId("filter-company-type-factory")).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByTestId("company-group-erp")).not.toBeInTheDocument();
    await page.user.type(screen.getByTestId("input-company-search"), "legacy");
    expect(screen.getByTestId("card-company-7")).toBeInTheDocument();
    expect(screen.queryByTestId("card-company-2")).not.toBeInTheDocument();
    await page.user.clear(screen.getByTestId("input-company-search"));

    await page.user.click(screen.getByTestId("button-show-inactive-companies"));
    expect(screen.getByTestId("filter-company-type-all")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("card-company-6")).toBeInTheDocument();
    expect(screen.getByTestId("button-delete-company-6")).toBeInTheDocument();
    expect(screen.queryByTestId("card-company-1")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-show-active-companies"));
    expect(screen.getByTestId("card-company-1")).toBeInTheDocument();
    expect(screen.queryByTestId("button-delete-company-1")).not.toBeInTheDocument();
  });

  it("creates a company, keeping the form when the server refuses", async () => {
    let answer: object = respond(409, { message: "Code already used" });
    const page = open({ api: (api) => api.post(LIST, () => answer) });
    await page.user.click(await screen.findByTestId("button-add-company"));
    await page.user.type(screen.getByLabelText("Company Name *"), "Lusaka");
    await page.user.type(screen.getByLabelText("Company Code *"), "LU");
    const choose = async (label: string, option: string) => {
      // The type filter on the page behind the dialog has the same label.
      await page.user.click(within(screen.getByRole("dialog")).getByLabelText(label));
      await page.user.click(await screen.findByRole("option", { name: option }));
    };
    await choose("Company Type", "Retail / Variant Inventory");
    await choose("Base Currency", "EUR");
    await choose("Display Currency", "ZMW — Zambian Kwacha (K)");
    expect(screen.getByTestId("zambia-zmw-currency-note")).toBeInTheDocument();
    await choose("Parent Company / Standalone *", "Test Co (TC)");
    await page.user.click(screen.getByTestId("button-save-company"));
    expect(await screen.findByText(/Code already used/)).toBeInTheDocument();
    expect(screen.getByLabelText("Company Name *")).toHaveValue("Lusaka");
    answer = { id: 9 };
    await page.user.click(screen.getByTestId("button-save-company"));
    expect(await screen.findByText("Company created.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByLabelText("Company Name *")).toBeNull());
    expect(page.sent("POST", LIST).at(-1)).toMatchObject({
      name: "Lusaka",
      code: "LU",
      companyType: "retail",
      baseCurrency: "EUR",
      displayCurrency: "ZMW",
      parentCompanyId: 1,
    });
  });

  it("edits a company, turning no display currency into null", async () => {
    const page = open({ api: (api) => api.patch("/api/companies/4", {}) });
    await page.user.click(await screen.findByTestId("button-edit-company-4"));
    await page.user.click(screen.getByLabelText("Active"));
    await page.user.click(screen.getByTestId("button-save-company"));
    expect(await screen.findByText("Company updated.")).toBeInTheDocument();
    expect(page.sent("PATCH", "/api/companies/4")).toEqual([
      expect.objectContaining({ name: "Shop", active: false, displayCurrency: null, parentCompanyId: null }),
    ]);
    await page.user.click(screen.getByTestId("button-edit-company-4"));
    await page.user.click(screen.getByTestId("button-cancel-company"));
    await page.user.click(screen.getByTestId("button-add-company"));
    expect(screen.getByLabelText("Company Name *")).toHaveValue("");
  });

  it("deletes the history too only after the company code is typed", async () => {
    let answer: object = respond(409, { message: "Still has users" });
    const page = open({ api: (api) => api.delete("/api/companies/6", () => answer) });
    await page.user.click(await screen.findByTestId("button-show-inactive-companies"));
    await page.user.click(screen.getByTestId("button-delete-company-6"));
    const dialog = within(await screen.findByRole("alertdialog"));
    await page.user.click(dialog.getByTestId("checkbox-force-delete-history"));
    const confirm = dialog.getByTestId("button-confirm-delete-company");
    await page.user.type(dialog.getByTestId("input-force-delete-company-code"), "OL");
    expect(confirm).toBeDisabled();
    await page.user.type(dialog.getByTestId("input-force-delete-company-code"), "D");
    await page.user.click(confirm);
    expect(await screen.findByText(/Still has users/)).toBeInTheDocument();
    const wanted = { forceDeleteWithHistory: true, confirmedCompanyCode: "OLD" };
    expect(page.sent("DELETE", "/api/companies/6")).toEqual([wanted]);
    answer = {};
    await page.user.click(confirm);
    expect(await screen.findByText("Company deleted successfully.")).toBeInTheDocument();
    expect(page.sent("DELETE", "/api/companies/6")).toEqual([wanted, wanted]);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("offers a retry, and says when there are none", async () => {
    let answer: object = respond(500, {});
    const page = open({ api: (api) => api.get(LIST, () => answer) });
    const retry = await screen.findByRole("button", { name: "Try again" });
    answer = [];
    await page.user.click(retry);
    expect(await screen.findByText("No companies yet")).toBeInTheDocument();
  });
});
