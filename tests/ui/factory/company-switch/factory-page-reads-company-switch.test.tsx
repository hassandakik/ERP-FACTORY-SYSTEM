/**
 * Factory screens re-read their company data when the selected company
 * changes: each listed read is requested again after the switch (answered by
 * the new company's server session) instead of being served from the previous
 * company's cache, and where the screen shows the rows, company A's rows give
 * way to company B's.
 *
 * Replaces the source-text checks in the old
 * tests/factory-unification-permission-cache-followup.test.ts:
 *   - "scopes FactoryOpeningBalanceEdit.tsx reads" (raw-stock/opening-balance, suppliers)
 *   - "scopes FactoryMixOptimizer.tsx reads" (bale-products?profile=picker, suppliers)
 *   - "scopes FactoryStockBaleList.tsx reads" (bale-stock-list)
 *   - "scopes WasteDispatch reads" (waste-dispatch/summary, waste-dispatch/history-summary)
 *   - "isolate dispatch batch detail, invoice preview and audit by selected company"
 *   - "uses URL-first company-specific keys without using URL parameters as
 *     authorization": the requests below go to the plain endpoint URL (no
 *     company id in the path or query); only the server session decides the
 *     company, and the client still refetches per company.
 * "scopes FactoryStatusBuilder.tsx reads" is covered in
 * status-builder-company-switch.test.tsx.
 */
import React from "react";
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import FactoryOpeningBalanceEdit from "@/pages/factory/opening-balance-edit/FactoryOpeningBalanceEdit";
import FactoryMixOptimizer from "@/pages/factory/production-intel-hub/FactoryMixOptimizer";
import FactoryStockBaleList from "@/pages/factory/FactoryStockBaleList";
import WasteDispatchOptimized from "@/pages/factory/WasteDispatchOptimized";
import { useFactoryDispatchBatchDetailState } from "@/pages/factory/factorydispatchbatchdetail/useFactoryDispatchBatchDetailState";
import type { FakeApi, FakeHandler } from "../../fakeApi";
import {
  COMPANY_A,
  COMPANY_B,
  perCompany,
  renderHookWithCompanySwitch,
  renderWithCompanySwitch,
  type FakeServer,
} from "./companySwitchHarness";

type Read = { path: string; a: FakeHandler; b: FakeHandler };

interface Case {
  name: string;
  ui: React.ReactElement;
  route: string;
  path?: string;
  reads: Read[];
  shownA?: () => void;
  shownB?: () => void;
}

const supplier = (name: string) => [{ id: 1, name, parentId: null }];
const onePage = { page: 1, limit: 25, total: 1, totalPages: 1 };
const wasteSummary = (productName: string) => ({
  groups: [
    { productId: 1, productName, categoryName: "Garbage", baleCount: 1, totalWeight: 40, totalCost: 20, avgRate: 0.5 },
  ],
  pagination: onePage,
  totals: { bales: 1, weight: 40, cost: 20 },
});
const wasteHistory = (dispatchNumber: string) => ({
  items: [
    { id: 5, dispatchNumber, dispatchDate: "2026-06-01", totalBales: 1, totalWeightKg: 40, totalCostWrittenOff: 20 },
  ],
  pagination: onePage,
  totals: { bales: 1, weightKg: 40, amount: 20 },
});
const openingBalance = (receivedKg: string) => ({
  id: 5,
  containerId: 3,
  receivedKg,
  usedKg: "0",
  remainingKg: receivedKg,
  costPerKg: "1",
  costPerKgUsd: "1",
  containerNumber: "OB-5",
  currencyCode: "USD",
  fxRateToUsd: "1",
  notes: null,
  supplierId: null,
  supplierName: null,
});
const stockBale = (reference: string) => [
  {
    id: 1,
    referenceNumber: reference,
    baleCode: "B-1",
    weightKg: "45",
    stockEntryDate: "2026-06-01",
    finalizedAt: null,
    productionDate: null,
    workerName: null,
    lockedInLoading: false,
    blockedByOrder: false,
  },
];

const CASES: Case[] = [
  {
    name: "FactoryOpeningBalanceEdit",
    ui: <FactoryOpeningBalanceEdit />,
    route: "/factory/raw-stock/opening-balance/5/edit",
    path: "/factory/raw-stock/opening-balance/:id/edit",
    reads: [
      { path: "/api/factory/raw-stock/opening-balance/5", a: openingBalance("100"), b: openingBalance("200") },
      { path: "/api/factory/suppliers", a: supplier("Alpha Supplies"), b: supplier("Bravo Supplies") },
    ],
    shownA: () => expect(screen.getByTestId("input-received-kg")).toHaveValue("100"),
    shownB: () => expect(screen.getByTestId("input-received-kg")).toHaveValue("200"),
  },
  {
    name: "FactoryMixOptimizer",
    ui: <FactoryMixOptimizer />,
    route: "/factory/mix-optimizer",
    reads: [
      {
        path: "/api/factory/bale-products",
        a: [{ id: 1, name: "Alpha Mix", articleCode: "A1" }],
        b: [{ id: 2, name: "Bravo Mix", articleCode: "B1" }],
      },
      { path: "/api/factory/suppliers", a: supplier("Alpha Supplies"), b: supplier("Bravo Supplies") },
    ],
  },
  {
    name: "FactoryStockBaleList",
    ui: <FactoryStockBaleList />,
    route: "/factory/stock-bale-list?articleCode=HMD-1&productName=Dress",
    reads: [{ path: "/api/factory/bale-stock-list", a: stockBale("A-REF-1"), b: stockBale("B-REF-1") }],
    shownA: () => expect(screen.queryAllByText("A-REF-1")).not.toHaveLength(0),
    shownB: () => {
      expect(screen.queryAllByText("B-REF-1")).not.toHaveLength(0);
      expect(screen.queryAllByText("A-REF-1")).toEqual([]);
    },
  },
  {
    name: "WasteDispatch",
    ui: <WasteDispatchOptimized />,
    route: "/factory/waste-dispatch",
    reads: [
      { path: "/api/factory/waste-dispatch/summary", a: wasteSummary("A rags"), b: wasteSummary("B rags") },
      { path: "/api/factory/waste-dispatch/history-summary", a: wasteHistory("WD-A"), b: wasteHistory("WD-B") },
    ],
    shownA: () => expect(screen.queryAllByText("A rags")).not.toHaveLength(0),
    shownB: () => {
      expect(screen.queryAllByText("B rags")).not.toHaveLength(0);
      expect(screen.queryAllByText("WD-B")).not.toHaveLength(0);
      expect(screen.queryAllByText(/^(A rags|WD-A)$/)).toEqual([]);
    },
  },
];

function serve(api: FakeApi, server: FakeServer, reads: Read[]) {
  for (const read of reads) api.get(read.path, perCompany(server, { [COMPANY_A]: read.a, [COMPANY_B]: read.b }));
}

function countReads(api: FakeApi, reads: Read[]) {
  return reads.map((read) => api.callsTo("GET", read.path).length);
}

afterEach(() => cleanup());

describe("Factory screens re-read company data after a company switch", () => {
  it.each(CASES)("$name", async ({ ui, route, path, reads, shownA, shownB }) => {
    const { api, switchCompany } = renderWithCompanySwitch(ui, {
      route,
      path,
      api: (fake, server) => serve(fake, server, reads),
    });
    await waitFor(() => expect(countReads(api, reads).every((count) => count > 0)).toBe(true));
    if (shownA) await waitFor(shownA);
    // No company id travels in the URL: the session decides whose rows come back.
    for (const read of reads) {
      for (const call of api.callsTo("GET", read.path)) {
        expect(call.url).not.toMatch(new RegExp(`\\b(${COMPANY_A}|${COMPANY_B})\\b`));
      }
    }
    const before = countReads(api, reads);

    switchCompany();
    await waitFor(() => {
      const after = countReads(api, reads);
      reads.forEach((read, index) => expect(after[index], read.path).toBeGreaterThan(before[index]));
    });
    if (shownB) await waitFor(shownB);
  });
});

describe("Dispatch batch detail after a company switch", () => {
  const BATCH = "/api/factory/dispatch-batches/9";
  const PREVIEW = `${BATCH}/invoice-preview`;
  const AUDIT = `${BATCH}/audit`;

  it("re-reads the batch, its invoice preview and its audit for the new company", async () => {
    const { api, result, switchCompany } = renderHookWithCompanySwitch(() => useFactoryDispatchBatchDetailState(), {
      route: "/factory/dispatch-batches/9",
      // The batch detail page, and its bale audit, are developer-only.
      role: "Developer",
      api: (fake, server) => {
        fake.get(
          BATCH,
          perCompany(server, { [COMPANY_A]: { id: 9, name: "A batch" }, [COMPANY_B]: { id: 9, name: "B batch" } })
        );
        fake.get(PREVIEW, perCompany(server, { [COMPANY_A]: { total: 10 }, [COMPANY_B]: { total: 20 } }));
        fake.get(
          AUDIT,
          perCompany(server, { [COMPANY_A]: [{ id: 1, ref: "A-SCAN" }], [COMPANY_B]: [{ id: 2, ref: "B-SCAN" }] })
        );
      },
    });
    // Preview and audit load only once opened.
    await waitFor(() => expect(result.current.data).toMatchObject({ name: "A batch" }));
    expect(api.callsTo("GET", PREVIEW)).toHaveLength(0);
    expect(api.callsTo("GET", AUDIT)).toHaveLength(0);
    act(() => {
      result.current.setPreviewOpen(true);
      result.current.setShowBales(true);
    });
    await waitFor(() => {
      expect(result.current.preview).toMatchObject({ total: 10 });
      expect(result.current.auditScans).toEqual([{ id: 1, ref: "A-SCAN" }]);
    });

    switchCompany();
    expect(result.current.data).not.toMatchObject({ name: "A batch" });
    expect(result.current.preview).not.toMatchObject({ total: 10 });
    expect(result.current.auditScans).not.toEqual([{ id: 1, ref: "A-SCAN" }]);
    await waitFor(() => {
      expect(result.current.data).toMatchObject({ name: "B batch" });
      expect(result.current.preview).toMatchObject({ total: 20 });
      expect(result.current.auditScans).toEqual([{ id: 2, ref: "B-SCAN" }]);
    });
    expect(api.callsTo("GET", BATCH).length).toBeGreaterThanOrEqual(2);
    expect(api.callsTo("GET", PREVIEW)).toHaveLength(2);
    expect(api.callsTo("GET", AUDIT)).toHaveLength(2);
  });
});
