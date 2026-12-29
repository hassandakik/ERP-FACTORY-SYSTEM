import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { db } from "../server/db";
import { companyBusinessDate } from "../server/services/accounting/companyBusinessDate";
import { getSackIntake, listSackIntakes } from "../server/services/retail/retailSackIntakeDraft";
import { saveSackInvoiceBatch } from "../server/services/retail/saveSackInvoiceBatch";
import { reverseExternalPendingSack } from "../server/services/retail/reverse-external-pending-sack/reverseExternalPendingSack";
import { restoreExternalSackReceipt } from "../server/services/retail/reverse-external-pending-sack/restoreExternalSackReceipt";
import { readPendingSackControl } from "../server/services/retail/readPendingSackControl";

describe("restore five receipts in an existing commercial invoice", () => {
  it("retains all eight original operation/voucher identities and restores exactly $480 with no new vouchers", () =>
    withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type='retail' WHERE id=$1", [w.companyId]);
      const supplierId = await w.one(
        "INSERT INTO suppliers(company_id, code, legal_name, email) VALUES ($1,$2,'Sack supplier','') RETURNING id",
        [w.companyId, w.tag + "SUP"]
      );
      const date = await db.transaction((tx) => companyBusinessDate(w.companyId, tx));
      const actor = { userId: w.userId, username: w.username };
      const input = {
        sourceType: "external_invoice",
        idempotencyKey: w.tag + "-invoice",
        supplierId,
        locationId: w.locationId,
        invoiceReference: w.tag + "-INV",
        invoiceDate: date,
        subtotalCents: 72000,
        chargesCents: 4800,
        totalCents: 76800,
        sacks: Array.from({ length: 8 }, (_, i) => ({
          sackReference: w.tag + "-" + i,
          name: "Winter sack",
          articleCode: "TEST",
          goodsCostCents: 9000,
        })),
      };
      const result = await saveSackInvoiceBatch(w.companyId, w.userId, input);
      const originals = await Promise.all(result.operationIds.map((id) => getSackIntake(w.companyId, id)));
      const originalsById = new Map(
        originals.map((r) => [r?.operationId, Number((r as Record<string, unknown> | null)?.voucherId)])
      );
      const selected = result.operationIds.slice(0, 5);
      for (const sackId of selected) {
        const version = Number(((await getSackIntake(w.companyId, sackId)) as Record<string, unknown> | null)?.version);
        await reverseExternalPendingSack(
          w.companyId,
          sackId,
          { expectedVersion: version, reason: "Supplier accepted original sack return", confirmSupplierCredit: true },
          actor
        );
      }
      expect(await readPendingSackControl(db, w.companyId)).toMatchObject({
        pendingSacks: 3,
        expected: "288.00",
        ledger: "288.00",
        reconciled: true,
      });
      const vouchersBefore = (
        await w.q("SELECT count(*)::int AS n FROM vouchers WHERE company_id=$1", [w.companyId])
      )[0].n;
      for (const sackId of selected) {
        const original = (await getSackIntake(w.companyId, sackId)) as Record<string, unknown>;
        const body = {
          action: "restore",
          expectedVersion: original.version,
          reason: "Restore original five previously reversed unopened sacks",
          confirmSupplierCredit: true,
        };
        await expect(
          restoreExternalSackReceipt(
            w.companyId,
            sackId,
            { ...body, expectedVersion: Number(original.version) - 1 },
            actor
          )
        ).rejects.toThrow(/changed/);
        const restored = await restoreExternalSackReceipt(w.companyId, sackId, body, actor);
        expect(restored).toMatchObject({
          operationId: sackId,
          voucherId: originalsById.get(sackId),
          status: "pending",
          replayed: false,
        });
        expect(await restoreExternalSackReceipt(w.companyId, sackId, body, actor)).toMatchObject({ replayed: true });
      }
      expect(await readPendingSackControl(db, w.companyId)).toMatchObject({
        pendingSacks: 8,
        expected: "768.00",
        ledger: "768.00",
        reconciled: true,
      });
      const pending = await listSackIntakes(w.companyId, { status: "pending", limit: 30 });
      expect(
        new Map(pending.rows.map((r) => [r.operationId, Number((r as Record<string, unknown>).voucherId)]))
      ).toEqual(originalsById);
      expect((await w.q("SELECT count(*)::int AS n FROM vouchers WHERE company_id=$1", [w.companyId]))[0].n).toBe(
        vouchersBefore
      );
      expect(
        (await w.q("SELECT count(*)::int AS n FROM retail_variant_inventory WHERE company_id=$1", [w.companyId]))[0].n
      ).toBe(0);
      await expect(
        saveSackInvoiceBatch(w.companyId, w.userId, { ...input, idempotencyKey: w.tag + "-duplicate" })
      ).rejects.toThrow(/already/);
    }));
});
