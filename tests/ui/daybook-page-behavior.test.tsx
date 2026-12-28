import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Kids = { children?: React.ReactNode };
interface MutationConfigStub {
  mutationFn: (value: unknown) => Promise<unknown>;
  onSuccess?: (result: unknown) => void;
}
interface DaybookVoucherStub {
  id: number;
}
interface DaybookTableStubProps {
  visibleRows: Array<{ _type: string; data: DaybookVoucherStub }>;
  viewMode: string;
  handleView: (voucher: DaybookVoucherStub) => void;
  handleEdit: (voucher: DaybookVoucherStub) => void;
  handleDelete: (voucher: DaybookVoucherStub) => void;
}

const harness = vi.hoisted(() => {
  const emptyData: unknown[] = [];
  const erpPages = { hiddenErpCostFields: [] as string[] };
  const vouchers = [
    {
      id: 1,
      voucherNumber: "S-1",
      voucherDate: "2026-08-11",
      voucherType: "Sales",
      description: "sale",
      totalAmount: "100",
      optional: false,
    },
    {
      id: 2,
      voucherNumber: "J-2",
      voucherDate: "2026-08-11",
      voucherType: "Journal",
      description: "journal",
      totalAmount: "50",
      optional: false,
    },
  ];
  const paginatedResponse = {
    data: [] as unknown[],
    page: 1,
    pageSize: 100,
    total: 2,
    totalPages: 1,
    hasMore: false,
    summary: { total: 2, active: 2, optional: 0, totalAmount: 150 },
  };
  const formValues = { entries: [] as unknown[] };
  const formApi = {
    control: {},
    reset: vi.fn(),
    setValue: vi.fn(),
    getValues: vi.fn(() => formValues),
    handleSubmit: <T,>(fn: T) => fn,
    watch: vi.fn(() => formValues.entries),
    formState: { errors: {} },
  };
  const fieldArrayApi = {
    fields: [] as unknown[],
    append: vi.fn(),
    remove: vi.fn(),
    replace: vi.fn(),
  };
  return {
    navigate: vi.fn(),
    toast: vi.fn(),
    saveDaybookState: vi.fn(),
    invalidateCompanyApiFamily: vi.fn(),
    apiRequest: vi.fn(),
    loadAllVouchers: vi.fn(),
    refetch: vi.fn(),
    emptyData,
    erpPages,
    vouchers,
    paginatedResponse,
    formApi,
    fieldArrayApi,
  };
});

vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: unknown }) => {
    const root = Array.isArray(queryKey) ? queryKey[0] : queryKey;
    if (root === "/api/my-erp-pages") {
      return {
        data: harness.erpPages,
        isLoading: false,
        isError: false,
        error: null,
        refetch: harness.refetch,
      };
    }
    return {
      data: harness.emptyData,
      isLoading: false,
      isError: false,
      error: null,
      refetch: harness.refetch,
    };
  },
  useQueries: ({ combine }: { combine: (results: unknown[]) => unknown }) => combine([]),
  useMutation: (config: MutationConfigStub) => {
    const execute = async (value: unknown) => {
      const result = await config.mutationFn(value);
      config.onSuccess?.(result);
      return result;
    };
    return { isPending: false, mutate: vi.fn(execute), mutateAsync: vi.fn(execute) };
  },
  useInfiniteQuery: () => ({
    data: { pages: [{ values: [], nextOffset: null }] },
    isLoading: false,
    hasNextPage: false,
    fetchNextPage: vi.fn(),
    isFetchingNextPage: false,
  }),
}));
vi.mock("react-hook-form", () => ({
  useForm: () => harness.formApi,
  useFieldArray: () => harness.fieldArrayApi,
}));
vi.mock("@hookform/resolvers/zod", () => ({ zodResolver: () => undefined }));
vi.mock("wouter", () => ({ useLocation: () => ["/daybook", harness.navigate], useSearch: () => "" }));
vi.mock("@/contexts/CompanyContext", () => ({
  // No provider role: the shared change-access helper leaves controls as they are.
  useOptionalCompany: () => null,
  useCompany: () => ({
    selectedCompany: { id: 4, name: "GC Lshi", companyType: "standard" },
  }),
}));
vi.mock("@/contexts/CurrencyContext", () => ({
  // The Daybook formats totals with formatHistoricalBaseAmount (#2973) and
  // per-transaction amounts with formatTransactionAmount.
  useCurrencyContext: () => ({
    formatAmount: (value: unknown) => `$${value}`,
    formatHistoricalBaseAmount: (value: unknown) => `$${value}`,
    formatTransactionAmount: (value: unknown) => `$${value}`,
  }),
}));
vi.mock("@/contexts/DateFormatContext", () => ({
  useDateFormat: () => ({
    formatDisplayDate: (d: string) => `D:${d}`,
    formatDisplayTime: (d: string) => `T:${d}`,
  }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: harness.toast }) }));
vi.mock("@/hooks/use-escape-back", () => ({ hasAnyOpenDialog: () => false }));
vi.mock("@/lib/queryClient", () => ({
  apiRequest: harness.apiRequest,
  queryClient: { invalidateQueries: vi.fn() },
}));
vi.mock("@/lib/frontendDataArchitecture", () => ({
  canonicalApiUrl: (url: string) => url,
  companyDataKey: (url: string, companyId: number) => [url, companyId],
  frontendQueryPolicies: { reference: {}, live: {}, operational: {} },
  invalidateCompanyApiFamily: harness.invalidateCompanyApiFamily,
}));
vi.mock("@/lib/migratedVoucherGuard", () => ({
  isReadonlyMigratedVoucher: () => false,
  isGoldenCoastProgrammeVoucher: () => false,
  isVoucherMutationBlocked: () => false,
}));
vi.mock("@/lib/abortError", () => ({ isBlockingQueryError: () => false }));
vi.mock("@/lib/excelHelper", () => ({
  utils: {
    json_to_sheet: vi.fn(() => ({})),
    book_new: vi.fn(() => ({})),
    book_append_sheet: vi.fn(),
  },
  writeFile: vi.fn(),
}));
vi.mock("@/components/ui/period-filter", () => ({
  getDefaultPeriodValue: () => ({
    fromDate: "2026-08-11",
    toDate: "2026-08-11",
    preset: "today",
  }),
}));
vi.mock("@/pages/daybook/state", () => ({
  loadDaybookState: () => ({ viewMode: "detailed" }),
  saveDaybookState: harness.saveDaybookState,
}));
vi.mock("@/pages/daybook/usePaginatedDaybookVouchers", () => ({
  usePaginatedDaybookVouchers: () => ({
    vouchers: harness.vouchers,
    rows: harness.vouchers.map((data) => ({ _type: "voucher", data })),
    response: harness.paginatedResponse,
    isLoading: false,
    isError: false,
    error: null,
    refetch: harness.refetch,
    loadAllVouchers: harness.loadAllVouchers,
  }),
}));

vi.mock("@/components/PageHeader", () => ({
  PageHeader: ({ title, subtitle, children }: Kids & { title?: React.ReactNode; subtitle?: React.ReactNode }) => (
    <header>
      <h1>{title}</h1>
      <p>{subtitle}</p>
      {children}
    </header>
  ),
}));
vi.mock("@/components/PaginationBar", () => ({
  PaginationBar: ({ total }: { total: number }) => <div data-testid="pagination-total">{total}</div>,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button {...props}>{children}</button>
  ),
}));
vi.mock("@/components/ui/tabs", () => ({
  Tabs: ({ children }: Kids) => <div>{children}</div>,
  TabsList: ({ children }: Kids) => <div>{children}</div>,
  TabsTrigger: ({ children }: Kids) => <button>{children}</button>,
  TabsContent: ({ children }: Kids) => <section>{children}</section>,
}));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: Kids) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: Kids) => <>{children}</>,
  DropdownMenuContent: ({ children }: Kids) => <div>{children}</div>,
  DropdownMenuItem: ({ children, onClick }: Kids & { onClick?: () => void }) => (
    <button onClick={onClick}>{children}</button>
  ),
}));
vi.mock("@/components/ui/alert-dialog", () => ({
  AlertDialog: ({ children, open }: Kids & { open?: boolean }) =>
    open ? <div data-testid="delete-dialog">{children}</div> : null,
  AlertDialogAction: ({ children, onClick }: Kids & { onClick?: () => void }) => (
    <button onClick={onClick}>{children}</button>
  ),
  AlertDialogCancel: ({ children }: Kids) => <button>{children}</button>,
  AlertDialogContent: ({ children }: Kids) => <div>{children}</div>,
  AlertDialogDescription: ({ children }: Kids) => <div>{children}</div>,
  AlertDialogFooter: ({ children }: Kids) => <div>{children}</div>,
  AlertDialogHeader: ({ children }: Kids) => <div>{children}</div>,
  AlertDialogTitle: ({ children }: Kids) => <div>{children}</div>,
}));
vi.mock("@/pages/settings/AuditLog", () => ({ AuditLog: () => <div>Audit activity</div> }));
vi.mock("@/pages/daybook/DaybookFilters", async () => {
  const { PeriodDateNavigation } = await import("@/components/ui/date-navigation");
  return {
    DaybookFilters: ({
      periodFilter,
      setPeriodFilter,
    }: {
      periodFilter: import("@/components/ui/period-filter").PeriodFilterValue;
      setPeriodFilter: (value: import("@/components/ui/period-filter").PeriodFilterValue) => void;
    }) => (
      <PeriodDateNavigation
        scopeKey="daybook-page-test"
        unit="day"
        value={periodFilter}
        onChange={setPeriodFilter}
        jumpMode="day"
      >
        <span data-testid="period">
          {periodFilter.fromDate}:{periodFilter.toDate}
        </span>
      </PeriodDateNavigation>
    ),
  };
});
vi.mock("@/pages/daybook/DaybookTable", () => ({
  DaybookTable: ({ visibleRows, viewMode, handleView, handleEdit, handleDelete }: DaybookTableStubProps) => (
    <div data-testid="daybook-table">
      <span>
        {viewMode}:{visibleRows.length}
      </span>
      {visibleRows
        .filter((r) => r._type === "voucher")
        .map((r) => (
          <div key={r.data.id}>
            <button onClick={() => handleView(r.data)}>View {r.data.id}</button>
            <button onClick={() => handleEdit(r.data)}>Edit {r.data.id}</button>
            <button onClick={() => handleDelete(r.data)}>Delete {r.data.id}</button>
          </div>
        ))}
    </div>
  ),
}));
vi.mock("@/pages/daybook/VoucherDetailsDialog", () => ({
  VoucherDetailsDialog: ({
    open,
    selectedVoucher,
  }: {
    open: boolean;
    selectedVoucher?: { voucherNumber?: string } | null;
  }) => (open ? <div data-testid="details-dialog">{selectedVoucher?.voucherNumber}</div> : null),
}));
vi.mock("@/pages/daybook/VoucherEditDialog", () => ({
  VoucherEditDialog: ({ open }: { open: boolean }) => (open ? <div data-testid="edit-dialog">edit voucher</div> : null),
}));

import Daybook from "@/pages/daybook/Daybook";

describe("Daybook page behavior", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    harness.erpPages.hiddenErpCostFields = [];
    harness.apiRequest.mockResolvedValue({ ok: true, json: async () => ({}) });
    harness.loadAllVouchers.mockResolvedValue([
      {
        id: 1,
        voucherNumber: "S-1",
        voucherDate: "2026-08-11",
        voucherType: "Sales",
        totalAmount: "100",
        optional: false,
      },
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({}), text: async () => "" }))
    );
  });

  it("renders chronological voucher rows and opens voucher details", () => {
    render(<Daybook user={{ role: "Admin" }} />);
    expect(screen.getByRole("heading", { name: "Daybook" })).toBeInTheDocument();
    expect(screen.getByTestId("daybook-table")).toHaveTextContent("detailed:2");
    expect(screen.getByTestId("pagination-total")).toHaveTextContent("2");
    expect(screen.getByTestId("daybook-column-mobile-date")).toBeInTheDocument();
    expect(screen.getByTestId("daybook-column-mobile-type")).toBeInTheDocument();
    expect(screen.getByTestId("daybook-column-mobile-description")).toBeInTheDocument();
    expect(screen.getByTestId("daybook-column-mobile-amount")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "View 2" }));
    expect(screen.getByTestId("details-dialog")).toHaveTextContent("J-2");
  });

  it("does not mount amount facets when Daybook amounts are hidden", () => {
    harness.erpPages.hiddenErpCostFields = ["daybook_amounts"];
    render(<Daybook user={{ role: "Admin" }} />);
    expect(screen.queryByTestId("daybook-column-mobile-amount")).toBeNull();
    expect(screen.getByTestId("daybook-column-mobile-description")).toBeInTheDocument();
  });

  it("navigates sales edits to POS and journal edits to the correct voucher tab", () => {
    render(<Daybook user={{ role: "Admin" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit 1" }));
    expect(harness.navigate).toHaveBeenCalledWith("/pos/edit/1");
    fireEvent.click(screen.getByRole("button", { name: "Edit 2" }));
    expect(harness.navigate).toHaveBeenCalledWith("/vouchers?edit=2&tab=journal&from=daybook");
  });

  it("moves the selected day with controls and keyboard shortcuts", () => {
    render(<Daybook user={{ role: "Admin" }} />);
    expect(screen.getByTestId("period")).toHaveTextContent("2026-08-11:2026-08-11");
    fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
    expect(screen.getByTestId("period")).toHaveTextContent("2026-08-10:2026-08-10");
    fireEvent.keyDown(window, { key: "=", code: "Equal" });
    expect(screen.getByTestId("period")).toHaveTextContent("2026-08-11:2026-08-11");
  });

  it("persists condensed/detailed view choice and executes delete mutation", async () => {
    render(<Daybook user={{ role: "Admin" }} />);
    expect(screen.getByTestId("button-view-detailed")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("button-view-condensed")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByTestId("button-view-condensed"));
    expect(screen.getByTestId("button-view-detailed")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByTestId("button-view-condensed")).toHaveAttribute("aria-pressed", "true");
    expect(harness.saveDaybookState).toHaveBeenCalledWith({ viewMode: "condensed" });
    fireEvent.click(screen.getByTestId("button-view-detailed"));
    expect(harness.saveDaybookState).toHaveBeenCalledWith({ viewMode: "detailed" });

    // The delete first asks the server whether the voucher is part of a linked
    // intercompany trade; an unlinked voucher falls through to the normal delete.
    const linkLookup = vi.fn(async () => ({ ok: true, json: async () => ({ linked: {} }) }));
    vi.stubGlobal("fetch", linkLookup);
    try {
      fireEvent.click(screen.getByRole("button", { name: "Delete 2" }));
      expect(screen.getByTestId("delete-dialog")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Delete" }));
      await waitFor(() => expect(harness.apiRequest).toHaveBeenCalledWith("DELETE", "/api/vouchers/2"));
      expect(linkLookup).toHaveBeenCalledWith(
        "/api/intercompany-container-trading/daybook-linked-vouchers?ids=2",
        expect.objectContaining({ credentials: "include" })
      );
      expect(harness.invalidateCompanyApiFamily).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
