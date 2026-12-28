/**
 * Properties PO Import: one supplier workbook, each physical container sent to
 * one ERP company through its enabled trading relationship.
 */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import POImport from "@/pages/poimport/POImport";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";

const API = "/api/intercompany-container-trading";
const box = (containerNumber: string, fields: Record<string, unknown> = {}) => ({
  containerNumber,
  itemsCount: 1,
  posCount: 1,
  itemsTotal: 1000,
  chargesTotal: 120,
  grandTotal: 1120,
  supplierCode: "EXT",
  charges: { freight: 100, surcharge: 30, fumigation: 0, discount: 10, documentCharges: 0 },
  items: [{ poNumber: "PO-1", itemName: "", barcode: "998", quantity: 1200, rate: 0.5, lineTotal: 600 }],
  ...fields,
});
const PREVIEW = {
  fileName: "order.xlsx",
  sha256: "sha-1",
  rowCount: 2,
  containers: [box("BOX-1"), box("BOX-2", { charges: undefined, items: [] })],
};
const OUTCOME = {
  batchId: 77,
  createdDestinationStockItems: 3,
  containerCount: 2,
  totalIntercompanyCost: "2240.00",
  containers: [
    {
      containerNumber: "BOX-1",
      destinationCompanyId: 4,
      destinationPoId: 801,
      sourcePoIds: [1],
      landedTotal: "1120.00",
    },
    {
      containerNumber: "BOX-2",
      destinationCompanyId: 9,
      destinationPoId: 802,
      sourcePoIds: [2],
      landedTotal: "1120.00",
    },
  ],
};

function open(options: RenderPageOptions = {}) {
  return renderPage(<POImport />, {
    company: { companyType: "properties" },
    ...options,
    api: (api) => {
      api.get(`${API}/setup`, {
        sourceCompanyId: 1,
        destinations: [
          { id: 4, name: "Lubumbashi", code: "LUB" },
          { id: 5, name: "Kolwezi", code: "KOL" },
        ],
        suppliers: [{ id: 21, companyId: 1, legalName: "External Mill", code: "EXT" }],
        policies: [{ id: 37, destinationCompanyId: 4, tradeEnabled: true }],
      });
      api.post(`${API}/preview`, PREVIEW);
      api.post(`${API}/relationships/auto`, ({ body }) => {
        const { destinationCompanyId } = body as { destinationCompanyId: number };
        return { relationshipId: destinationCompanyId === 4 ? 37 : 38, destinationCompanyId, tradeEnabled: true };
      });
      api.post(`${API}/import`, OUTCOME);
      options.api?.(api);
    },
  });
}
const press = (page: RenderedPage, id: string) => page.user.click(screen.getByTestId(id));
const file = new File(["bytes"], "order.xlsx");

async function parse(page: RenderedPage) {
  await screen.findByRole("option", { name: "Kolwezi" });
  await page.user.upload(screen.getByLabelText(/Step 1/), file);
  await press(page, "button-parse");
  return screen.findByTestId("intercompany-po-preview");
}
async function parseAndConfigure(page: RenderedPage) {
  await parse(page);
  await page.user.selectOptions(screen.getByLabelText("Supplier *"), "21");
  await page.user.selectOptions(screen.getByLabelText("Destination *"), "4");
}
function form(page: RenderedPage, path: string) {
  const body = page.sent("POST", `${API}${path}`).at(-1);
  if (!(body instanceof FormData)) throw new Error(`${path} was not sent as a form`);
  return Object.fromEntries(
    [...body.entries()].map(([key, value]) => [key, key === "selections" ? JSON.parse(String(value)) : value])
  );
}

describe("importing for the group", () => {
  it("sends each container through its own relationship and shows the result", async () => {
    const page = open({ role: "Owner" });
    await parseAndConfigure(page);
    expect(form(page, "/preview")).toEqual({ file });
    const first = screen.getByTestId("po-container-BOX-1");
    // An unnamed line falls back to its barcode; zero charges are not listed.
    expect(within(first).getByRole("cell", { name: "998" })).toBeInTheDocument();
    // The total bar repeats the quantity of the container's only line.
    expect(within(first).getAllByRole("cell", { name: "1,200" })).toHaveLength(2);
    expect(first.querySelector("tfoot")).toHaveTextContent("1,200");
    expect(within(first).getByText("Discount").parentElement).toHaveTextContent("-$10");
    expect(within(first).queryByText("Fumigation")).toBeNull();
    expect(within(screen.getByTestId("po-container-BOX-2")).getByText("Charges").parentElement).toHaveTextContent(
      "$120"
    );
    await page.user.selectOptions(screen.getByLabelText("Destination: BOX-2"), "5");
    fireEvent.change(screen.getByLabelText("Import Date"), { target: { value: "2026-04-02" } });
    await press(page, "button-import");
    const result = await screen.findByTestId("intercompany-po-import-result");
    expect(page.sent("POST", `${API}/relationships/auto`)).toEqual([
      { destinationCompanyId: 4 },
      { destinationCompanyId: 5 },
    ]);
    expect(form(page, "/import")).toEqual({
      file,
      externalSupplierId: "21",
      importDate: "2026-04-02",
      selections: [
        { containerNumber: "BOX-1", relationshipId: 37, chargesConfirmed: true },
        { containerNumber: "BOX-2", relationshipId: 38, chargesConfirmed: true },
      ],
    });
    expect(result).toHaveTextContent("Batch: 77 · Linked containers: 2 · $2,240");
    expect(screen.getByTestId("imported-stock-item-count")).toHaveTextContent("3");
    expect(within(result).getByRole("cell", { name: "Lubumbashi" })).toBeInTheDocument();
    // A company the user cannot see is shown by its number.
    expect(within(result).getByRole("cell", { name: "9" })).toBeInTheDocument();
    expect(screen.queryByTestId("intercompany-po-preview")).toBeNull();
    await page.user.click(within(result).getByRole("button", { name: "Open Tracking" }));
    expect(page.path()).toBe("/properties/tracking");
  });

  it("puts an overridden container back on the default destination", async () => {
    const page = open({ role: "Admin" });
    await parseAndConfigure(page);
    const second = screen.getByLabelText("Destination: BOX-2");
    await page.user.selectOptions(second, "5");
    await page.user.selectOptions(second, "__default");
    await press(page, "button-import");
    const result = await screen.findByTestId("intercompany-po-import-result");
    expect(form(page, "/import").selections).toEqual([
      { containerNumber: "BOX-1", relationshipId: 37, chargesConfirmed: true },
      { containerNumber: "BOX-2", relationshipId: 37, chargesConfirmed: true },
    ]);
    await page.user.click(within(result).getByRole("button", { name: "Open Properties Containers" }));
    expect(page.path()).toBe("/properties/containers");
  });

  it("does not let an Admin enable a new trading relationship", async () => {
    const page = open({ role: "Admin" });
    await parseAndConfigure(page);
    expect(screen.queryByTestId("properties-existing-po-review")).toBeNull();
    await page.user.selectOptions(screen.getByLabelText("Destination *"), "5");
    await press(page, "button-import");
    expect(await screen.findByText("Import not posted")).toBeInTheDocument();
    expect(screen.getByText(/An Owner or Developer must enable trading/)).toBeInTheDocument();
    expect(page.sent("POST", `${API}/import`)).toEqual([]);
    expect(page.sent("POST", `${API}/relationships/auto`)).toEqual([]);
  });

  it("posts nothing when the relationship cannot be enabled", async () => {
    const page = open({
      role: "Developer",
      api: (api) =>
        api.post(`${API}/relationships/auto`, { relationshipId: 37, destinationCompanyId: 4, tradeEnabled: false }),
    });
    await parseAndConfigure(page);
    await press(page, "button-import");
    expect(await screen.findByText("Trading partner setup was rejected")).toBeInTheDocument();
    expect(page.sent("POST", `${API}/import`)).toEqual([]);
  });

  it("keeps the preview when the server refuses the import", async () => {
    const page = open({
      api: (api) => api.post(`${API}/import`, respond(409, { message: "BOX-1 was already imported" })),
    });
    await parseAndConfigure(page);
    await press(page, "button-import");
    expect(await screen.findByText("BOX-1 was already imported")).toBeInTheDocument();
    expect(screen.getByTestId("button-import")).toBeEnabled();
    expect(screen.queryByTestId("intercompany-po-import-result")).toBeNull();
  });
});

describe("reviewing before posting", () => {
  const STOCK = {
    fileSha256: "sha-1",
    sourceCompanyId: 1,
    createdItemCount: 1,
    createdPropertiesItemCount: 2,
    reusedLineCount: 31,
    rows: Array.from({ length: 32 }, (_, index) => ({
      containerNumber: "BOX-1",
      destinationCompanyId: index === 1 ? 9 : 4,
      excelRow: index + 2,
      code: `C${index}`,
      name: "Jeans",
      uom: "bale",
      action: index === 0 ? "create" : "reuse",
    })),
  };
  it("checks destination stock for the chosen companies", async () => {
    const page = open({ api: (api) => api.post(`${API}/stock-preview`, STOCK) });
    await parse(page);
    expect(screen.getByTestId("button-verify-destination-stock")).toBeDisabled();
    await page.user.selectOptions(screen.getByLabelText("Supplier *"), "21");
    await page.user.selectOptions(screen.getByLabelText("Destination *"), "4");
    await press(page, "button-verify-destination-stock");
    const counts = await screen.findByTestId("stock-review-counts");
    expect(counts).toHaveTextContent("New items to be created: 1 · Existing item lines verified: 31");
    expect(counts).toHaveTextContent("New Properties items to be created: 2");
    expect(form(page, "/stock-preview")).toEqual({
      file,
      externalSupplierId: "21",
      selections: [
        { containerNumber: "BOX-1", destinationCompanyId: 4 },
        { containerNumber: "BOX-2", destinationCompanyId: 4 },
      ],
    });
    const review = within(screen.getByTestId("properties-po-stock-review"));
    expect(review.getByRole("cell", { name: "Create item" })).toBeInTheDocument();
    expect(review.getByRole("cell", { name: "C0 — Jeans (bale)" })).toBeInTheDocument();
    expect(review.getByRole("cell", { name: "9" })).toBeInTheDocument();
    expect(review.queryByRole("cell", { name: "C30 — Jeans (bale)" })).toBeNull();
    expect(review.getByText("Additional verified lines are not shown.")).toBeInTheDocument();
  });

  it("says why stock cannot be verified", async () => {
    const page = open({
      api: (api) => api.post(`${API}/stock-preview`, respond(422, { message: "Barcode 998 is ambiguous" })),
    });
    await parseAndConfigure(page);
    await press(page, "button-verify-destination-stock");
    expect(await screen.findByText("Stock verification blocked")).toBeInTheDocument();
    expect(screen.getByText("Barcode 998 is ambiguous")).toBeInTheDocument();
  });

  it("clears the preview without sending anything", async () => {
    const page = open();
    await parseAndConfigure(page);
    await page.user.click(screen.getByRole("button", { name: "Clear preview" }));
    expect(screen.queryByTestId("intercompany-po-preview")).toBeNull();
    expect(page.sent("POST", `${API}/import`)).toEqual([]);
  });

  it("reports an unreadable workbook", async () => {
    const page = open({
      api: (api) => api.post(`${API}/preview`, respond(400, { message: "Sheet 'PO Import' is missing" })),
    });
    await screen.findByRole("option", { name: "Kolwezi" });
    await page.user.upload(screen.getByLabelText(/Step 1/), file);
    await press(page, "button-parse");
    expect(await screen.findByText("Sheet 'PO Import' is missing")).toBeInTheDocument();
    expect(screen.getByTestId("button-parse")).toBeEnabled();
  });

  it("says when the setup cannot be read, or holds no company or supplier", async () => {
    const failed = open({
      api: (api) => api.get(`${API}/setup`, respond(403, { message: "Properties access required" })),
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Properties access required");
    failed.unmount();
    const page = open({
      api: (api) => api.get(`${API}/setup`, { sourceCompanyId: 1, destinations: [], suppliers: [], policies: [] }),
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(/No authorized ERP destinations/);
    await page.user.upload(screen.getByLabelText(/Step 1/), file);
    expect(screen.getByTestId("button-parse")).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Manage Suppliers" }));
    expect(page.path()).toBe("/properties/suppliers");
  });
});
