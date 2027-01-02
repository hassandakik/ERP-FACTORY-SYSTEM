/** Offloading a supplier-partner container: the ordinary form, and the Fresh Start (Golden Coast) form. */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FRESH_START_OTW_SOURCE_NAME } from "@shared/goldenCoastOtwSource";
import { SpOffloadDialog } from "@/components/SpOffloadDialog";
import type { SpOffloadContainer } from "@/components/spOffloadDialogTypes";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { pick, retype } from "../pickers";

const container: SpOffloadContainer = {
  id: 70,
  supplierName: "Parent Co",
  containerNumber: "CN-1",
  invoiceNumber: "INV-9",
  discountPct: "10",
  invoiceTotalUsd: "950",
  freightEstimateUsd: "50",
  lines: [{ qty: "10", unitRateUsd: "100" }],
  prepaid: [{ id: 4, chargeType: "Customs", amountPaidUsd: "25" }],
};
const status = {
  spAccounts: [
    { id: 1, subType: "sp_goods_otw", name: "SP OTW" },
    { id: 2, subType: "sp_prepaid", name: "SP Prepaid" },
    { id: 3, subType: "sp_stock", name: "SP Stock" },
  ],
  bankAccounts: [
    { id: 11, bankName: "Main Bank", active: true },
    { id: 12, bankName: "Closed Bank", active: false },
  ],
};
const ledger = [
  { id: 21, name: "Clearing agent", accountType: "Accounts Payable", active: true },
  { id: 3, name: "SP Stock", accountType: "Accounts Payable", active: true },
];

function renderOffload(over: Partial<SpOffloadContainer> = {}, options: RenderPageOptions = {}) {
  const onOpenChange = vi.fn();
  const onSuccess = vi.fn();
  const page = renderPage(
    <SpOffloadDialog open onOpenChange={onOpenChange} container={{ ...container, ...over }} onSuccess={onSuccess} />,
    {
      ...options,
      api: (api) => {
        api.get("/api/sp/setup/status", status);
        api.get("/api/ledger-accounts", ledger);
        api.get("/api/locations", [
          { id: 5, name: "Warehouse", active: true },
          { id: 6, name: "Old shop", active: false },
        ]);
        api.get("/api/sp/parent-agents", [{ ledger_account_id: 31, account_name: "Agent Jean" }]);
        api.post("/api/sp/offload", { ok: true });
        api.post("/api/sp/golden-coast/phase8/offload", { ok: true });
        options.api?.(api);
      },
    }
  );
  return { page, onOpenChange, onSuccess };
}
async function chooseWarehouse(page: ReturnType<typeof renderOffload>["page"]) {
  await page.user.click(screen.getByTestId("select-sp-offload-location"));
  await page.user.click(await screen.findByRole("option", { name: "Warehouse" }));
}
const confirm = () => screen.getByTestId("button-sp-confirm-offload");

describe("Ordinary supplier-partner container", () => {
  it("previews the vouchers and sends every charge with its own account", async () => {
    const { page, onOpenChange, onSuccess } = renderOffload();
    expect(screen.getByText("Parent Co · CN-1 · INV-9")).toBeInTheDocument();
    expect(screen.getByText("1 line · 10 units")).toBeInTheDocument();
    expect(screen.getByText("Two journal vouchers will be created on confirm")).toBeInTheDocument();
    await chooseWarehouse(page);
    fireEvent.change(screen.getByLabelText("Offload Date"), { target: { value: "2026-06-10" } });

    const kinds = [
      "Prepaid Used",
      "Paid Now (Cash/Bank)",
      "Unpaid Payable (Accrual)",
      "Agent via the parent company",
      "Invoice Freight (Cost Clearing)",
      "Paid Now (Cash/Bank)",
    ];
    for (const [index, kind] of kinds.entries()) {
      await page.user.click(screen.getByTestId("button-sp-add-charge"));
      if (kind !== "Paid Now (Cash/Bank)") await pick(page, "Type", kind, index);
      if (index === 5) break; // Left at zero: never sent.
      await retype(page, screen.getByTestId(`input-sp-charge-amount-${index}`), String(index + 1));
    }
    await page.user.type(screen.getByTestId("input-sp-charge-desc-0"), "Port fees");
    await pick(page, "Prepaid", /Customs/);
    for (const [field, option] of [
      ["bank-1", "Main Bank"],
      ["ledger-2", "Clearing agent"],
      ["agent-3", "Agent Jean"],
    ]) {
      await page.user.click(screen.getByTestId(`select-sp-charge-${field}`));
      await page.user.click(await screen.findByRole("option", { name: option }));
    }

    expect(await screen.findByText(/Three journal vouchers will be created/)).toBeInTheDocument();
    expect(screen.getByText("SP Prepaid — Customs (Cr) — Port fees")).toBeInTheDocument();
    expect(screen.getByText("Main Bank (Cr)")).toBeInTheDocument();
    expect(screen.getByText("Clearing agent (Cr)")).toBeInTheDocument();
    expect(screen.getByText("Prepaid Expenses (via Agent Jean) (Cr)")).toBeInTheDocument();
    expect(screen.getByText("Cost Clearing — freight (Cr)")).toBeInTheDocument();
    // 900 base after 10% discount, 50 invoice freight, 1+2+3+4+5 local charges.
    expect(screen.getAllByText("$965.00").length).toBeGreaterThan(0);

    await page.user.click(confirm());
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onSuccess).toHaveBeenCalledTimes(1);
    const charge = (chargeType: string, amountUsd: string, over: object = {}) => ({
      chargeType,
      description: "",
      amountUsd,
      prepaidChargeId: "",
      creditBankAccountId: "",
      creditLedgerAccountId: "",
      parentAgentAccountId: "",
      ...over,
    });
    expect(page.writes()).toEqual([
      {
        method: "POST",
        path: "/api/sp/offload",
        body: {
          containerId: 70,
          offloadDate: "2026-06-10",
          locationId: "5",
          chargeLines: [
            charge("prepaid_used", "1", { prepaidChargeId: "4", description: "Port fees" }),
            charge("paid_now", "2", { creditBankAccountId: "11" }),
            charge("unpaid_payable", "3", { creditLedgerAccountId: "21" }),
            charge("parent_agent", "4", { parentAgentAccountId: "31" }),
            charge("invoice_freight", "5"),
          ],
        },
      },
    ]);
  });

  it("needs a location, keeps the form when the server refuses, and sends nothing on cancel", async () => {
    const { page, onOpenChange } = renderOffload(
      { freightEstimateUsd: null },
      { api: (api) => api.post("/api/sp/offload", respond(409, { message: "Already offloaded" })) }
    );
    expect(screen.getByText(/No charges — all stock cost will equal/)).toBeInTheDocument();
    await page.user.click(confirm());
    expect((await screen.findAllByText("Select a location")).length).toBeGreaterThan(0);
    expect(page.writes()).toEqual([]);
    await chooseWarehouse(page);
    await page.user.click(screen.getByTestId("button-sp-add-charge"));
    await page.user.click(screen.getByTestId("button-sp-remove-charge-0"));
    await page.user.click(confirm());
    expect(await screen.findByText("Already offloaded")).toBeInTheDocument();
    expect(page.sent("POST", "/api/sp/offload")).toHaveLength(1);
    expect(onOpenChange).not.toHaveBeenCalled();
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(page.sent("POST", "/api/sp/offload")).toHaveLength(1);
  });

  it("cannot be confirmed by a view-only user", () => {
    renderOffload({}, { role: "View Only" });
    expect(screen.queryByTestId("button-sp-confirm-offload")).not.toBeInTheDocument();
  });
});

describe("Fresh Start container", () => {
  const fresh = { supplierName: FRESH_START_OTW_SOURCE_NAME };
  const PATH = "/api/sp/golden-coast/phase8/offload";

  it("asks for a payment account per charge and posts one request with a stable id", async () => {
    let refuse = true;
    const { page, onOpenChange } = renderOffload(fresh, {
      api: (api) =>
        api.post(PATH, () =>
          refuse
            ? respond(503, { message: "Try again" })
            : { ok: true, restoredSales: { restored: 1, stillOptional: 2 } }
        ),
    });
    expect(confirm()).toBeDisabled();
    await page.user.click(screen.getByTestId("select-sp-offload-location"));
    expect(screen.queryByRole("option", { name: "Old shop" })).not.toBeInTheDocument();
    await page.user.click(await screen.findByRole("option", { name: "Warehouse" }));
    expect(confirm()).toBeEnabled();
    await retype(page, screen.getByLabelText("Duties"), "12.50");
    expect(confirm()).toBeDisabled();
    await page.user.click(screen.getByTestId("select-sp-duty-account"));
    expect(screen.queryByRole("option", { name: "Closed Bank" })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "SP Stock" })).not.toBeInTheDocument();
    await page.user.click(await screen.findByRole("option", { name: "Main Bank" }));
    await retype(page, screen.getByLabelText("Transport Fees"), "7.5");
    await page.user.click(screen.getByTestId("select-sp-transport-account"));
    await page.user.click(await screen.findByRole("option", { name: "Clearing agent" }));
    await page.user.click(screen.getByTestId("button-sp-add-charge"));
    await page.user.type(screen.getByLabelText("Charge description"), "Guard");
    await page.user.type(screen.getByLabelText("Charge amount"), "3");
    expect(confirm()).toBeDisabled();
    await page.user.click(screen.getByTestId("select-sp-extra-2"));
    await page.user.click(await screen.findByRole("option", { name: "Main Bank" }));
    expect(screen.getByTestId("text-total-charges")).toHaveTextContent("73");

    await page.user.click(confirm());
    expect(await screen.findByText("Try again")).toBeInTheDocument();
    refuse = false;
    await page.user.click(confirm());
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    // The till sales a reversal of this container had made optional: one is back, two still wait.
    expect(
      await screen.findByText(
        "1 POS sale made optional by the reversal was posted again at the new cost. 2 POS sales could not be posted again and are still optional. Review them."
      )
    ).toBeInTheDocument();
    const [first, second] = page.sent("POST", PATH);
    expect(second).toEqual(first);
    expect(first).toEqual({
      clientRequestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      containerId: 70,
      locationId: 5,
      offloadDate: "2026-06-15",
      charges: [
        { chargeType: "duty", description: "Duties", amountUsd: "12.50", fundingAccount: { kind: "bank", id: 11 } },
        {
          chargeType: "transport",
          description: "Transport Fees",
          amountUsd: "7.5",
          fundingAccount: { kind: "ledger", id: 21 },
        },
        { chargeType: "other", description: "Guard", amountUsd: "3", fundingAccount: { kind: "bank", id: 11 } },
      ],
    });
  });

  it("drops a removed extra charge and warns when accounts or locations did not load", async () => {
    const { page } = renderOffload(fresh, {
      api: (api) => {
        api.get("/api/sp/setup/status", respond(400, { message: "x" }));
        api.get("/api/locations", respond(400, { message: "x" }));
      },
    });
    expect(await screen.findByText(/Some payment accounts could not be loaded/)).toBeInTheDocument();
    expect(await screen.findByText("Locations could not be loaded.")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-sp-add-charge"));
    await page.user.click(screen.getByRole("button", { name: "Remove charge" }));
    expect(screen.queryByLabelText("Charge amount")).not.toBeInTheDocument();
    expect(confirm()).toBeDisabled();
  });
});

it("shows nothing without a container", () => {
  renderPage(<SpOffloadDialog open onOpenChange={() => undefined} container={null} />);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});
