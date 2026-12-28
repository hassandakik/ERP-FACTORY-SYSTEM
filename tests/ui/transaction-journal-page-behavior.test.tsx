import React, { createContext, useContext } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VoucherDetailsDialogProps } from "@/pages/daybook/voucherdetailsdialog/types";
import type { PeriodFilter as PeriodFilterComponent } from "@/components/ui/period-filter";
import { queryClient, resetCsrfToken, _testOnly_resetSessionExpired } from "@/lib/queryClient";
import {
  _testOnly_resetCompanyCacheScope,
  activateCompanyCacheScope,
  rememberVerifiedServerCompanyRevision,
} from "@/lib/companyCacheScope";
import { installFakeApi, respond, type FakeApi } from "./fakeApi";

const harness = vi.hoisted(() => ({
  activeCompanyId: 4,
  otherCompanyType: "erp",
  selectCompany: vi.fn(),
  setLocation: vi.fn(),
  toast: vi.fn(),
  journalFails: false,
  hiddenJournalVoucherIds: [] as number[],
  detail: null as { voucher: Record<string, unknown>; entries: unknown[] } | null,
  viewEntries: [] as unknown,
}));

const journalData = {
  vouchers: [
    {
      id: 101,
      voucherDate: "2026-08-12",
      companyId: 4,
      companyName: "GC Lshi",
      voucherType: "Payment",
      voucherNumber: "PAY-101",
      description: "Supplier payment",
      narration: "Supplier payment",
      currency: "USD",
      totalAmount: "250",
      optional: false,
      deletedAt: null,
    },
    {
      id: 102,
      voucherDate: "2026-08-12",
      companyId: 5,
      companyName: "GC #2",
      voucherType: "Receipt",
      voucherNumber: "REC-102",
      description: "Customer receipt",
      narration: "Customer receipt",
      currency: "CFA",
      totalAmount: "12000",
      optional: false,
      deletedAt: null,
    },
  ],
  companies: [
    { id: 4, name: "GC Lshi" },
    { id: 5, name: "GC #2" },
  ],
  summary: [
    { companyId: 4, companyName: "GC Lshi", voucherCount: 2, currency: "USD", totalDebits: "250", totalCredits: "250" },
    {
      companyId: 5,
      companyName: "GC #2",
      voucherCount: 1,
      currency: "CFA",
      totalDebits: "12000",
      totalCredits: "12000",
    },
  ],
  total: 150,
  totalPages: 3,
};

vi.mock("wouter", () => ({ useLocation: () => ["/transaction-journal", harness.setLocation] }));
vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({
    selectCompany: harness.selectCompany,
    selectedCompany: { id: harness.activeCompanyId, active: true, role: "Admin", companyType: "erp" },
    isSyncingCompany: false,
    // Drilldowns only switch to an assigned, active company.
    companies: [
      { id: 4, name: "GC Lshi", active: true },
      { id: 5, name: "GC #2", active: true, companyType: harness.otherCompanyType },
    ],
  }),
}));
vi.mock("@/contexts/CurrencyContext", () => ({
  useCurrencyContext: () => ({ formatCashAmount: String, formatHistoricalBaseAmount: String }),
}));
vi.mock("@/contexts/DateFormatContext", () => ({
  useDateFormat: () => ({ formatDisplayDate: String, formatDisplayTime: String }),
}));
vi.mock("@/hooks/useExistingRecordChangeAccess", () => ({
  useExistingRecordChangeAccess: () => ({ allowed: true }),
}));
vi.mock("@/pages/daybook/VoucherDetailsDialog", () => ({
  VoucherDetailsDialog: ({
    open,
    selectedVoucher,
    purchaseOrderData,
    canEdit,
    crossCompanyPreview,
  }: Pick<
    VoucherDetailsDialogProps,
    "open" | "selectedVoucher" | "purchaseOrderData" | "canEdit" | "crossCompanyPreview"
  >) =>
    open && selectedVoucher ? (
      <div role="dialog" data-testid="canonical-daybook-voucher">
        <span>{selectedVoucher.voucherNumber}</span>
        <span>{purchaseOrderData?.containerId}</span>
        {canEdit(selectedVoucher) ? <button>Edit</button> : null}
        {crossCompanyPreview ? (
          <button onClick={crossCompanyPreview.onOpenOwnerDaybook}>Open in owner’s Daybook</button>
        ) : null}
      </div>
    ) : null,
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: harness.toast }) }));
vi.mock("@/pages/transactionjournal/utils", () => ({
  companyColor: () => "company-color",
  fmtDate: (value: string) => `D:${value}`,
  formatAmount: (value: unknown) => Number(value).toLocaleString("en-US"),
}));
vi.mock("@/components/ui/period-filter", () => ({
  getDefaultPeriodValue: () => ({ fromDate: "2026-08-12", toDate: "2026-08-12", preset: "today" }),
  PeriodFilter: ({
    value,
    onChange,
  }: Pick<React.ComponentProps<typeof PeriodFilterComponent>, "value" | "onChange">) => (
    <button
      type="button"
      data-testid="period-filter"
      onClick={() => onChange({ fromDate: "2026-08-01", toDate: "2026-08-12", preset: "custom" })}
    >
      {value.fromDate}:{value.toDate}
    </button>
  ),
}));

type Kids = { children?: React.ReactNode };
const SelectContext = createContext<((value: string) => void) | null>(null);
vi.mock("@/components/ui/select", () => ({
  Select: ({ children, onValueChange }: Kids & { onValueChange?: (value: string) => void }) => (
    <SelectContext.Provider value={onValueChange ?? null}>{children}</SelectContext.Provider>
  ),
  SelectTrigger: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) => <div {...props}>{children}</div>,
  SelectValue: () => <span>selected</span>,
  SelectContent: ({ children }: Kids) => <div>{children}</div>,
  SelectItem: ({ children, value }: Kids & { value: string }) => {
    const onChange = useContext(SelectContext);
    return (
      <button type="button" onClick={() => onChange?.(value)}>
        {children}
      </button>
    );
  },
}));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: Kids) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: Kids) => <>{children}</>,
  DropdownMenuContent: ({ children }: Kids) => <div>{children}</div>,
  DropdownMenuLabel: ({ children }: Kids) => <span>{children}</span>,
  DropdownMenuSeparator: () => null,
  DropdownMenuCheckboxItem: ({
    children,
    onCheckedChange,
    ...props
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & { onCheckedChange?: (checked: boolean) => void }) => (
    <button type="button" onClick={() => onCheckedChange?.(true)} {...props}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }: Kids & { open?: boolean }) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: Kids) => <div>{children}</div>,
  DialogHeader: ({ children }: Kids) => <div>{children}</div>,
  DialogTitle: ({ children }: Kids) => <h2>{children}</h2>,
  DialogDescription: ({ children }: Kids) => <p>{children}</p>,
  DialogFooter: ({ children }: Kids) => <div>{children}</div>,
}));

import TransactionJournal from "@/pages/transactionjournal/TransactionJournal";

const crossCompanySnapshot = {
  voucher: journalData.vouchers[1],
  entries: [],
  purchaseOrder: null,
  transferData: null,
  revisions: [],
  revisionsError: false,
  cashAccountBalance: "",
  entryBalances: {},
  poSupplierBalance: null,
};

let api: FakeApi;

/** The real React Query client and network boundary, answered by a fake API. */
function installJournalApi() {
  queryClient.clear();
  _testOnly_resetSessionExpired();
  _testOnly_resetCompanyCacheScope();
  activateCompanyCacheScope(harness.activeCompanyId);
  rememberVerifiedServerCompanyRevision(harness.activeCompanyId, "test-revision");
  resetCsrfToken();
  api = installFakeApi();
  api.get("/api/auth/me", { id: "u1", role: "Admin" });
  api.get("/api/my-erp-pages", { hiddenErpCostFields: [] });
  api.get("/api/user-preferences", () => ({ hiddenTransactionJournalVoucherIds: harness.hiddenJournalVoucherIds }));
  api.put("/api/user-preferences", ({ body }) => body as object);
  api.get("/api/global/transactions", () =>
    harness.journalFails ? respond(403, { message: "No access to the selected company" }) : journalData
  );
  api.get("/api/global/transactions/voucher-types", ["Payment", "Receipt"]);
  api.get("/api/global/transactions/102/detail", crossCompanySnapshot);
  api.get("/api/vouchers/101", () => harness.detail?.voucher ?? null);
  api.get("/api/vouchers/101/view-entries", () => harness.viewEntries);
}

const journalReads = () => api.callsTo("GET", "/api/global/transactions").length;

/** Mount the page and wait until the journal request has settled on screen. */
async function renderJournal(ready = "row-voucher-102") {
  const result = render(
    <QueryClientProvider client={queryClient}>
      <TransactionJournal />
    </QueryClientProvider>
  );
  await screen.findByTestId(ready);
  return result;
}

const putBodies = () => api.callsTo("PUT", "/api/user-preferences").map((call) => call.body);

describe("transaction journal page behavior", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // The provider reports whether the server accepted the switch.
    harness.selectCompany.mockResolvedValue(true);
    harness.journalFails = false;
    harness.hiddenJournalVoucherIds = [];
    harness.detail = null;
    harness.viewEntries = [];
    sessionStorage.clear();
    installJournalApi();
  });

  it("aggregates company summaries and renders cross-company vouchers", async () => {
    await renderJournal();

    expect(screen.getByRole("heading", { name: /All Daybook/ })).toBeInTheDocument();
    expect(screen.getByTestId("card-company-summary-4")).toHaveTextContent("GC Lshi");
    expect(screen.getByTestId("card-company-summary-4")).toHaveTextContent("2");
    expect(screen.getByTestId("card-company-summary-4")).toHaveTextContent("USD Dr: 250");
    expect(screen.getByTestId("card-company-summary-5")).toHaveTextContent("CFA Dr: 12,000");
    expect(screen.getByTestId("row-voucher-101")).toHaveTextContent("Supplier payment");
    expect(screen.getByTestId("row-voucher-102")).toHaveTextContent("Customer receipt");
  });

  it("renders one company heading and one type heading for adjacent vouchers of the same type", async () => {
    // The server groups globally before paging; each page only introduces a
    // heading when its visible company/type changes.
    const secondPayment = {
      ...journalData.vouchers[0],
      id: 103,
      voucherNumber: "PAY-103",
      description: "Second supplier payment",
    };
    journalData.vouchers.splice(1, 0, secondPayment);
    try {
      const { container } = await renderJournal();
      const rows = Array.from(container.querySelectorAll("tbody tr"))
        .map((row) => row.getAttribute("data-testid"))
        .filter(Boolean);

      expect(rows).toEqual([
        "row-company-group-4",
        "row-type-group-4-payment",
        "row-voucher-101",
        "row-voucher-103",
        "row-company-group-5",
        "row-type-group-5-receipt",
        "row-voucher-102",
      ]);
      expect(screen.getByTestId("card-company-group-4")).toHaveTextContent("GC Lshi");
      expect(screen.getByTestId("card-type-group-4-payment")).toHaveTextContent("Payment");
      expect(screen.getByTestId("card-voucher-103")).toHaveTextContent("Second supplier payment");
    } finally {
      journalData.vouchers.splice(1, 1);
    }
  });

  it("supports search, quick type filters, and factory inclusion", async () => {
    await renderJournal();
    expect(screen.getByTestId("button-toggle-factory")).toHaveTextContent("Excluded");

    fireEvent.change(screen.getByTestId("input-search"), { target: { value: "PAY-101" } });
    fireEvent.click(screen.getByTestId("button-search"));
    expect(screen.getByTestId("button-clear-search")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("chip-type-payment"));
    fireEvent.click(screen.getByTestId("button-toggle-factory"));
    expect(screen.getByTestId("button-toggle-factory")).toHaveTextContent("Included");
  });

  it("starts again at the first page for every filter path and can clear the complete filter set", async () => {
    await renderJournal();

    fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
    expect(screen.getByTestId("journal-pagination")).toHaveTextContent("Showing 1–100 of 150 transactions");
    fireEvent.click(screen.getByTestId("chip-type-payment"));
    expect(screen.getByTestId("journal-pagination")).toHaveTextContent("Showing 1–50 of 150 transactions");

    fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
    fireEvent.click(screen.getByTestId("checkbox-company-4"));
    expect(screen.getByTestId("journal-pagination")).toHaveTextContent("Showing 1–50 of 150 transactions");

    fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
    fireEvent.change(screen.getByTestId("input-search"), { target: { value: "PAY-101" } });
    expect(screen.getByTestId("journal-pagination")).toHaveTextContent("Showing 1–50 of 150 transactions");

    expect(screen.getByTestId("button-reset-filters")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("button-reset-filters"));
    expect(screen.getByTestId("input-search")).toHaveValue("");
    expect(screen.getByTestId("button-toggle-factory")).toHaveTextContent("Excluded");
    expect(screen.queryByTestId("button-reset-filters")).not.toBeInTheDocument();
  });

  it("hides individual rows and persists the per-user preference until unhidden", async () => {
    await renderJournal();
    fireEvent.click(screen.getByTestId("button-hide-voucher-101"));
    expect(screen.queryByTestId("row-voucher-101")).not.toBeInTheDocument();
    expect(screen.getByTestId("button-toggle-show-hidden")).toHaveTextContent("1");
    await waitFor(() => expect(putBodies()).toContainEqual({ hiddenTransactionJournalVoucherIds: [101] }));

    fireEvent.click(screen.getByTestId("button-toggle-show-hidden"));
    expect(screen.getByTestId("row-voucher-101")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("button-clear-hidden-rows"));
    expect(screen.getByTestId("row-voucher-101")).toBeInTheDocument();
    await waitFor(() => expect(putBodies()).toContainEqual({ hiddenTransactionJournalVoucherIds: [] }));
  });

  it("restores hidden rows from the signed-in user's saved preference", async () => {
    harness.hiddenJournalVoucherIds = [101];
    await renderJournal();

    await waitFor(() => expect(screen.queryByTestId("row-voucher-101")).not.toBeInTheDocument());
    expect(screen.getByTestId("row-voucher-102")).toBeInTheDocument();
    expect(screen.getByTestId("button-toggle-show-hidden")).toHaveTextContent("1");
  });

  it("switches to a voucher company before navigating to its Daybook", async () => {
    await renderJournal();
    fireEvent.click(screen.getByTestId("button-edit-voucher-102"));

    await waitFor(() => expect(harness.selectCompany).toHaveBeenCalledWith(expect.objectContaining({ id: 5 })));
    await waitFor(() => expect(harness.setLocation).toHaveBeenCalledWith("/daybook?viewVoucherId=102&companyId=5"), {
      timeout: 1000,
    });
  });

  it("opens a purchase in the same Daybook voucher dialog without a company switch", async () => {
    harness.detail = {
      voucher: { ...journalData.vouchers[0], voucherType: "Purchase", voucherNumber: "PUR-101" },
      entries: [],
    };
    harness.viewEntries = {
      entries: [],
      purchaseOrder: { id: 9, poNumber: "PO-9", containerId: 77 },
    };
    await renderJournal();
    fireEvent.click(screen.getByTestId("button-preview-voucher-101"));
    const dialog = await screen.findByTestId("canonical-daybook-voucher");
    expect(dialog).toHaveTextContent("PUR-101");
    await waitFor(() => expect(dialog).toHaveTextContent("77"));
    expect(dialog).not.toHaveTextContent("Edit");
    expect(harness.selectCompany).not.toHaveBeenCalled();
    expect(harness.setLocation).not.toHaveBeenCalled();
  });

  it("opens another company’s voucher in place without switching or navigating", async () => {
    await renderJournal();
    fireEvent.click(screen.getByTestId("button-preview-voucher-102"));
    expect(await screen.findByTestId("canonical-daybook-voucher")).toHaveTextContent("REC-102");
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(harness.selectCompany).not.toHaveBeenCalled();
    expect(harness.setLocation).not.toHaveBeenCalled();
    expect(api.calls.filter((call) => call.method !== "GET")).toEqual([]);
  });

  it("switches only after the explicit owner Daybook action", async () => {
    let confirm!: (value: boolean) => void;
    harness.selectCompany.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        confirm = resolve;
      })
    );
    await renderJournal();
    fireEvent.click(screen.getByTestId("button-preview-voucher-102"));
    fireEvent.click(await screen.findByRole("button", { name: "Open in owner’s Daybook" }));
    expect(harness.selectCompany).toHaveBeenCalledWith(expect.objectContaining({ id: 5 }));
    expect(harness.setLocation).not.toHaveBeenCalled();
    confirm(true);
    await waitFor(() => expect(harness.setLocation).toHaveBeenCalledWith("/daybook?viewVoucherId=102&companyId=5"));
  });

  it.each([
    ["properties", "/properties/daybook"],
    ["factory_v2", "/factory/daybook"],
  ])("opens the owner Daybook for a %s voucher", async (type, path) => {
    harness.otherCompanyType = type;
    try {
      await renderJournal();
      fireEvent.click(screen.getByTestId("button-edit-voucher-102"));
      await waitFor(() => expect(harness.setLocation).toHaveBeenCalledWith(`${path}?viewVoucherId=102&companyId=5`));
    } finally {
      harness.otherCompanyType = "erp";
    }
  });

  it("does not open another company's voucher when the authorized switch fails", async () => {
    harness.selectCompany.mockResolvedValueOnce(false);
    await renderJournal();
    fireEvent.click(screen.getByTestId("button-edit-voucher-102"));
    await waitFor(() =>
      expect(harness.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Could not switch company" }))
    );
    expect(harness.setLocation).not.toHaveBeenCalled();
    expect(screen.queryByTestId("canonical-daybook-voucher")).not.toBeInTheDocument();
  });

  it("navigates the journal date with keyboard shortcuts and refreshes explicitly", async () => {
    await renderJournal();
    const period = screen.getByTestId("period-filter");
    expect(period).toHaveTextContent("2026-08-12:2026-08-12");
    fireEvent.keyDown(window, { key: "-", code: "Minus" });
    expect(period).toHaveTextContent("2026-08-11:2026-08-11");
    fireEvent.keyDown(window, { key: "=", code: "Equal" });
    expect(period).toHaveTextContent("2026-08-12:2026-08-12");

    const before = journalReads();
    fireEvent.click(screen.getByTestId("button-refresh-journal"));
    await waitFor(() => expect(journalReads()).toBeGreaterThan(before));
  });

  it("shows a retryable error instead of presenting a failed request as an empty list", async () => {
    harness.journalFails = true;
    await renderJournal("journal-error");

    expect(screen.getByTestId("journal-error")).toHaveTextContent("Failed to load transactions");
    expect(screen.getByTestId("button-journal-retry")).toBeInTheDocument();

    const before = journalReads();
    fireEvent.click(screen.getByTestId("button-journal-retry"));
    await waitFor(() => expect(journalReads()).toBeGreaterThan(before));
    expect(screen.queryByText("No transactions found for the selected filters.")).not.toBeInTheDocument();
  });
});
