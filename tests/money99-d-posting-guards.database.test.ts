/** Guards inside a posting: a row that changed after it was checked stops the posting, and nothing is half-written. */
import { describe, expect, it, vi } from "vitest";

import { db } from "../server/db";
import { logger } from "../server/lib/logger";
import { inspectBaleRemovalCyclesTx } from "../server/services/factory/stock/baleRemovalCycles";
import { readVoucherAuditState, writeVoucherAuditTx } from "../server/services/helpers/voucherAuditTrail";
import { postAccrualPassTx } from "../server/services/rental/shared/accrual-posting";
import { maybeRunAutoTransfer } from "../server/services/rental/shared/auto-transfer";
import { queueRevisedTransferWhatsApp } from "../server/routes/vouchers/immutableStockTransferRevisionRoutesHelpers";
import { guardVoucherWithEntriesCorrection } from "../server/services/vouchers/transfer/guardVoucherWithEntriesCorrection";
import { defined } from "../shared/defined";
import { rowInserter } from "./helpers/insertRow";
import { whileChanging } from "./helpers/money99aRoute";
import { asStoredEvidence, ledgerOf } from "./helpers/money99aVoucher";
import { stockRows } from "./helpers/money99bStock";
import { strangerCompany } from "./helpers/money99dAlone";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const DAY = "2026-05-04";
const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });

describe("a rent accrual", () => {
  async function month(w: FactoryWorld) {
    const insert = rowInserter(w.one);
    const company_id = w.companyId;
    const unit = await insert("property_units", {
      company_id,
      module: "ERP",
      unit_type: "SHOP",
      location_group: "Mall",
      unit_number: "1",
    });
    const contract = await insert("property_contracts", {
      company_id,
      module: "ERP",
      unit_id: unit,
      tenant_name: "Tenant",
      start_date: "2026-01-01",
      currency: "USD",
    });
    const row = await insert("property_monthly_ledger", {
      company_id,
      module: "ERP",
      contract_id: contract,
      unit_id: unit,
      year: 2026,
      month: 5,
      expected_amount: "100",
    });
    const rent = await ledgerOf(w, "RENT", "Expense");
    const due = await ledgerOf(w, "DUE", "Liability");
    const post = (ledgerRowIds: number[]) =>
      db.transaction((tx) =>
        postAccrualPassTx(tx, {
          companyId: w.companyId,
          module: "ERP",
          pass: "accrual",
          voucherDate: DAY,
          description: "Rent for May",
          currency: "USD",
          lines: [
            { ledgerAccountId: rent, debit: "100", credit: "0", narration: "Rent" },
            { ledgerAccountId: due, debit: "0", credit: "100", narration: "Rent" },
          ],
          ledgerRowIds,
          options: {},
        })
      );
    const vouchers = () => w.q("SELECT id FROM vouchers WHERE company_id = $1", [w.companyId]);
    return { row, post, vouchers };
  }

  it("posts each month once: no month, a month twice and a month taken meanwhile are refused", () =>
    erp(async (w) => {
      const { row, post, vouchers } = await month(w);
      await expect(post([])).rejects.toThrow("RENTAL_ACCRUAL_INVALID_LEDGER_ROWS");
      await expect(post([row, row])).rejects.toThrow("RENTAL_ACCRUAL_INVALID_LEDGER_ROWS");
      const taken = whileChanging(
        w,
        /^update "property_monthly_ledger"/,
        ["UPDATE property_monthly_ledger SET module = 'OTHER' WHERE id = $1", [row]],
        () => post([row])
      );
      await expect(taken).rejects.toThrow("RENTAL_ACCRUAL_MONTH_STAMP_MISMATCH");
      expect(await vouchers()).toEqual([]);
      const voucher = await post([row]);
      expect(await vouchers()).toEqual([{ id: voucher }]);
      expect(await w.q("SELECT accrual_voucher_id FROM property_monthly_ledger WHERE id = $1", [row])).toEqual([
        { accrual_voucher_id: voucher },
      ]);
    }));
});

describe("a rental receipt passed on to another company", () => {
  it("is not posted while the clearing account is deleted, and the account stays deleted", () =>
    erp(async (w) => {
      const insert = rowInserter(w.one);
      const other = await strangerCompany(w);
      const till = await ledgerOf(w, "TILL", "Cash");
      const theirs = await insert("ledger_accounts", {
        company_id: other,
        code: "T",
        name: "Till",
        account_type: "Cash",
      });
      const clearing = await ledgerOf(w, "TRANSFER-CLEARING", "Asset", { deleted_at: DAY });
      await insert("rental_auto_transfer_configs", {
        company_id: w.companyId,
        module: "ERP",
        dest_company_id: other,
        dest_ledger_account_id: theirs,
        enabled: true,
      });
      await maybeRunAutoTransfer(w.companyId, "ERP", till, "50", DAY, "Shop 1");
      expect(await w.q("SELECT id FROM vouchers WHERE company_id = ANY($1)", [[w.companyId, other]])).toEqual([]);
      expect(await w.q("SELECT deleted_at IS NULL AS live FROM ledger_accounts WHERE id = $1", [clearing])).toEqual([
        { live: false },
      ]);
    }));
});

describe("a removed bale brought back", () => {
  it("counts as returned only by a movement that mirrors its removal", () =>
    withFactoryWorld(async (w) => {
      const s = await stockRows(w);
      const item = await s.item("Bale");
      const move = (over: Record<string, unknown>) =>
        s.insert("canonical_stock_movements", {
          company_id: w.companyId,
          stock_item_id: item,
          location_id: w.locationId,
          quantity_delta: -1,
          unit_cost: 5,
          movement_kind: "adjustment",
          source_type: "factory_bale_removal",
          source_id: "77",
          idempotency_key: `${w.tag}${JSON.stringify(over)}`,
          occurred_at: DAY,
          ...over,
        });
      const inspect = () => db.transaction((tx) => inspectBaleRemovalCyclesTx(tx, w.companyId, 77));
      const removal = await asStoredEvidence(w, () => move({}));
      expect(await inspect()).toMatchObject({ valid: true, open: [{ id: removal }] });
      await asStoredEvidence(w, () =>
        move({
          source_type: "factory_bale_reentry",
          movement_kind: "reversal",
          reversal_of_movement_id: removal,
          quantity_delta: 1,
          unit_cost: 4,
        })
      );
      expect(await inspect()).toMatchObject({ valid: false, open: [] });
    }));
});

describe("a voucher change", () => {
  it("of a voucher that is no longer there still leaves an audit row, without field changes", () =>
    erp(async (w) => {
      const actor = { userId: w.userId, username: w.username, companyId: w.companyId };
      await db.transaction((tx) =>
        writeVoucherAuditTx(tx, { actor, action: "delete", voucherId: 987_654, before: null, after: null })
      );
      const rows = await w.q(
        "SELECT action, record_identifier FROM audit_log WHERE company_id = $1 AND record_id = 987654",
        [w.companyId]
      );
      expect(rows).toEqual([{ action: "delete", record_identifier: null }]);
    }));

  it("does not move a sale across the stock accounting start date", () =>
    erp(async (w) => {
      const s = await stockRows(w);
      const sale = await s.voucher("Sales", { voucher_date: "2026-06-10", location_id: w.locationId });
      await s.insert("sales_items", {
        voucher_id: sale,
        stock_item_id: await s.item("Bale"),
        quantity: 1,
        selling_price: 9,
        cost_price: 5,
        total_sales: 9,
        total_cost: 5,
        profit: 4,
      });
      await asStoredEvidence(w, () =>
        w.q(
          "INSERT INTO gl_inventory_cutovers (company_id, effective_from, opening_plan) VALUES ($1, '2026-06-01', '{}')",
          [w.companyId]
        )
      );
      const { voucher } = await readVoucherAuditState(db, sale);
      const existingVoucher = defined(voucher, "sale");
      const move = (voucherDate: string) =>
        guardVoucherWithEntriesCorrection({
          id: sale,
          existingVoucher,
          voucher: { voucherDate },
          username: w.username,
          expectedVersion: undefined, // an older client that sends no version
        });
      await expect(move("2026-05-20")).rejects.toMatchObject({ status: 409 });
      await expect(move("2026-06-20")).resolves.toEqual({ versionCheck: undefined });
    }));
});

describe("a revised transfer", () => {
  it("stays saved when its message cannot be sent", () =>
    erp(async (w) => {
      const reported = vi.spyOn(logger, "error").mockImplementation(() => undefined);
      const query = vi.spyOn(w.client, "query").mockImplementation(() => Promise.reject(new Error("connection lost")));
      try {
        queueRevisedTransferWhatsApp({
          revisionId: 1,
          transferId: 1,
          voucherId: 1,
          revisionNumber: 1,
          itemCount: 1,
          status: "pending",
          optional: true,
          voucherNumber: "T1",
          voucherDate: DAY,
          sourceLocationName: "Yard",
          destinationLocationId: w.locationId,
          destinationLocationName: "Shop",
          items: [
            {
              id: 1,
              revisionId: 1,
              stockItemId: 1,
              stockItemName: "Bale",
              sourceLocationId: 1,
              sourceLocationName: "Yard",
              originalQuantity: "2",
              delta: "-1",
              newQuantity: "1",
            },
          ],
        });
        await vi.waitFor(() => expect(reported).toHaveBeenCalled());
      } finally {
        query.mockRestore();
        reported.mockRestore();
      }
    }));
});
