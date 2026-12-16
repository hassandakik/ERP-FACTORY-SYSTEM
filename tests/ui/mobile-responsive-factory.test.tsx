import React, { createRef } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  FactoryMobileActionBar,
  FactoryMobileHeader,
  FactoryMobileHeaderActions,
  FactoryMobilePage,
  FactoryMobileScannerPanel,
  FactoryMobileStatus,
  FactoryMobileWorkflowGrid,
} from "@/components/ui/factory-mobile";
import { StockEntryScanner } from "@/pages/factory/bale-stock-entry/StockEntryScanner";
import type { FactoryBaleProduct, Location } from "@shared/schema";
import type { CartItem } from "@/pages/factory/bale-stock-entry/StockEntryCartTable";
import { renderWithProviders } from "./helpers";
import { pageState, resetPageState, stubFetchRoutes } from "./pageMocks";

vi.mock("wouter", async () => (await import("./pageMocks")).wouterMock);
vi.mock("@/contexts/AppModeContext", async () => (await import("./pageMocks")).appModeMock);
vi.mock("@/contexts/CompanyContext", async () => (await import("./pageMocks")).companyMock);
vi.mock("@/contexts/CurrencyContext", async () => (await import("./pageMocks")).currencyMock);
vi.mock("@/contexts/DateFormatContext", async () => (await import("./pageMocks")).dateFormatMock);
vi.mock("@/contexts/ConnectivityContext", async () => (await import("./pageMocks")).connectivityMock);
vi.mock("@/contexts/LocationContext", async () => (await import("./pageMocks")).locationContextMock);
vi.mock("@/contexts/CursorNavContext", async () => (await import("./pageMocks")).cursorNavMock);

const layout = vi.hoisted(() => ({ phone: false }));
vi.mock("@/hooks/use-erp-phone-layout", () => ({ useErpPhoneLayout: () => layout.phone }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
// The Factory shell's heavy children; the workspace landmark is what is checked.
vi.mock("@/components/FactorySidebar", () => ({ FactorySidebar: () => null }));
vi.mock("@/components/FactoryRoutes", () => ({ FactoryRoutes: () => <div data-testid="factory-routes" /> }));
vi.mock("@/components/AppTopBar", () => ({ AppTopBar: () => null }));
vi.mock("@/components/OfflineBanner", () => ({ OfflineBanner: () => null }));
vi.mock("@/components/DailyRateModal", () => ({ DailyRateModal: () => null }));
vi.mock("@/components/CommandPalette", () => ({ CommandPalette: () => null }));
vi.mock("@/components/FactoryMhdViewToggle", () => ({ FactoryMhdViewToggle: () => null }));

/** Phase 7 contract for the Factory phone workflows, checked on rendered output. */
beforeEach(() => {
  layout.phone = false;
  resetPageState();
  pageState.appMode = "factory";
  pageState.companyType = "factory";
  stubFetchRoutes();
});
afterEach(cleanup);

describe("Mobile responsiveness Phase 7 Factory workflows", () => {
  it("renders the Factory mobile workflow primitives with their landmarks", () => {
    render(
      <FactoryMobilePage data-testid="page">
        <FactoryMobileHeader data-testid="header">
          <h1>Bale Stock Entry</h1>
          <FactoryMobileHeaderActions data-testid="actions">
            <button type="button">Print Settings</button>
          </FactoryMobileHeaderActions>
        </FactoryMobileHeader>
        <FactoryMobileWorkflowGrid data-testid="workflow">
          <FactoryMobileScannerPanel data-testid="scanner">
            <input aria-label="Scan" />
          </FactoryMobileScannerPanel>
          <FactoryMobileStatus data-testid="status">Ready</FactoryMobileStatus>
        </FactoryMobileWorkflowGrid>
        <FactoryMobileActionBar data-testid="bar">
          <button type="button">Confirm</button>
        </FactoryMobileActionBar>
      </FactoryMobilePage>
    );

    expect(screen.getByTestId("page")).toHaveAttribute("data-factory-mobile-page", "true");
    expect(screen.getByTestId("header")).toHaveAttribute("data-factory-mobile-header", "true");
    expect(screen.getByTestId("actions")).toHaveAttribute("data-factory-mobile-actions", "true");
    expect(screen.getByTestId("workflow")).toHaveAttribute("data-factory-mobile-workflow", "true");
    expect(screen.getByTestId("scanner")).toHaveAttribute("data-factory-mobile-scanner", "true");
    expect(screen.getByTestId("status")).toHaveAttribute("data-factory-mobile-status", "true");
    const bar = screen.getByTestId("bar");
    expect(bar).toHaveAttribute("data-factory-mobile-action-bar", "true");
    // The action bar stays above the home indicator and the page leaves room for it.
    expect(bar.className).toContain("env(safe-area-inset-bottom)");
    expect(screen.getByTestId("page").className).toContain("env(safe-area-inset-bottom)");
    expect(screen.getByTestId("actions").className).toMatch(/min-\[360px\]:grid-cols-2/);
  });

  it("keeps phone containment and touch floors on the Factory workspace", async () => {
    const { FactoryShell } = await import("@/app/FactoryShell");
    renderWithProviders(
      <FactoryShell
        user={{ id: "u1", username: "owner", role: "Admin" }}
        myAccess={undefined}
        factoryDefaultPage="/factory"
        handleLogout={vi.fn()}
        leaveConfirmDialog={null}
      />
    );
    const workspace = await screen.findByRole("main", { name: "Factory and inventory workspace" });
    expect(workspace).toHaveAttribute("data-factory-workspace", "true");
    const classes = workspace.className.split(/\s+/);
    for (const token of [
      "max-sm:[&_button]:min-h-11",
      "max-sm:[&_input]:min-h-11",
      "max-sm:[&_input]:text-base",
      "[&_form]:max-w-full",
      "**:data-mobile-data-list:max-w-full",
    ]) {
      expect(classes).toContain(token);
    }
    expect(screen.getByTestId("factory-routes")).toBeInTheDocument();
  });

  it("mounts bale stock entry on the Factory mobile page with its section tabs", async () => {
    const { default: BaleStockEntry } = await import("@/pages/factory/bale-stock-entry/BaleStockEntry");
    renderWithProviders(<BaleStockEntry />);

    expect(await screen.findByTestId("tab-stock-entry")).toBeInTheDocument();
    expect(screen.getByTestId("tab-ground-scan")).toBeInTheDocument();
    expect(document.querySelector("[data-factory-mobile-page]")).not.toBeNull();
    expect(screen.getByRole("tablist", { name: "Bale stock entry sections" })).toBeInTheDocument();
    expect(document.querySelector("[data-factory-daily-summary]")).not.toBeNull();
  });

  it("makes the scanner an accessible combobox with a keyboard-driven listbox", () => {
    const onSelectProduct = vi.fn();
    const onScanKeyDown = vi.fn();
    const products: Pick<FactoryBaleProduct, "id" | "articleCode" | "name">[] = [
      { id: 1, articleCode: "A1", name: "Alpha" },
      { id: 2, articleCode: "B2", name: "Beta" },
    ];
    render(
      <StockEntryScanner
        scanRef={createRef<HTMLInputElement>()}
        scanInput="a"
        onScanInputChange={vi.fn()}
        onScanKeyDown={onScanKeyDown}
        scanError="No product matches that code"
        showDropdown
        onCameraScan={vi.fn()}
        filteredProducts={products as FactoryBaleProduct[]}
        onSelectProduct={onSelectProduct}
      />
    );

    const input = screen.getByRole("combobox");
    expect(input).toHaveAttribute("aria-autocomplete", "list");
    expect(input).toHaveAttribute("aria-expanded", "true");
    const listbox = screen.getByRole("listbox");
    expect(input).toHaveAttribute("aria-controls", listbox.id);
    const options = within(listbox).getAllByRole("option");
    expect(options).toHaveLength(2);
    for (const option of options) expect(option).toHaveAttribute("type", "button");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveAttribute("aria-activedescendant", options[0].id);
    fireEvent.click(options[1]);
    expect(onSelectProduct).toHaveBeenCalledWith(products[1]);
    expect(input).toHaveAttribute("enterkeyhint", "done");
    // The scan error is a status line tied to the input.
    const status = document.querySelector("[data-factory-mobile-status]") as HTMLElement;
    expect(status).toHaveTextContent("No product matches that code");
    expect(input.getAttribute("aria-describedby") ?? "").toContain(status.id);
  });

  it("keeps the stock-entry cart's card list on landscape phones and the table on desktop", async () => {
    const { StockEntryCart } = await import("@/pages/factory/bale-stock-entry/StockEntryCart");
    // The cart reads only the product's id, article code and name.
    const shirts: Pick<FactoryBaleProduct, "id" | "articleCode" | "name"> = {
      id: 5,
      articleCode: "HMD5",
      name: "Shirts",
    };
    const cart: CartItem[] = [
      {
        productId: 5,
        product: shirts as FactoryBaleProduct,
        qty: 2,
        weightPerBaleKg: 40,
        finalizedBy: null,
        overrideLogoId: null,
      },
    ];
    const props = {
      cart,
      workers: [],
      workerCategoryFilter: "all",
      onUpdateQty: vi.fn(),
      onSetQty: vi.fn(),
      onUpdateWeight: vi.fn(),
      onRemoveItem: vi.fn(),
      onAssignWorker: vi.fn(),
      onSetLogoOverride: vi.fn(),
      allCustomers: [],
      logoPickerOpen: null,
      onLogoPickerOpenChange: vi.fn(),
      filteredWorkers: [],
    };

    // A landscape phone is wider than md, yet it gets the card list with phone keyboards.
    layout.phone = true;
    const phone = renderWithProviders(<StockEntryCart {...props} />);
    const card = screen.getByTestId("card-cart-5");
    expect(card.closest(".phone-land\\:block")).toHaveClass("md:hidden");
    expect(screen.getByTestId("input-qty-5-mobile")).toHaveAttribute("inputMode", "numeric");
    expect(screen.getByTestId("input-weight-5-mobile")).toHaveAttribute("inputMode", "decimal");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    phone.unmount();

    layout.phone = false;
    renderWithProviders(<StockEntryCart {...props} />);
    const table = screen.getByRole("table");
    expect(table.closest(".stock-entry-desktop-table")).toHaveClass("md:block", "phone-land:hidden");
    expect(screen.getByRole("region", { name: "Bales ready for stock entry" })).toContainElement(table);
    expect(screen.queryByTestId("card-cart-5")).not.toBeInTheDocument();
  });

  it("puts the stock-entry confirmation in the Factory mobile action bar", async () => {
    const { StockEntrySidebar } = await import("@/pages/factory/bale-stock-entry/StockEntrySidebar");
    const onConfirm = vi.fn();
    // The sidebar's location picker reads only each location's id and name.
    const yard: Pick<Location, "id" | "name"> = { id: 3, name: "Yard" };
    const sidebar = (totalQty: number) => (
      <StockEntrySidebar
        {...({
          selectedLocationId: "3",
          onLocationChange: vi.fn(),
          activeLocations: [yard as Location],
          entryDate: "2026-11-01",
          onEntryDateChange: vi.fn(),
          workerCategoryFilter: "all",
          onWorkerCategoryFilterChange: vi.fn(),
          workerCategoryGroups: [],
          selectedCustomerId: "",
          onCustomerIdChange: vi.fn(),
          allCustomers: [],
          totalQty,
          totalKg: totalQty * 40,
          isPending: false,
          onConfirm,
        } satisfies React.ComponentProps<typeof StockEntrySidebar>)}
      />
    );
    const { rerender } = renderWithProviders(sidebar(0));
    const confirm = screen.getByTestId("button-confirm-stock-entry");
    expect(confirm.closest("[data-factory-mobile-action-bar]")).not.toBeNull();
    expect(confirm).toBeDisabled();
    rerender(sidebar(2));
    fireEvent.click(screen.getByTestId("button-confirm-stock-entry"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("keeps shared Factory layout primitives free from business behaviour", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    render(
      <FactoryMobilePage>
        <FactoryMobileWorkflowGrid>
          <FactoryMobileScannerPanel>scan</FactoryMobileScannerPanel>
        </FactoryMobileWorkflowGrid>
      </FactoryMobilePage>
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
