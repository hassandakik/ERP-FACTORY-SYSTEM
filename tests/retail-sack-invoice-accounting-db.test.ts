import { describe, expect, it } from "vitest";
import { companyBusinessDate } from "../server/services/accounting/companyBusinessDate";
import { confirmSackIntake } from "../server/services/retail/confirm-sack-intake/confirmSackIntake";
import { db } from "../server/db";
import { saveSackInvoiceBatch } from "../server/services/retail/saveSackInvoiceBatch";
import { getSackIntake } from "../server/services/retail/retailSackIntakeDraft";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("External retail invoice posting at sack intake", () => {
  it("posts both unopened sacks once, before their contents are entered", () =>
    withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type='retail' WHERE id=$1", [w.companyId]);
      const supplierId = await w.one(
        "INSERT INTO suppliers(company_id, code, legal_name, email) VALUES ($1,$2,'Sack supplier','') RETURNING id",
        [w.companyId, w.tag + "SUP"]
      );
      const invoiceDate = await db.transaction((tx) => companyBusinessDate(w.companyId, tx));
      const input = {
        sourceType: "external_invoice",
        idempotencyKey: w.tag + "-invoice",
        supplierId,
        locationId: w.locationId,
        invoiceReference: w.tag + "-INV",
        invoiceDate,
        subtotalCents: 18000,
        chargesCents: 1200,
        totalCents: 19200,
        sacks: [1, 2].map((n) => ({
          sackReference: w.tag + "-" + n,
          name: "Winter sack",
          articleCode: "TEST",
          goodsCostCents: 9000,
        })),
      };
      const actor = { userId: w.userId };
      const saved = await saveSackInvoiceBatch(w.companyId, w.userId, input);
      const records = await Promise.all(saved.operationIds.map((id) => getSackIntake(w.companyId, id)));
      expect(records).toHaveLength(2);
      for (const record of records) {
        expect(record).toMatchObject({ status: "pending", accountingStatus: "posted", contents: [], baseTotal: "96.000000" });
      }
      const voucherIds = records.map((r) => Number((r as Record<string, unknown> | null)?.voucherId));
      expect(new Set(voucherIds).size).toBe(2);
      expect(voucherIds.every((id) => Number(id) > 0)).toBe(true);
      expect(await saveSackInvoiceBatch(w.companyId, w.userId, input)).toMatchObject({ replayed: true, operationIds: saved.operationIds });
      await expect(saveSackInvoiceBatch(w.companyId, w.userId, { ...input, idempotencyKey: w.tag + "-duplicate" })).rejects.toThrow(/already/);
      expect(await confirmSackIntake(w.companyId, saved.operationIds[0], actor, {
        expectedVersion: 0, confirmNewPayable: true,
      })).toMatchObject({ replayed: true, voucherId: voucherIds[0] });
      const [totals] = await w.q(
        "SELECT count(*)::int AS lines, sum(debit_amount)::numeric(18,2)::text AS debit, sum(credit_amount) FILTER (WHERE supplier_id=$2)::numeric(18,2)::text AS credit FROM voucher_entries WHERE voucher_id=ANY($1::int[])",
        [voucherIds, supplierId]
      );
      expect(totals).toEqual({ lines: 4, debit: "192.00", credit: "192.00" });
      expect((await w.q("SELECT COUNT(*)::int AS units FROM retail_variant_inventory WHERE company_id=$1", [w.companyId]))[0].units).toBe(0);
    }));
});
