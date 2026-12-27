import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { closeBooks, dispatchBase, loadingWithBales, postedTrip } from "./helpers/dispatchFlowFixture";
import {
  importVerifiedFactoryPurchase,
  type VerifiedFactoryPurchaseInput,
} from "../server/services/intercompany/import-verified-factory-purchase/importVerifiedFactoryPurchase";
import { withVerifiedFactoryOriginForEnrollment } from "../server/services/intercompany/import-verified-factory-purchase/verifiedFactoryPurchasingOrigin";
import {
  reserveVerifiedFactoryTripPoReceiptTx,
  canonicalFactoryTripPayloadFingerprint,
} from "../server/services/import/factoryDispatchPoImportReceipt";
import { defined } from "@shared/defined";

function binary(
  res: { on: (e: string, cb: (chunk?: Buffer) => void) => void },
  cb: (e: Error | null, b: Buffer) => void
) {
  const chunks: Buffer[] = [];
  res.on("data", (c) => chunks.push(defined(c, "c")));
  res.on("end", () => cb(null, Buffer.concat(chunks)));
}

describe("enrolled Factory purchase atomic import (PostgreSQL)", () => {
  it("reconciles an actual posted export and rolls back reservation, accounts and payable on failure", async () => {
    await withFactoryWorld(async (w) => {
      // Generate a real frozen source and reviewed workbook via existing Factory routes.
      const { orderId, bales } = await loadingWithBales(w, ["100.00", "50.00"]);
      const { dispatchId } = await postedTrip(
        w,
        orderId,
        bales.map((b) => b.reference)
      );
      const url = dispatchBase(orderId) + "/" + dispatchId + "/po-export";
      const setup = await w.agent.get(url + "/setup");
      expect(setup.status).toBe(200);

      const ic = await createIntercompanyTradeWorld(w.client);
      const erp = ic.destinationCompanyId,
        properties = ic.sourceCompanyId;
      const supplierId = await ic.supplier(erp, "FACTORY", "Local Factory supplier");
      const [supplier] = await w.q<{ companyId: number; code: string }>(
        'SELECT company_id AS "companyId",code FROM suppliers WHERE id=$1',
        [supplierId]
      );
      const stockId = await w.one(
        "INSERT INTO stock_items(company_id,code,name,uom) VALUES($1,'ART-A','Local name','kg') RETURNING id",
        [erp]
      );
      const charges = {
        freight: "4.00",
        surcharge: "0.00",
        fumigation: "0.00",
        documentCharges: "0.00",
        discount: "1.00",
      };
      const choice = { supplierCode: supplier.code, rates: [{ articleCode: "ART-A", rate: "3.50" }], charges };
      const fingerprint = {
        expectedSourceFingerprint: setup.body.sourceFingerprint,
        expectedRevision: setup.body.revision,
      };
      const preview = await w.agent.post(url + "/preview").send({ ...fingerprint, choice });
      expect(preview.status).toBe(200);
      expect(preview.body.supplierInvoiceTotal).toBe("10.00");
      const downloaded = await w.agent
        .post(url + "/download")
        .send({
          ...fingerprint,
          choice,
          confirmRatesReviewed: true,
          confirmChargesReviewed: true,
          expectedExportFingerprint: preview.body.exportFingerprint,
        })
        .buffer(true)
        .parse(binary);
      expect(downloaded.status).toBe(200);

      // Activate only synthetic ERP metadata in the rollback fixture.
      const parentCredit = await ic.ledger(erp, "NEW-PARENT", "Liability");
      const parentReceivable = await ic.ledger(properties, "NEW-CHILD", "Asset");
      await w.q("UPDATE companies SET parent_company_id=$1 WHERE id=$2", [properties, erp]);
      await w.q("UPDATE system_settings SET value=$1 WHERE key='parentCompanyId'", [String(properties)]);
      await w.q(
        "INSERT INTO company_settings(company_id,parent_credit_account_id) VALUES($1,$2) ON CONFLICT(company_id) DO UPDATE SET parent_credit_account_id=excluded.parent_credit_account_id",
        [erp, parentCredit]
      );
      await w.q(
        "INSERT INTO properties_purchasing_enrollments(erp_company_id,properties_company_id,relationship_id,new_child_credit_account_id,new_parent_receivable_account_id,cutover_digest,effective_date) VALUES($1,$2,$3,$4,$5,repeat('e',64),'2026-06-02')",
        [erp, properties, ic.relationshipId, parentCredit, parentReceivable]
      );
      await w.q("INSERT INTO user_company_roles(user_id,company_id,role) VALUES($1,$2,'Admin')", [w.userId, erp]);

      const identity = {
        factoryCompanyId: w.companyId,
        factoryOrderId: orderId,
        factoryDispatchId: dispatchId,
        containerNumber: "FD-" + w.companyId + "-" + orderId + "-" + dispatchId,
        poNumber: "FDPO-" + w.companyId + "-" + orderId + "-" + dispatchId,
      };
      const input: VerifiedFactoryPurchaseInput = {
        erpCompanyId: erp,
        userId: w.userId,
        username: w.username,
        identity,
        supplier,
        supplierId,
        fileHash: "a".repeat(64),
        fileName: "verified.xlsx",
        importDate: "2026-06-03",
        freightPaidBy: "supplier",
        freightParentAccountId: null,
        resolvedItems: [{ index: 0, stockItemId: stockId }],
        container: {
          containerNumber: identity.containerNumber,
          supplierCode: supplier.code,
          itemsCount: 1,
          itemsTotal: 7,
          chargesTotal: 3,
          grandTotal: 10,
          charges: { freight: 4, discount: 1 },
          items: [
            {
              barcode: "ART-A",
              itemName: "Browser supplied name must not be trusted",
              poNumber: identity.poNumber,
              supplierCode: supplier.code,
              quantity: 2,
              rate: 3.5,
              lineTotal: 7,
              currency: "USD",
            },
          ],
        },
      };
      const counts = async () =>
        (
          await w.q<Record<string, number>>(
            "SELECT (SELECT count(*)::int FROM factory_dispatch_erp_po_receipts WHERE erp_company_id=$1) AS receipts," +
              " (SELECT count(*)::int FROM containers WHERE company_id=$1) AS containers," +
              " (SELECT count(*)::int FROM purchase_orders WHERE company_id=$1) AS pos," +
              " (SELECT count(*)::int FROM vouchers WHERE company_id=$1) AS vouchers," +
              " (SELECT count(*)::int FROM ledger_accounts WHERE company_id=$1) AS ledgers," +
              " (SELECT count(*)::int FROM import_logs WHERE file_hash=$2) AS logs",
            [erp, input.fileHash]
          )
        )[0];
      const before = await counts();
      await expect(importVerifiedFactoryPurchase({ ...input, importDate: "2026-06-01" })).rejects.toThrow(
        /on or after/
      );
      expect(await counts()).toEqual(before);

      // A reservation cannot persist even if another caller bypasses the route.
      await expect(
        withVerifiedFactoryOriginForEnrollment(input, async (tx, verified) => {
          await reserveVerifiedFactoryTripPoReceiptTx(
            tx,
            {
              companyId: erp,
              supplierId,
              supplierCode: supplier.code,
              identity,
              fileHash: input.fileHash,
              fileName: input.fileName,
              amount: "10.00",
              userId: w.userId,
            },
            canonicalFactoryTripPayloadFingerprint(identity, input.container, supplier.code),
            verified
          );
          // Nested test transactions are savepoints, not actual COMMITs. Force
          // the deferred constraint to run before leaving the transaction.
          await tx.execute(sql.raw("SET CONSTRAINTS properties_factory_atomic_receipt_guard IMMEDIATE"));
        })
      ).rejects.toThrow();
      expect(await counts()).toEqual(before);

      // Failure after the reservation and container writes: the normal fiscal
      // guard rejects the voucher, and all earlier writes must disappear.
      await w.client.query("SAVEPOINT closed_factory_import");
      try {
        await closeBooks({ ...w, companyId: erp }, "2026-06-03");
        const closedBefore = await counts();
        await expect(importVerifiedFactoryPurchase(input)).rejects.toThrow();
        expect(await counts()).toEqual(closedBefore);
      } finally {
        await w.client.query("ROLLBACK TO SAVEPOINT closed_factory_import");
        await w.client.query("RELEASE SAVEPOINT closed_factory_import");
      }
      expect(await counts()).toEqual(before);

      const parentBefore = await w.q("SELECT id,total_amount FROM vouchers WHERE company_id=$1 ORDER BY id", [
        properties,
      ]);
      const sourceBefore = await w.q("SELECT id,total_amount FROM vouchers WHERE company_id=$1 ORDER BY id", [
        w.companyId,
      ]);
      const result = await importVerifiedFactoryPurchase(input);
      await w.client.query("SET CONSTRAINTS ALL IMMEDIATE");
      await w.client.query("SET CONSTRAINTS ALL DEFERRED");
      expect(result).toMatchObject({
        success: true,
        containerNumber: identity.containerNumber,
        grandTotal: 10,
        factoryDispatchReceipt: { status: "IMPORTED", supplierId, erpSupplierInvoiceTotal: "10.00" },
      });
      const [row] = await w.q(
        "SELECT c.grand_total::text AS total,p.po_number,p.voucher_id,l.item_name,l.quantity::text AS quantity,l.rate::text AS rate,l.stock_item_id " +
          "FROM containers c JOIN purchase_orders p ON p.container_id=c.id JOIN po_line_items l ON l.po_id=p.id WHERE c.id=$1",
        [result.containerId]
      );
      expect(row).toMatchObject({
        total: "10.00",
        po_number: identity.poNumber,
        stock_item_id: stockId,
        item_name: "Mixed Rags",
      });
      expect(Number(row.quantity)).toBe(2);
      expect(Number(row.rate)).toBe(3.5);
      const entries = await w.q(
        "SELECT supplier_id,ledger_account_id,debit_amount::text,credit_amount::text FROM voucher_entries WHERE voucher_id=$1 ORDER BY debit_amount DESC",
        [row.voucher_id]
      );
      expect(entries).toHaveLength(2);
      expect(entries[1]).toMatchObject({ supplier_id: supplierId, ledger_account_id: null, credit_amount: "10.00" });
      expect(await w.q("SELECT id,total_amount FROM vouchers WHERE company_id=$1 ORDER BY id", [properties])).toEqual(
        parentBefore
      );
      expect(await w.q("SELECT id,total_amount FROM vouchers WHERE company_id=$1 ORDER BY id", [w.companyId])).toEqual(
        sourceBefore
      );
      const after = await counts();
      expect(after).toMatchObject({
        receipts: before.receipts + 1,
        containers: before.containers + 1,
        pos: before.pos + 1,
        vouchers: before.vouchers + 1,
        logs: before.logs + 1,
      });
      await expect(importVerifiedFactoryPurchase({ ...input, fileHash: "b".repeat(64) })).rejects.toThrow();
      expect(await counts()).toEqual(after);
    });
  }, 120000);
});
