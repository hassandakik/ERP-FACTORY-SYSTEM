/** Shared fixtures and mount helpers for the Factory containers screens. */
import React from "react";
import { screen } from "@testing-library/react";
import FactoryContainers from "@/pages/factory/factory-containers/FactoryContainers";
import { ConfirmHost } from "@/components/ConfirmHost";
import type { FactoryContainer, FactorySupplier } from "@shared/schema";
import { renderPage, type RenderedPage, type RenderPageOptions } from "../../pageHarness";

/** A container row as /api/factory/containers serialises it (dates as strings). */
export type ContainerRow = Omit<FactoryContainer, "createdAt" | "updatedAt" | "deletedAt"> & {
  supplierName?: string | null;
  additionalChargesSum?: string | null;
  preRegisteredChargesSum?: string | null;
};

export type SupplierRow = Omit<FactorySupplier, "createdAt" | "updatedAt"> & { createdAt: string; updatedAt: string };

export function supplier(overrides: Partial<SupplierRow> & { id: number; name: string }): SupplierRow {
  return {
    companyId: 1,
    address: null,
    email: null,
    phone: null,
    notes: null,
    parentId: null,
    openingBalance: "0",
    isActive: true,
    contactPerson: null,
    linkedSupplierId: null,
    supplierCategoryId: null,
    isBroker: false,
    currentRawMaterialCostPerKgUsd: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

const EMPTY: Partial<ContainerRow> = {};

export function container(overrides: Partial<ContainerRow> & { id: number; containerNumber: string }): ContainerRow {
  const base = {
    companyId: 1,
    supplierId: null,
    supplierName: null,
    origin: null,
    totalKg: null,
    ratePerKg: null,
    declaredKg: null,
    actualReceivedKg: null,
    finalPayableAmount: null,
    differenceKg: null,
    currencyCode: "USD",
    fxRateToUsd: "1",
    fxRateToUsdImport: null,
    fxRateToUsdOffload: null,
    fxRateSource: "auto",
    fxRateConfirmed: true,
    fxRateDateImport: null,
    fxRateDateOffload: null,
    ratePerKgUsd: null,
    finalPayableAmountUsd: null,
    arrivalDate: null,
    destination: null,
    notes: null,
    status: "PENDING",
    freight: "0",
    freightCurrencyCode: "USD",
    freightAccountId: null,
    freightSupplierId: null,
    freightPaidBy: "supplier",
    freightOwnAccountId: null,
    freightFxRateToUsd: null,
    freightFxRateConfirmed: false,
    freightFxRateDate: null,
    otherCharges: "0",
    otherChargesCurrencyCode: null,
    otherChargesAccountId: null,
    otherChargesSupplierId: null,
    commissionAmount: "0",
    commissionCurrencyCode: "USD",
    commissionAccountId: null,
    commissionSupplierId: null,
    commissionNotes: null,
    commissionFxRateToUsd: null,
    commissionFxRateConfirmed: false,
    commissionFxRateDate: null,
    dutyAmount: "0",
    dutyAccountId: null,
    dutyStatus: "NONE",
    dutyNotes: null,
    preOffloadFreight: null,
    preOffloadFreightCurrencyCode: null,
    preOffloadFreightAccountId: null,
    preOffloadFreightSupplierId: null,
    preOffloadOtherCharges: null,
    preOffloadOtherChargesAccountId: null,
    preOffloadOtherChargesSupplierId: null,
    preOffloadStatus: null,
    preOffloadCommissionAmount: null,
    preOffloadCommissionCurrencyCode: null,
    preOffloadCommissionAccountId: null,
    preOffloadCommissionSupplierId: null,
    preOffloadCommissionNotes: null,
    trackingEnabled: false,
    trackingAutoUpdate: false,
    trackingCarrierHint: null,
    trackingProvider: null,
    trackingLastStatus: null,
    trackingLastLocation: null,
    trackingLastCheckedAt: null,
    trackingLastEventDate: null,
    trackingLastDescription: null,
    trackingError: null,
    trackingChangedAt: null,
    trackingDetectedCarrier: null,
    trackingNextCheckAt: null,
    trackingLastSkipReason: null,
    jsonCargoLastCheckedAt: null,
    jsonCargoTrackingStatus: null,
    jsonCargoError: null,
    otwNote: null,
    otwDocsReceived: false,
  } satisfies Omit<ContainerRow, "id" | "containerNumber">;
  return { ...base, ...EMPTY, ...overrides };
}

export const ATLAS = supplier({ id: 7, name: "Atlas Textiles" });
export const BROKER = supplier({ id: 9, name: "Bravo Brokers", isBroker: true });
export const LINKED = supplier({ id: 11, name: "Linked Mills", parentId: 9 });

export const FREIGHT_ACCOUNT = { id: 501, name: "Freight Payable", isPostingLeaf: true };
export const CHARGES_ACCOUNT = { id: 502, name: "Port Charges", isPostingLeaf: true };

/** Two pending (one EUR), one in transit, one offloaded. */
export const ATLAS_PENDING = container({
  id: 1,
  containerNumber: "MSKU-001",
  supplierId: 7,
  supplierName: "Atlas Textiles",
  origin: "Italy",
  totalKg: "20000.000",
  ratePerKg: "0.500000",
  freight: "1200.00",
  commissionAmount: "300.00",
  commissionSupplierId: 9,
  commissionAccountId: 501,
  commissionNotes: "Agent fee",
  freightAccountId: 501,
  arrivalDate: "2026-11-02",
});
export const ATLAS_EUR = container({
  id: 2,
  containerNumber: "MSKU-002",
  supplierId: 7,
  supplierName: "Atlas Textiles",
  totalKg: "10000.000",
  ratePerKg: "0.400000",
  currencyCode: "EUR",
  fxRateToUsd: "1.10000000",
  status: "IN_TRANSIT",
  otherCharges: "50.00",
  otherChargesAccountId: 999,
});
export const NO_SUPPLIER = container({
  id: 3,
  containerNumber: "TGHU-003",
  totalKg: "5000.000",
  ratePerKg: "1.000000",
  status: "ARRIVED",
  additionalChargesSum: "25",
});
export const OFFLOADED = container({
  id: 4,
  containerNumber: "OOLU-004",
  supplierId: 7,
  supplierName: "Atlas Textiles",
  totalKg: "8000.000",
  ratePerKg: "0.250000",
  status: "OFFLOADED",
});

export const ALL_CONTAINERS = [ATLAS_PENDING, ATLAS_EUR, NO_SUPPLIER, OFFLOADED];

export function openContainers(
  options: RenderPageOptions & { containers?: ContainerRow[] | object } = {}
): RenderedPage {
  const { containers = ALL_CONTAINERS, ...rest } = options;
  // The list filters persist per company in sessionStorage.
  window.sessionStorage.clear();
  return renderPage(
    <>
      <FactoryContainers />
      <ConfirmHost />
    </>,
    {
      appMode: "factory",
      route: "/factory/containers-hub",
      ...rest,
      api: (api) => {
        api.get("/api/factory/containers", containers);
        api.get("/api/factory/suppliers", [ATLAS, BROKER, LINKED]);
        api.get("/api/factory/containers/account-options", [FREIGHT_ACCOUNT, CHARGES_ACCOUNT]);
        api.get("/api/factory/containers/:id/other-charges", []);
        rest.api?.(api);
      },
    }
  );
}

/** Opens the supplier group in the All Containers list. */
export async function expandAtlas(page: RenderedPage) {
  await page.user.click(await screen.findByRole("button", { name: /All Containers/ }));
  await page.user.click(await screen.findByTestId("row-supplier-group-Atlas Textiles"));
}

/** Chooses an option of a select or an account picker, found by its trigger. */
export async function pick(page: RenderedPage, trigger: HTMLElement, option: string) {
  await page.user.click(trigger);
  await page.user.click(await screen.findByRole("option", { name: option }));
}
