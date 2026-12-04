/**
 * Factory Import → supplier balances and raw stock: preview an uploaded .csv or
 * .xlsx, confirm with the exact request, enter rows by hand, and the tab access.
 */
import { screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";
import { respond } from "../../pageHarness";
import { factoryFullAccess } from "../../pageMocks";
import { csvFile, openImport, previewRows, upload, workbookFile } from "./importFixtures";

const SUPPLIERS_URL = "/api/factory/import/suppliers";
const RAW_URL = "/api/factory/import/raw-stock";

afterEach(() => vi.restoreAllMocks());

describe("Factory import: supplier balances", () => {
  it("previews a CSV and imports only the named suppliers", async () => {
    const page = openImport("", {
      api: (api) => api.post(SUPPLIERS_URL, { imported: 1, updated: 1, errors: ["Row 4: bad email"] }),
    });
    await upload(
      page,
      "suppliers",
      csvFile([
        "name,opening_balance,contact_person,phone,email",
        " Acme Cotton ,1500.50,Jo,0977,jo@acme.test",
        "Bale Hub,,,,",
        ",99,,,",
      ])
    );
    expect(await screen.findByText("Preview Supplier Data (2 rows)")).toBeInTheDocument();
    expect(previewRows()).toEqual([
      ["Acme Cotton", "1500.50", "Jo", "0977", "jo@acme.test"],
      ["Bale Hub", "0", "", "", ""],
    ]);
    await page.user.click(screen.getByTestId("button-confirm-import-suppliers"));

    await waitFor(() => expect(page.sent("POST", SUPPLIERS_URL)).toHaveLength(1));
    expect(page.sent("POST", SUPPLIERS_URL)[0]).toEqual({
      suppliers: [
        { name: "Acme Cotton", openingBalance: "1500.50", contactPerson: "Jo", phone: "0977", email: "jo@acme.test" },
        { name: "Bale Hub", openingBalance: "0", contactPerson: "", phone: "", email: "" },
      ],
    });
    expect(await screen.findByTestId("badge-imported")).toHaveTextContent("1 created");
    expect(screen.getByTestId("badge-updated")).toHaveTextContent("1 updated");
    expect(screen.getByTestId("badge-errors")).toHaveTextContent("1 errors");
    expect(screen.getByText("Row 4: bad email")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-import-again"));
    expect(await screen.findByText("Import Supplier Balances")).toBeInTheDocument();
  });

  it("previews an Excel workbook with spaced headings", async () => {
    const page = openImport("", { api: (api) => api.post(SUPPLIERS_URL, { imported: 0, updated: 0, errors: [] }) });
    await upload(
      page,
      "suppliers",
      await workbookFile([
        ["Name", "Opening Balance", "Contact Person", "Phone", "Email"],
        ["Kafue Rags", 250.75, "Ann", 977000, "ann@k.test"],
      ])
    );
    expect(await screen.findByText("Preview Supplier Data (1 rows)")).toBeInTheDocument();
    expect(previewRows()).toEqual([["Kafue Rags", "250.75", "Ann", "977000", "ann@k.test"]]);
    await page.user.click(screen.getByTestId("button-back-csv"));
    expect(await screen.findByText("Import Supplier Balances")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("imports suppliers typed by hand, skipping rows without a name", async () => {
    const page = openImport("", {
      api: (api) => api.post(SUPPLIERS_URL, respond(400, { message: "Opening balance must be a number" })),
    });
    await page.user.click(await screen.findByTestId("card-manual-suppliers"));
    await page.user.type(screen.getByTestId("input-supplier-name-0"), "Lusaka Mills");
    await page.user.clear(screen.getByTestId("input-supplier-balance-0"));
    await page.user.type(screen.getByTestId("input-supplier-balance-0"), "42.5");
    await page.user.type(screen.getByTestId("input-supplier-contact-0"), "Mo");
    await page.user.type(screen.getByTestId("input-supplier-phone-0"), "1");
    await page.user.type(screen.getByTestId("input-supplier-email-0"), "m@l.test");
    await page.user.click(screen.getByTestId("button-add-row"));
    await page.user.click(screen.getByTestId("button-add-row"));
    await page.user.type(screen.getByTestId("input-supplier-name-2"), "Removed");
    await page.user.click(screen.getByTestId("button-remove-row-2"));
    expect(screen.queryByTestId("input-supplier-name-2")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-submit-manual"));

    await waitFor(() =>
      expect(page.sent("POST", SUPPLIERS_URL)).toEqual([
        {
          suppliers: [
            { name: "Lusaka Mills", openingBalance: "42.5", contactPerson: "Mo", phone: "1", email: "m@l.test" },
          ],
        },
      ])
    );
    expect(await screen.findByText("Opening balance must be a number")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-back-manual"));
    expect(await screen.findByTestId("card-manual-suppliers")).toBeInTheDocument();
  });

  it("opens the CSV template for the tab", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const page = openImport();
    await page.user.click(await screen.findByTestId("button-template-suppliers"));
    expect(open).toHaveBeenCalledWith("/api/factory/import/template/suppliers", "_blank");
  });
});

describe("Factory import: raw stock", () => {
  it("previews containers from a CSV and imports those with received kg", async () => {
    const page = openImport("raw-stock", { api: (api) => api.post(RAW_URL, { imported: 1, errors: [] }) });
    await upload(
      page,
      "raw-stock",
      csvFile([
        "container_number,supplier_name,received_kg,used_kg,cost_per_kg,arrival_date",
        "MSKU1,Acme,24000.5,,0.85,2026-11-01",
        "MSKU2,Acme,,,0.85,2026-11-02",
      ])
    );
    expect(await screen.findByText("Preview Raw Stock Data (1 rows)")).toBeInTheDocument();
    expect(previewRows()).toEqual([["MSKU1", "Acme", "24000.5", "0", "0.85", "2026-11-01"]]);
    await page.user.click(screen.getByTestId("button-confirm-import-rawstock"));
    await waitFor(() =>
      expect(page.sent("POST", RAW_URL)).toEqual([
        {
          items: [
            {
              containerNumber: "MSKU1",
              supplierName: "Acme",
              receivedKg: "24000.5",
              usedKg: "0",
              costPerKg: "0.85",
              arrivalDate: "2026-11-01",
            },
          ],
        },
      ])
    );
    expect(await screen.findByTestId("badge-imported")).toHaveTextContent("1 created");
    expect(screen.queryByTestId("badge-errors")).not.toBeInTheDocument();
  });

  it("previews an Excel workbook and cancels back to the chooser", async () => {
    const page = openImport("raw-stock");
    await upload(
      page,
      "raw-stock",
      await workbookFile([
        ["Container Number", "Supplier Name", "Received Kg", "Used Kg", "Cost Per Kg", "Arrival Date"],
        ["TGHU9", "Kafue", 1200, 200, 1.1, "2026-10-30"],
      ])
    );
    expect(await screen.findByText("Preview Raw Stock Data (1 rows)")).toBeInTheDocument();
    expect(previewRows()).toEqual([["TGHU9", "Kafue", "1200", "200", "1.1", "2026-10-30"]]);
    await page.user.click(screen.getByTestId("button-back-csv-rawstock"));
    expect(await screen.findByText("Import Raw Stock Balances")).toBeInTheDocument();
  });

  it("imports a raw stock record typed by hand and shows a refused import", async () => {
    const page = openImport("raw-stock", { api: (api) => api.post(RAW_URL, respond(500, { message: "No supplier" })) });
    await page.user.click(await screen.findByTestId("card-manual-raw-stock"));
    await page.user.type(screen.getByTestId("input-rawstock-container-0"), "C-1");
    await page.user.type(screen.getByTestId("input-rawstock-supplier-0"), "Acme");
    await page.user.type(screen.getByTestId("input-rawstock-received-0"), "500");
    await page.user.clear(screen.getByTestId("input-rawstock-used-0"));
    await page.user.type(screen.getByTestId("input-rawstock-used-0"), "10");
    await page.user.type(screen.getByTestId("input-rawstock-cost-0"), "0.9");
    await page.user.type(screen.getByTestId("input-rawstock-date-0"), "2026-11-05");
    await page.user.click(screen.getByTestId("button-add-row"));
    await page.user.click(screen.getByTestId("button-remove-row-1"));
    await page.user.click(screen.getByTestId("button-submit-manual"));
    await waitFor(() =>
      expect(page.sent("POST", RAW_URL)).toEqual([
        {
          items: [
            {
              containerNumber: "C-1",
              supplierName: "Acme",
              receivedKg: "500",
              usedKg: "10",
              costPerKg: "0.9",
              arrivalDate: "2026-11-05",
            },
          ],
        },
      ])
    );
    expect(await screen.findByText("No supplier")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-back-manual"));
  });
});

describe("Factory import tabs", () => {
  it("shows only the import tabs the user's factory access allows", async () => {
    const page = openImport("", {
      factoryAccess: {
        ...factoryFullAccess(),
        hiddenCostFields: ["hide_tab_import_suppliers", "hide_tab_import_bales"],
      },
    });
    expect(await screen.findByText("Import Raw Stock Balances")).toBeInTheDocument();
    expect(screen.queryByTestId("tab-import-suppliers")).not.toBeInTheDocument();
    expect(screen.queryByTestId("tab-import-bales")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("tab-import-opening-stock"));
    expect(await screen.findByText("Import Opening Raw Stock")).toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toBe("?tab=opening-stock"));
  });
});
