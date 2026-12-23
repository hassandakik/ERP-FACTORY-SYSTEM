/** Automatic allocation rules and assigning cost centers to a posted voucher. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CostCenterAutomationRules } from "@/components/financial/CostCenterAutomationRules";
import { VoucherCostCenters } from "@/components/financial/VoucherCostCenters";
import type { Rule } from "@/components/financial/CostCenterAutomationRuleRow";
import type { SourceCostCenterAllocation, VoucherExpenseEntry } from "@/api/costCentersApi";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { pick, retype } from "../pickers";
import { BASE, centers, expenseAccounts } from "./costCenterFixtures";

const RULES = `${BASE}/automation/rules`;
const rule = (id: number, over: Partial<Rule> = {}): Rule => ({
  id,
  sourceKind: "VOUCHER_ENTRY",
  ledgerAccountId: 40,
  ledgerAccountName: "Fuel",
  ledgerAccountCode: "5010",
  sourceModule: null,
  factoryTxType: null,
  costCenterId: 1,
  costCenterCode: "ADM",
  costCenterName: "Office",
  percent: "60",
  active: true,
  ...over,
});
const fuelSplit = [rule(1), rule(2, { costCenterId: 2, costCenterCode: "TRN", percent: "40" })];

function renderRules(rules: Rule[], options: RenderPageOptions = {}) {
  return renderPage(<CostCenterAutomationRules baseUrl={BASE} centers={centers} />, {
    role: "Admin",
    confirmHost: true,
    ...options,
    api: (api) => {
      api.get(`${BASE}/automation/accounts`, expenseAccounts);
      api.get(RULES, { rules });
      api.get(`${BASE}/automation/failures`, { failures: [] });
      api.put(RULES, { ok: true });
      options.api?.(api);
    },
  });
}
const saveRule = () => screen.getByRole("button", { name: "Save Automatic Rule" });

describe("Automatic allocation rules", () => {
  it("creates a rule for new postings of one expense account", async () => {
    const page = renderRules([]);
    expect(await screen.findByText(/No automatic rules configured/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Add Rule" }));
    expect(saveRule()).toBeDisabled();
    await pick(page, "Choose an expense account", "Repairs");
    await pick(page, "Source Module", "ERP only");
    await pick(page, "Cost Center", "ADM — Office");
    await retype(page, screen.getByLabelText("Percent"), "75.5");
    expect(screen.getByText(/Allocated 75.5000% · Unallocated 24.5000/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Add Split" }));
    expect(saveRule()).toBeDisabled();
    await pick(page, "Cost Center", "ADM — Office", 1);
    await retype(page, screen.getAllByLabelText("Percent")[1], "10");
    expect(saveRule()).toBeDisabled();
    await page.user.click(screen.getAllByTitle("Remove split")[1]);
    await retype(page, screen.getByLabelText("Change Reason"), "New rule");
    await page.user.click(saveRule());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.sent("PUT", RULES)).toEqual([
      {
        sourceKind: "VOUCHER_ENTRY",
        ledgerAccountId: 41,
        sourceModule: "ERP",
        factoryTxType: null,
        splits: [{ costCenterId: 1, percent: "75.5000" }],
        reason: "New rule",
      },
    ]);
  });

  it("edits a rule in place, keeps the dialog on a refusal and saves nothing on cancel", async () => {
    const page = renderRules([...fuelSplit, rule(3, { active: false, ledgerAccountName: "Hidden" })], {
      api: (api) => api.put(RULES, respond(400, { message: "Center archived" })),
    });
    expect(await screen.findByText("5010 — Fuel")).toBeInTheDocument();
    expect(screen.getByText("TRN 40%")).toBeInTheDocument();
    expect(screen.queryByText(/Hidden/)).not.toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("dialog", { name: "Edit Automatic Allocation Rule" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Source Module" })).toBeDisabled();
    await page.user.click(saveRule());
    expect(await screen.findByText("Center archived")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(page.sent("PUT", RULES)).toHaveLength(1);
  });

  it("disables a rule only after confirmation", async () => {
    const page = renderRules(fuelSplit);
    await page.user.click(await screen.findByTitle("Disable rule"));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTitle("Disable rule"));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Disable" }));
    expect(await screen.findByText("Rule disabled")).toBeInTheDocument();
    expect(page.sent("PUT", RULES)).toEqual([
      {
        sourceKind: "VOUCHER_ENTRY",
        ledgerAccountId: 40,
        sourceModule: null,
        factoryTxType: null,
        splits: [],
        reason: "Disable automatic mapping",
      },
    ]);
  });

  it("maps a standalone expense type in Factory", async () => {
    const page = renderRules(
      [rule(9, { sourceKind: "FACTORY_DAYBOOK", ledgerAccountId: null, factoryTxType: "EXPENSE" })],
      {
        appMode: "factory",
      }
    );
    expect(await screen.findByText("Standalone Factory: EXPENSE")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Add Rule" }));
    await pick(page, "Source", "Standalone Factory expense");
    await pick(page, "Standalone Daybook Expense Type", "FACTORY_EXPENSE");
    await pick(page, "Cost Center", "TRN — Transport");
    await page.user.click(saveRule());
    await screen.findByText("Automatic rule saved");
    expect(page.sent("PUT", RULES)[0]).toMatchObject({
      sourceKind: "FACTORY_DAYBOOK",
      ledgerAccountId: null,
      sourceModule: null,
      factoryTxType: "FACTORY_EXPENSE",
      splits: [{ costCenterId: 2, percent: "100.0000" }],
    });
  });

  it("lists assignments that failed, and is read-only for other roles", async () => {
    renderRules(fuelSplit, {
      role: "Accountant",
      api: (api) =>
        api.get(`${BASE}/automation/failures`, {
          failures: [
            {
              id: 1,
              sourceKind: "VOUCHER_ENTRY",
              sourceId: 8,
              message: "archived center",
              failureCount: 1,
              lastSeen: "",
            },
            { id: 2, sourceKind: "FACTORY_DAYBOOK", sourceId: 9, message: "no rate", failureCount: 1, lastSeen: "" },
          ],
        }),
    });
    expect(await screen.findByText("Voucher entry #8: archived center")).toBeInTheDocument();
    expect(screen.getByText("Factory Daybook entry #9: no rate")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add Rule" })).not.toBeInTheDocument();
  });

  it("reports rules that did not load", async () => {
    renderRules([], { api: (api) => api.get(RULES, respond(400, { message: "Not allowed" })) });
    expect(await screen.findByRole("alert")).toHaveTextContent("Not allowed");
  });
});

const entry: VoucherExpenseEntry = {
  entryId: 15,
  accountName: "Fuel",
  accountCode: "5010",
  accountType: "Expense",
  costTreatment: "EXPENSE",
  currency: "CFA",
  amountNative: "10000",
  amountBase: "16.67",
  allocatedNative: "4000",
  allocatedBase: "6.67",
  allocationCount: 1,
};
const allocation = (costCenterId = 1): SourceCostCenterAllocation => ({
  sourceType: "voucher_entry",
  sourceId: 15,
  totalNative: "10000",
  totalBase: "16.67",
  allocatedNative: "4000",
  allocatedBase: "6.67",
  unallocatedNative: "6000",
  unallocatedBase: "10",
  splits: [
    {
      id: 1,
      costCenterId,
      costCenterCode: "ADM",
      costCenterName: "Office",
      allocationOrigin: "AUTO",
      amountNative: "4000",
      amountBase: "6.67",
      currency: "CFA",
      costTreatment: "EXPENSE",
    },
  ],
});
const SPLIT = `${BASE}/allocations/voucher_entry/15`;

function renderVoucher(options: RenderPageOptions = {}) {
  return renderPage(<VoucherCostCenters voucherId={3} />, {
    role: "Developer",
    ...options,
    api: (api) => {
      api.get(`${BASE}/voucher/3/entries`, { entries: [entry] });
      api.get(BASE, { costCenters: centers });
      api.get(SPLIT, allocation());
      api.put(SPLIT, { ok: true });
      options.api?.(api);
    },
  });
}

describe("Cost centers of a posted voucher", () => {
  const open = async (page: ReturnType<typeof renderVoucher>) => {
    await page.user.click(await screen.findByRole("button", { name: "Assign / Split" }));
    return screen.findByLabelText("Amount (CFA)");
  };
  const save = () => screen.getByRole("button", { name: "Save Allocation" });

  it("splits the whole expense, so the USD parts add up to the posted USD", async () => {
    const page = renderVoucher();
    expect(await screen.findByText(/CFA 10000.00 · Unallocated CFA 6000.00/)).toBeInTheDocument();
    await open(page);
    expect(screen.getByText(/These splits were assigned automatically/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /Add/ }));
    await pick(page, "Cost Center", "ADM — Office", 1);
    await retype(page, screen.getAllByLabelText("%")[1], "70");
    expect(screen.getAllByRole("alert").map((node) => node.textContent)).toEqual([
      "Select each cost center once.",
      "Allocated amount exceeds the source expense.",
    ]);
    expect(save()).toBeDisabled();
    await pick(page, "Cost Center", "TRN — Transport", 1);
    await retype(page, screen.getAllByLabelText("Amount (CFA)")[1], "6000");
    await retype(page, screen.getByLabelText("Reason for change"), "Shared fuel");
    await page.user.click(save());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.sent("PUT", SPLIT)).toEqual([
      {
        reason: "Shared fuel",
        splits: [
          { costCenterId: 1, amountNative: "4000.000000", amountBase: "6.668000", costTreatment: "EXPENSE" },
          { costCenterId: 2, amountNative: "6000.000000", amountBase: "10.002000", costTreatment: "EXPENSE" },
        ],
      },
    ]);
  });

  it("will not save to an archived center, and can clear the assignment", async () => {
    const page = renderVoucher({ api: (api) => api.get(SPLIT, allocation(3)) });
    await open(page);
    expect(screen.getByRole("alert")).toHaveTextContent("Archived centers cannot receive new allocations");
    expect(save()).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Remove allocation" }));
    await page.user.click(save());
    await waitFor(() => expect(page.sent("PUT", SPLIT)).toEqual([{ reason: "Allocate cost center", splits: [] }]));
  });

  it("keeps the dialog open when the server refuses, and sends nothing on close", async () => {
    const page = renderVoucher({ api: (api) => api.put(SPLIT, respond(409, { message: "Voucher reversed" })) });
    await open(page);
    await page.user.click(save());
    expect(await screen.findByText("Voucher reversed")).toBeInTheDocument();
    const dialog = within(screen.getByTestId("cost-center-split-dialog"));
    await page.user.click(dialog.getAllByRole("button", { name: "Close" })[0]);
    expect(screen.queryByTestId("cost-center-split-dialog")).not.toBeInTheDocument();
    expect(page.sent("PUT", SPLIT)).toHaveLength(1);
  });

  it("says why the current splits did not load", async () => {
    const page = renderVoucher({ api: (api) => api.get(SPLIT, respond(400, { message: "Entry not found" })) });
    await page.user.click(await screen.findByRole("button", { name: "Assign / Split" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Entry not found");
    expect(save()).toBeDisabled();
  });

  it("stays out of the way when it does not apply", async () => {
    const page = renderVoucher({ role: "Cashier" });
    expect(page.api.callsTo("GET", `${BASE}/voucher/3/entries`)).toHaveLength(0);
    page.unmount();
    const missing = respond(503, { code: "COST_CENTERS_NOT_INSTALLED", message: "Not installed" });
    const other = renderVoucher({ api: (api) => api.get(`${BASE}/voucher/3/entries`, missing) });
    await waitFor(() => expect(screen.queryByText(/Loading cost center/)).not.toBeInTheDocument(), { timeout: 15000 });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    other.unmount();
    renderVoucher({ api: (api) => api.get(`${BASE}/voucher/3/entries`, respond(400, { message: "Bad voucher" })) });
    expect(await screen.findByRole("alert")).toHaveTextContent("Cost center allocations unavailable: Bad voucher");
  }, 25_000);
});
