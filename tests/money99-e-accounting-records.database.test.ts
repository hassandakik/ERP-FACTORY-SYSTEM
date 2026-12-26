/** What the accounting services store, skip or refuse for unusual stored records. Everything is rolled back. */
import type { Request } from "express";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { vouchers } from "../shared/schema";
import { db, type DbTransaction } from "../server/db";
import { assertFxSourceVoucherDeletableTx } from "../server/services/accounting/automaticFxVoucherGuard";
import { syncFactoryStockJournalStep1 } from "../server/services/accounting/perpetualInventory/factoryStockJournalSteps";
import { systemAccountIdsTx } from "../server/services/accounting/perpetualInventory/linkedJournal";
import { reconcilePerpetualInventory } from "../server/services/accounting/perpetualInventory/reconciliation";
import {
  STOCK_ADJUSTMENT_BACKFILL_NARRATION_PREFIX,
  syncStockAdjustmentInventoryTx,
} from "../server/services/accounting/perpetualInventory/stockAdjustments";
import { postPreCutoverOffloadMovementTx } from "../server/services/accounting/perpetualInventory/stockReceiptsHelpers";
import { removeContainerStockInJournalsTx } from "../server/services/accounting/perpetualInventory/stockReceiptsSyncPurchaseOrderGitTx";
import { planStockAdjustmentBackfillReversal } from "../server/services/accounting/stock-adjustment-backfill-reversal/stockAdjustmentBackfillReversal";
import { derivePlan } from "../server/services/accounting/stock-adjustment-inventory-side/stockAdjustmentInventorySideHelpers";
import { removeLinkedPaymentRecordsTx } from "../server/services/vouchers/removeLinkedPaymentRecordsTx";
import { MoneyDecimal } from "../server/lib/money";
import { asStoredEvidence, ledgerOf, linesOf, postedAs, voucherOf } from "./helpers/money99aVoucher";
import { stockRows } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const inTx = <T>(work: (tx: DbTransaction) => Promise<T>) => db.transaction(work);
const supplierPartner = (w: FactoryWorld) =>
  asStoredEvidence(w, () => w.q("UPDATE companies SET company_type='supplier_partner' WHERE id=$1", [w.companyId]));
const cutOver = (w: FactoryWorld, plan: unknown = {}) =>
  asStoredEvidence(w, () =>
    w.q(
      "INSERT INTO gl_inventory_cutovers(company_id,effective_from,opening_plan,applied_by,status) VALUES($1,'2026-01-01',$2,'test','ACTIVE')",
      [w.companyId, JSON.stringify(plan)]
    )
  );
const live = async (w: FactoryWorld, id: number) =>
  (await w.q("SELECT 1 FROM vouchers WHERE id=$1 AND deleted_at IS NULL", [id])).length === 1;

describe("stock adjustment vouchers", () => {
  it("in a foreign currency, or of a supplier partner, are left out of the inventory line plans", async () => {
    await withFactoryWorld(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Item");
      const inventory = await s.account("INVENTORY", "Asset");
      const adjusting = await s.account("STOCK_ADJUSTMENT", "Expense");
      const line = { item, quantity: "1", rate: "10", total: "10" };
      const oneSided = await s.adjustment("Production", line, { currency: "CFA" });
      const reversed = await s.adjustment("Production", line, { currency: "CFA" });
      await asStoredEvidence(w, async () => {
        const entry = { company_id: w.companyId, debit_amount: "0", credit_amount: "10" };
        await s.insert("voucher_entries", { ...entry, voucher_id: oneSided.voucher_id, ledger_account_id: adjusting });
        await s.insert("voucher_entries", {
          ...entry,
          voucher_id: reversed.voucher_id,
          ledger_account_id: inventory,
          narration: STOCK_ADJUSTMENT_BACKFILL_NARRATION_PREFIX,
        });
      });
      await supplierPartner(w);
      const plan = await derivePlan(w.client, w.companyId);
      expect(plan.blockers.map((blocker) => blocker.code)).toEqual(["SUPPLIER_PARTNER_COMPANY"]);
      expect(plan.skipped.map((row) => [row.voucherId, row.reason])).toContainEqual([
        oneSided.voucher_id,
        "NON_USD_VOUCHER",
      ]);
      const back = await planStockAdjustmentBackfillReversal(w.companyId);
      expect(back.skipped).toEqual([expect.objectContaining({ voucherId: reversed.voucher_id })]);
      expect(back.vouchers).toEqual([]);
    });
  });

  it("post the difference between the document and the stock moved to Inventory Adjustment", async () => {
    await withFactoryWorld(async (w) => {
      const s = await stockRows(w);
      const cost = await ledgerOf(w, "USED", "Expense");
      const line = { item: await s.item("Item"), quantity: "-1", rate: "10", total: "10" };
      const { voucher_id, line_id } = await s.adjustment("Consumption", line);
      await asStoredEvidence(w, async () => {
        await s.insert("voucher_entries", {
          company_id: w.companyId,
          voucher_id,
          ledger_account_id: cost,
          debit_amount: "10",
          credit_amount: "0",
        });
        await w.q("UPDATE stock_adjustment_items SET value_moved='7' WHERE id=$1", [line_id]);
      });
      await cutOver(w);
      await inTx((tx) => syncStockAdjustmentInventoryTx(tx, w.companyId, voucher_id));
      expect((await linesOf(w, voucher_id)).map(([, debit, credit]) => [debit, credit])).toEqual([
        ["10.00", "0.00"],
        ["0.00", "7.00"],
        ["0.00", "3.00"],
      ]);
    });
  });
});

describe("the perpetual inventory switch", () => {
  it("writes no factory stock journal for a supplier partner and lists Retail stock when there is any", async () => {
    await withFactoryWorld(async (w) => {
      await cutOver(w);
      await ledgerOf(w, "RETAIL-INVENTORY", "Asset");
      const { lines } = await reconcilePerpetualInventory(db, w.companyId);
      expect(lines.find((row) => row.accountCode === "RETAIL-INVENTORY")).toMatchObject({
        ledger: "0.00",
        difference: "0.00",
      });
      await supplierPartner(w);
      const step = await inTx((tx) => syncFactoryStockJournalStep1(tx, w.companyId, "2026-06-15"));
      expect(step).toMatchObject({ done: true, value: { voucherId: null, skipped: "supplier-partner" } });
    });
  });

  it("puts an old container's opening purchase cost back in transit and removes its stock-in journals", async () => {
    await withFactoryWorld(async (w) => {
      const s = await stockRows(w);
      const supplier_id = await s.supplier();
      const containerId = await s.container({ supplier_id });
      const [asset, other] = [await ledgerOf(w, "STOCK", "Asset"), await ledgerOf(w, "OTHER", "Expense")];
      const bought = await voucherOf(w, [
        [other, "100", "0"],
        [asset, "0", "100"],
      ]);
      const po = await s.insert("purchase_orders", {
        company_id: w.companyId,
        container_id: containerId,
        supplier_id,
        po_number: `${w.tag}PO`,
        items_total: "100",
        voucher_id: bought,
      });
      await cutOver(w, { goodsInTransitPurchaseOrderIds: [po] });
      const numbers = await inTx((tx) =>
        postPreCutoverOffloadMovementTx(tx, {
          companyId: w.companyId,
          containerId,
          containerNumber: "C",
          offloadDate: "2025-12-01",
          locationId: null,
          valueDelta: new MoneyDecimal(0),
          mode: "toTransit",
          reason: "Undo",
        })
      );
      // Everything the opening holds in transit is already there, so nothing moves.
      expect(numbers).toEqual([]);

      const stockIn = await voucherOf(w, [], { voucher_number: `STOCK-IN-${containerId}` });
      await inTx((tx) => removeContainerStockInJournalsTx(tx, w.companyId, containerId));
      expect(await live(w, stockIn)).toBe(false);
    });
  });

  it("stops when a system account it needs was deleted", async () => {
    await withFactoryWorld(async (w) => {
      await ledgerOf(w, "COGS", "Expense", { deleted_at: "2026-01-01" });
      await expect(inTx((tx) => systemAccountIdsTx(tx, w.companyId, ["COGS"]))).rejects.toThrow(
        "A required system account is not available"
      );
    });
  });
});

describe("vouchers other workflows own", () => {
  it("an FX revaluation and an FX agent settlement are not deleted here", async () => {
    await withFactoryWorld(async (w) => {
      const [revaluation, settlement, plain] = [await voucherOf(w, []), await voucherOf(w, []), await voucherOf(w, [])];
      await postedAs(w, revaluation, "factory-fx-wallet-revaluation");
      await asStoredEvidence(w, () =>
        w.q(
          `INSERT INTO factory_fx_agent_wallet_operations(company_id,wallet_id,kind,effective_date,rate_usd_per_eur,
             request_key,source_amount,source_book_usd,source_currency,target_amount,target_currency,voucher_id)
           VALUES($1,1,'USD_TO_EUR','2026-06-15',1,$2,1,1,'USD',1,'EUR',$3)`,
          [w.companyId, `${w.tag}k`, settlement]
        )
      );
      const check = (id: number) => inTx((tx) => assertFxSourceVoucherDeletableTx(tx, w.companyId, id));
      await expect(check(revaluation)).rejects.toThrow(/FX/i);
      await expect(check(settlement)).rejects.toThrow(/FX/i);
      await expect(check(plain)).resolves.toBeUndefined();
    });
  });

  it("a rent payment removed with its voucher gives the month its unpaid amount back", async () => {
    await withFactoryWorld(async (w) => {
      const id = await voucherOf(w, []);
      const s = await stockRows(w);
      const [ledgerRow, payment] = await asStoredEvidence(w, async () => {
        const month = { company_id: w.companyId, contract_id: 1, unit_id: 1 };
        const row = await s.insert("property_monthly_ledger", {
          ...month,
          year: 2026,
          month: 6,
          expected_amount: "100",
          paid_amount: "70",
        });
        const paid = { ...month, for_month: 6, for_year: 2026, payment_date: "2026-06-15", amount: "30" };
        return [row, await s.insert("property_payments", { ...paid, ledger_row_id: row, voucher_id: id })];
      });
      const [voucher] = await db.select().from(vouchers).where(eq(vouchers.id, id));
      const req = { session: { userId: w.userId, username: w.username, currentCompanyId: w.companyId } } as Request;
      await asStoredEvidence(w, () => inTx((tx) => removeLinkedPaymentRecordsTx(tx, voucher, w.userId, req)));
      expect(await w.q("SELECT id FROM property_payments WHERE id=$1", [payment])).toEqual([]);
      const [{ paid }] = await w.q<{ paid: number }>(
        "SELECT paid_amount::float8 AS paid FROM property_monthly_ledger WHERE id=$1",
        [ledgerRow]
      );
      expect(paid).toBe(40);
    });
  });
});
