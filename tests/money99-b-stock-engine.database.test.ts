/** The stock journal and valuation engine: evidence that does not add up is refused and never averaged away. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { db } from "../server/db";
import { getOrCreateInventoryControlAccount } from "../server/services/accounting/inventoryControlAccount";
import {
  summarizeCanonicalStockTransferEvidence,
  summarizeCanonicalStockTransferNetEvidence,
} from "../server/services/inventory/database-stock-convergence-snapshots/canonicalStockTransferEvidence";
import {
  loadDatabaseCanonicalStockAdjustmentEvidence,
  mergeStockAdjustmentConvergenceEvidence,
} from "../server/services/inventory/database-stock-convergence-snapshots/databaseStockAdjustmentConvergenceAdapter";
import {
  assertMovementOwnership,
  createDatabaseStockMovementAdapter,
} from "../server/services/inventory/databaseStockMovementAdapter";
import {
  postStockMovementTx,
  validateStockMovementRequest,
  type StockMovementRequest,
} from "../server/services/inventory/stockMovementIntegrityService";
import {
  restoreHeldInventoryByExactValue,
  restoreInventoryByExactValue,
} from "../server/services/inventory/value-exact-reversal/exactValueInventory";
import { valueClosedSaleChanges } from "../server/services/pos/edit/closedPosSaleStock";
import { startPerpetualInventory } from "./helpers/characterizationStock";
import { afterStatement, DAY, stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { MISSING_ID } from "./helpers/routeReplies";

afterEach(() => vi.restoreAllMocks());

const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });

describe("evidence of a stock transfer", () => {
  const leg = (over: Record<string, unknown> = {}) => ({
    companyId: 1,
    sourceType: "stock-transfer",
    sourceId: "7",
    quantityDelta: "2",
    unitCost: "3",
    idempotencyKey: "k",
    stockItemId: 5,
    locationId: 20,
    destinationLocationId: 20,
    ...over,
  });
  const issue = (over: Record<string, unknown> = {}) => leg({ quantityDelta: "-2", locationId: 10, ...over });

  it("adds up one issue and its receipt", () => {
    const expected = [
      { sourceType: "stock-transfer", sourceId: "7", companyId: 1, movementQuantity: "2", movementValue: "6" },
    ];
    expect(summarizeCanonicalStockTransferEvidence({ companyId: 1, rows: [issue(), leg()] })).toEqual(expected);
    expect(summarizeCanonicalStockTransferNetEvidence({ companyId: 1, rows: [issue(), leg()] })).toEqual(expected);
  });

  it("refuses rows with an unreadable amount, another company, another source or no identity", () => {
    for (const [row, code] of [
      [leg({ companyId: 0 }), "CONVERGENCE_DATABASE_ROW_INVALID"],
      [leg({ quantityDelta: "many" }), "CONVERGENCE_DATABASE_ROW_INVALID"],
      [leg({ companyId: 2 }), "CONVERGENCE_COMPANY_MISMATCH"],
      [leg({ sourceType: "sale" }), "CONVERGENCE_UNEXPECTED_STOCK_EVIDENCE"],
      [leg({ sourceId: " " }), "CONVERGENCE_IDENTITY_INVALID"],
      [leg({ quantityDelta: "0" }), "CONVERGENCE_STOCK_EVIDENCE_INVALID"],
      [leg({ unitCost: "-1" }), "CONVERGENCE_STOCK_EVIDENCE_INVALID"],
    ] as const) {
      const input = { companyId: 1, rows: [row] };
      expect(() => summarizeCanonicalStockTransferEvidence(input), code).toThrow(expect.objectContaining({ code }));
      expect(() => summarizeCanonicalStockTransferNetEvidence(input), code).toThrow(expect.objectContaining({ code }));
    }
  });

  it("refuses a batch with two destinations, a third leg or legs that differ", () => {
    for (const [rows, code] of [
      [[issue(), leg({ destinationLocationId: 30 })], "CONVERGENCE_STOCK_EVIDENCE_INVALID"],
      [[issue(), leg(), leg()], "CONVERGENCE_STOCK_EVIDENCE_INVALID"],
      [[issue(), leg({ unitCost: "4" })], "CONVERGENCE_STOCK_EVIDENCE_UNBALANCED"],
      [[leg()], "CONVERGENCE_STOCK_EVIDENCE_UNBALANCED"],
    ] as const)
      expect(() => summarizeCanonicalStockTransferNetEvidence({ companyId: 1, rows: [...rows] })).toThrow(
        expect.objectContaining({ code })
      );
  });

  it("a leg to a destination the transfer no longer has counts for nothing", () => {
    const rows = [issue({ destinationLocationId: 99 }), leg({ destinationLocationId: 99 })];
    expect(summarizeCanonicalStockTransferNetEvidence({ companyId: 1, rows })).toEqual([]);
  });
});

describe("evidence of a stock adjustment", () => {
  const document = (over: Record<string, unknown> = {}) => ({
    sourceType: "stock-adjustment" as const,
    sourceId: "3",
    adjustmentId: 3,
    voucherId: 4,
    companyId: 1,
    documentQuantity: "1",
    documentValue: "1",
    ...over,
  });

  it("reads one document of the company once and needs exactly one piece of evidence for it", () =>
    erp(async (w) => {
      const read = (documents: ReturnType<typeof document>[]) =>
        db.transaction((tx) => loadDatabaseCanonicalStockAdjustmentEvidence({ tx, companyId: w.companyId, documents }));
      const own = document({ companyId: w.companyId });
      await expect(read([document({ companyId: w.companyId + 1 })])).rejects.toMatchObject({
        code: "CONVERGENCE_COMPANY_MISMATCH",
      });
      await expect(read([document({ companyId: 0 })])).rejects.toMatchObject({
        code: "CONVERGENCE_DATABASE_ROW_INVALID",
      });
      await expect(read([own, own])).rejects.toMatchObject({ code: "CONVERGENCE_DUPLICATE_SNAPSHOT" });
      expect(await read([own])).toEqual([]);
      const evidence = { ...document(), movementQuantity: "2", movementValue: "5" };
      const merge = (rows: (typeof evidence)[]) =>
        mergeStockAdjustmentConvergenceEvidence({ companyId: 1, documents: [document()], evidence: rows });
      expect(merge([evidence])).toEqual([expect.objectContaining({ movementQuantity: "2", movementValue: "5" })]);
      expect(() => merge([])).toThrow(expect.objectContaining({ code: "CONVERGENCE_STOCK_EVIDENCE_MISSING" }));
      expect(() => merge([evidence, evidence])).toThrow(
        expect.objectContaining({ code: "CONVERGENCE_DUPLICATE_SNAPSHOT" })
      );
    }));
});

describe("posting a stock movement", () => {
  const request = (over: Partial<StockMovementRequest> = {}): StockMovementRequest => ({
    companyId: 1,
    stockItemId: 1,
    kind: "receipt",
    quantity: "2",
    unitCost: "3",
    toLocationId: 1,
    occurredAt: `${DAY}T00:00:00Z`,
    source: { sourceType: "test", sourceId: "1", idempotencyKey: "one" },
    ...over,
  });

  it("refuses a request whose locations do not fit its kind or whose fields are blank", () => {
    for (const [over, code] of [
      [{ occurredAt: " " }, "STOCK_MOVEMENT_FIELD_REQUIRED"],
      [{ companyId: 0 }, "STOCK_MOVEMENT_ID_INVALID"],
      [{ quantity: "two" }, "STOCK_MOVEMENT_AMOUNT_INVALID"],
      [{ quantity: "0" }, "STOCK_MOVEMENT_AMOUNT_INVALID"],
      [{ fromLocationId: 2 }, "STOCK_MOVEMENT_LOCATIONS_INVALID"],
      [{ kind: "issue" }, "STOCK_MOVEMENT_LOCATIONS_INVALID"],
      [{ kind: "adjustment", fromLocationId: 2 }, "STOCK_MOVEMENT_LOCATIONS_INVALID"],
      [{ kind: "reversal" }, "STOCK_MOVEMENT_REVERSAL_REQUIRED"],
      [{ kind: "reversal", reversalOfMovementId: 4, fromLocationId: 2 }, "STOCK_MOVEMENT_LOCATIONS_INVALID"],
    ] as const)
      expect(() => validateStockMovementRequest(request(over)), JSON.stringify(over)).toThrow(
        expect.objectContaining({ code })
      );
    expect(validateStockMovementRequest(request({ kind: "reversal", reversalOfMovementId: 4 }))).toMatchObject({
      value: "6",
      rows: [{ locationId: 1, quantityDelta: "2", unitCost: "3" }],
    });
  });

  it("belongs to the company's item and an existing location, posts once and needs its audit record", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Shirts");
      const adapter = createDatabaseStockMovementAdapter();
      const post = (over: Partial<StockMovementRequest>) =>
        db.transaction((tx) =>
          postStockMovementTx(
            tx,
            request({ companyId: w.companyId, stockItemId: item, toLocationId: w.locationId, ...over }),
            adapter
          )
        );
      await expect(post({ stockItemId: MISSING_ID })).rejects.toMatchObject({ code: "STOCK_MOVEMENT_ITEM_FOREIGN" });
      await expect(post({ toLocationId: MISSING_ID })).rejects.toMatchObject({
        code: "STOCK_MOVEMENT_LOCATION_MISSING",
      });
      const none = new Set<number>();
      const scope = { companyId: w.companyId, stockItemId: item, locationIds: [w.locationId] };
      expect(() => assertMovementOwnership(scope, none, none)).toThrow(/does not belong to company/);
      expect(() => assertMovementOwnership(scope, new Set([item]), none)).toThrow(/not found/);
      const first = await post({});
      expect(await post({})).toEqual({ ...first, idempotent: true });
      const short = adapter.appendMovements;
      adapter.appendMovements = async (input) => (await short(input)).slice(1);
      const again = { source: { sourceType: "test", sourceId: "2", idempotencyKey: "two" } };
      await expect(post(again)).rejects.toMatchObject({ code: "STOCK_MOVEMENT_APPEND_INCOMPLETE" });
      const movementId = first.movements[0].id;
      await s.insert("canonical_stock_movement_requests", {
        company_id: w.companyId,
        idempotency_key: "no-audit",
        source_type: "test",
        source_id: "3",
        movement_ids: `{${movementId}}`,
      });
      await expect(
        post({ source: { sourceType: "test", sourceId: "3", idempotencyKey: "no-audit" } })
      ).rejects.toMatchObject({ code: "STOCK_MOVEMENT_IDEMPOTENCY_CORRUPT" });
    }));
});

describe("giving issued stock back at its exact value", () => {
  it("creates the row, does nothing for nothing, and settles a held shortage only when it is there", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Shirts");
      const scope = { companyId: w.companyId, locationId: w.locationId, stockItemId: item };
      const restore = (quantity: number, value: string) =>
        db.transaction((tx) => restoreInventoryByExactValue(tx, w.companyId, w.locationId, item, quantity, value));
      const held = (quantity: number, value: string) =>
        db.transaction((tx) => restoreHeldInventoryByExactValue(tx, scope, quantity, value, "hold"));
      expect(await restore(0, "0")).toMatchObject({ created: false, newQuantity: 0, valueDelta: "0.00" });
      expect(await s.balance(w.locationId, item)).toBeUndefined();
      await expect(held(1, "1")).rejects.toThrow("The held inventory row is missing");
      expect(await restore(3, "10")).toMatchObject({ created: true, newQuantity: 3, newTotalValue: 10 });
      await w.q("UPDATE inventory SET quantity = -2, total_value = -8 WHERE stock_item_id = $1", [item]);
      await expect(held(1, "4")).rejects.toThrow(/hold shortage could not be verified/);
      expect(await restore(1, "4")).toMatchObject({ newQuantity: -1, newTotalValue: -4, averageRate: 4 });
    }));
});

describe("correcting a closed sale", () => {
  const correct = (w: FactoryWorld, stockItemId: number, quantityDelta: string, over: Record<string, unknown> = {}) =>
    db.transaction((tx) =>
      valueClosedSaleChanges(tx, {
        companyId: w.companyId,
        locationId: w.locationId,
        originalId: 1,
        revision: 1,
        date: DAY,
        canSellNegativeStock: false,
        actor: { userId: w.userId, username: w.username },
        lines: [
          {
            stockItemId,
            previous: undefined,
            quantity: "5.000",
            sellingPrice: "3",
            totalSales: "15.00",
            quantityDelta,
            revenueDelta: "0.00",
            ...over,
          },
        ],
      })
    );
  const old = { id: 1, stockItemId: 1, quantity: "6", sellingPrice: "3", totalSales: "18", totalCost: "12" };

  it("is refused for an unknown item, too little stock or an inexact original cost", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Shirts");
      await s.hold(w.locationId, item, "4", "2", "8");
      await expect(correct(w, MISSING_ID, "1")).rejects.toThrow("Stock item is not available in this company");
      await expect(correct(w, item, "5")).rejects.toThrow("Insufficient stock for corrected quantity");
      await expect(correct(w, item, "-1", { previous: { ...old, valueMoved: null } })).rejects.toThrow(/not exact/);
      expect(await s.balance(w.locationId, item)).toMatchObject({ quantity: 4, value: 8 });
      await w.q("UPDATE inventory SET quantity = -1, total_value = -5 WHERE stock_item_id = $1", [item]);
      await expect(correct(w, item, "-1", { previous: { ...old, valueMoved: "12" } })).rejects.toThrow(/residue/);
    }));
});

describe("the inventory control account", () => {
  it("is refused when another writer just made one that cannot be used, and shared when it can", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      await startPerpetualInventory(w);
      const lookup = /select .* from "ledger_accounts" .*"code" = \$2/is;
      const race = async (type: string, over: Record<string, unknown> = {}) => {
        await w.q("DELETE FROM ledger_accounts WHERE company_id = $1 AND code = 'INVENTORY'", [w.companyId]);
        let id = 0;
        afterStatement(w, lookup, async () => {
          id = await s.account("INVENTORY", type, { name: "Inventory", ...over });
        });
        const found = await getOrCreateInventoryControlAccount(db, w.companyId).then(
          (account) => account.id === id,
          (error: unknown) => Reflect.get(Object(error), "reason")
        );
        return found;
      };
      expect(await race("Expense")).toBe("not_asset");
      expect(await race("Current Asset", { deleted_at: DAY })).toBe("deleted");
      expect(await race("Current Asset")).toBe(true);
    }));
});
