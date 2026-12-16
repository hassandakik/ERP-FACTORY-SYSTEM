import { CompanyContext, type Company } from "@/contexts/CompanyContext";
import { defined } from "@shared/defined";
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Props of the stand-in UI primitives below: children plus whatever the page passes through. */
type ChildrenProps = { children?: React.ReactNode };
type QueryOptions = {
  queryKey: unknown[];
  enabled?: boolean;
  queryFn?: () => Promise<unknown>;
  staleTime?: number;
  refetchInterval?: unknown;
};
type MutationConfig = {
  mutationFn: (value: unknown) => Promise<unknown>;
  onSuccess?: (result: unknown, value: unknown) => void;
  onError?: (error: unknown, value: unknown) => void;
  onSettled?: () => void;
};

const harness = vi.hoisted(() => ({
  // Admin, Owner and Developer can empty a loading; most cases run as Admin.
  currentRole: "Admin",
  allowEmptyContainer: false,
  allowedPageKeys: [] as string[],
  orderDetailReady: true,
  orderDetailQueryFn: undefined as undefined | (() => Promise<unknown>),
  queryOptions: [] as Array<{ queryKey: unknown[]; staleTime?: number; refetchInterval?: unknown; enabled?: unknown }>,
  toast: vi.fn(),
  navigate: vi.fn(),
  apiRequest: vi.fn(),
  invalidateQueries: vi.fn(),
  setQueryData: vi.fn(),
  search: "?orderId=77",
  orderDetailOverrides: {} as Record<string, unknown>,
  capacityOverrides: {} as Record<string, unknown>,
  capacityQueryFn: undefined as undefined | (() => Promise<unknown>),
}));

const orderDetail = {
  id: 77,
  customerId: 1,
  locationId: 11,
  proformaIdUsed: 5,
  containerNotes: "fragile",
  status: "LOADING",
  bales: [{ id: 10, baleReference: "REF-1", baleName: "Shirts", articleCode: "A1", weight: "50" }],
};

const capacitySnapshot = {
  proformaId: 5,
  companyId: 1,
  customerId: 1,
  proformaName: "PF-5",
  proformaActive: true,
  currentOrderId: 77,
  requestedTotalQty: 2,
  currentOrderLoadedTotalQty: 1,
  siblingLoadedTotalQty: 0,
  totalConsumedQty: 1,
  remainingTotalQty: 1,
  excessTotalQty: 0,
  articles: [
    {
      articleCode: "A1",
      normalizedArticleCode: "a1",
      isOnProforma: true,
      requestedQty: 2,
      currentOrderLoadedQty: 1,
      siblingLoadedQty: 0,
      totalConsumedQty: 1,
      remainingQty: 1,
      excessQty: 0,
      isFulfilled: false,
      isOverloaded: false,
      productName: "Shirts",
    },
  ],
};

vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey, enabled, queryFn, staleTime, refetchInterval }: QueryOptions) => {
    harness.queryOptions.push({ queryKey, staleTime, refetchInterval, enabled });
    const root = queryKey?.[0];
    if (root === "/api/auth/me")
      return {
        data: { id: "user-1", currentCompanyId: 1, role: harness.currentRole, currentRole: harness.currentRole },
      };
    if (root === "/api/factory/my-access")
      return {
        data: {
          hasFactoryAccess: true,
          pageKeys: harness.allowedPageKeys,
          hiddenCostFields: harness.allowEmptyContainer ? ["grant_loading_empty_container"] : [],
        },
      };
    if (root === "/api/factory/customers") return { data: [{ id: 1, legalName: "Buyer One" }] };
    if (root === "/api/locations") return { data: [{ id: 11, name: "Dock" }] };
    if (root === "/api/factory/customer-proformas/capacity") {
      harness.capacityQueryFn = queryFn;
      // Phase 4 reads loading progress from the authoritative capacity snapshot
      // rather than recomputing it from the proforma lines. Without this branch
      // the prefix match below hands the page the proforma *list*, and it reads
      // an array as a snapshot.
      return { data: { ...capacitySnapshot, ...harness.capacityOverrides }, isLoading: false, isFetching: false };
    }
    if (typeof root === "string" && root.startsWith("/api/factory/customer-proformas")) {
      return {
        data: [
          {
            id: 5,
            name: "PF-5",
            isActive: true,
            lines: [{ id: 1, articleCode: "A1", productName: "Shirts", quantity: 2 }],
          },
        ],
      };
    }
    if (root === "/api/factory/customer-orders" && queryKey?.[1] === 77 && queryKey?.length === 2) {
      harness.orderDetailQueryFn = queryFn;
      return { data: harness.orderDetailReady ? { ...orderDetail, ...harness.orderDetailOverrides } : undefined };
    }
    if (root === "/api/factory/bale-stock-count") return { data: { A1: 5 } };
    if (root === "/api/factory/customer-orders" && queryKey?.[2] === "bale-removals") {
      return {
        data: enabled
          ? [
              {
                id: 201,
                orderId: 77,
                baleId: 10,
                referenceNumber: "REF-REMOVED",
                articleCode: "A1",
                productName: "Shirts",
                weightKg: "50",
                removedByUsername: "loader",
                removedAt: "2026-08-28T10:00:00.000Z",
              },
            ]
          : [],
      };
    }
    return { data: [] };
  },
  // The removed-bales log column filter menus read their options lazily.
  useInfiniteQuery: () => ({
    data: { pages: [] },
    isPending: false,
    isFetching: false,
    isFetchingNextPage: false,
    isError: false,
    hasNextPage: false,
    fetchNextPage: vi.fn(),
    refetch: vi.fn(),
  }),
  useMutation: (config: MutationConfig) => ({
    isPending: false,
    mutate: vi.fn(async (value: unknown) => {
      try {
        const result = await config.mutationFn(value);
        config.onSuccess?.(result, value);
        return result;
      } catch (error) {
        config.onError?.(error, value);
        return undefined;
      } finally {
        config.onSettled?.();
      }
    }),
  }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: harness.toast }) }));
vi.mock("wouter", () => ({
  useLocation: () => [`/factory/sales/loading${harness.search}`, harness.navigate],
  useSearch: () => harness.search,
}));
vi.mock("@/contexts/AppModeContext", () => ({ useAppMode: () => "factory" }));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ language: "en" }),
  useOptionalApplicationLanguage: () => ({ language: "en" }),
}));
vi.mock("@/lib/factoryApi", () => ({ getApiRequest: () => harness.apiRequest }));
vi.mock("@/lib/queryClient", () => ({
  queryClient: { invalidateQueries: harness.invalidateQueries, setQueryData: harness.setQueryData },
  keyStartsWith: () => () => true,
}));
vi.mock("@/lib/excelHelper", () => ({
  utils: {
    book_new: vi.fn(() => ({})),
    aoa_to_sheet: vi.fn(() => ({})),
    book_append_sheet: vi.fn(),
    sheet_to_json: vi.fn(() => []),
  },
  writeFile: vi.fn(),
  read: vi.fn(),
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({
    children,
    size: _s,
    variant: _v,
    ...props
  }: React.ComponentProps<"button"> & { size?: string; variant?: string }) => <button {...props}>{children}</button>,
}));
vi.mock("@/components/ui/input", () => ({
  Input: React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>((props, ref) => (
    <input ref={ref} {...props} />
  )),
}));
vi.mock("@/components/ui/textarea", () => ({
  Textarea: (props: React.ComponentProps<"textarea">) => <textarea {...props} />,
}));
vi.mock("@/components/ui/badge", () => ({
  Badge: ({ children, ...props }: React.ComponentProps<"span">) => <span {...props}>{children}</span>,
}));
vi.mock("@/components/ui/select", () => {
  // Items call the enclosing Select's onValueChange, so a test can pick a value.
  const SelectChange = React.createContext<((value: string) => void) | undefined>(undefined);
  return {
    Select: ({ children, onValueChange }: ChildrenProps & { onValueChange?: (value: string) => void }) => (
      <SelectChange.Provider value={onValueChange}>
        <div>{children}</div>
      </SelectChange.Provider>
    ),
    SelectContent: ({ children }: ChildrenProps) => <div>{children}</div>,
    SelectItem: ({ children, value, ...props }: React.ComponentProps<"div"> & { value: string }) => (
      <SelectChange.Consumer>
        {(change: ((value: string) => void) | undefined) => (
          <div role="option" aria-selected="false" {...props} onClick={() => change?.(value)}>
            {children}
          </div>
        )}
      </SelectChange.Consumer>
    ),
    SelectTrigger: ({ children, ...props }: React.ComponentProps<"div">) => <div {...props}>{children}</div>,
    SelectValue: ({ placeholder }: { placeholder?: React.ReactNode }) => <span>{placeholder}</span>,
  };
});
vi.mock("@/components/ui/table", () => ({
  Table: ({ children }: ChildrenProps) => <table>{children}</table>,
  TableBody: ({ children }: ChildrenProps) => <tbody>{children}</tbody>,
  TableCell: ({ children, ...props }: React.ComponentProps<"td">) => <td {...props}>{children}</td>,
  TableHead: ({ children, ...props }: React.ComponentProps<"th">) => <th {...props}>{children}</th>,
  TableHeader: ({ children, ...props }: React.ComponentProps<"thead">) => <thead {...props}>{children}</thead>,
  TableRow: ({ children, ...props }: React.ComponentProps<"tr">) => <tr {...props}>{children}</tr>,
}));
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ children, open }: ChildrenProps & { open?: boolean }) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: ChildrenProps) => <div>{children}</div>,
  DialogDescription: ({ children }: ChildrenProps) => <div>{children}</div>,
  DialogFooter: ({ children }: ChildrenProps) => <div>{children}</div>,
  DialogHeader: ({ children }: ChildrenProps) => <div>{children}</div>,
  DialogTitle: ({ children }: ChildrenProps) => <div>{children}</div>,
  DialogTrigger: ({ children }: ChildrenProps) => <>{children}</>,
}));
vi.mock("@/components/ui/alert-dialog", () => ({
  AlertDialog: ({ children, open }: ChildrenProps & { open?: boolean }) => (
    <div data-testid="alert-dialog-root" data-open={String(Boolean(open))}>
      {children}
    </div>
  ),
  AlertDialogAction: ({ children, onClick, ...props }: React.ComponentProps<"button">) => (
    <button onClick={onClick} {...props}>
      {children}
    </button>
  ),
  AlertDialogCancel: ({ children, ...props }: React.ComponentProps<"button">) => <button {...props}>{children}</button>,
  AlertDialogContent: ({ children, ...props }: React.ComponentProps<"div">) => <div {...props}>{children}</div>,
  AlertDialogDescription: ({ children }: ChildrenProps) => <div>{children}</div>,
  AlertDialogFooter: ({ children }: ChildrenProps) => <div>{children}</div>,
  AlertDialogHeader: ({ children }: ChildrenProps) => <div>{children}</div>,
  AlertDialogTitle: ({ children }: ChildrenProps) => <div>{children}</div>,
}));

class FakeAudioContext {
  currentTime = 0;
  destination = {};
  createOscillator() {
    return {
      frequency: { value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
      type: "sine",
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
  }
  resume() {
    return Promise.resolve();
  }
  close() {
    return Promise.resolve();
  }
}

import FactoryContainerLoadingScan from "@/pages/factory/factorycontainerloadingscan/FactoryContainerLoadingScan";

const reply = (body: unknown) => ({ ok: true, json: async () => body, text: async () => "" }) as Response;

describe("factory container loading scan behavior", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    harness.currentRole = "Admin";
    harness.allowEmptyContainer = false;
    harness.allowedPageKeys = [];
    harness.orderDetailReady = true;
    harness.search = "?orderId=77";
    harness.orderDetailOverrides = {};
    harness.capacityOverrides = {};
    harness.queryOptions = [];
    localStorage.clear();
    Object.defineProperty(window, "AudioContext", { configurable: true, value: FakeAudioContext });
    harness.apiRequest.mockImplementation(async (method: string, url: string, body: { scanCode?: string }) => {
      if (method === "POST" && url === "/api/factory/customer-orders/77/bales") {
        return {
          json: async () => ({
            ...orderDetail,
            bales: [
              ...orderDetail.bales,
              { id: 11, baleReference: body.scanCode, baleName: "Shirts", articleCode: "A1", weight: "48" },
            ],
          }),
        };
      }
      if (method === "POST" && url === "/api/factory/customer-orders/77/bales/empty") {
        return { json: async () => ({ removed: 1 }) };
      }
      return { json: async () => ({ success: true }) };
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => [], text: async () => "" }))
    );
  });

  it("resumes an in-progress loading without restoring persisted scan evidence", async () => {
    render(<FactoryContainerLoadingScan />);
    await waitFor(() => expect(screen.getByTestId("badge-resuming")).toHaveTextContent("Resuming #77"));
    expect(screen.getByTestId("badge-bale-count")).toHaveTextContent("1 bales");
    expect(screen.getByTestId("badge-total-weight")).toHaveTextContent("50 kg");
    expect(screen.queryByTestId("banner-last-scanned")).not.toBeInTheDocument();
    expect(screen.getByTestId("card-proforma-progress")).toBeInTheDocument();
    expect(screen.getByTestId("row-progress-A1")).toHaveTextContent("2");
    expect(screen.getByTestId("row-progress-A1")).toHaveTextContent("1");
    expect(screen.getByTestId("text-stock-A1")).toHaveTextContent("5");
  });

  it("loads the order with its own id as the continuation source so remaining quantities count sibling loadings", async () => {
    render(<FactoryContainerLoadingScan />);
    await waitFor(() => defined(harness.orderDetailQueryFn, "order detail query")).then((queryFn) => queryFn());
    expect(fetch).toHaveBeenCalledWith("/api/factory/customer-orders/77?continuationFromOrderId=77", {
      credentials: "include",
    });
  });

  it("reads the order, proformas and removal history without polling", async () => {
    render(<FactoryContainerLoadingScan />);
    await waitFor(() => expect(screen.getByTestId("badge-resuming")).toBeInTheDocument());
    const latest = (match: (key: unknown[]) => boolean) =>
      harness.queryOptions.filter((options) => match(options.queryKey)).at(-1);

    const order = latest((key) => key[0] === "/api/factory/customer-orders" && key[1] === 77 && key.length === 2);
    expect(order).toMatchObject({ staleTime: 15_000 });
    expect(order?.refetchInterval).toBeFalsy();

    const removals = latest((key) => key[2] === "bale-removals");
    expect(removals).toMatchObject({ staleTime: 30_000, enabled: true });
    expect(removals?.refetchInterval).toBeFalsy();

    const proformas = latest((key) => String(key[0]).startsWith("/api/factory/customer-proformas?customerId="));
    expect(proformas?.queryKey).toEqual(["/api/factory/customer-proformas?customerId=1&profile=summary"]);
    expect(proformas).toMatchObject({ staleTime: 5 * 60_000 });
  });

  it("scans a bale with the exact location payload without browser persistence", async () => {
    render(<FactoryContainerLoadingScan />);
    const input = await screen.findByTestId("input-scan-code");
    fireEvent.change(input, { target: { value: " REF-2 " } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenCalledWith("POST", "/api/factory/customer-orders/77/bales", {
        scanCode: "REF-2",
        locationId: 11,
        allowBypassProforma: undefined,
        allowBypassOverload: undefined,
      })
    );
    expect(harness.setQueryData).toHaveBeenCalledWith(
      ["/api/factory/customer-orders", 77],
      expect.objectContaining({ bales: expect.arrayContaining([expect.objectContaining({ baleReference: "REF-2" })]) })
    );
    expect(harness.setQueryData).toHaveBeenCalledWith(
      ["/api/factory/customer-proformas/capacity", 5, 77],
      expect.any(Function)
    );
    expect(
      harness.invalidateQueries.mock.calls.some(
        ([options]) =>
          Array.isArray(options?.queryKey) && options.queryKey[0] === "/api/factory/customer-proformas/capacity"
      )
    ).toBe(false);
    expect(localStorage.getItem("lastScannedBale_77")).toBeNull();
  });

  it("clears pending scan flash timers when the page unmounts", async () => {
    // A flash reset that outlived the page used to set state after the test
    // environment was torn down and fail Main Certification's frontend run.
    const realSetTimeout = globalThis.setTimeout;
    const realClearTimeout = globalThis.clearTimeout;
    const pending = new Set<ReturnType<typeof setTimeout>>();
    const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout").mockImplementation(((
      callback: () => void,
      delay?: number
    ) => {
      const fromScanModel = new Error().stack?.includes("useFactoryContainerLoadingScan") ?? false;
      const timer: ReturnType<typeof setTimeout> = realSetTimeout(() => {
        pending.delete(timer);
        callback();
      }, delay);
      if (fromScanModel && (delay ?? 0) > 200) pending.add(timer);
      return timer;
    }) as typeof setTimeout);
    const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout").mockImplementation(((
      timer: ReturnType<typeof setTimeout>
    ) => {
      pending.delete(timer);
      return realClearTimeout(timer);
    }) as typeof clearTimeout);
    try {
      const { unmount } = render(<FactoryContainerLoadingScan />);
      const input = await screen.findByTestId("input-scan-code");
      fireEvent.change(input, { target: { value: "REF-3" } });
      fireEvent.keyDown(input, { key: "Enter" });
      await waitFor(() => expect(pending.size).toBeGreaterThan(0));

      unmount();

      expect([...pending]).toEqual([]);
    } finally {
      setTimeoutSpy.mockRestore();
      clearTimeoutSpy.mockRestore();
    }
  });

  it("keeps the scanner disabled until loading order details are available", async () => {
    harness.orderDetailReady = false;

    render(<FactoryContainerLoadingScan />);
    const input = await screen.findByTestId("input-scan-code");

    expect(input).toBeDisabled();
    expect(
      harness.apiRequest.mock.calls.filter(
        ([method, url]) => method === "POST" && url === "/api/factory/customer-orders/77/bales"
      )
    ).toHaveLength(0);
  });

  it("submits only one request when duplicate scanner Enter events arrive in the same render", async () => {
    let resolveScan!: (value: unknown) => void;
    harness.apiRequest.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveScan = resolve;
        })
    );

    render(<FactoryContainerLoadingScan />);
    const input = await screen.findByTestId("input-scan-code");
    fireEvent.change(input, { target: { value: "REF-DUP" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(
      harness.apiRequest.mock.calls.filter(
        ([method, url]) => method === "POST" && url === "/api/factory/customer-orders/77/bales"
      )
    ).toHaveLength(1);

    resolveScan({
      json: async () => ({
        ...orderDetail,
        bales: [
          ...orderDetail.bales,
          { id: 12, baleReference: "REF-DUP", baleName: "Shirts", articleCode: "A1", weight: "48" },
        ],
      }),
    });
  });

  it("arms an overload bypass without automatically replaying the rejected scan", async () => {
    const overloadError = Object.assign(new Error("Quantity exceeded (2/2). Scan again to bypass."), {
      status: 400,
      overloaded: true,
    });
    harness.apiRequest.mockRejectedValueOnce(overloadError).mockResolvedValueOnce({
      json: async () => ({
        ...orderDetail,
        bales: [
          ...orderDetail.bales,
          { id: 13, baleReference: "REF-OVER", baleName: "Shirts", articleCode: "A1", weight: "48" },
        ],
      }),
    });

    render(<FactoryContainerLoadingScan />);
    const input = await screen.findByTestId("input-scan-code");
    fireEvent.change(input, { target: { value: "REF-OVER" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() =>
      expect(
        harness.apiRequest.mock.calls.filter(
          ([method, url]) => method === "POST" && url === "/api/factory/customer-orders/77/bales"
        )
      ).toHaveLength(1)
    );

    await Promise.resolve();
    expect(
      harness.apiRequest.mock.calls.filter(
        ([method, url]) => method === "POST" && url === "/api/factory/customer-orders/77/bales"
      )
    ).toHaveLength(1);

    expect(await screen.findByText("QUANTITY EXCEEDED")).toBeInTheDocument();
    expect(input).toHaveValue("");
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.keyDown(input, { key: "Enter", repeat: true });
    expect(
      harness.apiRequest.mock.calls.filter(
        ([method, url]) => method === "POST" && url === "/api/factory/customer-orders/77/bales"
      )
    ).toHaveLength(1);

    // Only a newly entered barcode can authorize the second scan.
    fireEvent.change(input, { target: { value: "REF-OVER" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenLastCalledWith("POST", "/api/factory/customer-orders/77/bales", {
        scanCode: "REF-OVER",
        locationId: 11,
        allowBypassProforma: undefined,
        allowBypassOverload: true,
      })
    );
  });

  function renderLoadingForRole(role: string) {
    harness.currentRole = role;
    const company: Company = { id: 1, name: "Sandbox", code: "QA", companyType: "factory", role, active: true };
    const session = {
      selectedCompany: company,
      companies: [company],
      isLoading: false,
      isCheckingCompanySession: false,
      error: null,
      selectCompany: () => Promise.resolve(false),
    };
    render(
      <CompanyContext.Provider value={session}>
        <FactoryContainerLoadingScan />
      </CompanyContext.Provider>
    );
  }

  it("starts off and lets an authorized Manager toggle Ignore Proforma without posting a request", async () => {
    renderLoadingForRole("Manager");
    const button = await screen.findByTestId("button-ignore-proforma");
    expect(button).toHaveTextContent("Ignore Proforma");
    expect(button).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(harness.apiRequest).not.toHaveBeenCalledWith(
      "POST",
      "/api/factory/customer-orders/77/ignore-proforma",
      expect.anything()
    );
  });

  it.each(["View Only", "Create Only"])("hides Ignore Proforma from %s", async (role) => {
    renderLoadingForRole(role);
    await screen.findByTestId("button-toggle-removal-log");
    expect(screen.queryByTestId("button-ignore-proforma")).toBeNull();
  });

  it("passes the explicit proforma bypass flag when Ignore Proforma is enabled", async () => {
    render(<FactoryContainerLoadingScan />);
    fireEvent.click(await screen.findByTestId("button-ignore-proforma"));
    expect(screen.getByTestId("button-ignore-proforma")).toHaveTextContent("Ignore: ON");
    expect(screen.getByTestId("button-ignore-proforma")).toHaveAttribute("aria-pressed", "true");
    const input = screen.getByTestId("input-scan-code");
    fireEvent.change(input, { target: { value: "EXTRA-1" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenCalledWith("POST", "/api/factory/customer-orders/77/bales", {
        scanCode: "EXTRA-1",
        locationId: 11,
        allowBypassProforma: true,
        allowBypassOverload: undefined,
      })
    );
  });

  it("persists a loading note and navigates from the proforma stock count to the exact bale list", async () => {
    render(<FactoryContainerLoadingScan />);
    const note = await screen.findByTestId("input-loading-note");
    fireEvent.change(note, { target: { value: "handle carefully" } });
    fireEvent.click(screen.getByTestId("button-save-note"));
    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenCalledWith("PATCH", "/api/factory/customer-orders/77/loading-note", {
        note: "handle carefully",
      })
    );
    expect(harness.toast).toHaveBeenCalledWith({ title: "Note saved" });

    fireEvent.click(screen.getByTestId("button-stock-detail-A1"));
    expect(harness.navigate).toHaveBeenCalledWith(expect.stringContaining("/factory/stock-bale-list?"));
    expect(harness.navigate.mock.calls.at(-1)?.[0]).toContain("articleCode=A1");
    expect(harness.navigate.mock.calls.at(-1)?.[0]).toContain("locationId=11");
  });

  it("shows the removed-bales section before it is expanded", async () => {
    render(<FactoryContainerLoadingScan />);

    await waitFor(() => {
      expect(screen.getByTestId("button-toggle-removal-log")).toBeInTheDocument();
    });
    expect(screen.getByTestId("badge-removal-count")).toHaveTextContent("1");
    expect(screen.queryByTestId("row-removal-201")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("button-toggle-removal-log"));
    expect(screen.getByTestId("row-removal-201")).toHaveTextContent("REF-REMOVED");
    expect(screen.getByTestId("row-removal-201")).toHaveTextContent("loader");
  });

  it("shows Empty Container for an Owner", async () => {
    harness.currentRole = "Owner";
    render(<FactoryContainerLoadingScan />);
    expect(await screen.findByTestId("button-empty-container")).toBeEnabled();
  });

  it("shows Empty Container for a Manager with the saved per-user grant", async () => {
    harness.currentRole = "Manager";
    harness.allowEmptyContainer = true;
    render(<FactoryContainerLoadingScan />);
    expect(await screen.findByTestId("button-empty-container")).toBeEnabled();
  });

  it("keeps page restrictions even when the action grant is present", async () => {
    harness.currentRole = "Manager";
    harness.allowEmptyContainer = true;
    harness.allowedPageKeys = ["factory/stock-entry"];
    render(<FactoryContainerLoadingScan />);
    await waitFor(() => expect(screen.getByTestId("button-toggle-removal-log")).toBeInTheDocument());
    expect(screen.queryByTestId("button-empty-container")).not.toBeInTheDocument();
  });

  it("never grants Empty Container to View Only", async () => {
    harness.currentRole = "View Only";
    harness.allowEmptyContainer = true;
    render(<FactoryContainerLoadingScan />);
    await waitFor(() => expect(screen.getByTestId("button-toggle-removal-log")).toBeInTheDocument());
    expect(screen.queryByTestId("button-empty-container")).not.toBeInTheDocument();
  });

  it("hides Empty Container from users who are not authorized", async () => {
    harness.currentRole = "Staff";
    render(<FactoryContainerLoadingScan />);

    await waitFor(() => expect(screen.getByTestId("button-toggle-removal-log")).toBeInTheDocument());
    expect(screen.queryByTestId("button-empty-container")).not.toBeInTheDocument();
  });

  it("empties the loading only after confirmation and returns all scanned bales to stock", async () => {
    render(<FactoryContainerLoadingScan />);

    const emptyButton = await screen.findByTestId("button-empty-container");
    expect(emptyButton).toBeEnabled();

    expect(harness.apiRequest).not.toHaveBeenCalledWith("POST", "/api/factory/customer-orders/77/bales/empty", {});

    fireEvent.click(emptyButton);
    const confirmDialog = screen.getByTestId("dialog-confirm-empty-container");
    expect(confirmDialog).toHaveTextContent("All 1 scanned bale");
    expect(confirmDialog).toHaveTextContent("start scanning again from zero");

    fireEvent.click(screen.getByTestId("button-confirm-empty-container"));

    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenCalledWith("POST", "/api/factory/customer-orders/77/bales/empty", {})
    );
    expect(harness.toast).toHaveBeenCalledWith({
      title: "Container emptied",
      description: "1 scanned bale was returned to stock. You can start scanning again.",
    });
  });

  it("clears the resumed loading when the orderId leaves the URL", async () => {
    const { rerender } = render(<FactoryContainerLoadingScan />);
    await waitFor(() => expect(screen.getByTestId("badge-resuming")).toBeInTheDocument());
    harness.search = "";
    rerender(<FactoryContainerLoadingScan />);
    await waitFor(() => expect(screen.queryByTestId("badge-resuming")).not.toBeInTheDocument());
    expect(screen.getByTestId("button-start-loading")).toBeInTheDocument();
  });

  it("refuses a capacity snapshot that belongs to another loading", async () => {
    render(<FactoryContainerLoadingScan />);
    const capacityQueryFn = await waitFor(() => defined(harness.capacityQueryFn, "capacity query"));
    vi.mocked(fetch).mockResolvedValueOnce(reply({ ...capacitySnapshot, currentOrderId: 99 }));
    await expect(capacityQueryFn()).rejects.toThrow("Proforma capacity returned for the wrong loading order");
    vi.mocked(fetch).mockResolvedValueOnce(reply(capacitySnapshot));
    await expect(capacityQueryFn()).resolves.toMatchObject({ currentOrderId: 77 });
    expect(fetch).toHaveBeenLastCalledWith("/api/factory/customer-proformas/5/capacity?currentOrderId=77", {
      credentials: "include",
    });
  });

  it("shows a reopened loading's confirmed date and overrides it only when the date is changed", async () => {
    harness.orderDetailOverrides = { loadingFinalizedAt: "2026-03-05T12:00:00.000Z" };
    render(<FactoryContainerLoadingScan />);
    const finalizeCalls = () =>
      harness.apiRequest.mock.calls.filter(
        ([, url]: unknown[]) => url === "/api/factory/customer-orders/77/finalize-loading"
      );

    fireEvent.click(await screen.findByTestId("button-finalize-loading"));
    const date = await screen.findByTestId("input-finalize-date");
    expect(date).toHaveValue("2026-03-05");
    expect(date).toBeEnabled();
    fireEvent.click(screen.getByTestId("button-confirm-finalize"));
    await waitFor(() => expect(finalizeCalls()).toHaveLength(1));
    expect(finalizeCalls()[0][2]).toEqual({ txDate: "2026-03-05", overrideLoadingDate: false });

    fireEvent.click(await screen.findByTestId("button-finalize-loading"));
    fireEvent.change(await screen.findByTestId("input-finalize-date"), { target: { value: "2026-03-21" } });
    // One article is still short, so the next loading can be opened from here.
    fireEvent.click(screen.getByTestId("button-finalize-open-next-loading"));
    await waitFor(() => expect(finalizeCalls()).toHaveLength(2));
    expect(finalizeCalls()[1][2]).toEqual({ txDate: "2026-03-21", overrideLoadingDate: true, createNextLoading: true });
  });

  it("starts a fresh loading on its own URL even when the proforma is fully consumed, keeping the note", async () => {
    harness.search = "";
    harness.capacityOverrides = { currentOrderId: null, remainingTotalQty: 0 };
    harness.apiRequest.mockImplementation(async (method: string, url: string) => {
      if (method === "POST" && url === "/api/factory/customer-orders-loading")
        return { json: async () => ({ id: 91 }) };
      return { json: async () => ({ success: true }) };
    });
    // Another loading on this proforma is still open.
    vi.mocked(fetch).mockImplementation(async (input: RequestInfo | URL) =>
      reply(
        String(input).startsWith("/api/factory/customer-orders?customerId=1&proformaId=5")
          ? [{ id: 70, status: "LOADING" }]
          : []
      )
    );
    render(<FactoryContainerLoadingScan />);
    fireEvent.click(await screen.findByTestId("select-customer-option-1"));
    fireEvent.click(await screen.findByTestId("select-proforma-option-5"));
    fireEvent.change(screen.getByTestId("input-loading-note"), { target: { value: "  Second truck  " } });
    fireEvent.click(screen.getByTestId("button-start-loading"));

    // The open sibling is offered, but a separate loading can still be created.
    fireEvent.click(await screen.findByTestId("button-create-new-loading"));
    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenCalledWith(
        "POST",
        "/api/factory/customer-orders-loading",
        expect.objectContaining({ customerId: 1, proformaIdUsed: 5, locationId: 11, containerNotes: "Second truck" })
      )
    );
    expect(harness.navigate).toHaveBeenCalledWith("/factory/sales/loading/new?orderId=91");
    expect(harness.toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: "Proforma fully consumed" }));
  });

  it("sends a loading that has trucks to Dispatch Comparison instead of closing it", async () => {
    harness.apiRequest.mockImplementation(async (method: string, url: string) => {
      if (method === "POST" && url === "/api/factory/customer-orders/77/finalize-loading") {
        throw Object.assign(new Error("DISPATCH_CONSOLIDATION_REQUIRED: This loading has dispatch trips."), {
          code: "DISPATCH_CONSOLIDATION_REQUIRED",
        });
      }
      return { json: async () => ({ success: true }) };
    });
    render(<FactoryContainerLoadingScan />);
    fireEvent.click(await screen.findByTestId("button-finalize-loading"));
    fireEvent.click(await screen.findByTestId("button-confirm-finalize"));
    await waitFor(() => expect(harness.navigate).toHaveBeenCalledWith("/factory/sales/loading/dispatch/77/compare"));
    expect(harness.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Continue in Dispatch Comparison" }));
  });
});
