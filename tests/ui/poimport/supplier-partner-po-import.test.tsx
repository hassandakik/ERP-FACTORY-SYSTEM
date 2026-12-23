/** Supplier Payable PO Import: the same workbook, posted as a Supplier Partner container. */
import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { SP_CONTAINER_EXCEL_IMPORT_PARSE_PATH, type SpExcelImportContainer } from "@shared/spContainerExcelImport";
import POImport from "@/pages/poimport/POImport";
import { choose, fill } from "../pageControls";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";

const container = (fields: Partial<SpExcelImportContainer> = {}): SpExcelImportContainer => ({
  containerNumber: "SPC-1",
  supplierCode: "ACME",
  supplierId: 31,
  supplierName: "Acme Ltd",
  suggestedInvoiceNumber: "INV-1",
  poNumbers: ["PO-1"],
  itemsCount: 2,
  itemsTotal: 1000,
  charges: { freight: 100, surcharge: 20, fumigation: 30, discount: 50, documentCharges: 10 },
  chargesTotal: 110,
  grandTotal: 1110,
  invoiceTotalUsd: 950,
  discountPct: 5,
  freightEstimateUsd: 100,
  surchargeUsd: 20,
  fumigationUsd: 30,
  documentChargesUsd: 10,
  notes: "Imported from Excel",
  unmatchedArticleCodes: [],
  lines: [
    {
      articleCode: "111",
      description: "Jeans",
      qty: 10,
      unitRateUsd: 105,
      lineTotal: 1050,
      stockItemId: 51,
      poNumber: "PO-1",
    },
    {
      articleCode: "D",
      description: "Discount",
      qty: 1,
      unitRateUsd: -50,
      lineTotal: -50,
      stockItemId: null,
      poNumber: "PO-1",
    },
  ],
  ...fields,
});
const PASSED = { errors: [], warnings: ["Jeans has no category"] };

function open(options: RenderPageOptions = {}) {
  return renderPage(<POImport />, {
    company: { companyType: "supplier_partner" },
    ...options,
    api: (api) => {
      api.get("/api/suppliers", [
        { id: 31, legalName: "Acme Ltd", code: "ACME" },
        { id: 32, legalName: "Beta Ltd", code: "BETA" },
      ]);
      api.post(SP_CONTAINER_EXCEL_IMPORT_PARSE_PATH, { fileName: "sp.xlsx", rowCount: 2, containers: [container()] });
      api.post("/api/sp/containers/import-excel/validate", PASSED);
      api.post("/api/sp/containers", respond(201, { id: 5 }));
      api.post("/api/sp/golden-coast/phase8/containers/import-excel", respond(201, { container: { id: 6 } }));
      options.api?.(api);
    },
  });
}
const press = (page: RenderedPage, id: string) => page.user.click(screen.getByTestId(id));
async function parse(page: RenderedPage) {
  await page.user.upload(screen.getByTestId("input-file-upload"), new File(["x"], "sp.xlsx"));
  await press(page, "button-parse");
  await screen.findByText("Preview & Validation");
}

describe("importing a supplier's container", () => {
  it("validates and posts the invoice total, charges and lines", async () => {
    const page = open();
    await parse(page);
    expect(screen.getByText("-$50.00", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("$1,110.00")).toBeInTheDocument();
    expect(screen.getByTestId("select-supplier")).toHaveTextContent("Acme Ltd");
    fill("input-import-date", "2026-03-01");
    expect(screen.getByTestId("button-import")).toBeDisabled();
    await press(page, "button-validate");
    expect(await screen.findByText("Validation Passed")).toBeInTheDocument();
    expect(screen.getByText("Jeans has no category")).toBeInTheDocument();
    await press(page, "button-import");
    await waitFor(() => expect(page.path()).toBe("/containers"));
    const [validated] = page.sent("POST", "/api/sp/containers/import-excel/validate");
    expect(page.sent("POST", "/api/sp/containers")).toEqual([validated]);
    expect(validated).toEqual({
      importSource: "excel",
      supplierId: 31,
      supplierName: "Acme Ltd",
      containerNumber: "SPC-1",
      invoiceNumber: "INV-1",
      invoiceDate: "2026-03-01",
      invoiceTotalUsd: "950.00",
      discountPct: "5",
      freightEstimateUsd: "100",
      surchargeUsd: "20",
      fumigationUsd: "30",
      documentChargesUsd: "10",
      notes: "Imported from Excel",
      lines: [
        { articleCode: "111", description: "Jeans", qty: "10", unitRateUsd: "105", stockItemId: 51 },
        { articleCode: "D", description: "Discount", qty: "1", unitRateUsd: "-50", stockItemId: null },
      ],
    });
  });

  it("retries a refused import under the same request id, and a changed one under a new id", async () => {
    const page = open({ api: (api) => api.post("/api/sp/containers", respond(500, { message: "Try again" })) });
    await parse(page);
    const post = async () => {
      await press(page, "button-import");
      await waitFor(() => expect(screen.getByTestId("button-import")).toBeEnabled());
    };
    await press(page, "button-validate");
    await screen.findByText("Validation Passed");
    await post();
    expect(await screen.findByText("Try again")).toBeInTheDocument();
    await post();
    fill("input-invoice-number", "INV-2");
    expect(screen.getByTestId("button-import")).toBeDisabled();
    await press(page, "button-validate");
    await screen.findByText("Validation Passed");
    await post();
    const keys = page.api.callsTo("POST", "/api/sp/containers").map((call) => call.headers.get("X-Idempotency-Key"));
    expect(keys).toHaveLength(3);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("switches between the containers of one file", async () => {
    const other = container({ containerNumber: "SPC-2", suggestedInvoiceNumber: "INV-9", supplierId: null });
    const page = open({
      api: (api) =>
        api.post(SP_CONTAINER_EXCEL_IMPORT_PARSE_PATH, {
          fileName: "sp.xlsx",
          rowCount: 4,
          containers: [container(), other],
        }),
    });
    await parse(page);
    await choose(page, "select-sp-excel-container", /SPC-2/);
    expect(screen.getByTestId("input-container-number")).toHaveValue("SPC-2");
    expect(screen.getByTestId("input-invoice-number")).toHaveValue("INV-9");
    // No supplier matched the file, so one must be chosen first.
    expect(screen.getByTestId("button-validate")).toBeDisabled();
    await choose(page, "select-supplier", "Beta Ltd");
    fill("input-container-number", " SPC-3 ");
    await press(page, "button-validate");
    await screen.findByText("Validation Passed");
    expect(page.sent("POST", "/api/sp/containers/import-excel/validate")[0]).toMatchObject({
      supplierId: 32,
      containerNumber: "SPC-3",
      invoiceNumber: "INV-9",
    });
  });

  it("sends Fresh Start goods through the Golden Coast import, without a supplier", async () => {
    const page = open({
      api: (api) =>
        api.post(SP_CONTAINER_EXCEL_IMPORT_PARSE_PATH, {
          fileName: "sp.xlsx",
          rowCount: 2,
          freshStartOtwSource: true,
          containers: [container({ supplierId: null })],
        }),
    });
    await parse(page);
    expect(screen.getByTestId("fresh-start-otw-source")).toBeInTheDocument();
    expect(screen.queryByTestId("select-supplier")).toBeNull();
    await press(page, "button-validate");
    await screen.findByText("Validation Passed");
    await press(page, "button-import");
    await waitFor(() => expect(page.path()).toBe("/containers"));
    expect(page.sent("POST", "/api/sp/golden-coast/phase8/containers/import-excel")[0]).toMatchObject({
      supplierId: null,
      supplierName: expect.stringContaining("Fresh Start"),
    });
    expect(page.sent("POST", "/api/sp/containers")).toEqual([]);
  });
});

describe("problems", () => {
  it("shows validation errors and refused requests", async () => {
    let reply: object = respond(400, { errors: ["Bad date", "Bad total"] });
    const page = open({ api: (api) => api.post("/api/sp/containers/import-excel/validate", () => reply) });
    await parse(page);
    await press(page, "button-validate");
    expect(await screen.findByText("Bad date; Bad total")).toBeInTheDocument();
    reply = { errors: ["Container already exists"], warnings: [] };
    await press(page, "button-validate");
    expect(await screen.findByText("Validation Errors")).toBeInTheDocument();
    expect(screen.getByTestId("button-import")).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(page.path()).toBe("/containers");
  });

  it("explains an unreadable or empty workbook, and a company without suppliers", async () => {
    let reply: object = respond(400, { message: "Not a workbook" });
    const page = open({
      api: (api) => {
        api.get("/api/suppliers", []);
        api.post(SP_CONTAINER_EXCEL_IMPORT_PARSE_PATH, () => reply);
      },
    });
    await page.user.upload(screen.getByTestId("input-file-upload"), new File(["x"], "sp.xlsx"));
    await press(page, "button-parse");
    expect(await screen.findByText("Not a workbook")).toBeInTheDocument();
    reply = { fileName: "sp.xlsx", rowCount: 0, containers: [] };
    await press(page, "button-parse");
    expect(await screen.findByText("No containers found")).toBeInTheDocument();
    reply = { fileName: "sp.xlsx", rowCount: 1, containers: [container({ containerNumber: "", supplierId: null })] };
    await press(page, "button-parse");
    expect(await screen.findByText(/No suppliers set up for this company/)).toBeInTheDocument();
    expect(screen.getByTestId("button-validate")).toBeDisabled();
  });
});
