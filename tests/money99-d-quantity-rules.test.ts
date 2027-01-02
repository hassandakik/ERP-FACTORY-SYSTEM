/** Quantity, cost and settlement rules that need no database. */
import { describe, expect, it } from "vitest";

import { requireLockedContainer } from "../server/routes/containers/orderRewriteChecks";
import { offlineReceivingInputs } from "../server/services/containers/containerOffloadOfflinePolicy";
import { assertOffloadedPurchaseOrderCostBasisUnchanged } from "../server/routes/containers/offloadedPurchaseOrderCostBasisGuard";
import { legacyEstimatedValue, legacyReverseItemMap } from "../server/routes/containers/offload/reverseOffloadInputs";
import { indexSelfScans } from "../server/routes/factory/customer-orders/loading-dispatch-allocation/allocationChecks";
import { buildOverview } from "../server/routes/factory/customer-orders/loading-dispatch-allocation/loadingDispatchAllocationRoutesBuildOverview";
import {
  parsePlan,
  type Loaded,
  type Source,
} from "../server/services/factory/customer-orders/loading-dispatch-allocation/loadingDispatchAllocationRoutesParsePlan";
import { validChargeInput } from "../server/routes/factory/customer-orders/loadingDispatchFinancialChargeModel";
import { resolvePostOffloadChargeFx } from "../server/routes/factory/raw-stock/registerContainerDutyConfirmRoute";
import { withCommittedStock } from "../server/routes/factory/stock-allocation-v5/container-plan-optimizer-parts";
import { defaultPlanName } from "../server/routes/factory/stock-allocation-v5/container-planner-data";
import { verifyWeight } from "../server/services/factory/stock-entry/stockEntryValues";
import { parseLocationIdQuery } from "../server/routes/factory/stock/stockQueryRouteHelpers";
import { computeSettlementCurrencyGroups } from "../server/services/factory/suppliers/balance/computeSettlementCurrencyGroups";
import { canonicalFactoryTripPayloadFingerprint } from "../server/services/import/factoryDispatchPoImportReceipt";
import type { PoImportPreviewItem } from "../server/services/import/po-import-preview";
import { buildMovementDrill } from "../server/routes/inventory-movement/buildMovementDrill";
import { parseQuickAdjustmentInput } from "../server/services/inventory/inventoryInput";
import { offlineDaybookRow } from "../server/routes/voucher/daybookPaginationModels";
import { rows } from "../server/routes/vouchers/adminPostUpdateStockTransferRevisionRouteHelpers";
import { toMoney } from "../server/lib/money";

const bale = (baleId: number, articleCode: string, orderIndex: number): Loaded => ({
  baleId,
  baleReference: `R${baleId}`,
  articleCode,
  productName: articleCode,
  weightKg: 50,
  orderIndex,
});

describe("a truck plan", () => {
  it.each([
    ["a line that is not an article target", { lines: [5] }, "Invalid article target"],
    [
      "a line with an unknown field",
      { lines: [{ articleCode: "A", expectedQty: 1, price: 2 }] },
      "Only articleCode and expectedQty are allowed in target lines",
    ],
    ["an unclear automatic choice", { lines: [], autoAssignBales: "yes" }, "autoAssignBales must be true or false"],
  ])("refuses %s", (_what, plan, message) => {
    expect(() => parsePlan(plan)).toThrow(message);
  });

  it("keeps every bale the truck already scanned, or refuses", () => {
    const loaded = new Map([[1, bale(1, "A", 0)]]);
    const wanted = new Map([["A", 1]]);
    const chosen = new Set<number>();
    indexSelfScans([{ baleId: 1 }], loaded, wanted, new Map(), chosen);
    expect([...chosen]).toEqual([1]);
    expect(() => indexSelfScans([{ baleId: 9 }], loaded, wanted, new Map(), chosen)).toThrow(
      "A scanned bale was removed from the loading"
    );
    const reserved = new Map([[1, { dispatchId: "8", dispatchNumber: 2 }]]);
    expect(() => indexSelfScans([{ baleId: 1 }], loaded, wanted, reserved, chosen)).toThrow(
      "Bale R1 was scanned here but reserved for Dispatch #2"
    );
  });

  it("lists articles in proforma order, then by code", () => {
    const source: Source = {
      trip: { status: "OPEN" },
      order: {},
      loaded: [bale(1, "C", 0), bale(2, "B", 1), bale(3, "A", 2)],
      priority: null,
      existingArticles: [],
      existingBales: [],
      scans: [],
      queueRanks: new Map([["C", 1]]),
    };
    expect(buildOverview(source, 1, 1).articles.map((row) => row.articleCode)).toEqual(["C", "A", "B"]);
  });

  it.each([
    [{ name: "Freight", kind: "GIFT" }, "Select billable, internal expense or discount"],
    [
      { name: "Freight", kind: "BILLABLE", amount: "5", ledgerAccountId: 1, offsetLedgerAccountId: -1 },
      "Choose a valid offset account",
    ],
  ])("refuses the charge %o", (charge, message) => {
    expect(() => validChargeInput(charge)).toThrow(message);
  });
});

describe("the cost of goods", () => {
  it("reverses a legacy offload at the order's value plus the added cost per bale", () => {
    const items = legacyReverseItemMap([
      { stockItemId: 7, quantity: "2", rate: "10" },
      { stockItemId: 7, quantity: "3", rate: "20" },
      { stockItemId: 0, quantity: "9", rate: "9" },
    ]);
    expect([...items.keys()]).toEqual([7]);
    const total = items.get(7);
    expect(total && legacyEstimatedValue(total, toMoney("1.005")).toFixed(2)).toBe("85.03");
  });

  it("cannot be compared for a received line without its item", () => {
    const line = { stockItemId: null, quantity: 1, rate: 1, lineTotal: 1 };
    expect(() => assertOffloadedPurchaseOrderCostBasisUnchanged([line], [line])).toThrow(
      "An offloaded container must keep its original stock item identities."
    );
  });

  it("is recorded offline with the agent charges as entered", () => {
    const { agentChargeLines } = offlineReceivingInputs({
      companyId: 1,
      containerId: 1,
      mode: "create-or-replace",
      locationId: 1,
      offloadDate: "2026-05-04",
      duties: "0",
      officeCharges: "0",
      transferCharges: "0",
      transportFees: "0",
      agentChargeLines: [{ description: "Clearing", amountUsd: 12.5, parentAgentAccountId: 4 }],
    });
    expect(agentChargeLines).toEqual([{ description: "Clearing", amountUsd: "12.5", parentAgentAccountId: 4 }]);
  });

  it("counts sold quantity and proceeds apart from other stock leaving", () => {
    const out = (outwardQty: number, saleValue?: number) => ({
      date: "2026-05-04",
      particulars: "Out",
      vchType: "Sales",
      voucherId: 1,
      poId: null,
      inwardQty: 0,
      inwardRate: 0,
      inwardValue: 0,
      outwardQty,
      outwardRate: 10,
      outwardValue: outwardQty * 10,
      isPOS: false,
      posSellingRate: 0,
      posSellingValue: 0,
      ...(saleValue === undefined ? {} : { saleValue }),
    });
    const drill = buildMovementDrill({ quantity: 10, totalValue: 100 }, "2026-05-01", [out(2, 50), out(3)]);
    expect(drill.totals).toMatchObject({ soldQty: 2, soldValue: 50, outwardQty: 5 });
    expect(drill.transactions.at(-1)).toMatchObject({ closingQty: 5, closingValue: 50 });
  });

  it("takes no charge at a container rate nobody confirmed", async () => {
    const charge = {
      chargeCcy: "EUR",
      containerCcy: "EUR",
      containerFxRate: 1.2,
      containerFxRateDateOffload: "2026-05-01",
      containerFxConfirmed: false,
      txDate: "2026-05-04",
      companyId: 1,
    };
    await expect(resolvePostOffloadChargeFx(charge)).rejects.toThrow("Container FX rate for EUR is not confirmed");
    expect(await resolvePostOffloadChargeFx({ ...charge, containerFxConfirmed: true })).toEqual({
      fxRateToUsd: 1.2,
      fxRateConfirmed: true,
      fxRateDate: "2026-05-01",
    });
  });
});

describe("a supplier's currency pools", () => {
  const transfer = (over: object) => ({
    fromSupplierId: 1,
    toSupplierId: 2,
    fromCurrencyCode: "EUR",
    fromAmount: "40",
    toAmountUsd: "44",
    sourceType: "commission",
    ...over,
  });
  const pools = (fxTransfers: ReturnType<typeof transfer>[]) =>
    computeSettlementCurrencyGroups({
      supplierId: 1,
      openingBalance: "100",
      isLinkedSupplier: false,
      statement: [
        {
          currencyCode: "EUR",
          actualReceivedKg: "100",
          totalKg: "100",
          value: "1000",
          commissionCurrencyCode: "EUR",
          totalCommission: "60",
          commissionAmount: "0",
          freight: "0",
          freightCurrencyCode: "EUR",
        },
      ],
      charges: [],
      payments: [],
      voucherPayments: [],
      fxTransfers,
    }).map((g) => [g.currencyCode, g.totalPaid, g.remainingCommission, g.netPayable]);

  it("take a commission settlement off the commission still open", () => {
    expect(pools([transfer({})])).toEqual([
      ["EUR", "40.00", "20.00", "900.00"],
      ["USD", "0.00", "0.00", "100.00"],
    ]);
  });

  it("take a combined settlement off the commission first, never below zero", () => {
    expect(pools([transfer({ sourceType: "both", fromAmount: "90" })])[0]).toEqual(["EUR", "90.00", "0.00", "850.00"]);
  });

  it("take the dollars received from another supplier off the dollars owed", () => {
    expect(pools([transfer({ fromSupplierId: 2, toSupplierId: 1 })])).toEqual([
      ["EUR", "0.00", "60.00", "940.00"],
      ["USD", "44.00", "0.00", "56.00"],
    ]);
  });
});

describe("what a request or a row may say", () => {
  it("names a plan after the minute it was made", () => {
    expect(defaultPlanName()).toMatch(/^Container Plan \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  });

  it("adds the stock an order holds, also for an article with none free", () => {
    const row = { articleCode: "A", productName: "Shirts" };
    expect(
      withCommittedStock(
        [{ ...row, availableQty: 2 }],
        [
          { ...row, demandQty: 3 },
          { articleCode: "B", productName: "Shoes", demandQty: 4 },
        ].map((demand) => ({ customerId: 1, customerName: "C", orderId: null, ...demand }))
      )
    ).toEqual([
      { ...row, availableQty: 5 },
      { articleCode: "B", productName: "Shoes", availableQty: 4 },
    ]);
  });

  it("presses no more kilos than the mix still holds", () => {
    expect(() => verifyWeight(toMoney(10), toMoney(10))).not.toThrow();
    expect(() => verifyWeight(toMoney("10.5"), toMoney(10))).toThrow("Need 10.500 kg but only 10.000 kg available");
  });

  it("reads a location filter only from a number", () => {
    expect(["12", "all", undefined].map(parseLocationIdQuery)).toEqual([12, null, null]);
  });

  it("adjusts stock only at a real location", () => {
    const adjust = (locationId: unknown) =>
      parseQuickAdjustmentInput({ stockItemId: 1, locationId, quantity: "2", type: "add" });
    expect(adjust("3")).toMatchObject({ locationId: 3, quantity: 2 });
    expect(() => adjust(-1)).toThrow("Invalid location ID");
  });

  it("rewrites no order whose container is gone", () => {
    const [found] = [{ id: 1, status: "OTW" }].filter((row) => row.id === 2);
    expect(() => requireLockedContainer(found)).toThrow("Container not found for this purchase order");
  });

  it("saves offline only vouchers and offloads from the daybook", () => {
    expect(offlineDaybookRow({ _type: "retail-transfer", data: { id: 1 } })).toBeNull();
    expect(offlineDaybookRow({ _type: "offload", data: { id: 1, secret: 2 } })).toEqual({
      _type: "offload",
      data: { id: 1 },
    });
  });

  it("reads rows from either shape of answer, and none from anything else", () => {
    expect([rows({ rows: [1] }), rows([2]), rows(null)]).toEqual([[1], [2], []]);
  });

  it("recognises the same truck purchase whatever the order of its lines", () => {
    const line = (barcode: string): PoImportPreviewItem => ({
      poNumber: "P",
      barcode,
      itemName: barcode,
      quantity: 1,
      rate: 5,
      lineTotal: 5,
      currency: "USD",
    });
    const print = (items: PoImportPreviewItem[]) =>
      canonicalFactoryTripPayloadFingerprint(
        { factoryCompanyId: 1, factoryOrderId: 2, factoryDispatchId: 3, containerNumber: "C", poNumber: "P" },
        { containerNumber: "C", items, charges: {}, itemsCount: 2, itemsTotal: 10, chargesTotal: 0, grandTotal: 10 },
        "S"
      );
    expect(print([line("B"), line("A")])).toBe(print([line("A"), line("B")]));
    expect(print([line("A")])).not.toBe(print([line("A"), line("B")]));
  });
});
