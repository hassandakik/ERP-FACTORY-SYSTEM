import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import Agents from "@/pages/agents/Agents";
import { DaybookFilterBar } from "@/components/daybook/DaybookFilterBar";
import { FactoryDaybookDialogs } from "@/pages/factory/daybook/FactoryDaybookDialogs";
import type { FactoryDaybookModel } from "@/pages/factory/daybook/useFactoryDaybookModel";
import type { DaybookEntry } from "@/pages/factory/daybook/types";
import PropertyRentalPage from "@/pages/properties/PropertyRentalPage";
import { DaybookFilters } from "@/pages/daybook/DaybookFilters";
import { createDaybookFilters } from "@/pages/daybook/filterState";
import { FactoryDaybookFilters } from "@/pages/factory/daybook/FactoryDaybookFilters";
import { renderWithProviders } from "./helpers";
import { resetPageState } from "./pageMocks";
import { installFakeApi } from "./fakeApi";

vi.mock("wouter", async () => (await import("./pageMocks")).wouterMock);
vi.mock("@/contexts/AppModeContext", async () => (await import("./pageMocks")).appModeMock);
vi.mock("@/contexts/CompanyContext", async () => (await import("./pageMocks")).companyMock);
vi.mock("@/contexts/CurrencyContext", async () => (await import("./pageMocks")).currencyMock);
vi.mock("@/contexts/DateFormatContext", async () => (await import("./pageMocks")).dateFormatMock);
vi.mock("@/contexts/ConnectivityContext", async () => (await import("./pageMocks")).connectivityMock);
vi.mock("@/contexts/LocationContext", async () => (await import("./pageMocks")).locationContextMock);
vi.mock("@/contexts/CursorNavContext", async () => (await import("./pageMocks")).cursorNavMock);

const rental = vi.hoisted(() => ({ model: {} as Record<string, unknown> }));
vi.mock("@/pages/properties/usePropertyRentalPageState", () => ({
  usePropertyRentalPageState: () => rental.model,
}));

function agentApi() {
  return installFakeApi()
    .get("/api/accounts/all", [{ id: "agent-101", accountId: 101, type: "customer", name: "Alpha Agent", balance: 0 }])
    .get("/api/agent-accounts", [
      { id: 1, companyId: 1, accountId: "agent-101", accountType: "customer", accountName: "Alpha Agent" },
    ]);
}

beforeEach(resetPageState);

it("cancels Agent Ledger removal without a mutation and returns keyboard focus to the trigger", async () => {
  const user = userEvent.setup();
  const api = agentApi();
  renderWithProviders(<Agents />);
  const trigger = await screen.findByTestId("button-remove-agent-agent-101");
  await user.click(trigger);
  const dialog = await screen.findByRole("alertdialog", { name: "Remove from Agent Ledger" });
  expect(dialog).toHaveTextContent("The account and its transactions will remain.");
  expect(dialog).toHaveTextContent("Alpha Agent");
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  expect(trigger).toHaveFocus();
  expect(api.calls.filter((call) => call.method !== "GET")).toEqual([]);
});

it("confirms only the unpin endpoint once and disables both dialog actions while it is pending", async () => {
  let finish!: (value: object) => void;
  const response = new Promise<object>((resolve) => {
    finish = resolve;
  });
  const api = agentApi().delete("/api/agent-accounts/agent-101", () => response);
  renderWithProviders(<Agents />);
  fireEvent.click(await screen.findByTestId("button-remove-agent-agent-101"));
  const dialog = await screen.findByRole("alertdialog", { name: "Remove from Agent Ledger" });
  const confirm = within(dialog).getByRole("button", { name: "Remove" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await waitFor(() => expect(api.callsTo("DELETE", "/api/agent-accounts/agent-101")).toHaveLength(1));
  expect(within(dialog).getByRole("button", { name: "Working..." })).toBeDisabled();
  expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
  await act(async () => finish({ success: true }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  expect(api.calls.filter((call) => call.method !== "GET").map((call) => call.path)).toEqual([
    "/api/agent-accounts/agent-101",
  ]);
});

it.each(["{Enter}", " "])("removes a Daybook chip with native keyboard activation %s", async (key) => {
  const user = userEvent.setup();
  const remove = vi.fn();
  renderWithProviders(
    <DaybookFilterBar
      period={{ fromDate: "", toDate: "", preset: "all_time" }}
      onPeriodChange={vi.fn()}
      scopeKey="daybook-test"
      search=""
      onSearchChange={vi.fn()}
      searchPlaceholder="Search"
      activeCount={1}
      hasActiveFilters
      chips={[{ id: "type", label: "Payment", onRemove: remove }]}
    />
  );
  const chip = screen.getByRole("button", { name: "Remove Payment" });
  chip.focus();
  await user.keyboard(key);
  expect(remove).toHaveBeenCalledTimes(1);
});

const entry: DaybookEntry = {
  id: 71,
  companyId: 1,
  txDate: "2026-07-15",
  txType: "PAYMENT",
  referenceId: null,
  referenceTable: null,
  description: "Test payment",
  metaJson: null,
  currencyCode: "USD",
  amountCurrency: "15.00",
  fxRateToUsd: "1",
  amountUsd: "15.00",
  createdAt: "2026-07-15",
  createdBy: 1,
};

/** The dialogs' model with spies, and only the mutation fields the dialogs read. */
type FactoryModelDouble = Partial<Omit<FactoryDaybookModel, "voidMutation" | "deleteMutation" | "editMutation">> & {
  editMutation: Pick<FactoryDaybookModel["editMutation"], "isPending">;
  voidMutation: Pick<FactoryDaybookModel["voidMutation"], "mutate" | "isPending">;
  deleteMutation: Pick<FactoryDaybookModel["deleteMutation"], "mutateAsync" | "isPending">;
};

function factoryModel(overrides: Partial<FactoryModelDouble>): FactoryDaybookModel {
  const double: FactoryModelDouble = {
    showAmounts: true,
    editEntry: null,
    viewEntry: null,
    voidEntry: null,
    deleteEntry: null,
    costEditEntry: null,
    editMutation: { isPending: false },
    voidMutation: { mutate: vi.fn(), isPending: false },
    deleteMutation: { mutateAsync: vi.fn().mockResolvedValue({}), isPending: false },
    setVoidEntry: vi.fn(),
    setDeleteEntry: vi.fn(),
    ...overrides,
  };
  return double as FactoryDaybookModel;
}

it("keeps FX void warnings and waits for the existing admin override before invoking the void mutation", async () => {
  const user = userEvent.setup();
  let authorizedAction: (() => void) | undefined;
  const wrapAdminAction = vi.fn((action: () => void) => {
    authorizedAction = action;
  });
  const model = factoryModel({
    voidEntry: { ...entry, description: "FX agent payment: Alpha Agent" },
    wrapAdminAction,
  });
  renderWithProviders(<FactoryDaybookDialogs model={model} />);
  const dialog = screen.getByRole("alertdialog", { name: "Void voucher?" });
  expect(dialog).toHaveTextContent("the exact EUR amount returned to the agent");
  expect(dialog).toHaveTextContent("remains in the audit trail");
  await user.click(within(dialog).getByRole("button", { name: "Void Voucher" }));
  expect(wrapAdminAction).toHaveBeenCalledTimes(1);
  expect(wrapAdminAction).toHaveBeenCalledWith(expect.any(Function), "Void Entry");
  expect(model.voidMutation.mutate).not.toHaveBeenCalled();
  act(() => authorizedAction?.());
  expect(model.voidMutation.mutate).toHaveBeenCalledExactlyOnceWith(71);
});

it.each([
  ["PAYMENT", "Permanently delete this entry?", "permanently remove the daybook entry", "Delete Entry"],
  [
    "PRODUCTION_TARGET_BONUS",
    "Remove bonus payment and reverse accounting?",
    "original voucher and reversal are retained for audit",
    "Reverse & Remove",
  ],
])("preserves %s consequences and cancels without a request", async (txType, title, warning, confirmLabel) => {
  const user = userEvent.setup();
  const model = factoryModel({ deleteEntry: { ...entry, txType } });
  renderWithProviders(<FactoryDaybookDialogs model={model} />);
  const dialog = screen.getByRole("alertdialog", { name: title });
  expect(dialog).toHaveTextContent(warning);
  expect(within(dialog).getByRole("button", { name: confirmLabel })).toBeEnabled();
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(model.deleteMutation.mutateAsync).not.toHaveBeenCalled();
  expect(model.setDeleteEntry).toHaveBeenCalledWith(null);
});

it("keeps Factory hard-delete actions disabled while the mutation is pending", () => {
  const model = factoryModel({
    deleteEntry: entry,
    deleteMutation: { mutateAsync: vi.fn(), isPending: true },
  });
  renderWithProviders(<FactoryDaybookDialogs model={model} />);
  const dialog = screen.getByRole("alertdialog");
  expect(within(dialog).getByRole("button", { name: "Working..." })).toBeDisabled();
  expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
});

it.each([true, false])(
  "keeps the rental contract guard and cancellation (active contract=%s)",
  async (activeContract) => {
    const user = userEvent.setup();
    const mutation = vi.fn();
    const close = vi.fn();
    rental.model = {
      unitType: "WAREHOUSE",
      apiBase: "/api/erp/rental",
      testIdPrefix: "rental",
      units: [],
      grouped: [],
      contractTotalsAreUsd: true,
      unitsQuery: { data: undefined, isError: false },
      confirmDeleteUnit: { id: 7, unitNumber: "W-7", contract: activeContract ? { id: 9 } : null },
      deleteUnit: { mutateAsync: mutation, isPending: false },
      setConfirmDeleteUnitId: close,
    };
    renderWithProviders(<PropertyRentalPage rentalModule="ERP" unitType="WAREHOUSE" testIdPrefix="rental" />);
    const dialog = screen.getByRole("alertdialog", { name: "Delete Unit W-7?" });
    const confirm = within(dialog).getByRole("button", { name: "Delete Unit" });
    if (activeContract) {
      expect(dialog).toHaveTextContent("end it first before deleting");
      expect(confirm).toBeDisabled();
    } else {
      expect(confirm).toBeEnabled();
      expect(dialog).toHaveTextContent("currently vacant");
    }
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(mutation).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(null);
  }
);

it.each([
  ["All entries", "all", "all"],
  ["Exclude optional", "active", "exclude"],
  ["Only optional", "optional", "only"],
])("uses the same %s label while preserving ERP and Factory filter values", async (label, erpValue, factoryValue) => {
  const user = userEvent.setup();
  installFakeApi();
  const setFilters = vi.fn();
  const defaults = createDaybookFilters();
  const erp = renderWithProviders(<DaybookFilters {...defaults} setPeriodFilter={vi.fn()} setFilters={setFilters} />);
  fireEvent.keyDown(screen.getByTestId("select-status-filter"), { key: "Enter" });
  await user.click(await screen.findByRole("option", { name: label }));
  if (erpValue !== "all") expect(setFilters).toHaveBeenCalledWith({ ...defaults.filters, statusFilter: erpValue });
  erp.unmount();

  const setStatusFilter = vi.fn();
  const model = factoryModel({
    periodFilter: defaults.periodFilter,
    setPeriodFilter: vi.fn(),
    searchQuery: "",
    setSearchQuery: vi.fn(),
    txTypeFilter: "ALL",
    availableTxTypes: [],
    statusFilter: "all",
    setStatusFilter,
    setTxTypeFilter: vi.fn(),
    hasActiveFilters: false,
    clearFilters: vi.fn(),
    companyId: 1,
  });
  renderWithProviders(<FactoryDaybookFilters model={model} />);
  fireEvent.keyDown(screen.getByTestId("select-status-filter"), { key: "Enter" });
  await user.click(await screen.findByRole("option", { name: label }));
  if (factoryValue !== "all") expect(setStatusFilter).toHaveBeenCalledWith(factoryValue);
});

function ControlledVoidConfirmation() {
  const [voidEntry, setVoidEntry] = useState<DaybookEntry | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const model = factoryModel({ voidEntry, setVoidEntry, wrapAdminAction: () => setAdminOpen(true) });
  return (
    <>
      <button onClick={() => setVoidEntry(entry)}>Open voucher confirmation</button>
      <FactoryDaybookDialogs model={model} />
      <Dialog open={adminOpen} onOpenChange={setAdminOpen}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Admin authorization</DialogTitle>
          <input aria-label="Admin password" />
        </DialogContent>
      </Dialog>
    </>
  );
}

it.each(["Cancel", "Escape"])("returns focus from a controlled Factory confirmation after %s", async (action) => {
  const user = userEvent.setup();
  renderWithProviders(<ControlledVoidConfirmation />);
  const trigger = screen.getByRole("button", { name: "Open voucher confirmation" });
  await user.click(trigger);
  const dialog = screen.getByRole("alertdialog");
  if (action === "Cancel") await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  else await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  expect(trigger).toHaveFocus();
});

it("keeps focus inside admin authorization after confirming a controlled Factory void", async () => {
  const user = userEvent.setup();
  renderWithProviders(<ControlledVoidConfirmation />);
  await user.click(screen.getByRole("button", { name: "Open voucher confirmation" }));
  await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Void Voucher" }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  expect(screen.getByRole("dialog", { name: "Admin authorization" })).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "Admin password" })).toHaveFocus();
});
