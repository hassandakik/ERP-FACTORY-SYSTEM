/**
 * ERP PO Import: parse a workbook, choose supplier/container/currency, validate,
 * import. What is posted is what was validated; anything edited in between asks
 * for validation again.
 */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import POImport from "@/pages/poimport/POImport";
import { choose, fill } from "../pageControls";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";

const line = (itemName: string, fields: Record<string, unknown> = {}) => ({
  rowNum: 2,
  poNumber: "PO-7",
  containerNumber: "CNTR-1",
  supplierCode: "ACME",
  barcode: "111",
  stockItemId: 51,
  itemName,
  quantity: 10,
  rate: 25,
  lineTotal: 250,
  ...fields,
});
const container = (fields: Record<string, unknown> = {}) => ({
  containerNumber: "CNTR-1",
  supplierCode: "ACME",
  itemsCount: 2,
  posCount: 1,
  itemsTotal: 250,
  charges: { freight: 40, surcharge: 5, fumigation: 6, discount: 7, documentCharges: 8 },
  chargesTotal: 52,
  grandTotal: 302,
  items: [line("Jeans"), line("", { barcode: "222", stockItemId: null, quantity: 1, rate: 0, lineTotal: 0 })],
  pos: ["PO-7"],
  ...fields,
});
const parsed = (containers = [container()]) => ({
  fileHash: "abc123",
  fileName: "order.xlsx",
  rowCount: 2,
  preview: containers,
});
const PASSED = { valid: true, errors: [], resolvedItems: [{ index: 1, stockItemId: 52, itemName: "Shirts" }] };

function open(options: RenderPageOptions = {}) {
  return renderPage(<POImport />, {
    ...options,
    api: (api) => {
      api.get("/api/suppliers", [
        { id: 31, legalName: "Acme Ltd", code: "ACME" },
        { id: 32, legalName: "Beta Ltd", code: "BETA" },
      ]);
      api.get("/api/purchase-orders/parent-freight-accounts", [{ id: 71, name: "Parent freight", code: "5001" }]);
      api.post("/api/po-import/parse", parsed());
      api.post("/api/po-import/validate", PASSED);
      api.post("/api/po-import/import", { containerNumber: "CNTR-1", itemsCount: 2, factoryDispatchReceipt: null });
      options.api?.(api);
    },
  });
}

async function parse(page: RenderedPage) {
  const file = new File(["x"], "order.xlsx");
  await page.user.upload(screen.getByLabelText(/Step 1/), file);
  expect(screen.getByText("Selected: order.xlsx")).toBeInTheDocument();
  await page.user.click(screen.getByTestId("button-parse"));
  await screen.findByText("Preview & Validation");
  return file;
}
const press = (page: RenderedPage, id: string) => page.user.click(screen.getByTestId(id));
const pickSupplier = (page: RenderedPage, name = "Acme Ltd") => choose(page, "select-supplier", name);

describe("an ordinary dollar import", () => {
  it("parses, validates and posts the reviewed container", async () => {
    const page = open();
    const file = await parse(page);
    const form = page.sent("POST", "/api/po-import/parse")[0];
    expect(form instanceof FormData && form.get("file")).toEqual(file);
    expect(screen.getByTestId("input-container-number")).toHaveValue("CNTR-1");
    // The unmatched line is looked up at once, before the user validates.
    expect(await screen.findByRole("cell", { name: "Shirts" })).toBeInTheDocument();
    expect(screen.queryByText("Validation Passed")).toBeNull();
    const total = (label: string) => screen.getByText(label).parentElement;
    expect(total("Freight")).toHaveTextContent("$40");
    expect(total("Discount")).toHaveTextContent("-$7");
    expect(total("Document Charges")).toHaveTextContent("$8");
    expect(total("Grand Total")).toHaveTextContent("$302");
    expect(screen.getByTestId("button-validate")).toBeDisabled();
    await pickSupplier(page);
    fill("input-import-date", "2026-03-01");
    expect(screen.getByTestId("button-import")).toBeDisabled();
    await press(page, "button-validate");
    expect(await screen.findByText("Validation Passed")).toBeInTheDocument();
    await press(page, "button-import");
    await waitFor(() => expect(page.path()).toBe("/containers"));
    expect(screen.getByText("Container CNTR-1 imported with 2 items")).toBeInTheDocument();
    const expected = {
      fileHash: "abc123",
      fileName: "order.xlsx",
      containerNumber: "CNTR-1",
      supplierId: 31,
      importDate: "2026-03-01",
      freightPaidBy: "supplier",
      freightParentAccountId: null,
    };
    // Only the resolved item changed; no amount did.
    const items = [container().items[0], { ...container().items[1], stockItemId: 52, itemName: "Shirts" }];
    const body = { ...expected, preview: [{ ...container(), items }] };
    expect(page.sent("POST", "/api/po-import/validate").at(-1)).toEqual(body);
    expect(page.sent("POST", "/api/po-import/import")).toEqual([body]);
    expect(window.sessionStorage.getItem("po-import-draft:1")).toBeNull();
  });

  it("asks for validation again after any edit", async () => {
    const page = open();
    await parse(page);
    await pickSupplier(page);
    const importButton = () => screen.getByTestId("button-import");
    for (const edit of [
      () => pickSupplier(page, "Beta Ltd"),
      async () => fill("input-container-number", "CNTR-2"),
      async () => fill("input-import-date", "2026-02-01"),
    ]) {
      await press(page, "button-validate");
      await waitFor(() => expect(importButton()).toBeEnabled());
      await edit();
      expect(importButton()).toBeDisabled();
    }
  });

  it("lists validation errors and blocks the import", async () => {
    const page = open({
      api: (api) =>
        api.post("/api/po-import/validate", {
          valid: false,
          errors: ["Selected supplier not found"],
          resolvedItems: [],
        }),
    });
    await parse(page);
    await pickSupplier(page);
    await press(page, "button-validate");
    expect(await screen.findByText("• Selected supplier not found")).toBeInTheDocument();
    expect(screen.getByText("Found 1 error(s). Please fix them before importing.")).toBeInTheDocument();
    expect(screen.getByTestId("button-import")).toBeDisabled();
  });

  it("reports each refused step and keeps the preview", async () => {
    let refuseParse = true;
    let refuseValidate = true;
    const page = open({
      api: (api) => {
        api.post("/api/po-import/parse", () =>
          refuseParse ? respond(400, { message: "Excel file is empty" }) : parsed()
        );
        api.post("/api/po-import/validate", () =>
          refuseValidate ? respond(500, { message: "Stock lookup failed" }) : PASSED
        );
        api.post("/api/po-import/import", respond(409, { message: "Already imported" }));
      },
    });
    await page.user.upload(screen.getByLabelText(/Step 1/), new File(["x"], "order.xlsx"));
    await press(page, "button-parse");
    expect(await screen.findByText("Excel file is empty")).toBeInTheDocument();
    refuseParse = false;
    await press(page, "button-parse");
    await screen.findByText("Preview & Validation");
    await pickSupplier(page);
    await press(page, "button-validate");
    expect(await screen.findByText("Stock lookup failed")).toBeInTheDocument();
    refuseValidate = false;
    await press(page, "button-validate");
    await screen.findByText("Validation Passed");
    await press(page, "button-import");
    expect(await screen.findByText("Already imported")).toBeInTheDocument();
    expect(page.path()).toBe("/");
    expect(screen.getByText("Preview & Validation")).toBeInTheDocument();
  });
});

describe("freight paid by the parent company", () => {
  it("needs the parent account, then posts it", async () => {
    const page = open();
    await parse(page);
    await pickSupplier(page);
    await press(page, "button-freight-by-parent");
    await press(page, "button-validate");
    await screen.findByText("Validation Passed");
    await press(page, "button-import");
    expect(await screen.findByText("Parent freight account required")).toBeInTheDocument();
    expect(page.sent("POST", "/api/po-import/import")).toEqual([]);
    await choose(page, "select-freight-parent-account", "Parent freight");
    await press(page, "button-import");
    await waitFor(() => expect(page.path()).toBe("/containers"));
    expect(page.sent("POST", "/api/po-import/import")[0]).toMatchObject({
      freightPaidBy: "parent",
      freightParentAccountId: 71,
    });
  });

  it("forgets the parent account when the supplier pays after all", async () => {
    const page = open();
    await parse(page);
    await pickSupplier(page);
    await press(page, "button-freight-by-parent");
    await choose(page, "select-freight-parent-account", "Parent freight");
    await press(page, "button-freight-by-supplier");
    await press(page, "button-validate");
    await screen.findByText("Validation Passed");
    expect(page.sent("POST", "/api/po-import/validate").at(-1)).toMatchObject({
      freightPaidBy: "supplier",
      freightParentAccountId: null,
    });
  });
});

describe("a company that also trades in Kwacha", () => {
  const currency = { base: "USD", display: "ZMW", rate: 20, selected: "USD" };

  it("must say which currency the invoice is in, and needs the approved rate for Kwacha", async () => {
    let rate: object | null = null;
    const page = open({
      currency,
      api: (api) => api.get("/api/exchange-rates/latest", ({ query }) => (query.get("asOf") ? rate : { rate: 20 })),
    });
    await parse(page);
    await pickSupplier(page);
    expect(screen.getByTestId("button-validate")).toBeDisabled();
    await choose(page, "select-import-currency", /^ZMW/);
    expect(await screen.findByLabelText(/Historical USD\/ZMW rate/)).toHaveValue("No approved rate");
    await press(page, "button-validate");
    expect(await screen.findByText("Historical rate required")).toBeInTheDocument();
    expect(screen.queryByText("Validation Passed")).toBeNull();
    rate = { rate: "24.5" };
    fill("input-import-date", "2026-03-02");
    await waitFor(() => expect(screen.getByLabelText(/Historical USD\/ZMW rate/)).toHaveValue("24.5"));
    expect(screen.getByText("Grand Total").parentElement).toHaveTextContent("K302");
    await press(page, "button-validate");
    await screen.findByText("Validation Passed");
    expect(page.sent("POST", "/api/po-import/validate").at(-1)).toMatchObject({
      currency: "ZMW",
      exchangeRate: "24.5",
    });
  });

  it("takes the currency the spreadsheet states", async () => {
    const stated = container({ items: [line("Jeans", { currency: "USD", currencyExplicit: true })] });
    const page = open({ currency, api: (api) => api.post("/api/po-import/parse", parsed([stated])) });
    await parse(page);
    expect(await screen.findByText("Invoice currency detected from the spreadsheet.")).toBeInTheDocument();
    await pickSupplier(page);
    await press(page, "button-validate");
    await screen.findByText("Validation Passed");
    expect(page.sent("POST", "/api/po-import/validate").at(-1)).toMatchObject({ currency: "USD" });
  });
});

describe("finding missing stock items", () => {
  it("looks them up again on request and when the user returns to the tab", async () => {
    let resolved: object[] = [];
    const page = open({
      api: (api) =>
        api.post("/api/po-import/validate", () => ({
          valid: false,
          errors: ["Missing item"],
          resolvedItems: resolved,
        })),
    });
    await parse(page);
    await waitFor(() => expect(screen.getByTestId("button-refresh-po-stock-items")).toBeEnabled());
    await press(page, "button-refresh-po-stock-items");
    await waitFor(() => expect(screen.getByTestId("button-refresh-po-stock-items")).toBeEnabled());
    // A lookup is not a validation: no verdict appears.
    expect(screen.queryByText("Validation Errors Found")).toBeNull();
    const before = page.sent("POST", "/api/po-import/validate").length;
    resolved = PASSED.resolvedItems;
    fireEvent(window, new Event("focus"));
    expect(await screen.findByRole("cell", { name: "Shirts" })).toBeInTheDocument();
    expect(page.sent("POST", "/api/po-import/validate")).toHaveLength(before + 1);
    // Everything is matched now, so returning again asks nothing.
    fireEvent(window, new Event("focus"));
    expect(page.sent("POST", "/api/po-import/validate")).toHaveLength(before + 1);
  });
});

describe("the parsed draft", () => {
  it("survives leaving the page, and Cancel throws it away", async () => {
    const first = open();
    await parse(first);
    await pickSupplier(first);
    await press(first, "button-freight-by-parent");
    const saved = window.sessionStorage.getItem("po-import-draft:1");
    first.unmount();
    expect(saved).not.toBeNull();
    window.sessionStorage.setItem("po-import-draft:1", saved ?? "");
    const page = open();
    expect(await screen.findByText("Preview & Validation")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("select-supplier")).toHaveTextContent("Acme Ltd"));
    expect(await screen.findByTestId("select-freight-parent-account")).toBeInTheDocument();
    await press(page, "button-cancel");
    expect(screen.queryByText("Preview & Validation")).toBeNull();
    expect(window.sessionStorage.getItem("po-import-draft:1")).toBeNull();
  });

  it("is ignored when it cannot be read", async () => {
    window.sessionStorage.setItem("po-import-draft:1", "{not json");
    open();
    await waitFor(() => expect(screen.getByTestId("button-parse")).toBeDisabled());
    expect(screen.queryByText("Preview & Validation")).toBeNull();
  });
});

describe("a Factory truck workbook", () => {
  it("warns that the exact supplier code is needed and reports the linked dispatch", async () => {
    const page = open({
      api: (api) => {
        api.post("/api/po-import/parse", parsed([container({ containerNumber: "FD-9" })]));
        api.post("/api/po-import/import", {
          containerNumber: "FD-9",
          itemsCount: 2,
          factoryDispatchReceipt: { origin: { factoryDispatchId: 9 } },
        });
      },
    });
    await parse(page);
    const notice = screen.getByTestId("factory-trip-po-import-notice");
    expect(within(notice).getByText("ACME")).toBeInTheDocument();
    await pickSupplier(page);
    await press(page, "button-validate");
    await screen.findByText("Validation Passed");
    await press(page, "button-import");
    expect(await screen.findByText(/Factory dispatch 9 linked to ERP container FD-9/)).toBeInTheDocument();
  });
});

it("blocks the supplier choice when suppliers cannot be loaded", async () => {
  const page = open({ api: (api) => api.get("/api/suppliers", respond(500, { message: "down" })) });
  await parse(page);
  expect(await screen.findByText("Suppliers could not be loaded for the active company.")).toBeInTheDocument();
  expect(screen.getByTestId("select-supplier")).toBeDisabled();
  expect(screen.getByTestId("button-validate")).toBeDisabled();
});
