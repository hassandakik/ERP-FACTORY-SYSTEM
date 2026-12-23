/**
 * Processing a new Stock Transfer Order: the exact request sent, the
 * validation that blocks it (nothing sent), server rejections, and how the
 * screen behaves for retail companies, inside the Vouchers page and for a
 * View Only user.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { format } from "date-fns";
import { respond } from "../pageHarness";
import { JEANS, SHIRTS, SHOP, WAREHOUSE, YARD, orderItem } from "./stoFixtures";
import {
  DRAFT_KEY,
  addFromMatrix,
  chooseDestination,
  expandGroup,
  openOrder,
  orderRows,
  processOrder,
  waitForOrderRows,
} from "./stoPage";

const today = () => format(new Date(), "yyyy-MM-dd");

describe("Processing a Stock Transfer Order", () => {
  it("posts the order with its destination, date and lines, then clears it", async () => {
    const page = openOrder({
      sources: [YARD.id, WAREHOUSE.id],
      api: (api) => api.post("/api/stock-transfer-orders", { id: 1, voucherNumber: "STO-1" }),
    });
    await expandGroup(page, "Clothing");
    await addFromMatrix(page, SHIRTS.id, YARD.id, "4");
    await addFromMatrix(page, JEANS.id, YARD.id, "2");
    await addFromMatrix(page, SHIRTS.id, WAREHOUSE.id, "5");
    await chooseDestination(page, "Shop");
    expect(screen.getByText("Sending to:").nextSibling).toHaveTextContent("Shop");
    await page.user.click(screen.getByRole("switch", { name: "Optional" }));
    await processOrder(page);

    await waitFor(() => expect(page.sent("POST", "/api/stock-transfer-orders")).toHaveLength(1));
    expect(page.sent("POST", "/api/stock-transfer-orders")[0]).toEqual({
      destinationLocationId: SHOP.id,
      notes: "Stock Transfer Order - 3 items",
      voucherDate: today(),
      optional: true,
      items: [
        { stockItemId: SHIRTS.id, sourceLocationId: WAREHOUSE.id, quantity: "5" },
        { stockItemId: SHIRTS.id, sourceLocationId: YARD.id, quantity: "4" },
        { stockItemId: JEANS.id, sourceLocationId: YARD.id, quantity: "2" },
      ],
    });
    expect(await screen.findByText("Successfully created stock transfer voucher")).toBeInTheDocument();
    await waitForOrderRows(0);
    expect(window.localStorage.getItem(DRAFT_KEY)).toBeNull();
    expect(page.path()).toBe("/stock-transfer-order");
  });

  it("lists every problem on Validate and sends nothing", async () => {
    const page = openOrder({ sources: [YARD.id] });
    await page.user.click(await screen.findByTestId("button-validate-order"));
    expect(await screen.findByText("Validation Errors")).toBeInTheDocument();
    expect(screen.getByText("Please select a destination location")).toBeInTheDocument();
    expect(screen.getByText("Order is empty. Please add items to transfer")).toBeInTheDocument();
    expect(screen.getByText("Found 2 issue(s) that need to be fixed")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("passes validation once the order is complete", async () => {
    const page = openOrder({ sources: [YARD.id] });
    await expandGroup(page, "Clothing");
    await addFromMatrix(page, JEANS.id, YARD.id, "3");
    await chooseDestination(page, "Shop");
    await page.user.click(screen.getByTestId("button-validate-order"));
    expect(await screen.findByText("Order is ready to process")).toBeInTheDocument();
    expect(screen.queryByText("Validation Errors")).toBeNull();
  });

  it("refuses to send stock to the location it comes from", async () => {
    const page = openOrder({ sources: [YARD.id] });
    await expandGroup(page, "Clothing");
    await addFromMatrix(page, SHIRTS.id, YARD.id, "4");
    await chooseDestination(page, "Yard");
    await processOrder(page);
    expect(await screen.findByText("Shirts: Source and destination cannot be the same location")).toBeInTheDocument();
    expect(screen.getByText("Please fix validation errors first")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("refuses a restored line that asks for more than was available", async () => {
    const page = openOrder({
      sources: [YARD.id],
      draft: { destinationLocationId: SHOP.id, orderItems: [orderItem({ quantity: 50, availableQty: 40 })] },
    });
    await page.user.click(await screen.findByTestId("button-restore-draft"));
    await waitForOrderRows(1);
    await processOrder(page);
    expect(await screen.findByText("Shirts from Yard: Requested 50 but only 40 available")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("reports a rejected order and keeps the lines", async () => {
    const page = openOrder({
      sources: [YARD.id],
      api: (api) => api.post("/api/stock-transfer-orders", respond(422, { message: "Accounting period is closed" })),
    });
    await expandGroup(page, "Clothing");
    await addFromMatrix(page, JEANS.id, YARD.id, "3");
    await chooseDestination(page, "Shop");
    await processOrder(page);
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(screen.getByText(/Accounting period is closed/)).toBeInTheDocument();
    expect(orderRows()).toEqual(["JeansFrom: Yard | 3 bale"]);
    await waitFor(() => expect(screen.getByTestId("button-process-order")).toBeEnabled());
  });

  it("leaves a company switch to the app-wide message and keeps the lines", async () => {
    const page = openOrder({
      sources: [YARD.id],
      api: (api) =>
        api.post(
          "/api/stock-transfer-orders",
          respond(409, { code: "COMPANY_SESSION_CHANGED", message: "You switched company in another tab" })
        ),
    });
    await expandGroup(page, "Clothing");
    await addFromMatrix(page, JEANS.id, YARD.id, "2");
    await chooseDestination(page, "Shop");
    await processOrder(page);
    expect(await screen.findByText("You switched company in another tab")).toBeInTheDocument();
    expect(screen.queryByText("Save failed")).toBeNull();
    expect(orderRows()).toEqual(["JeansFrom: Yard | 2 bale"]);
  });

  it("lets a View Only user build an order but shows the server's refusal", async () => {
    const page = openOrder({
      role: "View Only",
      sources: [YARD.id],
      api: (api) =>
        api.post(
          "/api/stock-transfer-orders",
          respond(403, { message: "View Only users cannot change business records." })
        ),
    });
    await expandGroup(page, "Clothing");
    await addFromMatrix(page, JEANS.id, YARD.id, "1");
    await chooseDestination(page, "Shop");
    await processOrder(page);
    expect(await screen.findByText(/View Only users cannot change business records/)).toBeInTheDocument();
    expect(orderRows()).toHaveLength(1);
    expect(page.sent("POST", "/api/stock-transfer-orders")).toHaveLength(1);
  });

  it("sends retail companies to the Stock Transfer voucher instead", async () => {
    const page = openOrder({ company: { companyType: "retail" } });
    await waitFor(() => expect(page.path()).toBe("/vouchers?tab=transfer"));
    expect(screen.queryByText("Inventory Matrix")).toBeNull();
  });

  it("uses a section heading inside the Vouchers page", async () => {
    openOrder({ onSwitchToNormalView: () => undefined });
    const header = await screen.findByTestId("stock-transfer-order-section-header");
    expect(within(header).getByRole("heading", { name: "Stock Transfer Order" })).toBeInTheDocument();
    expect(screen.queryByText("Build orders by selecting items from multiple source locations")).toBeNull();
  });
});
