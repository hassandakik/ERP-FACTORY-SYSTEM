/**
 * Setting up a container loading (/factory/sales/loading/new): choosing customer,
 * location and proforma, the warning about loadings already open for the proforma,
 * resuming one of them, and what a refused creation shows.
 */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderPageOptions } from "../../pageHarness";
import { bale, capacity, openScanner, order, scan, type ScannerPage } from "./containerLoadingFixtures";

const CREATE = "/api/factory/customer-orders-loading";
const ORDERS = "/api/factory/customer-orders";
const OPEN_88 = { id: 88, invoiceNumber: null, status: "LOADING", totalQtyBales: 4 };
const OPEN_89 = { id: 89, invoiceNumber: "INV-89", status: "DRAFT", totalQtyBales: 0 };
const SHIPPED = { id: 60, invoiceNumber: "INV-60", status: "INVOICED", totalQtyBales: 9 };

/** The setup form before any loading exists; `open` are the customer's orders for the proforma. */
function openSetup(open: object[] = [], options: RenderPageOptions = {}) {
  return openScanner({
    route: "/factory/sales/loading/new",
    ...options,
    api: (api) => {
      api.get(ORDERS, open);
      api.get("/api/factory/customer-proformas/5/capacity", ({ query }) => ({
        ...capacity,
        currentOrderId: query.has("currentOrderId") ? Number(query.get("currentOrderId")) : null,
      }));
      api.get(`${ORDERS}/88`, {
        ...order,
        id: 88,
        locationId: 12,
        containerNotes: "second truck",
        bales: [{ ...bale, id: 20, baleReference: "REF-20" }],
      });
      api.get(`${ORDERS}/:id/bale-removals`, []);
      api.post(CREATE, respond(201, { id: 77 }));
      options.api?.(api);
    },
  });
}

async function choose(page: ScannerPage, trigger: string, option: string) {
  await waitFor(() => expect(screen.getByTestId(trigger)).toBeEnabled());
  await page.user.click(screen.getByTestId(trigger));
  await page.user.click(await screen.findByRole("option", { name: option }));
}

async function fillSetup(page: ScannerPage) {
  await choose(page, "select-customer", "Buyer One");
  await choose(page, "select-location", "Dock");
  await waitFor(() => expect(screen.getByTestId("select-proforma")).toHaveTextContent("PF-5"));
  await waitFor(() => expect(screen.getByTestId("button-start-loading")).toBeEnabled());
}

const DATE = expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/);

describe("Container loading setup", () => {
  it("needs a customer and a location, then creates the loading and opens it", async () => {
    const page = openSetup([SHIPPED]);
    expect(await screen.findByTestId("button-start-loading")).toBeDisabled();
    expect(screen.getByTestId("text-no-bales")).toBeInTheDocument();
    expect(screen.queryByTestId("input-scan-code")).toBeNull();
    await fillSetup(page);
    await page.user.type(screen.getByTestId("input-loading-note"), " fragile ");
    await page.user.click(screen.getByTestId("button-start-loading"));
    expect(await screen.findByText("Loading order created")).toBeInTheDocument();
    expect(page.sent("POST", CREATE)).toEqual([
      { customerId: 1, proformaIdUsed: 5, locationId: 11, orderDate: DATE, containerNotes: "fragile" },
    ]);
    expect(page.path()).toBe("/factory/sales/loading/new?orderId=77");
    expect(await screen.findByTestId("row-bale-10")).toBeInTheDocument();
  });

  it("can start without a proforma and then skips the check for open loadings", async () => {
    const page = openSetup([OPEN_88]);
    await fillSetup(page);
    await choose(page, "select-proforma", "No proforma");
    await page.user.click(screen.getByTestId("button-start-loading"));
    await waitFor(() =>
      expect(page.sent("POST", CREATE)).toEqual([
        { customerId: 1, proformaIdUsed: null, locationId: 11, orderDate: DATE },
      ])
    );
    expect(page.api.callsTo("GET", ORDERS)).toEqual([]);
  });

  it("says when the customer has no active proforma", async () => {
    const page = openSetup([], {
      api: (api) => api.get("/api/factory/customer-proformas", [{ id: 5, name: "PF-5", isActive: false, lines: [] }]),
    });
    await choose(page, "select-customer", "Buyer One");
    expect(await screen.findByTestId("text-no-proforma")).toBeInTheDocument();
    expect(screen.queryByTestId("select-proforma")).toBeNull();
  });

  it("warns about loadings already open for the proforma and can start another anyway", async () => {
    const page = openSetup([OPEN_88, OPEN_89, SHIPPED]);
    await fillSetup(page);
    await page.user.click(screen.getByTestId("button-start-loading"));
    const warning = await screen.findByRole("dialog");
    expect(within(warning).getByText("INV-89")).toBeInTheDocument();
    expect(within(warning).getByText("· 4 bales · LOADING")).toBeInTheDocument();
    expect(within(warning).queryByTestId("button-resume-order-60")).toBeNull();
    await page.user.click(within(warning).getByTestId("button-cancel-pending-warning"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);

    await page.user.click(screen.getByTestId("button-start-loading"));
    await page.user.click(await screen.findByTestId("button-create-new-loading"));
    await waitFor(() =>
      expect(page.sent("POST", CREATE)).toEqual([{ customerId: 1, proformaIdUsed: 5, locationId: 11, orderDate: DATE }])
    );
  });

  it("resumes an open loading with that loading's own location and note", async () => {
    const page = openSetup([OPEN_88], {
      api: (api) => api.post(`${ORDERS}/88/bales`, { ...order, id: 88, locationId: 12 }),
    });
    await fillSetup(page);
    await page.user.type(screen.getByTestId("input-loading-note"), "for a new one");
    await page.user.click(screen.getByTestId("button-start-loading"));
    await page.user.click(await screen.findByTestId("button-resume-order-88"));
    expect(await screen.findByTestId("row-bale-20")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("select-location")).toHaveTextContent("Yard"));
    expect(screen.getByTestId("input-loading-note")).toHaveValue("second truck");
    await scan(page, "REF-21");
    await waitFor(() =>
      expect(page.sent("POST", `${ORDERS}/88/bales`)).toEqual([{ scanCode: "REF-21", locationId: 12 }])
    );
    expect(page.sent("POST", CREATE)).toEqual([]);
  });

  it("creates the loading even when the check for open loadings fails, and shows a refusal", async () => {
    const page = openSetup([], {
      api: (api) => {
        api.get(ORDERS, respond(500, { message: "busy" }));
        api.post(CREATE, respond(409, { message: "Customer is blocked" }));
      },
    });
    await fillSetup(page);
    await page.user.click(screen.getByTestId("button-start-loading"));
    expect(await screen.findByText("Customer is blocked")).toBeInTheDocument();
    expect(page.path()).toBe("/factory/sales/loading/new");
    expect(screen.getByTestId("button-start-loading")).toBeEnabled();
  });

  it("offers no start button to a view-only role", async () => {
    openSetup([], { role: "View Only" });
    expect(await screen.findByTestId("select-customer")).toBeInTheDocument();
    expect(screen.queryByTestId("button-start-loading")).toBeNull();
  });
});
