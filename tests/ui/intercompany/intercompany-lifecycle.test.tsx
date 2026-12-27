/** Linked container lifecycle: receiving, normalizing, cancelling and deleting, inside one container and as a list. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import IntercompanyLifecycle, { IntercompanyLifecycleContent } from "@/pages/intercompany/IntercompanyLifecycle";
import { choose, fill } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { BASE, PROPERTIES, trade } from "./intercompanyFixtures";

const API = `${BASE}/lifecycle`;
const READY = {
  destinationCompanyId: 24,
  locations: [{ id: 3, name: "Main warehouse" }],
  inventoryAccountId: 88,
  inventoryAccountStatus: "ready",
};

function openContainer(row = trade(), options: RenderPageOptions = {}) {
  return renderPage(<IntercompanyLifecycleContent physicalContainerId={5} embedded />, {
    role: "Owner",
    company: PROPERTIES,
    ...options,
    api: (api) => {
      api.get(API, { trades: [row, trade({ tradeId: 12, physicalContainerId: 6, containerNumber: "OTHER" })] });
      api.get(`${API}/:id/receiving-options`, READY);
      options.api?.(api);
    },
  });
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const tick = async (page: ReturnType<typeof openContainer>, name: RegExp) =>
  page.user.click(screen.getByRole("checkbox", { name }));

async function fillReceipt(page: ReturnType<typeof openContainer>) {
  await screen.findByText("Verified ERP INVENTORY account automatically selected.");
  fill(await screen.findByLabelText("Actual posting date"), "2026-06-20");
  fill(await screen.findByLabelText("Arrival or cancellation supporting evidence"), " Gate pass 77 ");
  await tick(page, /goods arrived/);
  await tick(page, /includes all approved charges/);
}
const RECEIVE = "Receive stock and post GIT reclassification";

describe("receiving", () => {
  it("posts the receipt only once warehouse, evidence and both confirmations are given", async () => {
    const page = openContainer(trade(), { api: (api) => api.post(`${API}/11/receive`, { voucherId: 1 }) });
    expect(await screen.findByText("MSCU1 — verified company pair")).toBeInTheDocument();
    await fillReceipt(page);
    expect(button(RECEIVE)).toBeDisabled();
    await choose(page, await screen.findByLabelText(/^Actual receiving warehouse/), "Main warehouse");
    await page.user.click(button(RECEIVE));
    expect(await screen.findByText("Destination ERP inventory received")).toBeInTheDocument();
    expect(page.sent("POST", `${API}/11/receive`)).toEqual([
      {
        expectedVersion: 2,
        requestKey: expect.stringMatching(/^ic-phase5-/),
        postingDate: "2026-06-20",
        locationId: 3,
        inventoryAccountId: 88,
        arrivalEvidence: "Gate pass 77",
        reason: "Receive linked trade into destination inventory",
        confirmPhysicalArrival: true,
        confirmNoAdditionalUnpostedCharges: true,
      },
    ]);
  });

  it("keeps the same request key when a refused receipt is sent again", async () => {
    const page = openContainer(trade(), {
      api: (api) => api.post(`${API}/11/receive`, respond(409, { message: "Negative stock at destination" })),
    });
    await screen.findByText("MSCU1 — verified company pair");
    await fillReceipt(page);
    await choose(page, await screen.findByLabelText(/^Actual receiving warehouse/), "Main warehouse");
    await page.user.click(button(RECEIVE));
    expect(await screen.findByText("Receipt not posted")).toBeInTheDocument();
    await waitFor(() => expect(button(RECEIVE)).toBeEnabled());
    await page.user.click(button(RECEIVE));
    await waitFor(() => expect(page.sent("POST", `${API}/11/receive`)).toHaveLength(2));
    const [first, second] = page.sent("POST", `${API}/11/receive`);
    expect(second).toEqual(first);
  });

  it("refuses to receive without one inventory account, and retries a failed check", async () => {
    const page = openContainer(trade(), {
      api: (api) => api.get(`${API}/:id/receiving-options`, respond(403, { message: "Destination is closed" })),
    });
    expect(await screen.findByText("Destination is closed")).toBeInTheDocument();
    page.api.get(`${API}/:id/receiving-options`, {
      ...READY,
      inventoryAccountId: null,
      inventoryAccountStatus: "missing",
    });
    await page.user.click(button("Try again"));
    expect(await screen.findByText(/^No unique active ERP INVENTORY asset account/)).toBeInTheDocument();
    await choose(page, await screen.findByLabelText(/^Actual receiving warehouse/), "Main warehouse");
    expect(button(RECEIVE)).toBeDisabled();
  });

  it("offers receiving to the destination, and to a source Owner but not a source Manager", async () => {
    const manager = openContainer(trade(), { role: "Manager" });
    await screen.findByText("MSCU1 — verified company pair");
    expect(screen.queryByText("Receive into this ERP company")).toBeNull();
    expect(manager.api.callsTo("GET", `${API}/11/receiving-options`)).toHaveLength(0);
    manager.unmount();
    openContainer(trade(), { role: "Manager", company: { id: 24, companyType: "erp" } });
    expect(await screen.findByText("Receive into this ERP company")).toBeInTheDocument();
  });

  it("closes every action once the goods were received or the trade canceled", async () => {
    const received = openContainer(trade({ received: { id: 1, date: "2026-06-20", locationId: 3, voucherId: 70 } }));
    expect(await screen.findByText(/ERP location #3, voucher #70/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /linked POs|Receive|Cancel/ })).toBeNull();
    received.unmount();
    openContainer(trade({ state: "canceled", canceled: { id: 1, date: "2026-06-21", releasedCredit: "5.00" } }));
    expect(await screen.findByText(/^Trade canceled\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /linked POs|Receive|Cancel/ })).toBeNull();
  });
});

describe("cancelling before arrival", () => {
  const CANCEL = "Cancel internal trade with paired accounting";

  it("posts the cancellation with the redistribution the person reviewed", async () => {
    const page = openContainer(trade({ hasSharedInvoices: true }), {
      api: (api) => api.post(`${API}/11/cancel`, { releasedCredit: "40.00" }),
    });
    await screen.findByText("MSCU1 — verified company pair");
    fill(await screen.findByLabelText("Actual posting date"), "2026-06-22");
    fill(await screen.findByLabelText("Arrival or cancellation supporting evidence"), "Supplier letter 9");
    await tick(page, /neither destination inventory/);
    await tick(page, /does not refund/);
    expect(button(CANCEL)).toBeDisabled();
    await tick(page, /redistribution and unchanged/);
    await page.user.click(button(CANCEL));
    expect(await screen.findByText(/40\.00 returned to same-pair credit/)).toBeInTheDocument();
    expect(page.sent("POST", `${API}/11/cancel`)).toEqual([
      {
        expectedVersion: 2,
        requestKey: expect.stringMatching(/^ic-phase5-/),
        postingDate: "2026-06-22",
        cancellationEvidence: "Supplier letter 9",
        reason: "Cancel unreceived linked trade",
        sharedChargeDecision: "redistributed",
        confirmGoodsNotReceived: true,
        confirmNoRealCashReversal: true,
      },
    ]);
  });

  it("is blocked while a shared invoice still charges the container, and shows a refusal", async () => {
    const pending = openContainer(trade({ hasSharedInvoices: true, pendingSharedAllocation: true }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/shared invoice still allocates cost/);
    pending.unmount();
    const page = openContainer(trade(), {
      api: (api) => api.post(`${API}/11/cancel`, respond(409, { message: "Goods already sold" })),
    });
    await screen.findByText("MSCU1 — verified company pair");
    fill(await screen.findByLabelText("Arrival or cancellation supporting evidence"), "Supplier letter 9");
    await tick(page, /neither destination inventory/);
    await tick(page, /does not refund/);
    await page.user.click(button(CANCEL));
    expect(await screen.findByText("Cancellation refused")).toBeInTheDocument();
    expect(page.sent("POST", `${API}/11/cancel`)[0]).toMatchObject({ sharedChargeDecision: "none" });
  });
});

describe("normalizing and deleting", () => {
  it.each([
    [{ alreadyNetted: false, amount: "10.00" }, "Intercompany accounts normalized"],
    [{ alreadyNetted: true }, "Already reconciled"],
    [respond(409, { message: "Voucher changed" }), "Accounting normalization refused"],
  ])("normalizes old accounting after a confirmation (%#)", async (answer, title) => {
    const page = openContainer(trade({ accountingNetted: false }), {
      api: (api) => api.post(`${API}/11/normalize-internal-profit`, answer),
    });
    await screen.findByText("Normalize old intercompany accounting");
    fill(await screen.findByLabelText("Actual posting date"), "2026-06-22");
    expect(button("Normalize parent intercompany accounts")).toBeDisabled();
    await tick(page, /technical internal Sales/);
    await page.user.click(button("Normalize parent intercompany accounts"));
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(page.sent("POST", `${API}/11/normalize-internal-profit`)).toEqual([
      { expectedVersion: 2, postingDate: "2026-06-22", confirmNoCashOrStockChange: true },
    ]);
  });

  it.each([
    [{ poIds: [1, 2], voucherIds: [3] }, /^2 POs and 1 original vouchers removed/],
    [respond(409, { message: "A payment exists" }), "A payment exists"],
  ])("deletes both companies' orders after a confirmation (%#)", async (answer, message) => {
    const page = openContainer(trade(), { api: (api) => api.post(`${API}/11/delete-linked`, answer) });
    await screen.findByText("Delete original linked POs and vouchers");
    expect(button("Delete linked POs and vouchers")).toBeDisabled();
    await tick(page, /permanently deleted/);
    await page.user.click(button("Delete linked POs and vouchers"));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(page.sent("POST", `${API}/11/delete-linked`)).toEqual([
      { expectedVersion: 2, confirmDeleteBothCompanies: true },
    ]);
  });
});

describe("finding the linked trade", () => {
  it("says when the container is not linked, and retries a failed load", async () => {
    const page = openContainer(trade({ physicalContainerId: 8 }));
    await waitFor(() => expect(screen.queryByText("MSCU1 — verified company pair")).toBeNull());
    expect(await screen.findByText(/^No intercompany trade is linked/)).toBeInTheDocument();
    page.unmount();
    const failing = openContainer(trade(), {
      api: (api) => api.get(API, respond(403, { message: "Not your company" })),
    });
    expect(await screen.findByText("Not your company")).toBeInTheDocument();
    failing.api.get(API, { trades: [trade()] });
    await failing.user.click(button("Try again"));
    expect(await screen.findByText("MSCU1 — verified company pair")).toBeInTheDocument();
  });

  it("lists every linked container with its state and clears confirmations when another is reviewed", async () => {
    const rows = [
      trade(),
      trade({ tradeId: 12, containerNumber: "B2" }),
      trade({
        tradeId: 13,
        containerNumber: "C3",
        received: { id: 1, date: "2026-06-20", locationId: 3, voucherId: 7 },
      }),
      trade({ tradeId: 14, containerNumber: "D4", canceled: { id: 1, date: "2026-06-21", releasedCredit: "0" } }),
      trade({ tradeId: 15, containerNumber: "E5", state: "draft" }),
    ];
    const page = renderPage(<IntercompanyLifecycle />, {
      role: "Owner",
      company: PROPERTIES,
      api: (api) => {
        api.get(API, { trades: rows });
        api.get(`${API}/:id/receiving-options`, READY);
      },
    });
    expect(await screen.findByRole("row", { name: /^C3/ })).toHaveTextContent("Received 2026-06-20");
    expect(screen.getByRole("row", { name: /^D4/ })).toHaveTextContent("Canceled 2026-06-21");
    expect(screen.getByRole("row", { name: /^E5/ })).toHaveTextContent("draft");
    const review = async (name: RegExp) =>
      page.user.click(within(screen.getByRole("row", { name })).getByRole("button"));
    await review(/^MSCU1/);
    await tick(page, /permanently deleted/);
    await review(/^B2/);
    expect(await screen.findByText("B2 — verified company pair")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /permanently deleted/ })).not.toBeChecked();
  });
});
