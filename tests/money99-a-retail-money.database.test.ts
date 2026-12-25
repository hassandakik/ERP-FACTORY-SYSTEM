/** Retail refunds, payment accounts and stock vouchers: whose account pays, and what an undo gives back. */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import { refundRetailPaymentsTx } from "../server/services/retail/retail-financial/refundRetailPaymentsTx";
import { ensureRetailAccountingSettingsTx } from "../server/services/retail/retail-accounting-settings/retailAccountingSettingsService";
import {
  retailSystemAccountIdTx,
  retailSystemAccountIdsTx,
} from "../server/services/retail/retail-sack-custody/retailLedgerPosting";
import { deleteRetailSystemVoucherTx } from "../server/services/retail/retail-voucher-deletion/retailVoucherDeletion";
import {
  retailStockSourceId,
  RETAIL_INVENTORY_ADJUSTMENT_ACCOUNT,
} from "../server/services/retail/retailInventoryJournal";
import { resolveRetailPaymentAccountTx } from "../server/services/retail/retailPaymentAccounts";
import { rowInserter } from "./helpers/insertRow";
import { asStoredEvidence, ledgerOf, postedAs, voucherOf, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const retail = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "retail" });
const actorOf = (w: FactoryWorld) => ({ userId: w.userId, username: w.username });

const saleOf = (w: FactoryWorld, over: Row = {}) =>
  rowInserter(w.one)("retail_pos_sales", {
    company_id: w.companyId,
    location_id: w.locationId,
    created_by: w.userId,
    idempotency_key: `${w.tag}S`,
    total_amount: "40.00",
    ...over,
  });

const paymentsOf = (w: FactoryWorld, sale: number) =>
  w.q(
    `SELECT payment_type AS type, method, amount::numeric(18,2)::text AS amount, ledger_account_id AS ledger,
            bank_account_id AS bank FROM retail_pos_payments WHERE sale_id = $1 ORDER BY id`,
    [sale]
  );

describe("retail refunds", () => {
  it("an old sale without payment rows is refunded from the location's cash account, up to what it was worth", async () => {
    await retail(async (w) => {
      const sale = await saleOf(w);
      const refund = (refundAmount: string, over: object = {}) =>
        db.transaction((tx) =>
          refundRetailPaymentsTx(tx, {
            companyId: w.companyId,
            saleId: sale,
            locationId: w.locationId,
            userId: w.userId,
            refundAmount,
            idempotencyKey: `${w.tag}R${refundAmount}`,
            ...over,
          })
        );
      await expect(refund("40.01")).rejects.toThrow("does not have enough paid value to refund");
      expect(await paymentsOf(w, sale)).toEqual([]);
      await expect(refund("1", { saleId: 2_147_483_000 })).rejects.toThrow("Retail sale not found");
      const [paid] = await refund("15");
      expect(paid.method).toBe("cash");
      const { cashLedgerAccountId: cash } = await db.transaction((tx) =>
        ensureRetailAccountingSettingsTx(tx, w.companyId, w.locationId)
      );
      expect(await paymentsOf(w, sale)).toEqual([
        { type: "payment", method: "cash", amount: "40.00", ledger: cash, bank: null },
        { type: "refund", method: "cash", amount: "15.00", ledger: cash, bank: null },
      ]);
      await expect(refund("30")).rejects.toThrow("Refund exceeds the remaining paid amount by 5.00");
      const till = await ledgerOf(w, `${w.tag}TILL`, "Bank");
      await expect(refund("1", { refundAccount: { ledgerAccountId: till } })).rejects.toThrow(
        "Manual refund account requires account refund destination"
      );
      await refund("5", { destination: "account", refundAccount: { ledgerAccountId: till } });
      expect((await paymentsOf(w, sale)).at(-1)).toEqual({
        type: "refund",
        method: "bank",
        amount: "5.00",
        ledger: till,
        bank: null,
      });
    });
  });

  it("only an active cash or bank account of the company can take a retail payment", async () => {
    await retail(async (w) => {
      const insert = rowInserter(w.one);
      const resolve = (selection: { ledgerAccountId?: number | null; bankAccountId?: number | null }) =>
        db.transaction((tx) => resolveRetailPaymentAccountTx(tx, w.companyId, selection));
      const cash = await ledgerOf(w, `${w.tag}CASH`, "Cash");
      const income = await ledgerOf(w, `${w.tag}INC`, "Income");
      const other = await insert("companies", { code: `${w.tag}O`, name: `${w.tag}O` });
      const bankOf = (company: number) =>
        insert("bank_accounts", {
          company_id: company,
          code: `${w.tag}B${company}`,
          name: "Bank",
          bank_name: "Bank",
          account_number: "1",
        });
      const [bank, foreign] = [await bankOf(w.companyId), await bankOf(other)];
      expect(await resolve({ ledgerAccountId: cash })).toEqual({
        ledgerAccountId: cash,
        bankAccountId: null,
        method: "cash",
      });
      expect(await resolve({ bankAccountId: bank })).toEqual({
        ledgerAccountId: null,
        bankAccountId: bank,
        method: "bank",
      });
      await expect(resolve({})).rejects.toThrow("Choose exactly one");
      await expect(resolve({ ledgerAccountId: cash, bankAccountId: bank })).rejects.toThrow("Choose exactly one");
      await expect(resolve({ ledgerAccountId: income })).rejects.toThrow("Retail payment ledger is unavailable");
      await expect(resolve({ bankAccountId: foreign })).rejects.toThrow("Retail payment bank account is unavailable");
    });
  });

  it("a retail posting account that is deleted or has another type is refused, never repaired", async () => {
    await retail(async (w) => {
      const deleted = await ledgerOf(w, "RETAIL-CASH", "Cash", { deleted_at: "2026-01-01", name: `${w.tag}1` });
      const typed = await ledgerOf(w, "RETAIL-SALES", "Expense", { name: `${w.tag}2` });
      const named = await ledgerOf(w, `${w.tag}INV`, "Expense", { name: "Retail Inventory Asset" });
      const codes = ["RETAIL-CASH", "RETAIL-SALES", "RETAIL-INVENTORY"];
      const outcome = await db
        .transaction((tx) => retailSystemAccountIdsTx(tx, w.companyId, codes))
        .catch((error: unknown) => error);
      expect(outcome).toMatchObject({ code: "RETAIL_ACCOUNT_CONFLICT" });
      expect(Reflect.get(Object(outcome), "conflicts")).toEqual([
        { code: "RETAIL-CASH", accountId: deleted, issue: "deleted", expectedType: "Cash", actualType: null },
        {
          code: "RETAIL-SALES",
          accountId: typed,
          issue: "type_differs",
          expectedType: "Income",
          actualType: "Expense",
        },
        {
          code: "RETAIL-INVENTORY",
          accountId: named,
          issue: "type_differs",
          expectedType: "Asset",
          actualType: "Expense",
        },
      ]);
      expect(
        await w.q("SELECT account_type AS type FROM ledger_accounts WHERE id = ANY($1) ORDER BY id", [
          [deleted, typed, named],
        ])
      ).toEqual([{ type: "Cash" }, { type: "Expense" }, { type: "Expense" }]);
    });
  });
});

/** Stock of one variant at 5 pieces of 3.00 after the voucher that added it, without a recorded earlier cost. */
async function oldStockVoucher(w: FactoryWorld, before: number, amount: string, sourceType = "retail-stock-product") {
  const insert = rowInserter(w.one);
  const own = { company_id: w.companyId };
  const product = await insert("retail_products", { ...own, code: `${w.tag}P`, name: "Shirt" });
  const variant = await insert("retail_product_variants", {
    ...own,
    product_id: product,
    barcode: `${w.tag}B`,
    size: "M",
  });
  await insert("retail_variant_inventory", {
    ...own,
    variant_id: variant,
    location_id: w.locationId,
    quantity: "5",
    average_cost: "3",
  });
  const event = `${w.tag}-edit`;
  await insert("retail_stock_movements", {
    ...own,
    variant_id: variant,
    location_id: w.locationId,
    created_by: w.userId,
    event_key: `${event}:${w.locationId}`,
    movement_type: "adjustment",
    quantity_before: String(before),
    quantity_after: "5",
    quantity_delta: String(5 - before),
    reference_type: "retail_product_edit",
    reference_id: String(product),
  });
  const [asset, adjustment] = await db.transaction(async (tx) => {
    const settings = await ensureRetailAccountingSettingsTx(tx, w.companyId, w.locationId);
    return [
      settings.inventoryAssetLedgerAccountId,
      await retailSystemAccountIdTx(tx, w.companyId, RETAIL_INVENTORY_ADJUSTMENT_ACCOUNT),
    ];
  });
  const source = retailStockSourceId(event);
  const voucher = await asStoredEvidence(w, async () => {
    const id = await voucherOf(
      w,
      [
        [Number(asset), amount, "0"],
        [Number(adjustment), "0", amount],
      ],
      {
        voucher_number: `RETAIL-STK-PRODUCT-${source}`,
        description: `Retail product stock · product ${product} · variant ${variant}`,
        source_module: "Retail",
        posted_by_engine: true,
      }
    );
    await postedAs(w, id, sourceType, source);
    return id;
  });
  const stock = async () =>
    (
      await w.q(
        "SELECT quantity::numeric(12,2)::text AS q, average_cost::numeric(12,4)::text AS cost FROM retail_variant_inventory WHERE variant_id = $1",
        [variant]
      )
    )[0];
  const remove = () => db.transaction((tx) => deleteRetailSystemVoucherTx(tx, w.companyId, voucher, actorOf(w)));
  return { voucher, stock, remove };
}

describe("undoing an old retail stock voucher that did not record its earlier cost", () => {
  it.each([
    ["the pieces that were there before keep the value that is left", 2, "7.00", { q: "2.00", cost: "4.0000" }],
    ["a first stock entry leaves nothing", 0, "15.00", { q: "0.00", cost: "0.0000" }],
  ])("%s", async (_name, before, amount, left) => {
    await retail(async (w) => {
      const world = await oldStockVoucher(w, before, amount);
      await world.remove();
      expect(await world.stock()).toEqual(left);
      expect(await w.q("SELECT id FROM vouchers WHERE id = $1 AND deleted_at IS NULL", [world.voucher])).toEqual([]);
    });
  });

  it.each([
    ["its earlier cost would be a fraction", 3, "5.00", undefined, "cannot be reconstructed exactly"],
    ["its first entry was for another value", 0, "14.00", undefined, "no longer reconciles to the journal"],
    ["another workflow posted it", 2, "7.00", "retail-opening", "through its originating workflow"],
  ])("is refused when %s", async (_name, before, amount, sourceType, message) => {
    await retail(async (w) => {
      const world = await oldStockVoucher(w, before, amount, sourceType);
      await expect(world.remove()).rejects.toThrow(message);
      expect(await world.stock()).toEqual({ q: "5.00", cost: "3.0000" });
    });
  });
});
