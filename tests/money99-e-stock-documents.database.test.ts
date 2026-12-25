/** Stock documents of one company: foreign rows are refused, and the exact values are kept. */
import { expect, it } from "vitest";

import { db, type DbTransaction } from "../server/db";
import { createCreditNoteTx } from "../server/services/inventory/credit-note-create/creditNoteCreate";
import { createStockTransferTx, type CreateStockTransferInput } from "../server/services/inventory/createStockTransfer";
import {
  assertCompanyScope,
  assertTransfer,
} from "../server/services/immutable-stock-transfer-revision-lifecycle/immutableStockTransferRevisionLifecycleAssertCompanyScope";
import { createImmutableStockTransferRevision } from "../server/services/immutable-stock-transfer-revision-lifecycle/createImmutableStockTransferRevision";
import { loadStockTransferVoucherViewItems } from "../server/services/inventory/loadStockTransferVoucherViewItems";
import { checkOrderCompany, checkTransferSources } from "../server/services/inventory/newTransferValidation";
import { applySilentProduction } from "../server/services/inventory/silentProductionService";
import { StockMovementBatch } from "../server/services/inventory/stock-batch/stockMovementBatch";
import {
  restoreIssuedValueTx,
  reverseReceivedValueTx,
} from "../server/services/inventory/value-exact-reversal/valueExactReversal";
import {
  allocateWasteDispatchNumberTx,
  wasteDispatchPostingIdentity,
} from "../server/services/inventory/wasteDispatchNumbering";
import { assertPersistedTransferScope } from "../server/services/stock-transfer-deletion/stockTransferDeletionHelpers";
import { updateStockTransfer } from "../server/storage/stock-ops/updateStockTransfer";
import { ledgerOf, voucherOf, type Row } from "./helpers/money99aVoucher";
import { stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const inTx = <T>(work: (tx: DbTransaction) => Promise<T>) => db.transaction(work);
type World = FactoryWorld & { s: Awaited<ReturnType<typeof stockRows>> };
const erp = <T>(work: (w: World) => Promise<T>) =>
  withFactoryWorld(async (w) => work(Object.assign(w, { s: await stockRows(w) })), { companyType: "erp" });

/** A stored transfer of `lines` into `destination`. */
async function transferOf(
  w: World,
  destination: number,
  lines: { item: number; source: number | null; quantity: string; value: string }[],
  over: Row = {},
  voucher: Row = {}
) {
  const voucherId = await w.s.voucher("Stock Transfer", { optional: false, ...voucher });
  const id = await w.s.insert("stock_transfer_vouchers", {
    voucher_id: voucherId,
    destination_location_id: destination,
    inventory_applied: true,
    ...over,
  });
  for (const line of lines)
    await w.s.insert("stock_transfer_items", {
      transfer_id: id,
      stock_item_id: line.item,
      source_location_id: line.source,
      quantity: line.quantity,
      rate: String(Number(line.value) / Number(line.quantity)),
      total_amount: line.value,
      value_moved: line.value,
    });
  return { id, voucherId };
}

it("a transfer revision or deletion only touches a transfer, places and items of the open company", async () => {
  await erp(async (w) => {
    const item = await w.s.item("Shirts");
    const closed = await w.s.item("Closed", { active: false });
    const shop = await w.s.place("Shop");
    const { id } = await transferOf(w, shop, [{ item, source: w.locationId, quantity: "2", value: "10" }]);
    const row = { company_id: w.companyId, voucher_type: "Stock Transfer", deleted_at: null };
    const check = (over: Row, companyId = w.companyId) =>
      assertTransfer({ ...row, ...over } as Parameters<typeof assertTransfer>[0], companyId);
    expect(() => check({}, w.companyId + 1)).toThrow("Stock transfer belongs to a different company");
    expect(() => check({ voucher_type: "Sales" })).toThrow("Voucher is not a stock transfer");
    expect(() => check({})).not.toThrow();

    const line = (sourceLocationId: number, stockItemId: number) => [{ sourceLocationId, stockItemId }];
    const scope = (items: { sourceLocationId: number; stockItemId: number }[]) =>
      inTx((tx) => assertCompanyScope(tx, w.companyId, shop, items));
    await expect(scope(line(-1, item))).rejects.toMatchObject({
      message: "One or more revision locations do not belong to the current company",
      code: "STOCK_TRANSFER_REVISION_SCOPE",
    });
    await expect(scope(line(w.locationId, closed))).rejects.toMatchObject({
      message: "One or more revision stock items do not belong to the current company or are inactive",
    });
    const deletion = (items: { sourceLocationId: number; stockItemId: number }[]) =>
      inTx((tx) => assertPersistedTransferScope({ tx, companyId: w.companyId, destinationLocationId: shop, items }));
    await expect(deletion(line(-1, item))).rejects.toMatchObject({
      message: "One or more stock transfer locations do not belong to the current company",
      status: 409,
    });
    await expect(deletion(line(w.locationId, -1))).rejects.toMatchObject({
      message: "One or more stock transfer items do not belong to the current company",
    });
    await expect(
      createImmutableStockTransferRevision({
        companyId: w.companyId,
        transferId: id,
        userId: w.userId,
        pending: false,
        items: [
          { sourceLocationId: shop, stockItemId: item, stockItemName: "Shirts", originalQuantity: 1, newQuantity: 2 },
        ],
      })
    ).rejects.toThrow("Revision source and destination locations must be different");
    expect(await w.q("SELECT id FROM stock_transfer_revisions WHERE transfer_id=$1", [id])).toEqual([]);
  });
});

it("a new transfer names a source for each item and only charges a company with a charge ledger", async () => {
  const lines = [{ stockItemId: 1, quantity: 1 }] as Parameters<typeof checkTransferSources>[0];
  expect(() => checkTransferSources(lines, null, 2)).toThrow("Each item must have a source location");
  await withFactoryWorld(
    async (w) => {
      await expect(checkOrderCompany(w.companyId, true)).rejects.toMatchObject({
        statusCode: 400,
        message: "This company does not use the supported stock transfer charge ledger.",
      });
      await expect(checkOrderCompany(w.companyId, false)).resolves.toBeUndefined();
    },
    { companyType: "supplier_partner" }
  );
});

it("a transfer request whose stored marker lost its transfer is refused", async () => {
  await erp(async (w) => {
    const item = await w.s.item("Shirts");
    const shop = await w.s.place("Shop");
    const input: CreateStockTransferInput = {
      companyId: w.companyId,
      requestId: "9f3a4a52-6d6e-4b3b-8a39-1f3a4a526d6e",
      items: [{ sourceLocationId: w.locationId, stockItemId: item, quantity: "1", rate: "5" }],
      sourceLocationId: w.locationId,
      destinationLocationId: shop,
      resolvedHeaderSourceId: w.locationId,
      effectiveDate: "2026-06-10",
      notes: "",
      optional: true,
      allowNegativeInventory: false,
      actorUserId: w.userId,
    };
    const first = await inTx((tx) => createStockTransferTx(tx, input));
    await w.q("DELETE FROM stock_transfer_items WHERE transfer_id=$1", [first.transfer.id]);
    await w.q("DELETE FROM stock_transfer_vouchers WHERE id=$1", [first.transfer.id]);
    await expect(inTx((tx) => createStockTransferTx(tx, input))).rejects.toMatchObject({
      code: "STOCK_DOCUMENT_IDEMPOTENCY_CORRUPT",
    });
  });
});

it("a transfer voucher shows its posted charges in the received rate", async () => {
  await erp(async (w) => {
    const item = await w.s.item("Shirts");
    const shop = await w.s.place("Shop");
    const creditAccountId = await ledgerOf(w, "TRUCKER", "Liability", { name: "Trucker" });
    const lifecycle = {
      status: "posted",
      revision: 1,
      charges: [{ description: "Truck", amountUsd: "4", debitAccountId: creditAccountId, creditAccountId }],
    };
    const { voucherId } = await transferOf(w, shop, [{ item, source: w.locationId, quantity: "2", value: "10" }], {
      charge_lifecycle: JSON.stringify(lifecycle),
      workflow_origin: "stock_transfer_order",
    });
    const [line] = await loadStockTransferVoucherViewItems(voucherId);
    expect([Number(line.rate), Number(line.totalAmount), Number(line.extraCost)]).toEqual([7, 14, 4]);
    expect(line.transferCosts?.charges).toEqual([expect.objectContaining({ description: "Truck", amountUsd: "4" })]);
  });
});

it("editing a transfer writes its places as the note while it is a draft", async () => {
  await erp(async (w) => {
    const item = await w.s.item("Shirts");
    const shop = await w.s.place("Shop");
    await w.s.hold(w.locationId, item, "10", "5", "50");
    const next = [{ sourceLocationId: w.locationId, stockItemId: item, quantity: "3", rate: "5" }];
    const open = await transferOf(w, shop, [], { inventory_applied: false }, { optional: true });
    await updateStockTransfer(open.id, shop, "  ", next);
    const [voucher] = await w.q<{ description: string }>("SELECT description FROM vouchers WHERE id=$1", [
      open.voucherId,
    ]);
    expect(voucher.description).toContain("Shop");

    expect(await w.s.balance(w.locationId, item)).toMatchObject({ quantity: 10, value: 50 });
  });
});

it("a returned estimate only values the pieces that are on hand again, and an unknown receipt leaves a shortage", async () => {
  await erp(async (w) => {
    const item = await w.s.item("Shirts");
    const never = await w.s.item("Never held");
    await w.s.hold(w.locationId, item, "-3", "5", "0");
    const source = await w.s.voucher("Sales");
    const params = {
      companyId: w.companyId,
      locationId: w.locationId,
      stockItemId: item,
      quantity: "5",
      value: "50",
      exact: false,
      sourceVoucherType: "Sales",
      sourceVoucherId: source,
    } as Parameters<typeof restoreIssuedValueTx>[1];
    await inTx((tx) => restoreIssuedValueTx(tx, params));
    expect(await w.s.balance(w.locationId, item)).toMatchObject({ quantity: 2, value: 20 });
    const moved = await inTx((tx) =>
      reverseReceivedValueTx(tx, { ...params, stockItemId: never, quantity: "4", value: "8" })
    );
    expect(moved.toNumber()).toBe(0);
    expect(await w.s.balance(w.locationId, never)).toMatchObject({ quantity: -4 });
  });
});

it("consumption takes stock out at the average cost it is held at", async () => {
  await erp(async (w) => {
    const item = await w.s.item("Shirts");
    await w.s.hold(w.locationId, item, "10", "5", "50");
    const done = await applySilentProduction({
      companyId: w.companyId,
      locationId: w.locationId,
      type: "Consumption",
      items: [{ stockItemId: item, quantity: 2, rate: 99 }],
      actor: { userId: w.userId, username: w.username },
    });
    expect(done.applied).toBe(1);
    expect(await w.s.balance(w.locationId, item)).toEqual({ quantity: 8, value: 40, rate: 5 });
    const [move] = await w.q("SELECT unit_cost::float8 AS cost FROM canonical_stock_movements WHERE stock_item_id=$1", [
      item,
    ]);
    expect(move).toEqual({ cost: 5 });
  });
});

it("a stock movement batch needs a balance check for issues and replays a receipt it already holds", async () => {
  await erp(async (w) => {
    const item = await w.s.item("Shirts");
    const receipt = {
      companyId: w.companyId,
      stockItemId: item,
      kind: "receipt" as const,
      quantity: "3",
      unitCost: "2",
      toLocationId: w.locationId,
      occurredAt: "2026-06-10T10:00:00.000Z",
      source: { sourceType: "test-receipt", sourceId: "1", idempotencyKey: `${w.tag}-1` },
    };
    const run = () =>
      inTx(async (tx) => {
        const batch = new StockMovementBatch(tx, w.companyId, new Set([item]), new Set([w.locationId]));
        expect(() =>
          batch.stage({ ...receipt, kind: "issue", toLocationId: null, fromLocationId: w.locationId })
        ).toThrow("stock-movement-batch-needs-balance-check");
        batch.stage(receipt);
        return [...(await batch.flush()).values()].map((result) => result.idempotent);
      });
    expect(await run()).toEqual([false]);
    expect(await run()).toEqual([true]);
    expect(await w.q("SELECT id FROM canonical_stock_movements WHERE stock_item_id=$1", [item])).toHaveLength(1);
  });
});

it("a credit note names its items and places before it is stored", async () => {
  await erp(async (w) => {
    const till = await ledgerOf(w, "TILL", "Cash");
    const note = (items: unknown) =>
      inTx((tx) =>
        createCreditNoteTx(
          tx,
          w.companyId,
          { noteType: "Credit Note", voucherDate: "2026-06-10", cashAccountId: till, cashAccountType: "ledger", items },
          { userId: w.userId, username: w.username }
        )
      );
    await expect(note([])).rejects.toThrow("At least one item is required");
    await expect(note([{ stockItemId: "x", locationId: 1, quantity: 1, rate: 1 }])).rejects.toThrow(
      "Invalid stockItemId: x"
    );
    await expect(note([{ stockItemId: 4, locationId: "", quantity: 1, rate: 1 }])).rejects.toThrow(
      "Invalid locationId for item 4: "
    );
    expect(await w.q("SELECT id FROM vouchers WHERE company_id=$1", [w.companyId])).toEqual([]);
  });
});

it("a waste dispatch skips a number an old posting still holds", async () => {
  await erp(async (w) => {
    const voucher_id = await voucherOf(w, []);
    await w.s.insert("accounting_posting_requests", {
      company_id: w.companyId,
      idempotency_key: wasteDispatchPostingIdentity(w.companyId, "WD-2026-0001").idempotencyKey,
      request_fingerprint: "a".repeat(64),
      source_type: "waste-dispatch",
      source_id: "1",
      voucher_id,
    });
    expect(await inTx((tx) => allocateWasteDispatchNumberTx(tx, w.companyId, 2026))).toBe("WD-2026-0002");
  });
});
