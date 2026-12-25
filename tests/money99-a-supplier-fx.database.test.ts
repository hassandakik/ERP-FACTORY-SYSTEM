/** Supplier-to-supplier settlements in another currency: only real amounts, balanced journals, covered commission. */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import {
  assertCommissionAllocationCoveredTx,
  describeSupplierFxConversion,
  postSupplierFxTransferJournalTx,
  type SupplierFxJournalDocument,
} from "../server/services/factory/supplierFxTransferJournal";
import { rowInserter } from "./helpers/insertRow";
import { ledgerOf, linesOf, voucherOf } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("a transfer between factory suppliers in another currency", () => {
  async function transferOf(w: FactoryWorld, over: Partial<SupplierFxJournalDocument> = {}) {
    const insert = rowInserter(w.one);
    const supplier = (name: string) =>
      insert("factory_suppliers", { company_id: w.companyId, name: `${w.tag}${name}` });
    const document: SupplierFxJournalDocument = {
      id: 77,
      companyId: w.companyId,
      date: "2026-06-15",
      fromSupplierId: await supplier("A"),
      toSupplierId: await supplier("B"),
      sourceType: "supplier",
      fromCurrencyCode: "EUR",
      fromAmount: "100",
      fxRateToUsd: "1.1",
      toAmountUsd: "110",
      ...over,
    };
    return document;
  }

  it("refuses amounts and rates that cannot be a real settlement", async () => {
    await withFactoryWorld(async (w) => {
      const document = await transferOf(w);
      expect(() => describeSupplierFxConversion({ ...document, fromAmount: "0" })).toThrow("Invalid FX transfer");
      expect(() => describeSupplierFxConversion({ ...document, fromCurrencyCode: "XYZ" })).toThrow("currency");
      expect(() =>
        describeSupplierFxConversion({ ...document, fromCurrencyCode: "USD", toAmountUsd: "110", fxRateToUsd: "1.1" })
      ).toThrow("must have rate 1.0");
      await expect(
        db.transaction((tx) => postSupplierFxTransferJournalTx(tx, { ...document, sourceType: "broker" }))
      ).rejects.toThrow("Unsupported financial supplier FX transfer kind #77");
    });
  });

  it("posts a balanced journal in dollars", async () => {
    await withFactoryWorld(async (w) => {
      const document = await transferOf(w, { fromAmount: "100", fxRateToUsd: "1.10003", toAmountUsd: "110" });
      const { voucherId } = await db.transaction((tx) => postSupplierFxTransferJournalTx(tx, document));
      const lines = await linesOf(w, voucherId);
      const total = (side: 1 | 2) => lines.reduce((sum, line) => sum + Number(line[side]), 0);
      expect(total(1)).toBeCloseTo(110, 2);
      expect(total(2)).toBeCloseTo(total(1), 6);
    });
  });

  it("books the fraction of a cent a long rate leaves over to the rounding account", async () => {
    await withFactoryWorld(async (w) => {
      const document = await transferOf(w, {
        fromAmount: "30000000",
        fxRateToUsd: "0.3333333333",
        toAmountUsd: "10000000",
      });
      const { residual } = describeSupplierFxConversion(document);
      expect(residual.toFixed(6)).toBe("0.001000");
      const { voucherId } = await db.transaction((tx) => postSupplierFxTransferJournalTx(tx, document));
      const rows = await w.q(
        `SELECT la.code, ve.base_debit_amount::float8 AS debit, ve.base_credit_amount::float8 AS credit
           FROM voucher_entries ve JOIN ledger_accounts la ON la.id = ve.ledger_account_id WHERE ve.voucher_id = $1`,
        [voucherId]
      );
      expect(rows).toEqual([{ code: "ROUNDING", debit: 0.001, credit: 0 }]);
    });
  });

  it("allocates commission only up to what the container's commission vouchers already owe", async () => {
    await withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const document = await transferOf(w, { sourceType: "commission", toAmountUsd: "30" });
      const check = (over: Partial<SupplierFxJournalDocument> = {}) =>
        db.transaction((tx) => assertCommissionAllocationCoveredTx(tx, w.companyId, { ...document, ...over }));
      await expect(check({ sourceType: "supplier" })).rejects.toThrow("Not a commission allocation");
      const claim = (amount: string) =>
        insert("factory_supplier_fx_transfers", {
          company_id: w.companyId,
          date: "2026-06-15",
          from_supplier_id: document.fromSupplierId,
          to_supplier_id: document.toSupplierId,
          from_amount: amount,
          from_currency_code: "USD",
          fx_rate_to_usd: "1",
          to_amount_usd: amount,
          source_type: "commission",
        });
      await claim("30");
      await expect(check()).rejects.toThrow("is not covered by existing payable vouchers");
      const container = await insert("factory_containers", {
        company_id: w.companyId,
        container_number: `${w.tag}FC`,
        supplier_id: document.fromSupplierId,
        commission_supplier_id: document.toSupplierId,
      });
      const expense = await ledgerOf(w, "COMM", "Expense");
      const payable = await ledgerOf(w, "COMMPAY", "Liability");
      await voucherOf(
        w,
        [
          [expense, "30", "0"],
          [payable, "0", "30", { factory_supplier_id: document.toSupplierId }],
        ],
        { voucher_number: `FACTORY-COMM-${container}` }
      );
      await expect(check()).resolves.toBeUndefined();
      await claim("0.01");
      await expect(check()).rejects.toThrow("is not covered by existing payable vouchers");
    });
  });
});
