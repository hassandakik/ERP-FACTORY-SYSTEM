/**
 * Wipers Re-Entry stays closed until Factory access for the selected company
 * has loaded (and closes again while a newly selected company's access loads),
 * and a company switch discards the cart, cleanup selection and location
 * picked under the previous company.
 *
 * Replaces the source-text checks in the old
 * tests/factory-unification-permission-cache-followup.test.ts:
 *   - "fails closed on Wipers tabs and discards previous-company carts"
 *     (`showWipersReEntry = accessReady && ...`, company-scoped my-access,
 *     `setCart([])`, `setCleanupSelectedIds(new Set())`).
 */
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import WipersReEntry from "@/pages/factory/wipersreentry/WipersReEntry";
import { useWipersReEntryState } from "@/pages/factory/wipersreentry/useWipersReEntryState";
import type { FactoryBaleProduct } from "@shared/schema";
import {
  COMPANY_A,
  COMPANY_B,
  fullAccessFor,
  renderHookWithCompanySwitch,
  renderWithCompanySwitch,
} from "./companySwitchHarness";

const CLOSED = "No Bale Relabeling tabs are available for this user.";

function gatedAccess() {
  const gates = new Map<number, () => void>();
  const waits = new Map<number, Promise<void>>();
  for (const id of [COMPANY_A, COMPANY_B]) waits.set(id, new Promise<void>((resolve) => gates.set(id, resolve)));
  return {
    access: (companyId: number) => async () => {
      await waits.get(companyId);
      return fullAccessFor(companyId);
    },
    open: (companyId: number) => act(async () => gates.get(companyId)?.()),
  };
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

afterEach(() => cleanup());

describe("Wipers Re-Entry access", () => {
  it("shows no Wipers tab until the selected company's access loads, and again after a switch", async () => {
    const gate = gatedAccess();
    const { api, switchCompany } = renderWithCompanySwitch(<WipersReEntry />, {
      route: "/factory/wipers-re-entry",
      access: gate.access,
    });
    await waitFor(() => expect(api.callsTo("GET", "/api/factory/my-access")).not.toHaveLength(0));
    expect(screen.getByText(CLOSED)).toBeInTheDocument();
    expect(screen.queryByTestId("tab-wipers-re-entry")).not.toBeInTheDocument();

    await gate.open(COMPANY_A);
    expect(await screen.findByTestId("tab-wipers-re-entry")).toBeInTheDocument();

    // Company B: company A's access no longer opens the screen.
    switchCompany();
    expect(screen.queryByTestId("tab-wipers-re-entry")).not.toBeInTheDocument();
    expect(screen.getByText(CLOSED)).toBeInTheDocument();
    await gate.open(COMPANY_B);
    expect(await screen.findByTestId("tab-wipers-re-entry")).toBeInTheDocument();
  });

  it("stays closed when the access answer names another company", async () => {
    const { api } = renderWithCompanySwitch(<WipersReEntry />, {
      route: "/factory/wipers-re-entry",
      access: () => fullAccessFor(999),
    });
    await waitFor(() => expect(api.callsTo("GET", "/api/factory/my-access")).not.toHaveLength(0));
    await settle();
    expect(screen.getByText(CLOSED)).toBeInTheDocument();
    expect(screen.queryByTestId("tab-wipers-re-entry")).not.toBeInTheDocument();
    expect(screen.queryByTestId("tab-relabeling")).not.toBeInTheDocument();
  });
});

describe("Wipers Re-Entry drafts on a company switch", () => {
  it("discards the cart, cleanup selection and location chosen under the previous company", async () => {
    const { result, switchCompany } = renderHookWithCompanySwitch(() => useWipersReEntryState(), {
      route: "/factory/wipers-re-entry",
    });
    await waitFor(() => expect(result.current.showWipersReEntry).toBe(true));
    const product = { id: 4, name: "Wipers A", weightPerBaleKg: "30", active: true } as FactoryBaleProduct;
    act(() => {
      result.current.addToCart(product);
      result.current.addToCart(product);
      result.current.toggleCleanupSelect(41);
      result.current.toggleCleanupSelect(42);
      result.current.setSelectedLocationId("3");
    });
    expect(result.current.cart).toEqual([expect.objectContaining({ productId: 4, qty: 2 })]);
    expect(result.current.totalKg).toBe(60);
    expect([...result.current.cleanupSelectedIds]).toEqual([41, 42]);
    expect(result.current.selectedLocationId).toBe("3");

    switchCompany();
    expect(result.current.cart).toEqual([]);
    expect(result.current.totalQty).toBe(0);
    expect(result.current.cleanupSelectedIds.size).toBe(0);
    expect(result.current.selectedLocationId).toBe("");
  });
});
