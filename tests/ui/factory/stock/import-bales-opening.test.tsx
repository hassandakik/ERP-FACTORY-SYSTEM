/**
 * Factory Import → bales inventory, opening raw stock and the supplier opening
 * balance editor: previews with matched product prices, exact confirm bodies.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { choose } from "../invoices/factoryTestKit";
import { csvFile, openImport, previewRows, upload, workbookFile } from "./importFixtures";

const BALES_URL = "/api/factory/import/bales";
const OPENING_URL = "/api/factory/import/opening-raw-stock";
const PRODUCTS = [
  { id: 1, name: "Ladies Tops", articleCode: "LT-1", productionPrice: "1250.5", sellingPrice: "1800" },
  { id: 2, name: "Rags", articleCode: "RG-9", productionPrice: "0", sellingPrice: null },
];

describe("Factory import: bales", () => {
  it("previews bales from a CSV with the matched product prices and imports them", async () => {
    const page = openImport("bales", {
      api: (api) => {
        api.get("/api/factory/bale-products", PRODUCTS);
        api.post(BALES_URL, { imported: 2, errors: [] });
      },
    });
    await upload(
      page,
      "bales",
      csvFile(
        [
          "bale_code,article_code,product_name,category,grade,weight_kg,cost_per_kg,status",
          "B-001,lt-1,,Tops,A,45.5,,",
          "B-002,RG-9,Rag mix,Rags,C,50,0.2,pending_pressing",
          "B-003,LT-1,,Tops,A,,1,",
        ],
        "bales-nov.csv"
      )
    );
    expect(await screen.findByText("Preview Bale Data (2 rows)")).toBeInTheDocument();
    expect(previewRows()).toEqual([
      ["B-001", "lt-1", "Ladies Tops", "Tops", "A", "45.5", "0", "1,250.5", "1,800", "FINALIZED"],
      ["B-002", "RG-9", "Rag mix", "Rags", "C", "50", "0.2", "—", "—", "PENDING_PRESSING"],
    ]);
    await page.user.click(screen.getByTestId("button-confirm-import-bales"));
    await waitFor(() => expect(page.sent("POST", BALES_URL)).toHaveLength(1));
    expect(page.sent("POST", BALES_URL)[0]).toEqual({
      fileName: "bales-nov.csv",
      bales: [
        {
          baleCode: "B-001",
          articleCode: "lt-1",
          productName: "",
          category: "Tops",
          grade: "A",
          weightKg: "45.5",
          costPerKg: "0",
          status: "FINALIZED",
        },
        {
          baleCode: "B-002",
          articleCode: "RG-9",
          productName: "Rag mix",
          category: "Rags",
          grade: "C",
          weightKg: "50",
          costPerKg: "0.2",
          status: "PENDING_PRESSING",
        },
      ],
    });
    expect(await screen.findByTestId("badge-imported")).toHaveTextContent("2 created");
    await page.user.click(screen.getByTestId("button-import-again"));
    expect(await screen.findByText("Import Bales Inventory")).toBeInTheDocument();
  });

  it("previews bales from an Excel workbook", async () => {
    const page = openImport("bales");
    await upload(
      page,
      "bales",
      await workbookFile([
        ["Bale Code", "Article Code", "Product Name", "Category", "Grade", "Weight Kg", "Cost Per Kg", "Status"],
        ["X-9", "ZZ", "Mixed", "Misc", "B", 40, 0.5, "finalized"],
      ])
    );
    expect(await screen.findByText("Preview Bale Data (1 rows)")).toBeInTheDocument();
    expect(previewRows()).toEqual([["X-9", "ZZ", "Mixed", "Misc", "B", "40", "0.5", "—", "—", "FINALIZED"]]);
    await page.user.click(screen.getByTestId("button-back-csv-bales"));
    expect(await screen.findByTestId("card-manual-bales")).toBeInTheDocument();
  });

  it("imports bales typed by hand, skipping rows without code or weight", async () => {
    const page = openImport("bales", {
      api: (api) => api.post(BALES_URL, { imported: 0, errors: ["B-7: duplicate bale code"] }),
    });
    await page.user.click(await screen.findByTestId("card-manual-bales"));
    await page.user.type(screen.getByTestId("input-bale-code-0"), "B-7");
    await page.user.type(screen.getByTestId("input-bale-article-0"), "LT-1");
    await page.user.type(screen.getByTestId("input-bale-product-0"), "Ladies Tops");
    await page.user.type(screen.getByTestId("input-bale-category-0"), "Tops");
    await page.user.type(screen.getByTestId("input-bale-grade-0"), "A");
    await page.user.type(screen.getByTestId("input-bale-weight-0"), "48");
    await page.user.clear(screen.getByTestId("input-bale-costperkg-0"));
    await page.user.type(screen.getByTestId("input-bale-costperkg-0"), "1.5");
    await choose(page, screen.getByTestId("select-bale-status-0"), "Pending");
    await page.user.click(screen.getByTestId("button-add-row"));
    await page.user.type(screen.getByTestId("input-bale-code-1"), "NO-WEIGHT");
    await page.user.click(screen.getByTestId("button-submit-manual"));

    await waitFor(() =>
      expect(page.sent("POST", BALES_URL)).toEqual([
        {
          fileName: "import.xlsx",
          bales: [
            {
              baleCode: "B-7",
              articleCode: "LT-1",
              productName: "Ladies Tops",
              category: "Tops",
              grade: "A",
              weightKg: "48",
              costPerKg: "1.5",
              status: "PENDING_PRESSING",
            },
          ],
        },
      ])
    );
    expect(await screen.findByText("B-7: duplicate bale code")).toBeInTheDocument();
    expect(screen.queryByTestId("badge-imported")).not.toBeInTheDocument();
  });

  it("shows a refused bale import and goes back", async () => {
    const page = openImport("bales", { api: (api) => api.post(BALES_URL, respond(403, { message: "Not allowed" })) });
    await page.user.click(await screen.findByTestId("card-manual-bales"));
    await page.user.type(screen.getByTestId("input-bale-code-0"), "B-1");
    await page.user.type(screen.getByTestId("input-bale-weight-0"), "40");
    await page.user.click(screen.getByTestId("button-add-row"));
    await page.user.click(screen.getByTestId("button-remove-row-1"));
    await page.user.click(screen.getByTestId("button-submit-manual"));
    expect(await screen.findByText("Not allowed")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-back-manual"));
    expect(await screen.findByTestId("card-manual-bales")).toBeInTheDocument();
  });
});

describe("Factory import: opening raw stock", () => {
  it("previews supplier opening stock and reports the allocated kilograms", async () => {
    const page = openImport("opening-stock", {
      api: (api) =>
        api.post(OPENING_URL, {
          imported: 1,
          errors: ["Row 3: unknown supplier"],
          recalcStats: { totalAllocatedKg: 1234.56 },
        }),
    });
    await upload(
      page,
      "opening-raw-stock",
      csvFile([
        "supplier,kg,cost_per_kg,currency,fx_rate_to_usd,opening_date,notes",
        "Acme,10000,0.8,ZMW,26.5,2026-01-01,first lot",
        "Beta,500,1,,,2026-01-02,",
        ",1,1,USD,1,,",
      ])
    );
    expect(await screen.findByText("Preview Opening Raw Stock (2 rows)")).toBeInTheDocument();
    expect(previewRows()).toEqual([
      ["Acme", "10000", "0.8", "ZMW", "26.5", "2026-01-01", "first lot"],
      ["Beta", "500", "1", "USD", "1", "2026-01-02", "—"],
    ]);
    await page.user.click(screen.getByTestId("button-confirm-import-opening"));
    await waitFor(() =>
      expect(page.sent("POST", OPENING_URL)).toEqual([
        {
          items: [
            {
              supplier: "Acme",
              kg: "10000",
              costPerKg: "0.8",
              currency: "ZMW",
              fxRateToUsd: "26.5",
              openingDate: "2026-01-01",
              notes: "first lot",
            },
            {
              supplier: "Beta",
              kg: "500",
              costPerKg: "1",
              currency: "USD",
              fxRateToUsd: "1",
              openingDate: "2026-01-02",
              notes: "",
            },
          ],
        },
      ])
    );
    expect(await screen.findByText("1 records created")).toBeInTheDocument();
    expect(screen.getByText("1 errors")).toBeInTheDocument();
    expect(screen.getByText("1234.6 kg allocated")).toBeInTheDocument();
    expect(screen.getByText("Row 3: unknown supplier")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-import-again-opening"));
    expect(await screen.findByText("Import Opening Raw Stock")).toBeInTheDocument();
  });

  it("previews an Excel workbook and reports a refused import", async () => {
    const page = openImport("opening-stock", {
      api: (api) => api.post(OPENING_URL, respond(500, { message: "Bad file" })),
    });
    await upload(
      page,
      "opening-raw-stock",
      await workbookFile([
        ["Supplier", "Kg", "Cost Per Kg", "Currency", "FX Rate", "Opening Date", "Notes"],
        ["Kafue", 750, 1.2, "USD", 1, "2026-02-01", "note"],
      ])
    );
    expect(await screen.findByText("Preview Opening Raw Stock (1 rows)")).toBeInTheDocument();
    expect(previewRows()).toEqual([["Kafue", "750", "1.2", "USD", "1", "2026-02-01", "note"]]);
    await page.user.click(screen.getByTestId("button-confirm-import-opening"));
    expect(await screen.findByText("Bad file")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-back-opening"));
    expect(await screen.findByText("Import Opening Raw Stock")).toBeInTheDocument();
  });

  it("shows an import that created nothing", async () => {
    const page = openImport("opening-stock", { api: (api) => api.post(OPENING_URL, { imported: 0, errors: [] }) });
    await upload(page, "opening-raw-stock", csvFile(["supplier,kg", "Acme,1"]));
    await page.user.click(await screen.findByTestId("button-confirm-import-opening"));
    expect(await screen.findByText("Import Complete")).toBeInTheDocument();
    expect(screen.queryByText(/records created/)).not.toBeInTheDocument();
  });
});

describe("Factory import: supplier opening balance", () => {
  it("overwrites one supplier's opening balance", async () => {
    const page = openImport("ob-edit", {
      api: (api) => {
        api.get("/api/factory/suppliers/with-balances", [
          { id: 3, name: "Acme", openingBalance: "100.00", parentId: null },
          { id: 4, name: "Acme North", openingBalance: null, parentId: 3 },
        ]);
        api.patch("/api/factory/suppliers/:id/opening-balance", { ok: true });
      },
    });
    expect(screen.queryByTestId("button-ob-save")).not.toBeInTheDocument();
    await choose(page, await screen.findByRole("combobox", { name: "Supplier" }), "└ Acme North");
    expect(screen.getByText("Current opening balance:").textContent).toBe("Current opening balance: 0");
    const input = screen.getByRole("textbox", { name: "New Opening Balance (USD)" });
    await page.user.clear(input);
    expect(screen.getByTestId("button-ob-save")).toBeDisabled();
    await page.user.type(input, "2500.75");
    await page.user.click(screen.getByTestId("button-ob-save"));
    await waitFor(() =>
      expect(page.writes()).toEqual([
        { method: "PATCH", path: "/api/factory/suppliers/4/opening-balance", body: { openingBalance: "2500.75" } },
      ])
    );
    const toast = await screen.findByText("Opening balance for Acme North updated to 2500.75");
    expect(within(defined(toast.parentElement, "toast.parentElement")).getByText("Saved")).toBeInTheDocument();
  });

  it("reports a refused opening balance", async () => {
    const page = openImport("ob-edit", {
      api: (api) => {
        api.get("/api/factory/suppliers/with-balances", [
          { id: 3, name: "Acme", openingBalance: "100", parentId: null },
        ]);
        api.patch("/api/factory/suppliers/:id/opening-balance", respond(409, { message: "Period locked" }));
      },
    });
    await choose(page, await screen.findByRole("combobox", { name: "Supplier" }), "Acme");
    await page.user.click(screen.getByTestId("button-ob-save"));
    expect(await screen.findByText("Period locked")).toBeInTheDocument();
  });
});
