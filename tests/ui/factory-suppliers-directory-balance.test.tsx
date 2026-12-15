/**
 * The Factory supplier directory card shows each supplier's settlement balance
 * by one rule, whatever the supplier: the USD equivalent of the inside
 * statement's pools, negative and red when we owe them, green when they owe
 * us, and a missing-rate prompt instead of a number when a pool has no Factory
 * Settings rate. (That the card equals the inside statement and the Net
 * Position is exercised over HTTP in tests/factory-supplier-settlement-directory-route.test.ts.)
 */
import React from "react";
import { cleanup, screen } from "@testing-library/react";
import { renderWithTestUsdCurrency as render } from "./testCurrencyProvider";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/pages/factory/factory-suppliers/FactorySuppliersDialogBundle", () => ({
  FactorySuppliersDialogBundle: () => null,
}));

import { FactorySuppliersDirectory } from "@/pages/factory/factory-suppliers/FactorySuppliersDirectory";
import type { SuppliersModel } from "@/pages/factory/factory-suppliers/FactorySuppliersDirectoryMetric";
import type { SupplierWithBalance } from "@/pages/factory/factory-suppliers/factorySupplierTypes";

const supplier = (
  id: number,
  name: string,
  usdEquivalentBalance: string | null,
  extra: Partial<SupplierWithBalance> = {}
) =>
  ({
    id,
    name,
    isActive: true,
    isBroker: false,
    parentId: null,
    totalKg: "1000",
    totalContainers: 1,
    pendingContainers: 0,
    usdEquivalentBalance,
    usdEquivalentMissingRates: [],
    settlementBalances: [],
    ...extra,
  }) as SupplierWithBalance;

type MutationKey = "deactivateMutation" | "makeBrokerMutation" | "permanentDeleteMutation" | "reactivateMutation";
/** What the directory card reads (its dialogs are mocked out); mutations are idle. */
type DirectoryModel = Partial<Omit<SuppliersModel, MutationKey>> & {
  [K in MutationKey]: Pick<SuppliersModel[K], "mutate" | "isPending">;
};

function model(suppliers: SupplierWithBalance[]): SuppliersModel {
  const idle = () => ({ mutate: vi.fn(), isPending: false });
  // The Select shows no option for an unrecognised filter value.
  const unlistedFilter: string = "active";
  const values: DirectoryModel = {
    filteredTopLevel: suppliers,
    subAccountsByParent: {},
    isLoading: false,
    brokerCount: 0,
    standaloneCount: suppliers.length,
    totalContainers: suppliers.length,
    totalUsdOwed: 0,
    totalUsdOverpaid: 0,
    unpricedSupplierCount: 0,
    activeFilter: unlistedFilter as DirectoryModel["activeFilter"],
    listIncludeOtw: true,
    canCreateSupplier: false,
    canChangeExistingRecords: false,
    canRecordFxTransfer: false,
    today: "2026-12-02",
    formatDate: (value: string) => value,
    formatKg: (value: string) => value,
    deactivateMutation: idle(),
    makeBrokerMutation: idle(),
    permanentDeleteMutation: idle(),
    reactivateMutation: idle(),
    resetForm: vi.fn(),
    setActiveFilter: vi.fn(),
    setBulkFxBrokerId: vi.fn(),
    setBulkFxBrokerName: vi.fn(),
    setBulkFxForm: vi.fn(),
    setBulkFxOpen: vi.fn(),
    setBulkFxPreview: vi.fn(),
    setCreateOpen: vi.fn(),
    setCreateSubAccountParentId: vi.fn(),
    setEditingSupplier: vi.fn(),
    setFormData: vi.fn(),
    setFormRole: vi.fn(),
    setFxConversionForm: vi.fn(),
    setFxConversionOpen: vi.fn(),
    setFxSourceType: vi.fn(),
    setListIncludeOtw: vi.fn(),
    setParentViewSupplierId: vi.fn(),
    setPendingDelete: vi.fn(),
    setStatementSupplierId: vi.fn(),
    wrapAdminAction: vi.fn(),
  };
  return values as SuppliersModel;
}

afterEach(() => cleanup());

describe("Factory supplier directory balance", () => {
  it("shows what we owe in red as a negative, what they owe us in green, and asks for missing rates", () => {
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { queryFn: () => new Promise(() => undefined) } } })}
      >
        <FactorySuppliersDirectory
          model={
            model([
              supplier(1, "Owed Supplier", "41627.10"),
              supplier(2, "Overpaid Supplier", "-250.50"),
              supplier(3, "Settled Supplier", "0.004"),
              supplier(4, "Unpriced Supplier", null, { usdEquivalentMissingRates: ["GBP"] }),
            ])
          }
        />
      </QueryClientProvider>
    );

    const owed = screen.getByTestId("text-directory-usd-equivalent-1");
    expect(owed).toHaveTextContent("-$41,627.10");
    expect(owed).toHaveClass("text-destructive-soft-foreground");
    expect(screen.getByTestId("supplier-directory-balance-1")).toHaveTextContent("You owe this supplier");

    const overpaid = screen.getByTestId("text-directory-usd-equivalent-2");
    expect(overpaid).toHaveTextContent("$250.50");
    expect(overpaid).not.toHaveTextContent("-");
    expect(overpaid).toHaveClass("text-success-soft-foreground");
    expect(screen.getByTestId("supplier-directory-balance-2")).toHaveTextContent("This supplier owes you");

    expect(screen.getByTestId("text-directory-usd-equivalent-3")).toHaveTextContent("$0.00");
    expect(screen.getByTestId("supplier-directory-balance-4")).toHaveTextContent(
      "Set FX rate for GBP in Factory Settings"
    );
  });
});
