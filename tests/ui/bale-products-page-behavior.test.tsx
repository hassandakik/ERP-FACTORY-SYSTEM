import type { ComponentProps, ReactNode } from "react";
import { createContext, useContext } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithTestUsdCurrency as render } from "./testCurrencyProvider";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Props of the stand-in components below that only render their children. */
type ChildrenProps = { children?: ReactNode };
/** The useMutation options these page tests drive through the stubbed hook. */
type MutationConfig = {
  mutationFn: (value?: unknown) => Promise<unknown>;
  onSuccess?: (result: unknown, value?: unknown) => void;
  onError?: (error: unknown) => void;
};

const harness = vi.hoisted(() => ({
  currentRole: "Admin",
  companyName: "Factory Co",
  apiRequest: vi.fn(),
  toast: vi.fn(),
  invalidateQueries: vi.fn(),
}));

const products = [
  {
    id: 1,
    articleCode: "HMD01000",
    code: "HMD01000",
    name: "Adult Shirts",
    nameAr: "قمصان",
    categoryId: 10,
    source: "Europe",
    weightPerBaleKg: "45",
    productionPrice: "100",
    sellingPrice: "125",
    labelDesignColor: "blue",
    description: "shirts",
    active: true,
  },
  {
    id: 2,
    articleCode: "HMD02000",
    code: "HMD02000",
    name: "Baby Blankets",
    nameAr: "بطانيات",
    categoryId: 20,
    source: "Canada",
    weightPerBaleKg: "50",
    productionPrice: "80",
    sellingPrice: "0",
    labelDesignColor: null,
    description: "blankets",
    active: true,
  },
  {
    id: 3,
    articleCode: "HMD03000",
    code: "HMD03000",
    name: "Hidden Pants",
    nameAr: "",
    categoryId: 10,
    weightPerBaleKg: "45",
    productionPrice: "70",
    sellingPrice: "95",
    labelDesignColor: null,
    description: "pants",
    active: false,
  },
];

vi.mock("@/contexts/CompanyContext", () => {
  const company = {
    selectedCompany: { id: 1, code: "PHASE9-FACTORY", name: "Factory Test", active: true, companyType: "factory" },
    companies: [],
    isLoading: false,
  };
  return { useCompany: () => company, useOptionalCompany: () => company };
});

vi.mock("@tanstack/react-query", async (importOriginal) => ({
  // The real client classes stay available to the request pipeline the page imports.
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQuery: ({ queryKey }: { queryKey?: readonly unknown[] }) => {
    const root = queryKey?.[0];
    if (root === "/api/auth/me")
      return { data: { id: "user-1", role: harness.currentRole, currentRole: harness.currentRole } };
    if (root === "/api/factory/my-access")
      return { data: { companyId: 1, hasFactoryAccess: true, hiddenCostFields: [] } };
    if (root === "/api/factory/settings") return { data: { hideAvgCost: false, hideSellingPrice: false } };
    if (root === "/api/factory/bale-products") {
      const data =
        harness.companyName === "German Goods"
          ? products.map((product) =>
              product.id === 1 ? { ...product, articleCode: "H&M11003", labelDesignColor: null } : product
            )
          : products;
      return { data, isLoading: false };
    }
    if (root === "/api/factory/categories") {
      return {
        data: [
          { id: 10, name: "Clothing", isActive: true },
          { id: 20, name: "Home", isActive: true },
        ],
      };
    }
    return { data: [] };
  },
  useMutation: (config: MutationConfig) => {
    const run = vi.fn(async (value?: unknown) => {
      try {
        const result = await config.mutationFn(value);
        config.onSuccess?.(result, value);
        return result;
      } catch (error) {
        config.onError?.(error);
        throw error;
      }
    });
    return { isPending: false, mutate: run, mutateAsync: run };
  },
  useInfiniteQuery: () => ({
    data: { pages: [{ values: [], nextOffset: null }] },
    isLoading: false,
    hasNextPage: false,
    fetchNextPage: vi.fn(),
    isFetchingNextPage: false,
  }),
}));

vi.mock("@/contexts/CompanyContext", () => ({
  useCompany: () => ({ selectedCompany: { id: 1, name: harness.companyName }, companies: [], isLoading: false }),
  useOptionalCompany: () => ({
    selectedCompany: { id: 1, name: harness.companyName },
    companies: [],
    isLoading: false,
  }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: harness.toast }) }));
vi.mock("@/contexts/AppModeContext", () => ({ useAppMode: () => "factory" }));
vi.mock("@/lib/factoryApi", () => ({ getApiRequest: () => harness.apiRequest }));
vi.mock("@/lib/queryClient", () => ({ queryClient: { invalidateQueries: harness.invalidateQueries } }));
vi.mock("@/hooks/useLabelDesignColors", () => ({
  useLabelDesignColors: () => ({ colors: [{ value: "blue", label: "Blue", color: "#0000ff" }] }),
}));
vi.mock("@shared/factoryProductSearch", () => ({
  productMatchesSearch: (product: { name?: unknown; articleCode?: unknown; code?: unknown }, query: string) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [product.name, product.articleCode, product.code]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(q));
  },
}));
vi.mock("@/pages/baleproducts/utils", () => ({ hmdLogoPath: "/logo.png" }));
vi.mock("@/pages/baleproducts/components/EmptyState", () => ({
  EmptyState: ({ onCreateClick }: { onCreateClick?: () => void }) => (
    <button onClick={onCreateClick}>Create first product</button>
  ),
}));
vi.mock("@/components/CreateBaleProductDialog", () => ({
  CreateBaleProductDialog: ({ open }: { open?: boolean }) =>
    open ? <div data-testid="create-product-dialog">Create product dialog</div> : null,
}));
vi.mock("@/components/AdminAuthDialog", () => ({
  AdminAuthDialog: ({ open }: { open?: boolean }) =>
    open ? <div data-testid="admin-auth-dialog">Admin auth</div> : null,
}));
vi.mock("@/components/ConfirmDialog", () => ({ ConfirmDialog: () => null }));

const SelectContext = createContext<((value: string) => void) | null | undefined>(null);
vi.mock("@/components/ui/select", () => ({
  Select: ({ children, onValueChange }: { children?: ReactNode; onValueChange?: (value: string) => void }) => (
    <SelectContext.Provider value={onValueChange}>{children}</SelectContext.Provider>
  ),
  SelectTrigger: ({ children, ...props }: ComponentProps<"div">) => <div {...props}>{children}</div>,
  SelectValue: ({ placeholder }: { placeholder?: ReactNode }) => <span>{placeholder ?? "selected"}</span>,
  SelectContent: ({ children }: ChildrenProps) => <div>{children}</div>,
  SelectItem: ({ children, value }: { children?: ReactNode; value: string }) => {
    const onValueChange = useContext(SelectContext);
    return (
      <button type="button" onClick={() => onValueChange?.(value)}>
        {children}
      </button>
    );
  },
}));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: ChildrenProps) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: ChildrenProps) => <>{children}</>,
  DropdownMenuContent: ({ children }: ChildrenProps) => <div>{children}</div>,
  DropdownMenuItem: ({ children, ...props }: ComponentProps<"button">) => <button {...props}>{children}</button>,
  DropdownMenuLabel: ({ children }: ChildrenProps) => <span>{children}</span>,
  DropdownMenuSeparator: () => <hr />,
}));
vi.mock("@/components/ui/checkbox", () => ({
  Checkbox: ({
    checked,
    onCheckedChange,
    ...props
  }: ComponentProps<"input"> & { checked?: boolean; onCheckedChange?: (checked: boolean) => void }) => (
    <input type="checkbox" checked={Boolean(checked)} onChange={() => onCheckedChange?.(!checked)} {...props} />
  ),
}));
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children }: { open?: boolean; children?: ReactNode }) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: ChildrenProps) => <div>{children}</div>,
  DialogDescription: ({ children }: ChildrenProps) => <p>{children}</p>,
  DialogFooter: ({ children }: ChildrenProps) => <div>{children}</div>,
  DialogHeader: ({ children }: ChildrenProps) => <div>{children}</div>,
  DialogTitle: ({ children }: ChildrenProps) => <h2>{children}</h2>,
}));

import BaleProducts from "@/pages/baleproducts/BaleProducts";

describe("bale products page behavior", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    harness.currentRole = "Admin";
    harness.companyName = "Factory Co";
    harness.apiRequest.mockImplementation(async (method: string, path: string, body?: unknown) => ({
      ok: true,
      json: async () => {
        if (method === "POST" && path.includes("cascade-update")) return { product: body, balesUpdated: 4 };
        return {};
      },
    }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({}) }))
    );
  });

  it("allows Owners to hide and restore items in Product List", async () => {
    harness.currentRole = "Owner";
    render(<BaleProducts />);
    fireEvent.click(screen.getByTestId("checkbox-product-1"));
    fireEvent.click(screen.getByTestId("button-bulk-hide"));
    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenCalledWith("POST", "/api/factory/bale-products/bulk-toggle-active", {
        ids: [1],
        active: false,
      })
    );
    fireEvent.click(screen.getByTestId("menu-filter-hidden"));
    fireEvent.click(screen.getByTestId("button-unhide-product-3"));
    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenCalledWith("POST", "/api/factory/bale-products/bulk-toggle-active", {
        ids: [3],
        active: true,
      })
    );
  });

  it("shows active products, hides inactive products, and filters by name or code", () => {
    render(<BaleProducts />);

    expect(screen.getByRole("heading", { name: "Bale Products" })).toBeInTheDocument();
    expect(screen.getByTestId("row-product-1")).toHaveTextContent("Adult Shirts");
    expect(screen.getByTestId("row-product-2")).toHaveTextContent("Baby Blankets");
    expect(screen.queryByTestId("row-product-3")).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId("input-search-products"), { target: { value: "HMD02000" } });
    expect(screen.queryByTestId("row-product-1")).not.toBeInTheDocument();
    expect(screen.getByTestId("row-product-2")).toHaveTextContent("Baby Blankets");

    fireEvent.click(screen.getByTestId("button-clear-search"));
    expect(screen.getByTestId("row-product-1")).toBeInTheDocument();
  });

  it("hides label color pills by default and toggles them through Actions", () => {
    render(<BaleProducts />);
    expect(screen.queryByTestId("quick-label-color-none-1")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("menu-toggle-product-colors"));
    expect(screen.getByTestId("quick-label-color-none-1")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("menu-toggle-product-colors"));
    expect(screen.queryByTestId("quick-label-color-none-1")).not.toBeInTheDocument();
  });

  it("shows a German Goods product’s automatic banner and excludes it from No Color", () => {
    harness.companyName = "German Goods";
    render(<BaleProducts />);
    fireEvent.click(screen.getByTestId("menu-toggle-product-colors"));
    expect(screen.getByTestId("automatic-label-color-1")).toHaveTextContent("Purple · Auto");
    expect(screen.queryByTestId("quick-label-color-none-1")).not.toBeInTheDocument();
    expect(screen.getByTestId("quick-label-color-none-2")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("button-edit-product-1"));
    expect(screen.getByTestId("automatic-edit-label-color")).toHaveTextContent("Purple · Auto");
    expect(screen.queryByTestId("button-label-color-none")).not.toBeInTheDocument();
    expect(harness.apiRequest).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("menu-filter-no-color"));
    expect(screen.queryByTestId("row-product-1")).not.toBeInTheDocument();
    expect(screen.getByTestId("row-product-2")).toBeInTheDocument();
  });

  it("shows and filters sources and edits source without changing category", async () => {
    render(<BaleProducts />);
    expect(screen.getByTestId("row-product-1")).toHaveTextContent("Europe");
    expect(screen.getByTestId("row-product-2")).toHaveTextContent("Canada");
    fireEvent.click(screen.getByRole("button", { name: "Canada" }));
    expect(screen.queryByTestId("row-product-1")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "All sources" }));
    fireEvent.click(screen.getByTestId("button-edit-product-1"));
    fireEvent.change(screen.getByTestId("input-edit-product-source"), { target: { value: "France" } });
    fireEvent.click(screen.getByTestId("button-save-edit-product"));
    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenCalledWith("POST", "/api/factory/bale-products/1/cascade-update", {
        source: "France",
      })
    );
  });

  it("bulk hides selected active products and refreshes the product query", async () => {
    render(<BaleProducts />);
    fireEvent.click(screen.getByTestId("checkbox-product-1"));
    expect(screen.getByText("1 selected")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("button-bulk-hide"));

    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenCalledWith("POST", "/api/factory/bale-products/bulk-toggle-active", {
        ids: [1],
        active: false,
      })
    );
    expect(harness.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["/api/factory/bale-products"] });
    expect(harness.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Products hidden", description: "1 product(s) updated." })
    );
  });

  it("manages categories and shows their product membership", async () => {
    render(<BaleProducts />);
    fireEvent.click(screen.getByTestId("menu-manage-categories"));

    expect(screen.getByText("Product Categories")).toBeInTheDocument();
    expect(screen.getByTestId("text-category-10")).toHaveTextContent("Clothing");
    fireEvent.click(screen.getByTestId("button-expand-category-10"));
    expect(screen.getByTestId("row-cat-product-1")).toHaveTextContent("Adult Shirts");
    expect(screen.getByTestId("row-cat-product-3")).toHaveTextContent("Hidden Pants");

    fireEvent.change(screen.getByTestId("input-new-category"), { target: { value: "Accessories" } });
    fireEvent.click(screen.getByTestId("button-add-category"));
    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenCalledWith("POST", "/api/factory/categories", { name: "Accessories" })
    );
    expect(harness.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Category created" }));
  });

  it("opens product creation and cascade-edits an existing product", async () => {
    render(<BaleProducts />);
    fireEvent.click(screen.getByTestId("button-create-product"));
    expect(screen.getByTestId("create-product-dialog")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("button-edit-product-1"));
    expect(screen.getByRole("heading", { name: "Edit Product" })).toBeInTheDocument();
    expect(screen.getByTestId("input-edit-product-name")).toHaveValue("Adult Shirts");
    fireEvent.change(screen.getByTestId("input-edit-product-name"), { target: { value: "Adult Shirts Premium" } });
    fireEvent.click(screen.getByTestId("button-label-color-none"));
    fireEvent.click(screen.getByTestId("button-save-edit-product"));

    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenCalledWith(
        "POST",
        "/api/factory/bale-products/1/cascade-update",
        expect.objectContaining({
          name: "Adult Shirts Premium",
          labelDesignColor: null,
        })
      )
    );
    expect(harness.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Product updated", description: "4 bale(s) also updated" })
    );
  });

  it("saves a selling price without resending null color, unchanged weight, category or grade", async () => {
    render(<BaleProducts />);
    fireEvent.click(screen.getByTestId("button-edit-product-2"));
    expect(screen.queryByTestId("input-edit-product-production-price")).toBeNull();
    expect(screen.getByTestId("input-edit-product-selling-price")).toHaveValue("");

    fireEvent.change(screen.getByTestId("input-edit-product-selling-price"), {
      target: { value: "94.35" },
    });
    fireEvent.click(screen.getByTestId("button-save-edit-product"));

    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenCalledWith("POST", "/api/factory/bale-products/2/cascade-update", {
        sellingPrice: "94.35",
      })
    );
    expect(harness.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Product updated" }));
  });

  it("clears an existing selling price to zero without changing unrelated product fields", async () => {
    render(<BaleProducts />);
    fireEvent.click(screen.getByTestId("button-edit-product-1"));
    fireEvent.change(screen.getByTestId("input-edit-product-selling-price"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("button-save-edit-product"));

    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenCalledWith("POST", "/api/factory/bale-products/1/cascade-update", {
        sellingPrice: "0",
      })
    );
  });

  it("shows and restores hidden products from the hidden-products filter", async () => {
    render(<BaleProducts />);
    fireEvent.click(screen.getByTestId("menu-filter-hidden"));
    expect(screen.getByTestId("row-hidden-product-3")).toHaveTextContent("Hidden Pants");
    fireEvent.click(screen.getByTestId("button-unhide-product-3"));

    await waitFor(() =>
      expect(harness.apiRequest).toHaveBeenCalledWith("POST", "/api/factory/bale-products/bulk-toggle-active", {
        ids: [3],
        active: true,
      })
    );
    expect(harness.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Products unhidden", description: "1 product(s) updated." })
    );
  });
});
