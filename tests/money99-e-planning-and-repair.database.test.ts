/** Stock planning, transfer charges and historical cost repairs: what they read, and the changes that stop them. */
import { describe, expect, it } from "vitest";

import { db, pool, type DbTransaction } from "../server/db";
import { MoneyDecimal } from "../server/lib/money";
import { resolveInventorySupplierId } from "../server/services/factory/mixSourceInventoryOwnership";
import { assertNoQuantityFields } from "../server/services/factory/raw-stock-cost-cascade/rawStockCostCascade";
import { policyToHttp } from "../server/services/factory/target-bonus-payment/targetBonusPaymentServiceHelpers";
import { parseWeeklyBonusPaymentCommand } from "../server/services/factory/weeklyBonusPaymentPolicy";
import { loadDatabaseCanonicalStockTransferEvidence } from "../server/services/inventory/database-stock-convergence-snapshots/databaseCanonicalStockTransferEvidence";
import {
  loadDatabaseStockTransferDocuments,
  mergeStockTransferConvergenceEvidence,
} from "../server/services/inventory/database-stock-convergence-snapshots/databaseStockTransferConvergenceAdapter";
import { assertEvidenceUnchanged } from "../server/services/inventory/historical-sales-cost-partial-apply/historicalSalesCostPartialApplyGuards";
import {
  companyIdsForRun,
  loadCanonicalMovements,
} from "../server/services/inventory/historical-sales-cost-repair-loaders/historicalSalesCostRepairLoadersLoadCanonicalMovements";
import { assertNoHistoricalSourceEditsAfterCutoff } from "../server/services/inventory/historical-sales-cost-repair/historicalSalesCostRepairHelpers";
import { assertRunBeforeCutover } from "../server/services/inventory/historicalSalesCostCutoverGuard";
import {
  lockReversalLocations,
  writeStockChargeValueMovementTx,
} from "../server/services/inventory/stock-transfer-charges/chargeCorrectionEffects";
import {
  assertFirstChargeOrder,
  assertFirstChargeStock,
} from "../server/services/inventory/stock-transfer-charges/firstChargeEligibility";
import { computeTransferItemPerformance } from "../server/services/smart-target-mix/computeTransferItemPerformance";
import { selectSmartTransferCandidates } from "../server/services/smart-target-mix/selectSmartTransferCandidates";
import { scoreTransfer } from "../server/services/stock-transfer-analysis/transferSuggestionMetrics";
import { loadStockGroupArchiveTarget } from "../server/storage/inventory/loadStockGroupArchiveTarget";
import { getLowStockItems } from "../server/storage/inventory/locationInventoryStorageHelpers";
import { searchStockItems } from "../server/storage/inventory/stockItemStorage";
import { transactionOver } from "./helpers/fakeClientTransaction";
import { whileFailing } from "./helpers/money99aRoute";
import { stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const inTx = <T>(work: (tx: DbTransaction) => Promise<T>) => db.transaction(work);
type World = FactoryWorld & { s: Awaited<ReturnType<typeof stockRows>> };
const erp = <T>(work: (w: World) => Promise<T>) =>
  withFactoryWorld(async (w) => work(Object.assign(w, { s: await stockRows(w) })), { companyType: "erp" });

type Source = Parameters<typeof resolveInventorySupplierId>[0];
type Deps = Parameters<typeof assertEvidenceUnchanged>[4];

describe("rules that need no stored record", () => {
  it("a cost change carries no kilograms; a mix source is owned by its supplier", async () => {
    expect(() => assertNoQuantityFields({ costPerKg: 1 })).not.toThrow();
    expect(() => assertNoQuantityFields({ usedKg: 1 })).toThrow("Cost recalculation must never modify quantities");
    expect(resolveInventorySupplierId({ containerId: 5, containerSupplierId: 7 } as Source)).toBe(7);
    expect(resolveInventorySupplierId({ containerId: 5, containerSupplierId: null } as Source)).toBeNull();
    const failure = new Error("connection lost");
    expect(() => policyToHttp(failure)).toThrow(failure);
  });

  it("a weekly bonus payment names at least one approved bonus", () => {
    const command = { confirm: true, paymentDate: "2026-06-10", cashAccountId: 1, currency: "USD", selections: [] };
    expect(() => parseWeeklyBonusPaymentCommand(command)).toThrow("Select 1 to 100 approved weekly bonuses");
  });

  it("a transfer that did not sell lowers the confidence of the next one", () => {
    const before = { qty: 5, count: 1, lastDate: "2026-05-01" };
    const [sold, unsold] = [10, 0].map((quantity) => scoreTransfer(before, quantity, 0, undefined));
    expect(sold.oldTransferSummary).toContain("sold this item well");
    expect(unsold.oldTransferSummary).toContain("Destination sales stayed low after previous transfers.");
    expect(unsold.confidence).toBeLessThan(sold.confidence);
  });

  it("an article with weeks of stock left is not suggested for transfer", () => {
    const performance = {
      ...{ stockItemId: 1, stockItemName: "Shirts", stockItemCode: "S", classification: "strong" },
      ...{ classificationLabel: "Strong", currentDestinationQty: 100, latestSalesPerDay: 1, averageSalesPerDay: 1 },
      ...{ estimatedDaysOfStockRemaining: 100 },
    };
    const source = { locationId: 2, locationName: "Yard", availableQty: 50 };
    const found = selectSmartTransferCandidates({
      ...{ stockGroupIds: [], categoryIds: [], history: { items: [performance] }, targetCoverageDays: 30 },
      ...{ itemMetaById: new Map([[1, { id: 1, name: "Shirts", code: "S" }]]), autoTarget: true, requestedTarget: 0 },
      ...{
        otwResult: { otwQtyByItem: new Map(), otwDetailsByItem: new Map() },
        sourceStocksByItem: new Map([[1, [source]]]),
      },
    } as object as Parameters<typeof selectSmartTransferCandidates>[0]);
    expect(found.candidates).toEqual([]);
    expect(found.excludedItems[0].reason).toBe("Destination has 100 days of stock remaining and is actively selling.");
  });

  it("transfer evidence with a missing number, name or row stops the comparison", async () => {
    type Load = Parameters<typeof loadDatabaseCanonicalStockTransferEvidence>[0];
    const document = { sourceId: "5", transferId: 5, voucherId: 6, destinationLocationId: 7, companyId: 1 };
    const load = async (over: object, rows: unknown = [], companyId = 1) => {
      const tx = await transactionOver(() => ({ rows: rows as unknown[] }));
      const input = { tx, companyId, documents: [{ ...document, ...over }] } as object;
      return loadDatabaseCanonicalStockTransferEvidence(input as Load);
    };
    await expect(load({}, [], 0)).rejects.toThrow("companyId must be a positive integer");
    await expect(load({ sourceId: " " })).rejects.toThrow("Stock transfer document requires sourceId");
    await expect(load({}, "none")).rejects.toThrow("Canonical stock movement database query must return rows");
    expect(await load({})).toEqual([]);

    const foreign = { companyId: 1, documents: [{ ...document, companyId: 2 }], evidence: [] } as object;
    expect(() =>
      mergeStockTransferConvergenceEvidence(foreign as Parameters<typeof mergeStockTransferConvergenceEvidence>[0])
    ).toThrow("Stock transfer document 5 crossed the requested company boundary");
    const row = [5, 6, 7, 1, true, 1, "2", "10"];
    const documents = async (change: Record<number, unknown>) => {
      const tx = await transactionOver((text) => {
        if (!text.includes("stock_transfer_vouchers")) return { rows: [{ startedAt: new Date() }] };
        return { rows: [row.map((value, index) => (index in change ? change[index] : value))] };
      });
      return loadDatabaseStockTransferDocuments({ tx, companyId: 1 });
    };
    await expect(documents({ 0: 0 })).rejects.toThrow("transferId must be a positive integer");
    await expect(documents({ 6: "" })).rejects.toThrow("documentQuantity is required");
  });
});

it("stock lists show the company's own articles, and sales of goods that were never transferred", async () => {
  await erp(async (w) => {
    const item = await w.s.item("RED");
    await w.s.hold(w.locationId, item, "3", "1", "3");
    expect((await searchStockItems(w.companyId, "RED")).map((found) => found.id)).toContain(item);
    expect((await getLowStockItems(w.companyId, 5)).map((low) => low.stockItemId)).toEqual([item]);
    expect(await getLowStockItems(w.companyId, 2)).toEqual([]);
    const group = await w.s.insert("stock_groups", { company_id: w.companyId, code: "uncategorized", name: "None" });
    await w.q("UPDATE stock_items SET stock_group_id = $2 WHERE id = $1", [item, group]);
    expect(JSON.stringify(await loadStockGroupArchiveTarget(w.companyId, w.locationId, null))).toContain(`${item}`);

    const voucher = await w.s.insert("vouchers", {
      ...{ company_id: w.companyId, voucher_number: `${w.tag}SALE`, voucher_type: "Sales", voucher_date: "2026-06-01" },
      ...{ location_id: w.locationId, total_amount: 10 },
    });
    await w.s.insert("sales_items", {
      ...{ voucher_id: voucher, stock_item_id: item, quantity: 2, selling_price: 5, cost_price: 1 },
      ...{ total_sales: 10, total_cost: 2, profit: 8 },
    });
    const history = { asOfDate: "2026-06-10", stockItemIds: [], salesByItem: new Map(), priorOrders: [] } as object;
    const { suppSalesByItem } = await computeTransferItemPerformance(
      history as Parameters<typeof computeTransferItemPerformance>[0],
      w.companyId,
      w.locationId
    );
    expect([...suppSalesByItem]).toEqual([[item, [{ voucherDate: "2026-06-01", quantity: 2 }]]]);
  });
});

it("a transfer charge is added only to goods that are still there, once per article", async () => {
  await erp(async (w) => {
    const item = await w.s.item("BLUE");
    const shop = await w.s.place("SHOP");
    const rowId = await w.s.hold(shop, item, "5", "2", "10");
    type Order = Parameters<typeof assertFirstChargeOrder>[0];
    const line = { sourceLocationId: w.locationId, stockItemId: item, quantity: "2" };
    const order = {
      transfer: { id: 1, destinationLocationId: shop, inventoryApplied: true },
      voucher: { id: 1, voucherDate: "2026-06-01", optional: false, voucherType: "Stock Transfer" },
    } as object as Order;
    type Lines = Parameters<typeof assertFirstChargeOrder>[1];
    const check = (items: object[]) => () =>
      assertFirstChargeOrder(order, items as Lines, {
        ...{ voucherDate: "2026-06-01", destinationLocationId: shop, optional: false },
        lines: items.map(() => `${w.locationId}:${item}:2`).join("|"),
      });
    expect(check([line])).not.toThrow();
    expect(check([line, line])).toThrow("Use one positive bale quantity per source and item");
    await expect(
      inTx((tx) => assertFirstChargeStock(tx, w.companyId, order, [line] as object[] as Lines))
    ).rejects.toThrow("The original receipt is missing or stock moved out later.");

    const evidence = {
      ...{ companyId: w.companyId, stockItemId: item, locationId: shop, movementDate: "2026-06-01" },
      ...{ sourceId: "1:1", sourceNumber: "T1", sourceType: "stock-transfer-order-charge-correction" },
    };
    const charge = (delta: string, id = rowId) =>
      inTx((tx) =>
        writeStockChargeValueMovementTx(
          tx,
          { rowId: id, quantity: "5", value: "10.00" },
          new MoneyDecimal(delta),
          evidence
        )
      );
    await expect(charge("-11")).rejects.toThrow("The charge would leave invalid stock value.");
    await expect(charge("1", 2147483000)).rejects.toThrow("Could not update the matching stock row for the charge.");
    const moved = () =>
      w.q("SELECT value_delta::float8 AS v FROM inventory_value_movements WHERE company_id = $1", [w.companyId]);
    expect(await moved()).toEqual([]);
    await charge("1");
    expect(await moved()).toEqual([{ v: 1 }]);
    await w.q("UPDATE inventory SET quantity = -1 WHERE id = $1", [rowId]);
    await expect(
      inTx((tx) => lockReversalLocations(tx, shop, [line] as object[] as Parameters<typeof lockReversalLocations>[2]))
    ).rejects.toThrow("Clear stock shortages before reversing this order.");
  });
});

it("a historical cost repair reads every company, and stops when its evidence changed", async () => {
  await erp(async (w) => {
    const client = await pool.connect();
    try {
      const everyone = await w.q<{ id: number }>("SELECT id FROM companies ORDER BY id");
      expect(await companyIdsForRun(client)).toEqual(everyone.map((company) => company.id));
      const voucher = await w.s.voucher("OLD");
      const cutoff = new Date("2999-01-01");
      const edited = () => assertNoHistoricalSourceEditsAfterCutoff(client, [w.companyId], cutoff);
      await edited();
      await w.q(
        `INSERT INTO audit_log(company_id,table_name,record_id,action,user_id,username,created_at)
         VALUES ($1,'vouchers',$2,'update',$3,$4,'2999-06-01')`,
        [w.companyId, voucher, w.userId, w.username]
      );
      await expect(edited()).rejects.toThrow("source evidence changed after dry run: historical-voucher-edit#");
      await expect(assertEvidenceUnchanged(client, 2147483000, [w.companyId], cutoff, {} as Deps)).rejects.toThrow(
        "HSCR_V2_EVIDENCE_HASH_SCOPE_MISMATCH"
      );
      const item = await w.s.item("GREEN");
      const start = new Date("2026-06-01T00:00:00Z");
      for (const leg of ["reverse", "issue"])
        await w.q(
          `INSERT INTO canonical_stock_movements(company_id,location_id,stock_item_id,quantity_delta,unit_cost,movement_kind,
             source_type,source_id,occurred_at,created_at,idempotency_key)
           VALUES ($1,$2,$3,$4,1,$5,'pos-sale','77',$6,$6,$7)`,
          [
            w.companyId,
            w.locationId,
            item,
            leg === "issue" ? -1 : 1,
            leg === "issue" ? "issue" : "receipt",
            start,
            `pos-sale:77:rev0:${leg}:${item}`,
          ]
        );
      const moves = await loadCanonicalMovements(client, w.companyId, start, new Date("2026-06-02"));
      expect(moves.map((move) => move.sourceType)).toHaveLength(2);
      expect(JSON.stringify(moves)).toContain("edit-issue");
    } finally {
      client.release();
    }
    await expect(
      whileFailing(w, /historical_sales_cost_repair_rows/, () => assertRunBeforeCutover(1, "apply"), "read failed")
    ).rejects.toThrow("read failed");
  });
});
