/** Retail sales, transfers, counts and receipts: records of another shop, day or state are refused. */
import { describe, expect, it } from "vitest";

import { db, type DbTransaction } from "../server/db";
import { assertReceiptDate } from "../server/services/retail/confirm-sack-intake/assertReceiptDate";
import { planRetailInventoryOpeningTx } from "../server/services/retail/planRetailInventoryOpeningTx";
import { saveRetailCashReasonAccountsTx } from "../server/services/retail/retail-cash-journal/retailCashJournal";
import { settleRetailSaleTx } from "../server/services/retail/retail-financial/settleRetailSaleTx";
import { ensureRetailAccountingSettingsTx } from "../server/services/retail/retail-accounting-settings/retailAccountingSettingsService";
import { reconcileSackOffload } from "../server/services/retail/retail-sack-custody/retailSackOffloadProjection.mjs";
import { assertOpenCashDate } from "../server/services/retail/retail-sack-custody/factorySackPaymentJournals";
import { assertCountIsCurrent } from "../server/services/retail/retail-stock-count/applyCountMovement";
import { recordRetailStockCountEntry } from "../server/services/retail/retail-stock-count/recordRetailStockCountEntry";
import { cancelRetailStockCount } from "../server/services/retail/retail-stock-count/retailStockCountCancelRetailStockCount";
import {
  createRetailStockCountSession,
  withTransaction,
} from "../server/services/retail/retail-stock-count/startRetailStockCountSession";
import { verifyLegacyJournalsTx } from "../server/services/retail/retail-supplier-purchase-cost-correction/retailSupplierPurchaseLegacyJournals";
import { moveRetailTransferDeltasTx } from "../server/services/retail/retail-transfer-documents/moveRetailTransferDeltasTx";
import { document } from "../server/services/retail/retail-transfer-documents/retailTransferLines";
import { readRetailNetPositionStock } from "../server/services/retail/retailNetPositionStock";
import { parseRetailReceiptFilters } from "../server/services/retail/retailReceiptFilters";
import { listRetailSupplierPurchases } from "../server/services/retail/retailSupplierPurchaseHistory";
import { assertReceiptMembership } from "../server/services/retail/reverse-sack-trip/readTripReceipts";
import { prepare } from "../server/services/retail/sackPaymentAuthorization";
import { whileChanging } from "./helpers/money99aRoute";
import { ledgerOf, voucherOf, type Row } from "./helpers/money99aVoucher";
import { stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const inTx = <T>(work: (tx: DbTransaction) => Promise<T>) => db.transaction(work);
type World = FactoryWorld & { s: Awaited<ReturnType<typeof stockRows>> };
const retail = <T>(work: (w: World) => Promise<T>) =>
  withFactoryWorld(async (w) => work(Object.assign(w, { s: await stockRows(w) })), { companyType: "retail" });
const actorOf = (w: World) => ({ userId: w.userId, username: w.username });
async function variant(w: World, name = "Shirt") {
  const company_id = w.companyId;
  const product_id = await w.s.insert("retail_products", { company_id, code: `${w.tag}${name}`, name });
  return w.s.insert("retail_product_variants", { company_id, product_id, barcode: `${w.tag}${name}`, size: "M" });
}
const hold = (w: World, variant_id: number, location_id: number, quantity: string, average_cost: string) =>
  w.s.insert("retail_variant_inventory", { company_id: w.companyId, variant_id, location_id, quantity, average_cost });
const held = async (w: World, location: number) =>
  (
    await w.q<{ quantity: number; cost: number }>(
      "SELECT quantity::float8 AS quantity, average_cost::float8 AS cost FROM retail_variant_inventory WHERE company_id=$1 AND location_id=$2",
      [w.companyId, location]
    )
  )[0];

describe("rules that need no stored record", () => {
  it("a receipt filter needs a real date", () => {
    for (const receivedFrom of ["yesterday", ["2026-01-01"]])
      expect(() => parseRetailReceiptFilters({ receivedFrom })).toThrow("Invalid receipt date");
  });

  it("a sack offload must move exactly its value, and a trip needs exactly its receipts", () => {
    const side = (value: string) => ({ quantity: "1", averageCost: "1", valueDelta: `${value}.${"0".repeat(12)}` });
    const moved = [{ source: side("-10"), destination: side("10") }];
    expect(reconcileSackOffload(moved, "10").combinedDelta).toMatch(/^0/);
    expect(() => reconcileSackOffload(moved, "11")).toThrow(
      "Offload cannot reconcile exact cost to aggregate inventory"
    );
    const trip = { reservedCount: 1, lines: [] } as object as Parameters<typeof assertReceiptMembership>[1];
    expect(() => assertReceiptMembership([], trip)).toThrow("Retail receipts and the Factory trip do not reconcile");
  });
});

it("a cash movement reason maps to one account of the shop's own company", async () => {
  await retail(async (w) => {
    const own = await ledgerOf(w, "RENT", "Expense");
    const save = (over: Row) =>
      inTx((tx) =>
        saveRetailCashReasonAccountsTx(
          tx,
          w.companyId,
          [{ reasonCode: "rent", ...over }] as Parameters<typeof saveRetailCashReasonAccountsTx>[2],
          actorOf(w)
        )
      );
    await expect(save({ ledgerAccountId: own, bankAccountId: 1 })).rejects.toThrow("maps to one account");
    await expect(save({ ledgerAccountId: -1 })).rejects.toThrow(
      "One or more Retail ledger accounts belong to another company"
    );
    await expect(save({ bankAccountId: -1 })).rejects.toThrow("Retail bank account belongs to another company");
    expect(await w.q("SELECT id FROM retail_cash_reason_accounts WHERE company_id=$1", [w.companyId])).toEqual([]);
  });
});

it("a sale is settled on an account of its payment type, and a free sale posts nothing", async () => {
  await retail(async (w) => {
    const bank = await w.s.insert("bank_accounts", {
      company_id: w.companyId,
      bank_name: "Bank",
      name: "Shop bank",
      account_number: w.tag,
      code: w.tag,
    });
    const sale = {
      companyId: w.companyId,
      locationId: w.locationId,
      saleId: 1,
      saleIdempotencyKey: `${w.tag}-1`,
      totalAmount: "10",
      totalCost: "4",
      userId: w.userId,
    };
    type Settle = Parameters<typeof settleRetailSaleTx>[1];
    const settle = (over: Row) => inTx((tx) => settleRetailSaleTx(tx, { ...sale, ...over } as Settle));
    await expect(settle({ payments: [{ method: "credit", amount: "10" }] })).rejects.toThrow(
      "A selected customer is required for Retail credit sales"
    );
    const customerId = await w.s.insert("customers", { company_id: w.companyId, code: w.tag, legal_name: "Buyer" });
    await expect(
      settle({ customerId, payments: [{ method: "credit", amount: "10", bankAccountId: bank }] })
    ).rejects.toThrow("Customer credit must post to the selected customer's ledger");
    await expect(settle({ payments: [{ method: "cash", amount: "10", bankAccountId: bank }] })).rejects.toThrow(
      "Selected Retail account does not match the payment type"
    );
    expect(await settle({ totalAmount: "0", totalCost: "0", payments: [] })).toEqual({ payments: [], voucherId: null });
    expect(await w.q("SELECT id FROM vouchers WHERE company_id=$1", [w.companyId])).toEqual([]);
  });
});

it("a transfer into a short shop takes the incoming cost, and is only reversed while the pieces are there", async () => {
  await retail(async (w) => {
    const shop = await w.s.place("Shop");
    const shirt = await variant(w);
    await hold(w, shirt, w.locationId, "10", "4");
    await hold(w, shirt, shop, "-3", "9");
    const move = (quantity: number, revision: number, canSellNegativeStock = true) =>
      inTx((tx) =>
        moveRetailTransferDeltasTx(
          tx,
          {
            companyId: w.companyId,
            opId: 7,
            from: w.locationId,
            to: shop,
            revision,
            actor: actorOf(w),
            canSellNegativeStock,
          } as Parameters<typeof moveRetailTransferDeltasTx>[1],
          [{ variantId: shirt, quantity }]
        )
      );
    await move(5, 1);
    expect(await held(w, shop)).toEqual({ quantity: 2, cost: 4 });
    await expect(move(-4, 2)).rejects.toMatchObject({
      statusCode: 409,
      message: "The receiving stock is no longer available for a complete reversal",
    });
    expect((await held(w, shop)).quantity).toBe(2);

    // A stored transfer without its own date shows the shop's local day, or the Beirut day for a bad timezone.
    const op = {
      id: 7,
      companyId: w.companyId,
      operationType: "transfer",
      metadata: { fromLocationId: w.locationId, toLocationId: shop, revision: 1 },
      createdAt: new Date("2026-06-10T23:30:00Z"),
    } as object as Parameters<typeof document>[1];
    const day = async (timezone: string) => {
      await w.q("DELETE FROM company_settings WHERE company_id=$1", [w.companyId]);
      await w.s.insert("company_settings", { company_id: w.companyId, timezone });
      return (await inTx((tx) => document(tx, op))).voucherDate;
    };
    expect([await day("Africa/Lubumbashi"), await day("Nowhere/Town")]).toEqual(["2026-06-11", "2026-06-11"]);
  });
});

it("a stock count is opened in an active shop, records unexpected pieces, and stays closed once finalized", async () => {
  await retail(async (w) => {
    const base = { companyId: w.companyId, userId: w.userId };
    await expect(createRetailStockCountSession({ ...base, locationId: -1 })).rejects.toThrow(
      "Location is not active or does not belong to the company"
    );
    const session = await w.s.insert("retail_stock_count_sessions", {
      company_id: w.companyId,
      location_id: w.locationId,
      code: w.tag,
      created_by: w.userId,
      status: "counting",
    });
    const shirt = await variant(w);
    const line =
      "INSERT INTO retail_stock_count_lines(company_id,session_id,variant_id,expected_quantity,status) VALUES($1,$2,$3,4,'uncounted')";
    // Another till adds the line first: this count lands on that line.
    await whileChanging(w, /insert into "retail_stock_count_lines"/, [line, [w.companyId, session, shirt]], () =>
      recordRetailStockCountEntry({ ...base, sessionId: session, variantId: shirt, quantity: 3, mode: "set" })
    );
    const rows = await w.q(
      "SELECT expected_quantity::float8 AS expected, counted_quantity::float8 AS counted FROM retail_stock_count_lines WHERE session_id=$1",
      [session]
    );
    expect(rows).toEqual([{ expected: 4, counted: 3 }]);
    type Current = Parameters<typeof assertCountIsCurrent>;
    await expect(
      withTransaction(await inTx(async (tx) => tx), (tx) =>
        assertCountIsCurrent(tx, w.companyId, { id: session } as Current[2], { countedAt: null } as Current[3])
      )
    ).rejects.toMatchObject({ code: "STOCK_COUNT_RECOUNT_REQUIRED" });
    await w.q("UPDATE retail_stock_count_sessions SET status='finalized' WHERE id=$1", [session]);
    await expect(cancelRetailStockCount({ ...base, sessionId: session })).rejects.toMatchObject({
      code: "STOCK_COUNT_FINALIZED",
    });
  });
});

it("sacks waiting to be opened are counted once, from their own account", async () => {
  await retail(async (w) => {
    const pending = await ledgerOf(w, "RETAIL-PENDING-SACK", "Asset");
    const balances = new Map([[pending, { debit: 30, credit: 0 }]]) as object as Parameters<
      typeof readRetailNetPositionStock
    >[4];
    const account = {
      id: pending,
      code: "RETAIL-PENDING-SACK",
      accountType: "Asset",
      openingBalance: "0",
      openingBalanceSide: "Dr",
    };
    const stock = await readRetailNetPositionStock(
      w.companyId,
      "retail",
      null,
      [account] as Parameters<typeof readRetailNetPositionStock>[3],
      balances
    );
    expect([stock?.value, stock?.accountIds.has(pending)]).toEqual([30, true]);
  });
});

it("supplier receipts are found by a part of their reference, taken literally", async () => {
  await retail(async (w) => {
    const receipt = (reference_id: string) =>
      w.s.insert("retail_stock_operations", {
        company_id: w.companyId,
        operation_type: "supplier_purchase",
        idempotency_key: reference_id,
        reference_id,
        created_by: w.userId,
        metadata: JSON.stringify({ invoiceDate: "2026-06-01" }),
      });
    await receipt("INV-10_A");
    await receipt("INV-10XA");
    const found = JSON.stringify(await listRetailSupplierPurchases(w.companyId, { query: " 10_a " }));
    expect([found.includes("INV-10_A"), found.includes("INV-10XA")]).toEqual([true, false]);
  });
});

it("retail cash and receipts stay out of future and closed days", async () => {
  await retail(async (w) => {
    await expect(inTx((tx) => assertOpenCashDate(tx, w.companyId, "2099-01-01"))).rejects.toThrow(
      "Cash movement date must be in an open period and cannot be in the future"
    );
    await expect(inTx((tx) => prepare(tx, w.companyId, 1))).rejects.toThrow(
      "Paired cash posting requires an authorized Retail finance owner"
    );
    const none = { ledgerAccountId: null } as Parameters<typeof verifyLegacyJournalsTx>[4];
    await expect(inTx((tx) => verifyLegacyJournalsTx(tx, w.companyId, [], [2, 1], none))).rejects.toThrow(
      "legacy voucher identities changed"
    );
    const second = await w.s.place("Shop");
    const own = await ledgerOf(w, "SHOPSTOCK", "Asset");
    await inTx((tx) => ensureRetailAccountingSettingsTx(tx, w.companyId, null));
    await inTx((tx) => ensureRetailAccountingSettingsTx(tx, w.companyId, second));
    await w.q(
      "UPDATE retail_accounting_settings SET inventory_asset_ledger_account_id=$1 WHERE company_id=$2 AND location_id=$3",
      [own, w.companyId, second]
    );
    const plan = await inTx((tx) => planRetailInventoryOpeningTx(tx, w.companyId, "2026-06-01"));
    expect(JSON.stringify(plan)).toContain("2026-06-01");

    await w.s.insert("fiscal_period_closures", {
      company_id: w.companyId,
      closing_voucher_id: await voucherOf(w, []),
      retained_earnings_account_id: await ledgerOf(w, "RETAINED", "Equity"),
      closed_by_user_id: w.userId,
      period_start_date: "2026-05-01",
      period_end_date: "2026-05-31",
      net_income: "0",
      total_income: "0",
      total_expense: "0",
      status: "CLOSED",
    });
    const receipt = (tx: DbTransaction) =>
      ({
        tx,
        companyId: w.companyId,
        meta: { invoiceDate: "2026-05-20" },
        adopt: false,
        actor: actorOf(w),
      }) as object as Parameters<typeof assertReceiptDate>[0];
    await expect(inTx((tx) => assertReceiptDate(receipt(tx)))).rejects.toThrow(
      "Receipt date is in a closed accounting period"
    );
  });
});
