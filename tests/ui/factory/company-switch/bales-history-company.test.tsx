/**
 * Bales history (useBalesHistoryModel) only exposes Factory permissions that
 * name the selected company, never shows the previous company's page of bales
 * while the new company's loads, forgets selected bales and the open
 * return-to-stock bale on a company switch, and looks up a bale's order
 * afresh under the new company.
 *
 * Replaces the source-text checks in the old
 * tests/factory-unification-permission-cache-followup.test.ts:
 *   - "keeps bale-history permissions, pagination and order lookups scoped"
 *     (company-scoped my-access, `scopedAccess`, company-keyed order-info
 *     lookup, no `placeholderData: (prev) => prev`, `setSelectedIds(new Set())`).
 */
import { defined } from "@shared/defined";
import { act, cleanup, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useBalesHistoryModel } from "@/pages/factory/baleshistory/useBalesHistoryModel";
import type { BaleRow, BalesPage } from "@/pages/factory/baleshistory/useBalesHistoryModelTypes";
import {
  COMPANY_A,
  COMPANY_B,
  fullAccessFor,
  perCompany,
  renderHookWithCompanySwitch,
  type CompanySwitchOptions,
} from "./companySwitchHarness";

const BALES = "/api/factory/bales";
const ORDER_INFO = "/api/factory/bales/:id/order-info";

function row(id: number, reference: string): BaleRow {
  return {
    bale: {
      id,
      referenceNumber: reference,
      baleCode: `B-${id}`,
      productName: "LADY DRESS",
      quantity: 1,
      weightKg: "45",
      status: "IN_STOCK",
      stockEntryDate: new Date().toLocaleDateString("en-CA"),
    },
    product: { name: "LADY DRESS", articleCode: "HMD-101", sellingPrice: "30" },
    mixBatch: null,
    lastPrintedAt: null,
  };
}
const page = (items: BaleRow[]): BalesPage => ({ items, total: items.length, page: 1, limit: 100, totalPages: 1 });

function mount(options: CompanySwitchOptions = {}) {
  return renderHookWithCompanySwitch(() => useBalesHistoryModel(), {
    route: "/factory/bales-history",
    ...options,
    api: (api, server) => {
      api.get(
        BALES,
        perCompany(server, { [COMPANY_A]: page([row(1, "A-REF-1")]), [COMPANY_B]: page([row(1, "B-REF-1")]) })
      );
      api.get(
        ORDER_INFO,
        perCompany(server, { [COMPANY_A]: { orderNumber: "A-ORDER" }, [COMPANY_B]: { orderNumber: "B-ORDER" } })
      );
      options.api?.(api, server);
    },
  });
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

afterEach(() => cleanup());

describe("Bales history permissions", () => {
  it("exposes no permissions until the access answer names the selected company", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { api, result } = mount({
      access: (companyId) => async () => {
        await gate;
        return fullAccessFor(companyId);
      },
    });
    await waitFor(() => expect(api.callsTo("GET", "/api/factory/my-access")).not.toHaveLength(0));
    expect(result.current.myAccess).toBeUndefined();
    await act(async () => release());
    await waitFor(() => expect(result.current.myAccess).toMatchObject({ companyId: COMPANY_A, fullAccess: true }));
  });

  it("ignores an access answer for another company", async () => {
    const { api, result } = mount({ access: () => fullAccessFor(999) });
    await waitFor(() => expect(api.callsTo("GET", "/api/factory/my-access")).not.toHaveLength(0));
    await waitFor(() => expect(result.current.balesData).not.toBeNull());
    await settle();
    expect(result.current.myAccess).toBeUndefined();
  });
});

describe("Bales history on a company switch", () => {
  it("drops company A's bales and selection, then shows company B's page", async () => {
    const { api, result, switchCompany } = mount();
    await waitFor(() => expect(result.current.balesData?.[0].bale.referenceNumber).toBe("A-REF-1"));
    await waitFor(() => expect(result.current.myAccess?.companyId).toBe(COMPANY_A));
    act(() => result.current.setSelectedIds(new Set([1])));
    act(() => result.current.balesPager.onPageChange(3));
    expect(result.current.selectedIds.size).toBe(1);
    const listReads = api.callsTo("GET", BALES).length;

    switchCompany();
    // Nothing of company A's stays on screen while B loads: no previous page as placeholder.
    expect(result.current.balesData?.[0]?.bale.referenceNumber).not.toBe("A-REF-1");
    expect(result.current.selectedIds.size).toBe(0);
    expect(result.current.balesPager.page).toBe(1);
    expect(result.current.myAccess?.companyId).not.toBe(COMPANY_A);

    await waitFor(() => expect(result.current.balesData?.[0].bale.referenceNumber).toBe("B-REF-1"));
    await waitFor(() => expect(result.current.myAccess?.companyId).toBe(COMPANY_B));
    expect(api.callsTo("GET", BALES).length).toBeGreaterThan(listReads);
    expect(new URLSearchParams(api.callsTo("GET", BALES).at(-1)?.query).get("page")).toBe("1");
  });

  it("closes the return-to-stock bale and looks up its order again under the new company", async () => {
    const { api, result, switchCompany } = mount();
    await waitFor(() => expect(result.current.balesData).toHaveLength(1));
    const bale = defined(result.current.balesData, "result.current.balesData")[0];
    act(() => result.current.setReturnToStockBale(bale));
    await waitFor(() => expect(result.current.returnToStockOrderInfo).toEqual({ orderNumber: "A-ORDER" }));
    expect(api.callsTo("GET", ORDER_INFO)).toHaveLength(1);

    switchCompany();
    expect(result.current.returnToStockBale).toBeNull();
    expect(result.current.returnToStockOrderInfo).not.toEqual({ orderNumber: "A-ORDER" });

    // The same bale id under company B is a different bale: its order is read again.
    await waitFor(() => expect(result.current.balesData?.[0].bale.referenceNumber).toBe("B-REF-1"));
    act(() => result.current.setReturnToStockBale(defined(result.current.balesData, "result.current.balesData")[0]));
    await waitFor(() => expect(result.current.returnToStockOrderInfo).toEqual({ orderNumber: "B-ORDER" }));
    expect(api.callsTo("GET", ORDER_INFO)).toHaveLength(2);
  });
});
