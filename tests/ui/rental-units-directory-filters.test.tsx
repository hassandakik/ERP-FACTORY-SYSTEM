/**
 * Factory and ERP rental units directories share the Properties page. Header
 * rules run over the complete company unit list (owned units, the company's own
 * internal warehouse leases and shops shared in from other companies):
 *   - location-group rows follow their units and, on Factory Shops, show the
 *     visible count against the unfiltered group size;
 *   - internal-lease rows filter like any other row and stay manageable;
 *   - shared rows filter but are never selectable for bulk payment;
 *   - Outstanding, Prepaid Credit and every other money column are not rules;
 *   - KPI cards keep the full directory.
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import PropertyRentalPage from "@/pages/properties/PropertyRentalPage";
import type { Contract, Unit } from "@/pages/properties/property-rental/types";
import { renderPage } from "./pageHarness";

function contract(id: number, tenantName: string, extra: Partial<Contract> = {}): Contract {
  return {
    id,
    unitId: id,
    tenantName,
    guaranteePeriod: null,
    guaranteeAmount: "100",
    guaranteePostedAmount: null,
    rentalAmount: "200",
    startDate: "2026-01-01",
    status: "ACTIVE",
    notes: null,
    statementNote: null,
    guaranteePostedToStatement: false,
    isInternal: false,
    currency: "USD",
    ...extra,
  };
}

function unit(id: number, unitNumber: string, locationGroup: string, extra: Partial<Unit> = {}): Unit {
  return {
    id,
    unitType: "SHOP",
    locationGroup,
    unitNumber,
    size: null,
    dimensions: null,
    notes: null,
    contract: null,
    outstanding: null,
    prepaidCredit: null,
    isShared: false,
    ...extra,
  };
}

const shops: Unit[] = [
  unit(1, "M1", "Market", { contract: contract(11, "Alpha Traders"), outstanding: 0, prepaidCredit: 50 }),
  unit(2, "M2", "Market", { contract: contract(12, "Beta Stores"), outstanding: 120 }),
  unit(3, "M3", "Market"),
  unit(4, "W1", "Yard", {
    unitType: "WAREHOUSE",
    contract: contract(14, "Factory Own Use", { isInternal: true }),
    outstanding: 0,
  }),
  unit(5, "S1", "Mall", {
    contract: contract(15, "Alpha Traders", { linkedCompanyId: 3 }),
    outstanding: 30,
    isShared: true,
    ownerCompanyName: "Sister Co",
  }),
];

function renderDirectory(module: "FACTORY" | "ERP", unitType: "SHOP" | "WAREHOUSE", rows: Unit[]) {
  const apiBase = module === "FACTORY" ? "/api/factory/rental" : "/api/erp/rental";
  return renderPage(<PropertyRentalPage rentalModule={module} unitType={unitType} testIdPrefix="t" />, {
    company: { id: 3, code: "C3", name: "Company Three", companyType: module === "FACTORY" ? "factory" : "erp" },
    appMode: module === "FACTORY" ? "factory" : "erp",
    api: (fake) => fake.get(`${apiBase}/units`, rows).get(`${apiBase}/cash-accounts`, []),
  });
}

async function keepOnly(page: ReturnType<typeof renderPage>, field: string, label: string, value: string) {
  await page.user.click(screen.getByTestId(`t-header-desktop-${field}`));
  const picker = await screen.findByRole("dialog", { name: `${label} column filter` });
  await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await page.user.click(await within(picker).findByRole("checkbox", { name: value }));
  await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
}

function groupHeader(name: string) {
  return screen.queryByText(name, { selector: "span" })?.closest("tr") ?? null;
}

describe("Factory and ERP rental units directory column filters", () => {
  it("Factory Shops: offers no money rules; a group shows its visible count against its full size", async () => {
    const page = renderDirectory("FACTORY", "SHOP", shops);
    await screen.findByTestId("row-unit-1");
    for (const field of ["unit", "dimensions", "tenant"]) {
      expect(screen.getByTestId(`t-header-desktop-${field}`)).toBeInTheDocument();
    }
    for (const field of ["outstanding", "prepaidCredit", "prepaid", "rent", "guarantee", "scheduled"]) {
      expect(screen.queryByTestId(`t-header-desktop-${field}`)).toBeNull();
    }
    expect(screen.getByRole("columnheader", { name: "Prepaid Credit" })).toBeInTheDocument();
    expect(groupHeader("Market")).toHaveTextContent("3 units");
    const unitsCard = screen.getByTestId("stat-t-total-units").textContent;
    const creditCard = screen.getByTestId("stat-t-total-credit").textContent;

    await keepOnly(page, "unit", "Unit", "M2");

    await waitFor(() => expect(screen.queryByTestId("row-unit-1")).toBeNull());
    expect(screen.getByTestId("row-unit-2")).toBeInTheDocument();
    expect(groupHeader("Market")).toHaveTextContent("1 of 3 units");
    expect(groupHeader("Yard")).toBeNull();
    expect(groupHeader("Mall")).toBeNull();
    expect(screen.getByText(/Showing 1 of 5 units/)).toBeInTheDocument();
    expect(screen.getByTestId("stat-t-total-units").textContent).toBe(unitsCard);
    expect(screen.getByTestId("stat-t-total-credit").textContent).toBe(creditCard);
    expect(page.writes()).toEqual([]);
  });

  it("Factory Shops: a shared row filters with its tenant but is never selected for bulk payment", async () => {
    const page = renderDirectory("FACTORY", "SHOP", shops);
    await screen.findByTestId("row-unit-5");

    await keepOnly(page, "tenant", "Tenant", "Alpha Traders");

    await waitFor(() => expect(screen.queryByTestId("row-unit-2")).toBeNull());
    expect(screen.getByTestId("row-unit-1")).toBeInTheDocument();
    expect(within(screen.getByTestId("row-unit-5")).getByText("Shared")).toBeInTheDocument();
    expect(screen.queryByTestId("checkbox-unit-5")).toBeNull();
    expect(groupHeader("Mall")).toHaveTextContent("1 of 1 unit");

    await page.user.click(screen.getByTestId("checkbox-t-select-all"));
    expect(screen.getByTestId("checkbox-unit-1")).toBeChecked();
    expect(screen.getByTestId("button-t-bulk-pay")).toHaveTextContent("1");
    expect(page.writes()).toEqual([]);
  });

  it("Factory Shops: an internal-lease row filters as a manageable row and hidden rows leave the selection", async () => {
    const page = renderDirectory("FACTORY", "SHOP", shops);
    await screen.findByTestId("row-unit-4");
    await page.user.click(screen.getByTestId("checkbox-unit-1"));
    expect(screen.getByTestId("checkbox-unit-1")).toBeChecked();

    await keepOnly(page, "tenant", "Tenant", "Factory Own Use");

    await waitFor(() => expect(screen.queryByTestId("row-unit-1")).toBeNull());
    const internalRow = screen.getByTestId("row-unit-4");
    expect(within(internalRow).getByText("Internal")).toBeInTheDocument();
    expect(screen.getByTestId("checkbox-unit-4")).not.toBeChecked();
    expect(screen.getByTestId(`button-delete-unit-4`)).toBeInTheDocument();
    expect(screen.queryByTestId("button-t-bulk-pay")).toBeNull();
    expect(groupHeader("Yard")).toHaveTextContent("1 of 1 unit");
    expect(page.writes()).toEqual([]);
  });

  it("ERP Warehouses: Prepaid Credit is not a rule and a vacancy rule keeps only blank-tenant rows", async () => {
    const warehouses = shops
      .filter((u) => !u.isShared)
      .map((u) => ({ ...u, unitType: "WAREHOUSE", locationGroup: u.id === 4 ? "Yard" : "Depot" }));
    const page = renderDirectory("ERP", "WAREHOUSE", warehouses);
    await screen.findByTestId("row-unit-3");
    expect(screen.getByRole("columnheader", { name: "Prepaid Credit" })).toBeInTheDocument();
    expect(screen.queryByTestId("t-header-desktop-prepaidCredit")).toBeNull();
    expect(groupHeader("Depot")).not.toHaveTextContent(/units?$/);
    const creditCard = screen.getByTestId("stat-t-total-credit").textContent;

    await keepOnly(page, "tenant", "Tenant", "(Blanks)");

    await waitFor(() => expect(screen.queryByTestId("row-unit-1")).toBeNull());
    expect(screen.getByTestId("row-unit-3")).toBeInTheDocument();
    expect(screen.queryByTestId("row-unit-4")).toBeNull();
    expect(screen.getByTestId("checkbox-t-select-all")).not.toBeChecked();
    expect(screen.getByTestId("stat-t-total-credit").textContent).toBe(creditCard);
    expect(page.writes()).toEqual([]);
  });

  it("ERP Shops: an internal warehouse lease filters by unit alongside the shops", async () => {
    const page = renderDirectory("ERP", "SHOP", shops);
    await screen.findByTestId("row-unit-4");

    await keepOnly(page, "unit", "Unit", "W1");

    await waitFor(() => expect(screen.queryByTestId("row-unit-2")).toBeNull());
    expect(within(screen.getByTestId("row-unit-4")).getByText("Internal")).toBeInTheDocument();
    expect(screen.getByTestId("checkbox-unit-4")).toBeInTheDocument();
    expect(groupHeader("Market")).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
