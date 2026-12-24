/**
 * Retail companies transfer exact retail variants: lines come from the source
 * location's retail stock (picked or scanned), quantities are checked against
 * what the source holds, and Save posts one retail transfer.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { StockTransferForm } from "@/pages/vouchers/StockTransferForm";
import type { RetailPosItem } from "@/pages/pos/retailPosTypes";
import { renderPage, respond, type RenderedPage } from "../pageHarness";
import type { FakeApi } from "../fakeApi";
import { BRANCH, LOCATIONS, MAIN, WAREHOUSE } from "./stockTransferPage";

function variant(overrides: Partial<RetailPosItem>): RetailPosItem {
  return {
    variantId: 1,
    productId: 1,
    code: "P1",
    name: "Linen Shirt",
    brand: "Acme",
    imageUrls: [],
    color: "Red",
    size: "M",
    sku: null,
    barcode: "200001",
    price: 20,
    quantity: 3,
    ...overrides,
  };
}

const SHIRT = variant({});
const JEANS = variant({
  variantId: 2,
  productId: 2,
  name: "Slim Jeans",
  color: "Blue",
  size: "32",
  barcode: "200002",
  quantity: 5,
});
const SOLD_OUT = variant({
  variantId: 3,
  productId: 3,
  name: "Wool Cap",
  color: "Grey",
  size: "S",
  barcode: "200003",
  quantity: 0,
});

function openRetail(api: (api: FakeApi) => void = () => undefined, isPOS = false): RenderedPage {
  return renderPage(<StockTransferForm voucherIdToEdit={null} isPOS={isPOS} />, {
    route: "/vouchers?tab=transfer",
    company: { companyType: "retail" },
    api: (fake) => {
      fake.get("/api/locations", LOCATIONS);
      fake.get("/api/pos/retail/items", ({ query }) =>
        query.get("search") === "jeans" ? [JEANS] : [SHIRT, JEANS, SOLD_OUT]
      );
      api(fake);
    },
  });
}

async function chooseRetail(page: RenderedPage, which: "Source location" | "Destination location", name: string) {
  const testId = which === "Source location" ? "retail-transfer-source" : "retail-transfer-destination";
  await page.user.click(screen.getByTestId(testId));
  await page.user.click(await screen.findByRole("option", { name }));
}

async function pick(page: RenderedPage, item: RetailPosItem): Promise<void> {
  await page.user.click(
    await screen.findByRole("button", { name: `Add ${item.name} ${item.color} ${item.size} to transfer` })
  );
}

describe("Retail stock transfer", () => {
  it("starts from the first location and lists its retail stock", async () => {
    const page = openRetail();
    await pick(page, SHIRT);
    expect(screen.getByTestId("retail-transfer-source")).toHaveTextContent(MAIN.name);
    expect(screen.getByRole("button", { name: /Add Wool Cap/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Add Wool Cap/ })).toHaveTextContent("Out of stock");
    expect(screen.getByRole("button", { name: /Add Slim Jeans/ })).toHaveTextContent("Available: 5");
    const items = page.api.callsTo("GET", "/api/pos/retail/items");
    expect(items[0].query.get("locationId")).toBe(String(MAIN.id));
  });

  it("adds one per pick up to the stock held, and totals items and quantity", async () => {
    const page = openRetail();
    await pick(page, SHIRT);
    await pick(page, SHIRT);
    await pick(page, JEANS);
    await pick(page, SHIRT);
    await pick(page, SHIRT); // a 4th shirt is more than the 3 at the source
    expect(screen.getByTestId("retail-transfer-qty-1")).toHaveValue("3");
    expect(screen.getByTestId("retail-transfer-qty-2")).toHaveValue("1");
    expect(screen.getByTestId("retail-transfer-actions")).toHaveTextContent("2 items · 4 qty");
    await page.user.click(screen.getByRole("button", { name: "Remove Slim Jeans" }));
    expect(screen.getByTestId("retail-transfer-actions")).toHaveTextContent("1 items · 3 qty");
  });

  it("posts the retail transfer with the exact request", async () => {
    const page = openRetail((api) => api.post("/api/pos/retail/transfers", respond(201, { operationId: 55 })));
    await pick(page, SHIRT);
    await pick(page, JEANS);
    const qty = screen.getByTestId("retail-transfer-qty-2");
    await page.user.clear(qty);
    await page.user.type(qty, "4");
    await chooseRetail(page, "Destination location", BRANCH.name);
    await page.user.type(screen.getByTestId("retail-transfer-notes"), "  Window display  ");
    await page.user.click(screen.getByTestId("retail-transfer-save"));

    await waitFor(() => expect(page.sent("POST", "/api/pos/retail/transfers")).toHaveLength(1));
    expect(page.sent("POST", "/api/pos/retail/transfers")[0]).toEqual({
      idempotencyKey: expect.any(String),
      fromLocationId: MAIN.id,
      toLocationId: BRANCH.id,
      notes: "Window display",
      items: [
        { variantId: SHIRT.variantId, quantity: 1 },
        { variantId: JEANS.variantId, quantity: 4 },
      ],
    });
    expect(await screen.findByText("RETAIL-TRANSFER-55 · 2 items")).toBeInTheDocument();
    expect(screen.getByText("Scan a barcode or choose an item from the right sidebar.")).toBeInTheDocument();
  });

  it("refuses more than the source holds and sends nothing", async () => {
    const page = openRetail();
    await pick(page, SHIRT);
    const qty = screen.getByTestId("retail-transfer-qty-1");
    await page.user.clear(qty);
    await page.user.type(qty, "7");
    await chooseRetail(page, "Destination location", BRANCH.name);
    await page.user.click(screen.getByTestId("retail-transfer-save"));
    expect(await screen.findByText("Check the transfer quantities")).toBeInTheDocument();
    expect(screen.getByText("Linen Shirt has 3 available at source.")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("cannot save while source and destination are the same or no destination is chosen", async () => {
    const page = openRetail();
    await pick(page, SHIRT);
    expect(screen.getByTestId("retail-transfer-save")).toBeDisabled();
    await chooseRetail(page, "Destination location", WAREHOUSE.name);
    expect(screen.getByTestId("retail-transfer-save")).toBeEnabled();
    // Moving the source onto the destination clears the lines and leaves nothing to save.
    await chooseRetail(page, "Source location", WAREHOUSE.name);
    expect(screen.queryByTestId("retail-transfer-line-1")).toBeNull();
    expect(screen.getByTestId("retail-transfer-save")).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("adds a scanned barcode and names an unknown one", async () => {
    const page = openRetail((api) =>
      api.get("/api/pos/retail/barcodes/:code", ({ params }) =>
        params.code === JEANS.barcode ? JEANS : respond(404, { message: "Not found" })
      )
    );
    await pick(page, SHIRT);
    const search = screen.getByRole("textbox", { name: "Search retail variants or scan barcode" });
    await page.user.type(search, `${JEANS.barcode}{Enter}`);
    expect(await screen.findByTestId("retail-transfer-line-2")).toHaveTextContent("Slim Jeans");
    expect(search).toHaveValue("");
    await page.user.type(search, "999{Enter}");
    expect(await screen.findByText("Barcode not found")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it.each([
    [
      "an archived variant",
      respond(410, { message: "Archived", code: "RETAIL_VARIANT_INACTIVE" }),
      /archived|Couldn't scan/,
    ],
    ["a sold-out variant", SOLD_OUT, "Out of stock at the selected source"],
    ["a failed lookup", respond(500, { message: "Scanner service down" }), "Couldn't scan the item"],
  ])("adds nothing for %s", async (_case, reply, message) => {
    const page = openRetail((api) => api.get("/api/pos/retail/barcodes/:code", reply));
    await pick(page, SHIRT);
    await page.user.type(
      screen.getByRole("textbox", { name: "Search retail variants or scan barcode" }),
      `${SOLD_OUT.barcode}{Enter}`
    );
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getAllByTestId(/^retail-transfer-line-/)).toHaveLength(1);
  });

  it("keeps the lines and gives the reason when the server refuses the transfer", async () => {
    const page = openRetail((api) => api.post(/transfer/, respond(409, { message: "Stock changed meanwhile" })));
    await pick(page, SHIRT);
    await chooseRetail(page, "Destination location", BRANCH.name);
    await page.user.click(screen.getByTestId("retail-transfer-save"));
    expect(await screen.findByText("Stock changed meanwhile")).toBeInTheDocument();
    expect(screen.getByTestId("retail-transfer-line-1")).toHaveTextContent("Linen Shirt");
  });

  it("searches the source's variants by name", async () => {
    const page = openRetail();
    await pick(page, SHIRT);
    await page.user.type(screen.getByRole("textbox", { name: "Search retail variants or scan barcode" }), "jeans");
    await waitFor(() => expect(screen.queryByRole("button", { name: /Add Linen Shirt/ })).toBeNull());
    expect(screen.getByRole("button", { name: /Add Slim Jeans/ })).toBeInTheDocument();
  });

  it("says when the source's stock cannot load", async () => {
    openRetail((api) => api.get("/api/pos/retail/items", respond(500, { message: "down" })));
    expect(await screen.findByText("Unable to load inventory for this location.")).toBeInTheDocument();
  });

  it("is not available to POS users", async () => {
    const page = openRetail(() => undefined, true);
    expect(await screen.findByText("Retail stock transfers require an authorized non-POS user.")).toBeInTheDocument();
    expect(screen.queryByTestId("retail-transfer-save")).toBeNull();
    expect(page.api.callsTo("GET", "/api/pos/retail/items")).toEqual([]);
    expect(
      within(screen.getByTestId("retail-voucher-transfer")).getByText("Retail Stock Transfer")
    ).toBeInTheDocument();
  });
});
