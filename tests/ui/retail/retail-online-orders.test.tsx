/** Online orders inbox: finding an order, deciding on it and turning it into a paid sale. */
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { RetailOnlineOrdersButton } from "@/pages/retail/RetailOnlineOrdersButton";
import { onlineOrderPath } from "@shared/retailOnlineOrderLink";
import type { StaffOrder, StaffOrderDecision } from "@shared/retailOnlineOrderStaffContract";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";

const ORDERS = "/api/retail/online-orders";
const DECISION = `${ORDERS}/:id/decision`;
const SALES = "/api/pos/retail/sales";
const PRICE = "/api/pos/retail/cart-preview";
const ID = "0f0e0d0c-1111-4222-8333-444455556666";

const order = (fields: Partial<StaffOrder> = {}): StaffOrder => ({
  id: ID,
  customer_name: "Rana",
  phone: "+96170123456",
  area: "Hamra",
  fulfillment: "delivery",
  address: "Main street",
  notes: "Call first",
  status: "pending",
  created_at: "2026-06-14T10:00:00Z",
  expires_at: "2026-06-16T10:00:00Z",
  decided_at: null,
  notification_state: "accepted",
  notification_attempts: 1,
  total_pieces: 3,
  allocations: [
    {
      variant_id: 1,
      location_id: 2,
      name: "Shirt",
      code: "TS",
      color: "Blue",
      size: "M",
      barcode: "a",
      location: "Main",
      quantity: 2,
    },
    {
      variant_id: 4,
      location_id: 3,
      name: "Belt",
      code: "BL",
      color: "Tan",
      size: "L",
      barcode: "b",
      location: "Annex",
      quantity: 1,
    },
  ],
  decisions: [],
  fulfillments: [],
  ...fields,
});

function openInbox(orders: StaffOrder[], options: RenderPageOptions = {}) {
  return renderPage(<RetailOnlineOrdersButton companyId={7} />, {
    role: "Owner",
    ...options,
    company: { id: 7, name: "Shop", companyType: "retail", ...options.company },
    api: (api) => {
      api.get(ORDERS, ({ query }) => ({
        orders: orders.filter((row) => query.get("status") === "all" || row.status === query.get("status")),
        hasMore: false,
      }));
      options.api?.(api);
    },
  });
}
const open = (page: RenderedPage) => page.user.click(screen.getByRole("button", { name: "Online orders" }));
const queries = (page: RenderedPage) =>
  page.api.callsTo("GET", ORDERS).map((call) => Object.fromEntries(call.query.entries()));

afterEach(() => window.history.replaceState(null, "", "/"));

describe("online orders inbox", () => {
  it.each([
    ["a manager", { role: "Manager" }],
    ["an admin tied to one shop", { role: "Admin", company: { assignedLocationId: 3 } }],
    ["a view-only till", { role: "Admin", company: { posViewOnly: true } }],
    ["another kind of company", { role: "Owner", company: { companyType: "erp" as const } }],
  ])("is hidden from %s", (_, options) => {
    openInbox([], options);
    expect(screen.queryByRole("button", { name: "Online orders" })).toBeNull();
  });

  it("starts at pending orders, filters by status and pages", async () => {
    const page = openInbox([], {
      api: (api) => {
        api.get(ORDERS, ({ query }) => ({
          orders: [order({ customer_name: `${query.get("status")} p${query.get("page")}` })],
          hasMore: query.get("page") === "1",
        }));
      },
    });
    await open(page);
    expect(await screen.findByText("pending p1")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("pending p2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByText("pending p1")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("pending p2");
    await page.user.click(screen.getByRole("button", { name: /status/i }));
    await page.user.click(await screen.findByRole("menuitemradio", { name: "Completed" }));
    // A new filter starts at its first page.
    expect(await screen.findByText("completed p1")).toBeInTheDocument();
  });

  it("says when orders cannot be read, and reads them again on refresh", async () => {
    let broken = true;
    const page = openInbox([], {
      api: (api) => {
        api.get(ORDERS, () => (broken ? respond(500, { message: "boom" }) : { orders: [], hasMore: false }));
      },
    });
    await open(page);
    expect(await screen.findByRole("alert")).toHaveTextContent("Unable to load online orders");
    broken = false;
    await page.user.click(screen.getByRole("button", { name: /refresh/i }));
    expect(await screen.findByText("No orders match these filters.")).toBeInTheDocument();
  });

  it("opens the order a link points to, and forgets the link once closed", async () => {
    window.history.replaceState(null, "", onlineOrderPath(ID, 7));
    const page = openInbox([order({ status: "cancelled" })], { route: onlineOrderPath(ID, 7) });
    expect(await screen.findByText("Rana")).toBeInTheDocument();
    expect(queries(page)[0]).toEqual({ status: "all", search: ID, page: "1" });
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(window.location.search).toBe("");
    await open(page);
    await screen.findByText("No orders match these filters.");
    expect(queries(page).at(-1)).toEqual({ status: "pending", page: "1" });
  });

  it("ignores a link meant for another company", () => {
    window.history.replaceState(null, "", onlineOrderPath(ID, 8));
    openInbox([], { route: onlineOrderPath(ID, 8) });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("deciding on an order", () => {
  it("approves it and shows the refreshed list", async () => {
    const orders = [order()];
    const page = openInbox(orders, {
      api: (api) => {
        api.post(DECISION, ({ body }) => {
          orders[0] = order({ status: (body as StaffOrderDecision).decision });
          return { ok: true };
        });
      },
    });
    await open(page);
    await page.user.click(await screen.findByRole("button", { name: /^approve/i }));
    await page.user.click(screen.getByRole("button", { name: "Confirm approved" }));
    expect(await screen.findByText("Decision saved.")).toBeInTheDocument();
    expect(await screen.findByText("No orders match these filters.")).toBeInTheDocument();
    expect(page.sent("POST", DECISION)).toEqual([{ decision: "approved" }]);
  });

  it("keeps the order open when the decision fails", async () => {
    const page = openInbox([order()], {
      api: (api) => {
        api.post(DECISION, respond(409, { message: "Expired" }));
      },
    });
    await open(page);
    await page.user.click(await screen.findByRole("button", { name: /^reject/i }));
    await page.user.type(screen.getByRole("textbox", { name: /reason/i }), "No answer");
    await page.user.click(screen.getByRole("button", { name: "Confirm rejected" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not confirm the decision");
    expect(page.sent("POST", DECISION)).toEqual([{ decision: "rejected", reason: "No answer" }]);
    await page.user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("fulfilling an approved order", () => {
  const priced = (requiresApproval = false) => ({
    policy: { requiresApproval, reasons: [] },
    pricing: { totalAmount: 42.5 },
  });
  async function startFulfilment(orders: StaffOrder[], api: RenderPageOptions["api"]) {
    const page = openInbox(orders, {
      api: (fake) => {
        fake.post(PRICE, priced());
        fake.get("/api/pos/retail/payment-accounts", {
          ledgers: [{ id: 7, code: "1000", name: "Till", accountType: "Cash" }],
          banks: [],
        });
        api?.(fake);
      },
    });
    await open(page);
    await page.user.click(screen.getByRole("button", { name: /status/i }));
    await page.user.click(await screen.findByRole("menuitemradio", { name: "Approved" }));
    await page.user.click(await screen.findByRole("button", { name: /fulfill.*main/i }));
    return page;
  }
  async function payIntoTill(page: RenderedPage) {
    await screen.findByText("Sale total: 42.50");
    await page.user.click(screen.getByLabelText("Received payment account"));
    await page.user.click(await screen.findByRole("option", { name: "Till" }));
    await page.user.click(screen.getByRole("button", { name: "Confirm paid sale" }));
  }

  it("posts one paid sale for that location's pieces", async () => {
    const orders = [order({ status: "approved" })];
    const page = await startFulfilment(orders, (api) => {
      api.post(SALES, () => {
        orders[0] = order({
          status: "approved",
          fulfillments: [{ sale_id: 900, location_id: 2, actor_id: "u1", created_at: "2026-06-15T09:00:00Z" }],
        });
        return { id: 900 };
      });
    });
    expect(screen.getByRole("button", { name: "Confirm paid sale" })).toBeDisabled();
    await payIntoTill(page);
    await waitFor(() => expect(screen.queryByRole("button", { name: /fulfill.*main/i })).toBeNull());
    expect(await screen.findByRole("button", { name: /fulfill.*annex/i })).toBeInTheDocument();
    expect(page.sent("POST", PRICE)[0]).toEqual({ locationId: 2, items: [{ variantId: 1, quantity: 2 }] });
    expect(page.sent("POST", SALES)).toEqual([
      {
        onlineOrderId: ID,
        locationId: 2,
        idempotencyKey: expect.any(String),
        items: [{ variantId: 1, quantity: 2 }],
        payments: [{ method: "cash", amount: 42.5, tenderedAmount: 42.5, ledgerAccountId: 7 }],
        notes: `Online order ${ID}`,
      },
    ]);
  });

  it("repeats the same sale key when the answer was lost", async () => {
    const page = await startFulfilment([order({ status: "approved" })], (api) => {
      api.post(SALES, respond(500, { message: "boom" }));
    });
    await payIntoTill(page);
    expect(await screen.findByRole("alert")).toHaveTextContent("Sale could not be confirmed");
    const again = screen.getByRole("button", { name: "Confirm paid sale" });
    await waitFor(() => expect(again).toBeEnabled());
    await page.user.click(again);
    await waitFor(() => expect(page.sent("POST", SALES)).toHaveLength(2));
    const [first, second] = page.sent("POST", SALES);
    expect(second).toEqual(first);
    await waitFor(() => expect(again).toBeEnabled());
    await page.user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.queryByText("Sale total: 42.50")).toBeNull();
  });

  it.each([
    ["the price needs approval", priced(true), "This sale requires pricing approval"],
    ["the sale cannot be priced", respond(500, { message: "boom" }), "Unable to price this sale."],
  ])("cannot be completed when %s", async (_, price, message) => {
    await startFulfilment([order({ status: "approved" })], (api) => {
      api.post(PRICE, price);
    });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(message);
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirm paid sale" })).toBeDisabled();
  });
});
