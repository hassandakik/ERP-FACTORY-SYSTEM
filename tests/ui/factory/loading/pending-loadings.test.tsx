/**
 * Pending Loadings (Loadings hub): every loading still in progress, grouped by
 * customer with bale and weight totals. A loading's note is edited in place,
 * its proforma linked or changed, it can be resumed or exported, and deleting
 * it returns its bales to stock with an undo.
 */
import { screen, waitFor, within } from "@testing-library/react";
import FactoryPendingLoadings from "@/pages/factory/pendingloadings/FactoryPendingLoadings";
import type { PendingLoad, Proforma } from "@/pages/factory/pendingloadings/FactoryPendingLoadingsTypes";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const ORDERS = "/api/factory/customer-orders";

function load(overrides: Partial<PendingLoad>): PendingLoad {
  return {
    id: 42,
    customerId: 8,
    customerName: "Lusaka Traders",
    orderDate: "2026-12-01",
    totalQtyBales: 30,
    totalWeightKg: "1500.5",
    proformaIdUsed: 9,
    proformaName: "PF-9",
    locationId: null,
    loadingStartedAt: "2026-12-01T08:00:00Z",
    status: "LOADING",
    containerNotes: "Gate 2",
    ...overrides,
  };
}

const loads = [
  load({}),
  load({
    id: 43,
    totalQtyBales: 5,
    totalWeightKg: "250",
    proformaIdUsed: null,
    proformaName: null,
    containerNotes: null,
    loadingStartedAt: "2026-12-02T08:00:00Z",
  }),
  load({
    id: 50,
    customerId: 9,
    customerName: "Kitwe Wholesale",
    totalQtyBales: 12,
    totalWeightKg: "600",
    proformaName: null,
    proformaIdUsed: 11,
    loadingStartedAt: "2026-11-30T08:00:00Z",
  }),
];

const proformas: Proforma[] = [
  {
    id: 9,
    name: "PF-9",
    status: "ACTIVE",
    customerId: 8,
    createdAt: "2026-11-20T00:00:00Z",
    lines: [{ id: 1, articleCode: "SHIRT-A", productName: "Mixed shirts", qty: 3 }],
  },
  { id: 12, name: "", status: "DRAFT", customerId: 8, createdAt: "", lines: [] },
];

function openPending(options: RenderPageOptions = {}) {
  const { api, ...rest } = options;
  return renderPage(<FactoryPendingLoadings />, {
    appMode: "factory",
    route: "/factory/loadings",
    ...rest,
    api: (fake) => {
      fake.get(ORDERS, loads);
      fake.get("/api/factory/customer-proformas", proformas);
      api?.(fake);
    },
  });
}

function metric(label: string) {
  return screen.getByText(label, { selector: "p" }).previousSibling?.textContent;
}

describe("Pending loadings", () => {
  it("totals the pending loadings and groups them by customer", async () => {
    openPending();
    expect(await screen.findByTestId("card-load-50")).toBeInTheDocument();
    expect(metric("Pending Loadings")).toBe("3");
    expect(metric("Total Bales")).toBe("47");
    expect(metric("Total Weight")).toBe("2,350.5 kg");
    expect(metric("Customers")).toBe("2");
    const group = screen.getByTestId("card-group-8");
    expect(group).toHaveTextContent("Lusaka Traders2 loadings 35 bales total 1,750.5 kg");
    expect(screen.getByTestId("card-load-42")).toHaveTextContent("30 bales scanned");
    expect(screen.getByTestId("badge-proforma-42")).toHaveTextContent("PF-9");
    expect(screen.getByTestId("badge-no-proforma-43")).toHaveTextContent("No proforma linked");
    expect(screen.getByTestId("badge-proforma-50")).toHaveTextContent("Proforma #11");
    expect(screen.getByTestId("text-note-43")).toHaveTextContent("No note");
  });

  it("collapses a customer's group", async () => {
    const page = openPending();
    await page.user.click(await screen.findByRole("button", { name: "Collapse Lusaka Traders loadings" }));
    expect(screen.queryByTestId("card-load-42")).toBeNull();
    expect(screen.getByRole("button", { name: "Expand Lusaka Traders loadings" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await page.user.click(screen.getByRole("button", { name: "Expand Lusaka Traders loadings" }));
    expect(await screen.findByTestId("card-load-42")).toBeInTheDocument();
  });

  it("enables column filters only for a complete response and keeps unfiltered totals", async () => {
    const completeRows = loads.map((load) => (load.id === 50 ? { ...load, loadingStartedAt: null } : load));
    const page = openPending({
      api: (api) =>
        api.get(ORDERS, respond(200, completeRows, { "X-Total-Count": "3", "X-Page": "1", "X-Page-Size": "250" })),
    });
    await screen.findByTestId("card-load-50");
    expect(screen.queryByText(/complete loading list could not be confirmed/)).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("pending-loadings-desktop-customer"));
    const picker = await screen.findByRole("dialog", { name: "Customer column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "Lusaka Traders" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    expect(screen.queryByTestId("card-load-50")).not.toBeInTheDocument();
    expect(metric("Total Bales")).toBe("47");
    await page.user.click(within(screen.getByTestId("pending-loadings-filtered")).getByRole("button"));
    expect(await screen.findByTestId("card-load-50")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Collapse Lusaka Traders loadings" }));
    await page.user.click(screen.getByRole("button", { name: "Expand Lusaka Traders loadings" }));
    expect(screen.getByTestId("card-load-42")).toBeInTheDocument();
  });

  it("searches and clears the filters", async () => {
    const page = openPending();
    await page.user.type(await screen.findByLabelText("Search pending loadings"), "pf-9");
    expect(screen.getByTestId("card-load-42")).toBeInTheDocument();
    expect(screen.queryByTestId("card-load-43")).toBeNull();
    expect(screen.queryByTestId("card-load-50")).toBeNull();
    await page.user.type(screen.getByLabelText("Search pending loadings"), "zzz");
    expect(screen.getByText("No matching pending loads")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByTestId("card-load-50")).toBeInTheDocument();
  });

  it("orders each customer's loadings by start time or bale count", async () => {
    const page = openPending();
    const order = () => screen.getAllByTestId(/^card-load-4/).map((card) => card.dataset.testid);
    await screen.findByTestId("card-load-43");
    expect(order()).toEqual(["card-load-43", "card-load-42"]);
    await page.user.click(screen.getByRole("combobox", { name: "Sort pending loadings" }));
    await page.user.click(await screen.findByRole("option", { name: "Most Bales" }));
    await waitFor(() => expect(order()).toEqual(["card-load-42", "card-load-43"]));
    await page.user.click(screen.getByRole("combobox", { name: "Sort pending loadings" }));
    await page.user.click(await screen.findByRole("option", { name: "Started (Oldest)" }));
    await waitFor(() => expect(order()).toEqual(["card-load-42", "card-load-43"]));
  });

  it("reports a refused delete and a refused restore", async () => {
    const page = openPending({
      api: (api) => {
        api.post(`${ORDERS}/:id/cancel`, respond(409, { message: "Loading is invoiced" }));
        api.post(`${ORDERS}/:id/restore-loading`, respond(409, { message: "Bales were reused" }));
      },
    });
    await page.user.click(await screen.findByRole("button", { name: "Delete loading 50" }));
    await page.user.click(await screen.findByTestId("button-confirm-delete"));
    expect(await screen.findByText("Delete failed")).toBeInTheDocument();
    await page.user.click(await screen.findByTestId("button-undo-50"));
    expect(await screen.findByText("Restore failed")).toBeInTheDocument();
  });

  it("edits a loading's note with the exact request", async () => {
    const page = openPending({ api: (api) => api.patch(`${ORDERS}/:id/loading-note`, { ok: true }) });
    await page.user.click(await screen.findByRole("button", { name: "Edit note for loading 42" }));
    const note = screen.getByTestId("input-note-42");
    expect(note).toHaveValue("Gate 2");
    await page.user.clear(note);
    await page.user.type(note, "Gate 3, seal 991");
    await page.user.click(screen.getByTestId("button-save-note-42"));
    await waitFor(() =>
      expect(page.writes()).toEqual([
        { method: "PATCH", path: `${ORDERS}/42/loading-note`, body: { note: "Gate 3, seal 991" } },
      ]),
    );
    expect(await screen.findByText("Note saved")).toBeInTheDocument();
  });

  it("keeps the note editor open when the note is refused", async () => {
    const page = openPending({
      api: (api) => api.patch(`${ORDERS}/:id/loading-note`, respond(409, { message: "Loading is closed" })),
    });
    await page.user.click(await screen.findByRole("button", { name: "Edit note for loading 42" }));
    await page.user.type(screen.getByTestId("input-note-42"), "!");
    await page.user.click(screen.getByTestId("button-save-note-42"));
    expect(await screen.findByText("Failed to save note")).toBeInTheDocument();
    expect(screen.getByTestId("input-note-42")).toHaveValue("Gate 2!");
  });

  it("links a different proforma to a loading", async () => {
    const page = openPending({ api: (api) => api.patch(`${ORDERS}/:id/link-proforma`, { ok: true }) });
    await page.user.click(await screen.findByTestId("button-link-proforma-42"));
    const dialog = await screen.findByRole("dialog", { name: "Link Proforma to Loading #42" });
    expect(await within(dialog).findByTestId("option-proforma-9")).toHaveTextContent("PF-9ACTIVE1 lines");
    expect(within(dialog).getByTestId("option-proforma-12")).toHaveTextContent("Proforma #12DRAFT0 lines");
    expect(page.api.callsTo("GET", "/api/factory/customer-proformas")[0].query.get("customerId")).toBe("8");
    await page.user.click(within(dialog).getByTestId("option-proforma-12"));
    await page.user.click(within(dialog).getByTestId("button-confirm-link"));
    await waitFor(() => expect(page.sent("PATCH", `${ORDERS}/42/link-proforma`)).toEqual([{ proformaId: 12 }]));
    expect(await screen.findByText("The loading's proforma has been saved successfully.")).toBeInTheDocument();
  });

  it("unlinks a proforma and reports a refusal", async () => {
    const page = openPending({
      api: (api) => api.patch(`${ORDERS}/:id/link-proforma`, respond(409, { message: "Loading already has bales" })),
    });
    await page.user.click(await screen.findByTestId("button-link-proforma-42"));
    await page.user.click(await screen.findByTestId("option-no-proforma"));
    await page.user.click(screen.getByTestId("button-confirm-link"));
    await waitFor(() => expect(page.sent("PATCH", `${ORDERS}/42/link-proforma`)).toEqual([{ proformaId: null }]));
    expect(await screen.findByText("Loading already has bales")).toBeInTheDocument();
  });

  it("deletes a loading after confirmation and restores it with undo", async () => {
    const page = openPending({
      api: (api) => {
        api.post(`${ORDERS}/:id/cancel`, { ok: true });
        api.post(`${ORDERS}/:id/restore-loading`, { ok: true });
      },
    });
    await page.user.click(await screen.findByRole("button", { name: "Delete loading 50" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete pending loading?" });
    expect(dialog).toHaveTextContent(
      "This will delete Loading #50 for Kitwe Wholesale and return all 12 scanned bales",
    );
    await page.user.click(within(dialog).getByTestId("button-confirm-delete"));
    expect(await screen.findByTestId("banner-undo-50")).toHaveTextContent("Loading #50 (Kitwe Wholesale) deleted");
    await page.user.click(screen.getByTestId("button-undo-50"));
    await waitFor(() =>
      expect(page.writes()).toEqual([
        { method: "POST", path: `${ORDERS}/50/cancel`, body: undefined },
        { method: "POST", path: `${ORDERS}/50/restore-loading`, body: undefined },
      ]),
    );
    expect(screen.queryByTestId("banner-undo-50")).toBeNull();
  });

  it("dismisses the undo banner without restoring", async () => {
    const page = openPending({ api: (api) => api.post(`${ORDERS}/:id/cancel`, { ok: true }) });
    await page.user.click(await screen.findByRole("button", { name: "Delete loading 43" }));
    await page.user.click(await screen.findByTestId("button-confirm-delete"));
    await page.user.click(await screen.findByRole("button", { name: "Dismiss" }));
    expect(screen.queryByTestId("banner-undo-43")).toBeNull();
    expect(page.writes()).toEqual([{ method: "POST", path: `${ORDERS}/43/cancel`, body: undefined }]);
  });

  it("resumes a loading in the scanner", async () => {
    const page = openPending();
    await page.user.click(await screen.findByTestId("button-resume-42"));
    expect(page.path()).toBe("/factory/sales/loading/new?orderId=42");
  });

  it("explains a failed export", async () => {
    const page = openPending({
      api: (api) => api.get(`${ORDERS}/:id/pending-export`, respond(500, { message: "Export engine down" })),
    });
    await page.user.click(await screen.findByRole("button", { name: "Export Excel for loading 42" }));
    expect(await screen.findByText("Export engine down")).toBeInTheDocument();
  });

  it("shows read-only cards to a view-only role", async () => {
    const page = openPending({ role: "View Only" });
    await screen.findByTestId("card-load-42");
    expect(screen.queryByTestId("button-edit-note-42")).toBeNull();
    expect(screen.queryByTestId("button-link-proforma-42")).toBeNull();
    expect(screen.queryByTestId("button-delete-42")).toBeNull();
    expect(screen.queryByTestId("button-resume-42")).toBeNull();
    expect(screen.queryByTestId("button-start-new")).toBeNull();
    expect(page.writes()).toEqual([]);
  });

  it("says when nothing is pending", async () => {
    openPending({ api: (api) => api.get(ORDERS, []) });
    expect(await screen.findByTestId("text-no-loads")).toHaveTextContent("No pending loads");
  });

  it("shows a load failure and retries", async () => {
    const page = openPending({ api: (api) => api.get(ORDERS, respond(500, { message: "down" })) });
    const retry = await screen.findByRole("button", { name: "Try again" });
    page.api.get(ORDERS, loads);
    await page.user.click(retry);
    expect(await screen.findByTestId("card-load-42")).toBeInTheDocument();
  });

  it("expands a collapsed customer's group again", async () => {
    const page = openPending();
    await page.user.click(await screen.findByRole("button", { name: "Collapse Lusaka Traders loadings" }));
    await page.user.click(screen.getByRole("button", { name: "Expand Lusaka Traders loadings" }));
    expect(screen.getByTestId("card-load-42")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Collapse Lusaka Traders loadings" })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
  });

  it("shows a dash for a loading with no start time", async () => {
    openPending({ api: (api) => api.get(ORDERS, [load({ loadingStartedAt: null })]) });
    expect(await screen.findByTestId("card-load-42")).toHaveTextContent("Started: —");
  });

  it("keeps the note editor open when saving the note is refused", async () => {
    const page = openPending({
      api: (api) => api.patch(`${ORDERS}/:id/loading-note`, respond(409, { message: "Loading is locked" })),
    });
    await page.user.click(await screen.findByRole("button", { name: "Edit note for loading 42" }));
    await page.user.click(screen.getByTestId("button-save-note-42"));
    expect(await screen.findByText("Failed to save note")).toBeInTheDocument();
    expect(screen.getByText("Loading is locked")).toBeInTheDocument();
    expect(screen.getByTestId("input-note-42")).toBeInTheDocument();
  });

  it("offers no proformas to link when the customer's proformas cannot load", async () => {
    const page = openPending({
      api: (api) => api.get("/api/factory/customer-proformas", respond(500, { message: "down" })),
    });
    await page.user.click(await screen.findByTestId("button-link-proforma-42"));
    const dialog = await screen.findByRole("dialog", { name: "Link Proforma to Loading #42" });
    expect(await within(dialog).findByText("No proformas found for this customer.")).toBeInTheDocument();
  });
});
