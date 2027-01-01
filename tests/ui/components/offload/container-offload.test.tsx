/** The container offload dialog: ERP charges, supplier-partner companies, linked receipts and their corrections. */
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OffloadDialog } from "@/components/OffloadDialog";
import type { LinkedContainerTrade } from "@/pages/containers/types";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { pick, retype } from "../pickers";

const OFFLOAD = "/api/containers/2/offload";
const LINKED = "/api/intercompany-container-trading/lifecycle/4";

function renderOffload(options: RenderPageOptions = {}, linkedTrade?: LinkedContainerTrade) {
  const onOpenChange = vi.fn();
  const page = renderPage(
    <OffloadDialog
      open
      onOpenChange={onOpenChange}
      containerId={2}
      containerNumber="ABC"
      totalBales={10}
      linkedTrade={linkedTrade}
    />,
    {
      ...options,
      api: (api) => {
        api.get("/api/locations", [
          { id: 5, name: "Warehouse" },
          { id: 6, name: "Shop" },
        ]);
        api.get("/api/ledger-accounts", [
          { id: 21, name: "Cash box", accountType: "Cash", active: true },
          { id: 101, name: "Inventory", accountType: "Cash", active: true },
        ]);
        api.get("/api/containers/2", {
          container: { id: 2, companyId: 1, status: "OTW", chargesTotal: "100" },
          charges: [{ amount: "100" }],
        });
        api.get("/api/sp/setup/status", {
          spAccounts: [
            { id: 71, subType: "sp_prepaid_expenses", name: "SP Prepaid Exp" },
            { id: 72, subType: "sp_hadi_intercompany", name: "HADI" },
          ],
        });
        api.get("/api/sp/parent-agents", [{ ledger_account_id: 31, account_name: "Agent Jean" }]);
        api.post(OFFLOAD, { ok: true });
        api.get(`${LINKED}/receiving-options`, receivingOptions());
        api.post(`${LINKED}/receive`, { ok: true });
        options.api?.(api);
      },
    }
  );
  return { page, onOpenChange };
}
const receivingOptions = (over: object = {}) => ({
  tradeId: 4,
  destinationCompanyId: 1,
  inventoryAccountStatus: "ready",
  inventoryAccountId: 101,
  locations: [{ id: 5, name: "Warehouse" }],
  ...over,
});
const submit = () => screen.getByTestId("button-offload");
type Page = ReturnType<typeof renderOffload>["page"];
const choose = async (page: Page, testId: string, option: string) => {
  await page.user.click(screen.getByTestId(testId));
  await page.user.click(await screen.findByRole("option", { name: option }));
};
const base = {
  locationId: 5,
  offloadDate: "2026-06-15",
  officeCharges: "0",
  officeChargesAccountId: null,
  officeChargesCashAccountId: null,
  transferCharges: "0",
  inventoryCostCorrections: [],
};

describe("ERP company", () => {
  it("posts duties, transport and extra charges with their accounts, then opens the containers list", async () => {
    const { page, onOpenChange } = renderOffload();
    expect(submit()).toBeDisabled();
    await choose(page, "select-location", "Warehouse");
    await retype(page, screen.getByTestId("input-duties"), "20");
    await page.user.click(submit());
    expect(await screen.findByText("Please select an account for duties")).toBeInTheDocument();
    await choose(page, "select-duties-account", "Cash box");
    await retype(page, screen.getByTestId("input-transport-fees"), "30");
    await page.user.click(submit());
    expect(await screen.findByText("Please select an account for transport fees")).toBeInTheDocument();
    await choose(page, "select-transport-account", "Cash box");
    await page.user.click(screen.getByTestId("button-add-charge"));
    await retype(page, screen.getByTestId(/input-charge-amount-/), "5.5");
    await page.user.click(submit());
    expect(await screen.findByText("Please provide a description for all additional charges")).toBeInTheDocument();
    await page.user.type(screen.getByTestId(/input-charge-description-/), "Guard");
    await page.user.click(submit());
    expect(await screen.findByText("Please select an account for all additional charges")).toBeInTheDocument();
    await page.user.click(screen.getByTestId(/select-charge-account-/));
    await page.user.click(await screen.findByRole("option", { name: "Cash box" }));
    expect(screen.getByTestId("text-total-charges")).toHaveTextContent("155.5");
    expect(screen.getByTestId("text-cost-per-bale")).toHaveTextContent("15.55");
    expect(page.writes()).toEqual([]);

    await page.user.click(submit());
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(page.sent("POST", OFFLOAD)).toEqual([
      {
        ...base,
        duties: "20",
        dutiesAccountId: 21,
        transportFees: "30",
        transportAccountId: 21,
        additionalCharges: [{ description: "Guard", amount: 5.5, ledgerAccountId: 21 }],
        agentChargeLines: [],
      },
    ]);
    expect(page.path()).toBe("/containers");
  });

  it("says which POS sales of a reversed offload were posted again and which stayed optional", async () => {
    const { page, onOpenChange } = renderOffload({
      api: (api) => api.post(OFFLOAD, { id: 9, restoredSales: { restored: 1, stillOptional: 2 } }),
    });
    await choose(page, "select-location", "Warehouse");
    await page.user.click(submit());
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(
      await screen.findByText(
        "1 POS sale made optional by the reversal was posted again at the new cost. 2 POS sales could not be posted again and are still optional. Review them."
      )
    ).toBeInTheDocument();
  });

  it("removes an extra charge, keeps the form on a refusal and sends nothing on cancel", async () => {
    const { page, onOpenChange } = renderOffload({
      api: (api) => api.post(OFFLOAD, respond(409, { message: "Container already received" })),
    });
    await choose(page, "select-location", "Shop");
    await page.user.click(screen.getByTestId("button-add-charge"));
    await page.user.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.queryByTestId(/input-charge-amount-/)).not.toBeInTheDocument();
    await page.user.click(submit());
    expect(await screen.findByText("Container already received")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(page.sent("POST", OFFLOAD)[0]).toMatchObject({ locationId: 6, duties: "0", dutiesAccountId: null });
    await page.user.click(screen.getByTestId("button-cancel"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(page.sent("POST", OFFLOAD)).toHaveLength(1);
  });

  it("offers no submit button to a view-only user", () => {
    renderOffload({ role: "View Only" });
    expect(screen.queryByTestId("button-offload")).not.toBeInTheDocument();
  });
});

describe("Supplier-partner company", () => {
  const partner: RenderPageOptions = { company: { companyType: "supplier_partner" } };

  it("charges prepaid expenses, or the intercompany account when an agent paid", async () => {
    const { page, onOpenChange } = renderOffload(partner);
    await choose(page, "select-location", "Warehouse");
    await page.user.type(screen.getByTestId("input-sp-duties"), "40");
    expect(await screen.findAllByText("SP Prepaid Exp")).toHaveLength(2);
    await page.user.type(screen.getByTestId("input-sp-transport"), "15");
    await pick(page, "Transport", "Agent via the parent company");
    await page.user.click(submit());
    expect(await screen.findByText("Please select an agent for transport")).toBeInTheDocument();
    await choose(page, "select-sp-transport-agent", "Agent Jean");
    await page.user.click(submit());
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(page.sent("POST", OFFLOAD)).toEqual([
      {
        ...base,
        duties: "40",
        dutiesAccountId: 71,
        transportFees: "15",
        transportAccountId: 72,
        additionalCharges: [],
        agentChargeLines: [{ description: "Transport", amountUsd: 15, parentAgentAccountId: 31 }],
      },
    ]);
  });

  it("sends duties paid by an agent as an agent charge", async () => {
    const { page } = renderOffload(partner);
    await choose(page, "select-location", "Warehouse");
    await page.user.type(screen.getByTestId("input-sp-duties"), "9");
    await pick(page, "Duties", "Agent via the parent company");
    await page.user.click(submit());
    expect(await screen.findByText("Please select an agent for duties")).toBeInTheDocument();
    await choose(page, "select-sp-duties-agent", "Agent Jean");
    await page.user.click(submit());
    await waitFor(() => expect(page.sent("POST", OFFLOAD)).toHaveLength(1));
    expect(page.sent("POST", OFFLOAD)[0]).toMatchObject({
      dutiesAccountId: 72,
      transportAccountId: null,
      agentChargeLines: [{ description: "Duties", amountUsd: 9, parentAgentAccountId: 31 }],
    });
  });

  it.each([
    [[], "SP Prepaid Expenses account not found. Run SP Setup first."],
    [[{ id: 71, subType: "sp_prepaid_expenses" }], "SP Intercompany account not found. Run SP Setup first."],
  ])("refuses before the company is set up (%#)", async (spAccounts, text) => {
    const { page } = renderOffload({ ...partner, api: (api) => api.get("/api/sp/setup/status", { spAccounts }) });
    await choose(page, "select-location", "Warehouse");
    await page.user.click(submit());
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});

const trade = (over: Partial<LinkedContainerTrade> = {}): LinkedContainerTrade => ({
  id: 4,
  version: 3,
  sourceCompanyId: 9,
  destinationCompanyId: 1,
  destinationPoId: 9,
  destinationView: true,
  originKind: "excel",
  correctionAvailable: true,
  received: null,
  ...over,
});
const received = {
  id: 22,
  postingDate: "2026-06-01",
  locationId: 5,
  localCharges: [
    { kind: "duties" as const, amount: "10", description: "Duties", creditAccountId: 21 },
    { kind: "additional" as const, amount: "4", description: "Guard", creditAccountId: 21 },
  ],
};

describe("Linked container", () => {
  it("receives into the verified warehouse with the local charges, reusing the request key on a retry", async () => {
    let refuse = true;
    const { page } = renderOffload(
      {
        api: (api) => api.post(`${LINKED}/receive`, () => (refuse ? respond(409, { message: "Busy" }) : { ok: true })),
      },
      trade()
    );
    await choose(page, "select-location", "Warehouse");
    await waitFor(() => expect(submit()).toBeEnabled());
    await retype(page, screen.getByTestId("input-duties"), "1.005");
    await page.user.click(submit());
    expect(await screen.findByText(/at most two decimals/)).toBeInTheDocument();
    await retype(page, screen.getByTestId("input-duties"), "12.5");
    await page.user.click(submit());
    expect(await screen.findByText("Select an account and description for every nonzero charge")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("select-duties-account"));
    // The inventory account itself can never pay for a charge.
    expect(screen.queryByRole("option", { name: "Inventory" })).not.toBeInTheDocument();
    await page.user.click(await screen.findByRole("option", { name: "Cash box" }));
    await page.user.click(submit());
    expect(await screen.findByText("Busy")).toBeInTheDocument();
    refuse = false;
    await page.user.click(submit());
    await waitFor(() => expect(page.path()).toBe("/containers"));
    const [first, second] = page.sent("POST", `${LINKED}/receive`);
    expect(second).toEqual(first);
    expect(first).toEqual({
      requestKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      expectedVersion: 3,
      postingDate: "2026-06-15",
      reason: "Container offload submitted: ABC",
      locationId: 5,
      inventoryAccountId: 101,
      arrivalEvidence: "Receipt confirmed by Offload Container submission",
      confirmPhysicalArrival: true,
      confirmNoAdditionalUnpostedCharges: true,
      allowStockVariance: true,
      localCharges: [{ kind: "duties", description: "Duties", amount: "12.5", creditAccountId: 21 }],
    });
  });

  it.each([
    [respond(400, { message: "x" }), "Could not verify receiving options."],
    [
      receivingOptions({ inventoryAccountStatus: "missing" }),
      "Destination INVENTORY account must be uniquely configured.",
    ],
  ])("blocks a receipt it cannot verify (%#)", async (reply, text) => {
    const { page } = renderOffload({ api: (api) => api.get(`${LINKED}/receiving-options`, reply) }, trade());
    await choose(page, "select-location", "Warehouse");
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(submit()).toBeDisabled();
  });

  it("never offers a second receipt", async () => {
    renderOffload({}, trade({ received, correctionAvailable: false }));
    expect(await screen.findByText(/already received. A second receipt is not allowed/)).toBeInTheDocument();
    expect(submit()).toBeDisabled();
  });

  it("replaces a receipt starting from its original values, once the evidence is given", async () => {
    const { page } = renderOffload({}, trade({ received, originKind: "historical-po" }));
    expect(await screen.findByText("Correct linked offload ABC")).toBeInTheDocument();
    expect(screen.getByTestId("input-duties")).toHaveValue("10");
    expect(screen.getByTestId("input-charge-description-existing-0")).toHaveValue("Guard");
    expect(submit()).toBeDisabled();
    await page.user.type(screen.getByLabelText("Local charge correction evidence"), " Refund slip 7 ");
    await page.user.click(screen.getByRole("checkbox", { name: /I confirm the actual local charge correction/ }));
    await waitFor(() => expect(submit()).toBeEnabled());
    await page.user.click(submit());
    await waitFor(() => expect(page.sent("POST", `${LINKED}/receive`)).toHaveLength(1));
    expect(page.sent("POST", `${LINKED}/receive`)[0]).toMatchObject({
      action: "replace",
      expectedVersion: 3,
      receiptId: 22,
      reason: "Replace linked offload",
      confirmedLocalChargeCorrection: true,
      localChargeEvidence: "Refund slip 7",
      replacement: {
        locationId: 5,
        inventoryAccountId: 101,
        localCharges: [
          { kind: "duties", description: "Duties", amount: "10", creditAccountId: 21 },
          { kind: "additional", description: "Guard", amount: "4", creditAccountId: 21 },
        ],
      },
    });
  });

  it("reverses a receipt without a replacement", async () => {
    const { page } = renderOffload({}, trade({ received, originKind: "historical-po" }));
    await page.user.click(await screen.findByRole("radio", { name: "Reverse offload and return to OTW" }));
    await page.user.type(screen.getByLabelText("Local charge correction evidence"), "No local charges");
    await page.user.click(screen.getByRole("checkbox", { name: /I confirm the actual local charge correction/ }));
    expect(submit()).toHaveTextContent("Reverse Linked Offload");
    await page.user.click(submit());
    await waitFor(() => expect(page.sent("POST", `${LINKED}/receive`)).toHaveLength(1));
    expect(page.sent("POST", `${LINKED}/receive`)[0]).toEqual({
      action: "reverse",
      requestKey: expect.any(String),
      expectedVersion: 3,
      receiptId: 22,
      postingDate: "2026-06-15",
      reason: "Reverse linked offload",
      confirmedLocalChargeCorrection: true,
      localChargeEvidence: "No local charges",
    });
  });
});
