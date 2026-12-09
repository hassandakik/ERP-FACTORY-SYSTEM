import React, { createContext, useContext } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  activeCompanyId: 4,
  otherCompanyType: "erp",
  selectCompany: vi.fn(),
  setLocation: vi.fn(),
  apiRequest: vi.fn(),
  toast: vi.fn(),
  refetch: vi.fn(),
  queryError: null as Error | null,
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

vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: any) => {
    if (queryKey?.[0] === "/api/my-erp-pages") return { data: { hiddenErpCostFields: [] } };
    if (queryKey?.[0] === "/api/auth/me") return { data: { role: "Admin" } };
    if (queryKey?.[0] === "/api/global/transactions/102/detail?daybook=1") {
      return {
        data: {
          voucher: journalData.vouchers[1],
          entries: [],
          purchaseOrder: null,
          transferData: null,
          revisions: [],
          revisionsError: false,
          cashAccountBalance: "",
          entryBalances: {},
          poSupplierBalance: null,
        },
        isLoading: false,
      };
    }
    if (queryKey?.[0] === "/api/vouchers/101") return { data: harness.detail?.voucher, isLoading: false };
    if (queryKey?.[0] === "/api/vouchers/101/view-entries") return { data: harness.viewEntries, isLoading: false };
    if (queryKey?.[0] === "/api/user-preferences") {
      return { data: { hiddenTransactionJournalVoucherIds: harness.hiddenJournalVoucherIds } };
    }
    if (queryKey?.[0] === "/api/global/transactions" && queryKey.length === 2) {
      return {
        data: journalData,
        error: harness.queryError,
        isLoading: false,
        isFetching: false,
        refetch: harness.refetch,
      };
    }
    if (queryKey?.[0] === "/api/global/transactions/voucher-types") return { data: ["Payment", "Receipt"] };
    if (queryKey?.[0] === "/api/global/transactions" && queryKey?.[2] === "detail")
      return { data: harness.detail, isLoading: false };
    if (queryKey?.[0] === "/api/global/transactions" && queryKey?.[2] === "view-entries")
      return { data: harness.viewEntries, isLoading: false };
    return { data: undefined, isLoading: false, isFetching: false, refetch: harness.refetch };
  },
}));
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
  VoucherDetailsDialog: ({ open, selectedVoucher, purchaseOrderData, canEdit, crossCompanyPreview }: any) =>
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
vi.mock("@/lib/queryClient", () => ({ apiRequest: harness.apiRequest }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: harness.toast }) }));
vi.mock("@/hooks/use-escape-back", () => ({ hasAnyOpenDialog: () => false }));
vi.mock("@/pages/transactionjournal/utils", () => ({
  companyColor: () => "company-color",
  fmtDate: (value: string) => `D:${value}`,
  formatAmount: (value: unknown) => Number(value).toLocaleString("en-US"),
}));
vi.mock("@/pages/transactionjournal/components/VoucherTypeBadge", () => ({
  VoucherTypeBadge: ({ type }: any) => <span data-testid="voucher-type">{type}</span>,
}));
vi.mock("@/components/ui/period-filter", () => ({
  getDefaultPeriodValue: () => ({ fromDate: "2026-08-12", toDate: "2026-08-12", preset: "today" }),
  PeriodFilter: ({ value, onChange }: any) => (
    <button
      type="button"
      data-testid="period-filter"
      onClick={() => onChange({ fromDate: "2026-08-01", toDate: "2026-08-12", preset: "custom" })}
    >
      {value.fromDate}:{value.toDate}
    </button>
  ),
}));

const SelectContext = createContext<((value: string) => void) | null>(null);
vi.mock("@/components/ui/select", () => ({
  Select: ({ children, onValueChange }: any) => (
    <SelectContext.Provider value={onValueChange}>{children}</SelectContext.Provider>
  ),
  SelectTrigger: ({ children, ...props }: any) => <div {...props}>{children}</div>,
  SelectValue: () => <span>selected</span>,
  SelectContent: ({ children }: any) => <div>{children}</div>,
  SelectItem: ({ children, value }: any) => {
    const onChange = useContext(SelectContext);
    return (
      <button type="button" onClick={() => onChange?.(value)}>
        {children}
      </button>
    );
  },
}));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: any) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: any) => <>{children}</>,
  DropdownMenuContent: ({ children }: any) => <div>{children}</div>,
  DropdownMenuLabel: ({ children }: any) => <span>{children}</span>,
  DropdownMenuSeparator: () => null,
  DropdownMenuCheckboxItem: ({ children, onCheckedChange, ...props }: any) => (
    <button type="button" onClick={() => onCheckedChange?.(true)} {...props}>
      {children}
    </button>
  ),
}));
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }: any) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: any) => <div>{children}</div>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
  DialogDescription: ({ children }: any) => <p>{children}</p>,
  DialogFooter: ({ children }: any) => <div>{children}</div>,
}));

import TransactionJournal from "@/pages/TransactionJournal";

describe("transaction journal page behavior", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // The provider reports whether the server accepted the switch.
    harness.selectCompany.mockResolvedValue(true);
    harness.queryError = null;
    harness.hiddenJournalVoucherIds = [];
    harness.detail = null;
    harness.viewEntries = [];
    sessionStorage.clear();
  });

  it("aggregates company summaries and renders cross-company vouchers", () => {
    render(<TransactionJournal />);

    expect(screen.getByRole("heading", { name: /All Daybook/ })).toBeInTheDocument();
    expect(screen.getByTestId("card-company-summary-4")).toHaveTextContent("GC Lshi");
    expect(screen.getByTestId("card-company-summary-4")).toHaveTextContent("2");
    expect(screen.getByTestId("card-company-summary-4")).toHaveTextContent("USD Dr: 250");
    expect(screen.getByTestId("card-company-summary-5")).toHaveTextContent("CFA Dr: 12,000");
    expect(screen.getByTestId("row-voucher-101")).toHaveTextContent("Supplier payment");
    expect(screen.getByTestId("row-voucher-102")).toHaveTextContent("Customer receipt");
  });

  it("renders one company heading and one type heading for adjacent vouchers of the same type", () => {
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
      const { container } = render(<TransactionJournal />);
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

  it("supports search, quick type filters, and factory inclusion", () => {
    render(<TransactionJournal />);
    expect(screen.getByTestId("button-toggle-factory")).toHaveTextContent("Excluded");

    fireEvent.change(screen.getByTestId("input-search"), { target: { value: "PAY-101" } });
    fireEvent.click(screen.getByTestId("button-search"));
    expect(screen.getByTestId("button-clear-search")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("chip-type-payment"));
    fireEvent.click(screen.getByTestId("button-toggle-factory"));
    expect(screen.getByTestId("button-toggle-factory")).toHaveTextContent("Included");
  });

  it("resets pagination for every filter path and can clear the complete filter set", () => {
    render(<TransactionJournal />);

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    expect(screen.getByTestId("journal-pagination")).toHaveTextContent("Showing 51–100 of 150 transactions");
    fireEvent.click(screen.getByTestId("chip-type-payment"));
    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    fireEvent.click(screen.getByTestId("checkbox-company-4"));
    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    fireEvent.change(screen.getByTestId("input-search"), { target: { value: "PAY-101" } });
    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();

    expect(screen.getByTestId("button-reset-filters")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("button-reset-filters"));
    expect(screen.getByTestId("input-search")).toHaveValue("");
    expect(screen.getByTestId("button-toggle-factory")).toHaveTextContent("Excluded");
    expect(screen.queryByTestId("button-reset-filters")).not.toBeInTheDocument();
  });

  it("hides individual rows and persists the per-user preference until unhidden", async () => {
    render(<TransactionJournal />);
    fireEvent.click(screen.getByTestId("button-hide-voucher-101"));
    expect(screen.queryByTestId("row-voucher-101")).not.toBeInTheDocument();
    expect(screen.getByTestId("button-toggle-show-hidden")).toHaveTextContent("1");
    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenCalledWith("PUT", "/api/user-preferences", {
        hiddenTransactionJournalVoucherIds: [101],
      })
    );

    fireEvent.click(screen.getByTestId("button-toggle-show-hidden"));
    expect(screen.getByTestId("row-voucher-101")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("button-clear-hidden-rows"));
    expect(screen.getByTestId("row-voucher-101")).toBeInTheDocument();
    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenCalledWith("PUT", "/api/user-preferences", {
        hiddenTransactionJournalVoucherIds: [],
      })
    );
  });

  it("restores hidden rows from the signed-in user's saved preference", async () => {
    harness.hiddenJournalVoucherIds = [101];
    render(<TransactionJournal />);

    await waitFor(() => expect(screen.queryByTestId("row-voucher-101")).not.toBeInTheDocument());
    expect(screen.getByTestId("row-voucher-102")).toBeInTheDocument();
    expect(screen.getByTestId("button-toggle-show-hidden")).toHaveTextContent("1");
  });

  it("switches to a voucher company before navigating to its Daybook", async () => {
    render(<TransactionJournal />);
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
    render(<TransactionJournal />);
    fireEvent.click(screen.getByTestId("button-preview-voucher-101"));
    const dialog = await screen.findByTestId("canonical-daybook-voucher");
    expect(dialog).toHaveTextContent("PUR-101");
    expect(dialog).toHaveTextContent("77");
    expect(dialog).not.toHaveTextContent("Edit");
    expect(harness.selectCompany).not.toHaveBeenCalled();
    expect(harness.setLocation).not.toHaveBeenCalled();
  });

  it("opens another company’s voucher in place without switching or navigating", async () => {
    render(<TransactionJournal />);
    fireEvent.click(screen.getByTestId("button-preview-voucher-102"));
    expect(await screen.findByTestId("canonical-daybook-voucher")).toHaveTextContent("REC-102");
    expect(screen.queryByRole("button", { name: "Edit", exact: true })).toBeNull();
    expect(harness.selectCompany).not.toHaveBeenCalled();
    expect(harness.setLocation).not.toHaveBeenCalled();
    expect(harness.apiRequest).not.toHaveBeenCalled();
  });

  it("switches only after the explicit owner Daybook action", async () => {
    let confirm!: (value: boolean) => void;
    harness.selectCompany.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        confirm = resolve;
      })
    );
    render(<TransactionJournal />);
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
      render(<TransactionJournal />);
      fireEvent.click(screen.getByTestId("button-edit-voucher-102"));
      await waitFor(() => expect(harness.setLocation).toHaveBeenCalledWith(`${path}?viewVoucherId=102&companyId=5`));
    } finally {
      harness.otherCompanyType = "erp";
    }
  });

  it("does not open another company's voucher when the authorized switch fails", async () => {
    harness.selectCompany.mockResolvedValueOnce(false);
    render(<TransactionJournal />);
    fireEvent.click(screen.getByTestId("button-edit-voucher-102"));
    await waitFor(() =>
      expect(harness.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Could not switch company" }))
    );
    expect(harness.setLocation).not.toHaveBeenCalled();
    expect(screen.queryByTestId("canonical-daybook-voucher")).not.toBeInTheDocument();
  });

  it("navigates the journal date with keyboard shortcuts and refreshes explicitly", () => {
    render(<TransactionJournal />);
    const period = screen.getByTestId("period-filter");
    expect(period).toHaveTextContent("2026-08-12:2026-08-12");
    fireEvent.keyDown(window, { key: "-", code: "Minus" });
    expect(period).toHaveTextContent("2026-08-11:2026-08-11");
    fireEvent.keyDown(window, { key: "=", code: "Equal" });
    expect(period).toHaveTextContent("2026-08-12:2026-08-12");

    fireEvent.click(screen.getByTestId("button-refresh-journal"));
    expect(harness.refetch).toHaveBeenCalled();
  });

  it("shows a retryable error instead of presenting a failed request as an empty list", () => {
    harness.queryError = new Error("No access to the selected company");
    render(<TransactionJournal />);

    expect(screen.getByTestId("journal-error")).toHaveTextContent("No access to the selected company");
    expect(screen.getByTestId("button-journal-retry")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("button-journal-retry"));
    expect(harness.refetch).toHaveBeenCalled();
    expect(screen.queryByText("No transactions found for the selected filters.")).not.toBeInTheDocument();
  });
});
