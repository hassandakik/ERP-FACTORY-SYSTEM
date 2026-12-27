/** Linked purchase orders and shared invoices: price edits, allocations, redistribution and editor grants. */
import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import LinkedTradesEditor, { LinkedTradesEditorContent } from "@/pages/intercompany/LinkedTradesEditor";
import { choose, fill } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { BASE, PROPERTIES, trade } from "./intercompanyFixtures";

const line = (over = {}) => ({
  lineLinkId: 21,
  sourcePoNumber: "PO-1",
  quantity: "10",
  rate: "10.00",
  lineTotal: "100.00",
  itemName: "Sofa",
  sourceLineId: 1,
  destinationLineId: 2,
  ...over,
});
const detail = {
  tradeId: 11,
  version: 2,
  containerNumber: "MSCU1",
  physicalStatus: "OTW",
  landedCost: "100.00",
  goodsCost: "100.00",
  lines: [line(), line({ lineLinkId: 22, itemName: "Chair" })],
};
const invoice = {
  invoiceId: 31,
  externalInvoiceKey: "FR-9",
  chargeType: "freight",
  faceAmount: "90.00",
  evidenceReference: "scan",
  version: 4,
  allocations: [
    {
      tradeId: 11,
      containerNumber: "MSCU1",
      amount: "50.00",
      expectedVersion: 2,
      relationshipId: 1,
      sourceCompanyId: 9,
      destinationCompanyId: 24,
    },
    {
      tradeId: 12,
      containerNumber: "B2",
      amount: "40.00",
      expectedVersion: 3,
      relationshipId: 1,
      sourceCompanyId: 9,
      destinationCompanyId: 24,
    },
  ],
};

function openPage(ui = <LinkedTradesEditor />, options: RenderPageOptions = {}) {
  return renderPage(ui, {
    role: "Owner",
    company: PROPERTIES,
    ...options,
    api: (api) => {
      api.get(`${BASE}/linked-trades`, {
        trades: [trade(), trade({ tradeId: 12, containerNumber: "B2", version: 3 })],
      });
      api.get(`${BASE}/linked-trades/:id`, detail);
      api.get(`${BASE}/shared-charges/31`, invoice);
      options.api?.(api);
    },
  });
}
const embedded = <LinkedTradesEditorContent physicalContainerId={5} embedded />;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const SYNC = "Synchronize this linked purchase order";

describe("the linked purchase order", () => {
  it("sends every line with the changed quantity, rate and description", async () => {
    const page = openPage(embedded, { api: (api) => api.patch(`${BASE}/linked-trades/11`, { version: 3 }) });
    fill(await screen.findByLabelText("Quantity for line 21"), "12");
    fill(await screen.findByLabelText("Rate for line 21"), "9.50");
    fill(await screen.findByLabelText("Description for PO-1 line 22"), "Armchair");
    fill(await screen.findByLabelText("Reason / source evidence"), " Supplier note ");
    await page.user.click(button(SYNC));
    expect(await screen.findByText("Both companies synchronized")).toBeInTheDocument();
    expect(page.sent("PATCH", `${BASE}/linked-trades/11`)).toEqual([
      {
        expectedVersion: 2,
        requestKey: expect.stringMatching(/^ic-ui-/),
        postingDate: expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
        reason: "Supplier note",
        lines: [
          { lineLinkId: 21, quantity: "12", rate: "9.50", itemName: "Sofa" },
          { lineLinkId: 22, quantity: "10", rate: "10.00", itemName: "Armchair" },
        ],
      },
    ]);
    expect(page.api.callsTo("GET", `${BASE}/linked-trades`)[0].query.get("physicalContainerId")).toBe("5");
  });

  it("shows a refusal and keeps what was typed", async () => {
    const page = openPage(embedded, {
      api: (api) => api.patch(`${BASE}/linked-trades/11`, respond(409, { message: "Changed by someone else" })),
    });
    fill(await screen.findByLabelText("Rate for line 21"), "9.50");
    await page.user.click(button(SYNC));
    expect(await screen.findByText("Edit refused")).toBeInTheDocument();
    expect(screen.getByLabelText("Rate for line 21")).toHaveValue("9.50");
  });

  it("is closed for a container that already arrived", async () => {
    openPage(embedded, {
      api: (api) => api.get(`${BASE}/linked-trades/:id`, { ...detail, physicalStatus: "OFFLOADED" }),
    });
    expect(await screen.findByRole("button", { name: SYNC })).toBeDisabled();
  });

  it("reads one container after another from the list, retrying what failed", async () => {
    const page = openPage(<LinkedTradesEditor />, {
      api: (api) => {
        api.get(`${BASE}/linked-trades`, respond(403, { message: "No linked access" }));
        api.get(`${BASE}/linked-trades/:id`, respond(404, {}));
      },
    });
    expect(await screen.findByText("No linked access")).toBeInTheDocument();
    page.api.get(`${BASE}/linked-trades`, { trades: [trade()] });
    await page.user.click(button("Try again"));
    await page.user.click(await screen.findByRole("button", { name: /^MSCU1/ }));
    expect(await screen.findByText("Request failed")).toBeInTheDocument();
    page.api.get(`${BASE}/linked-trades/:id`, detail);
    await page.user.click(button("Try again"));
    expect(await screen.findByLabelText("Quantity for line 21")).toHaveValue("10");
  });

  it("offers no invoice confirmation in the destination company, and says when nothing is linked", async () => {
    openPage(<LinkedTradesEditor />, {
      company: { id: 24, companyType: "erp" },
      api: (api) => api.get(`${BASE}/linked-trades`, { trades: [] }),
    });
    expect(await screen.findByText("No active linked containers")).toBeInTheDocument();
    expect(screen.queryByText("Confirm a shared freight or handling invoice")).toBeNull();
  });
});

describe("a shared invoice", () => {
  const allocations = [
    { tradeId: 11, containerNumber: "MSCU1", expectedVersion: 2, suggestedAmount: "45.00" },
    { tradeId: 12, containerNumber: "B2", expectedVersion: 3, suggestedAmount: "45.00" },
  ];
  async function preview(page: ReturnType<typeof openPage>) {
    await page.user.click(await screen.findByRole("checkbox", { name: "MSCU1" }));
    await page.user.click(screen.getByRole("checkbox", { name: "B2" }));
    fill(await screen.findByLabelText("Original invoice reference"), " FR-9 ");
    fill(await screen.findByLabelText("Invoice total (USD)"), "90.00");
    await page.user.click(button("Preview proportional allocation"));
  }

  it("is confirmed only when the amounts add up to the invoice", async () => {
    const page = openPage(<LinkedTradesEditor />, {
      api: (api) => {
        api.post(`${BASE}/shared-charges/preview`, { faceAmount: "90.00", allocations });
        api.post(`${BASE}/shared-charges/confirm`, { invoiceId: 31 });
      },
    });
    await preview(page);
    expect(await screen.findByLabelText("Shared amount for MSCU1")).toBeInTheDocument();
    // Another kind of charge may be split differently, so its proposal is asked for again.
    await choose(page, await screen.findByLabelText("Charge type"), "Surcharge");
    expect(screen.queryByLabelText("Shared amount for MSCU1")).not.toBeInTheDocument();
    await page.user.click(button("Preview proportional allocation"));
    fill(await screen.findByLabelText("Verified invoice document / evidence"), " Scan 9 ");
    fill(await screen.findByLabelText("Shared amount for MSCU1"), "50.00");
    const confirm = button("Confirm and post shared invoice");
    expect(confirm).toBeDisabled();
    expect(screen.getByText(/The invoice must balance before confirmation/)).toBeInTheDocument();
    fill(await screen.findByLabelText("Shared amount for B2"), "40.00");
    await page.user.click(confirm);
    expect(await screen.findByText("Shared invoice confirmed")).toBeInTheDocument();
    expect(page.sent("POST", `${BASE}/shared-charges/preview`)).toEqual([
      { sourceCompanyId: 9, tradeIds: [11, 12], amount: "90.00" },
      { sourceCompanyId: 9, tradeIds: [11, 12], amount: "90.00" },
    ]);
    expect(page.sent("POST", `${BASE}/shared-charges/confirm`)).toEqual([
      {
        sourceCompanyId: 9,
        invoiceKey: "FR-9",
        chargeType: "surcharge",
        faceAmount: "90.00",
        evidenceReference: "Scan 9",
        postingDate: expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
        reason: "Confirm documented shared invoice  FR-9 ",
        requestKey: expect.stringMatching(/^ic-ui-/),
        allocations: [
          { tradeId: 11, expectedVersion: 2, amount: "50.00" },
          { tradeId: 12, expectedVersion: 3, amount: "40.00" },
        ],
      },
    ]);
    expect(await screen.findByLabelText("Reallocate MSCU1")).toHaveValue("50.00");
  });

  it("drops the proposal when a container is taken out, and shows refusals", async () => {
    const page = openPage(<LinkedTradesEditor />, {
      api: (api) => {
        api.post(`${BASE}/shared-charges/preview`, { faceAmount: "90.00", allocations });
        api.post(`${BASE}/shared-charges/confirm`, respond(409, { message: "Invoice already used" }));
      },
    });
    await preview(page);
    fill(await screen.findByLabelText("Verified invoice document / evidence"), "Scan 9");
    await page.user.click(button("Confirm and post shared invoice"));
    expect(await screen.findByText("Confirmation refused")).toBeInTheDocument();
    await page.user.click(screen.getByRole("checkbox", { name: "B2" }));
    expect(screen.queryByRole("button", { name: "Confirm and post shared invoice" })).toBeNull();
    page.api.post(`${BASE}/shared-charges/preview`, respond(422, { message: "Goods cost is missing" }));
    await page.user.click(button("Preview proportional allocation"));
    expect(await screen.findByText("Allocation not available")).toBeInTheDocument();
  });
});

describe("a confirmed invoice", () => {
  async function load(page: ReturnType<typeof openPage>) {
    fill(await screen.findByLabelText("Shared invoice ID"), "31");
    await page.user.click(button("Load verified invoice"));
    await screen.findByLabelText("Reallocate B2");
  }

  it("is redistributed without changing its total", async () => {
    const page = openPage(embedded, { api: (api) => api.patch(`${BASE}/shared-charges/31`, { version: 5 }) });
    await load(page);
    fill(await screen.findByLabelText("Reallocate MSCU1"), "20.00");
    expect(button("Apply verified allocation changes")).toBeDisabled();
    fill(await screen.findByLabelText("Reallocate B2"), "70.00");
    fill(await screen.findByLabelText("Reason for redistribution"), " Weighed again ");
    await page.user.click(button("Apply verified allocation changes"));
    expect(await screen.findByText("Confirmed allocation updated")).toBeInTheDocument();
    expect(page.sent("PATCH", `${BASE}/shared-charges/31`)).toEqual([
      {
        expectedInvoiceVersion: 4,
        postingDate: expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
        requestKey: expect.stringMatching(/^ic-ui-/),
        reason: "Weighed again",
        allocations: [
          { tradeId: 11, expectedVersion: 2, amount: "20.00" },
          { tradeId: 12, expectedVersion: 3, amount: "70.00" },
        ],
      },
    ]);
    page.api.patch(`${BASE}/shared-charges/31`, respond(403, { message: "Not an editor" }));
    await waitFor(() => expect(button("Apply verified allocation changes")).toBeEnabled());
    await page.user.click(button("Apply verified allocation changes"));
    expect(await screen.findByText("Redistribution refused")).toBeInTheDocument();
  });

  it("can be opened to another editor, for this invoice or the whole company pair", async () => {
    const page = openPage(embedded, { api: (api) => api.post(`${BASE}/shared-charge-grants`, { ok: true }) });
    await load(page);
    fill(await screen.findByLabelText("User ID"), " user-7 ");
    expect(button("Grant editor permission")).toBeDisabled();
    await choose(page, await screen.findByLabelText("Involved company relationship"), "1");
    await page.user.click(button("Grant editor permission"));
    expect(await screen.findByText("Shared Charge Editor permission granted")).toBeInTheDocument();
    page.api.post(`${BASE}/shared-charge-grants`, respond(403, { message: "Owners only" }));
    await choose(page, await screen.findByLabelText("Permission scope"), "All invoices on this company pair");
    await page.user.click(button("Grant editor permission"));
    expect(await screen.findByText("Permission not granted")).toBeInTheDocument();
    expect(page.sent("POST", `${BASE}/shared-charge-grants`)).toEqual([
      { userId: "user-7", relationshipId: 1, scope: "invoice", invoiceKey: "FR-9" },
      { userId: "user-7", relationshipId: 1, scope: "relationship" },
    ]);
  });

  it("says when the invoice cannot be read", async () => {
    const page = openPage(embedded, { api: (api) => api.get(`${BASE}/shared-charges/:id`, respond(404, {})) });
    fill(await screen.findByLabelText("Shared invoice ID"), "99");
    await page.user.click(button("Load verified invoice"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Invoice not found");
  });
});
