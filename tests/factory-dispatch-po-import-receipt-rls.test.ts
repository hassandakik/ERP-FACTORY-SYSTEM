/**
 * Row-level security on the ERP receipts of imported Factory truck POs,
 * observed as an ordinary tenant database role (no superuser, no BYPASSRLS) in
 * a rolled-back world: a receipt is visible only in its own ERP company's
 * scope, another company's scope can neither read, update nor delete it, and a
 * receipt cannot be written for a company outside the active scope.
 */
import { describe, expect, it } from "vitest";

import { reserveFactoryTripPoReceipt } from "../server/services/import/factoryDispatchPoImportReceipt";
import { parseFactoryTripPoIdentity } from "../server/services/import/factoryDispatchPoImportGuard";
import { loadingWithBales, postedTrip } from "./helpers/dispatchFlowFixture";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { defined } from "@shared/defined";

const ROLE = "fd_po_receipt_tenant_probe_role";

async function reserveReceipt(w: FactoryWorld) {
  const { orderId, bales } = await loadingWithBales(w, ["10.00"]);
  const { dispatchId } = await postedTrip(w, orderId, [bales[0].reference]);
  const supplierId = await w.one(
    `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Factory', $3) RETURNING id`,
    [w.companyId, `${w.tag}S`, `${w.tag.toLowerCase()}@supplier.test`]
  );
  const origin = `${w.companyId}-${orderId}-${dispatchId}`;
  const { identity } = parseFactoryTripPoIdentity(`FD-${origin}`, [`FDPO-${origin}`]);
  return reserveFactoryTripPoReceipt(
    {
      companyId: w.companyId,
      supplierId,
      supplierCode: `${w.tag}S`,
      identity: defined(identity, "identity"),
      fileHash: "a".repeat(64),
      amount: "10.00",
      fileName: "trip.xlsx",
      userId: w.userId,
    },
    "f".repeat(64)
  );
}

async function actAsTenant(w: FactoryWorld) {
  await w.q(`CREATE ROLE ${ROLE} NOLOGIN NOSUPERUSER NOINHERIT NOBYPASSRLS`);
  await w.q(`GRANT USAGE ON SCHEMA public TO ${ROLE}`);
  await w.q(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${ROLE}`);
  await w.q(`GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO ${ROLE}`);
  await w.q(`GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO ${ROLE}`);
  await w.q(`SET LOCAL ROLE ${ROLE}`);
}

const scope = (w: FactoryWorld, companyId: number) =>
  w.q(
    `SELECT set_config('app.company_scope_maintenance', 'off', true),
            set_config('app.current_company_id', $1, true),
            set_config('app.authorized_company_ids', $1, true)`,
    [String(companyId)]
  );

describe("Factory truck PO receipt row-level security", () => {
  it("keeps each ERP company's receipts to its own scope", () =>
    withFactoryWorld(async (w) => {
      const receiptId = await reserveReceipt(w);
      const [row] = await w.q(`SELECT * FROM factory_dispatch_erp_po_receipts WHERE id = $1`, [receiptId]);
      const otherCompany = await w.one(
        `INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`,
        [`${w.tag}X`]
      );

      await actAsTenant(w);
      await w.q("SAVEPOINT tenant_probe");

      await scope(w, w.companyId);
      const own = await w.q(`SELECT id FROM factory_dispatch_erp_po_receipts WHERE id = $1`, [receiptId]);
      expect(own.map((r) => Number(r.id))).toEqual([Number(receiptId)]);

      await scope(w, otherCompany);
      expect(await w.q(`SELECT id FROM factory_dispatch_erp_po_receipts WHERE id = $1`, [receiptId])).toEqual([]);
      const updated = await w.client.query(
        `UPDATE factory_dispatch_erp_po_receipts SET file_name = 'moved.xlsx' WHERE id = $1`,
        [receiptId]
      );
      expect(updated.rowCount).toBe(0);
      const deleted = await w.client.query(`DELETE FROM factory_dispatch_erp_po_receipts WHERE id = $1`, [receiptId]);
      expect(deleted.rowCount).toBe(0);

      // Writing a receipt for a company outside the active scope is refused.
      const write = w.client
        .query(
          `INSERT INTO factory_dispatch_erp_po_receipts
             (container_number, created_by_user_id, erp_company_id, factory_company_id, factory_dispatch_id,
              factory_order_id, file_hash, file_name, invoice_total, payload_fingerprint, po_number,
              supplier_code, supplier_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'x.xlsx', 1, $8, $9, $10, $11)`,
          [
            row.container_number,
            row.created_by_user_id,
            w.companyId,
            row.factory_company_id,
            row.factory_dispatch_id,
            row.factory_order_id,
            row.file_hash,
            row.payload_fingerprint,
            row.po_number,
            row.supplier_code,
            row.supplier_id,
          ]
        )
        .then(
          () => null,
          (error: { code?: string; message: string }) => error
        );
      expect(await write).toMatchObject({
        code: "42501",
        message: expect.stringMatching(/row-level security policy/),
      });
      await w.q("ROLLBACK TO SAVEPOINT tenant_probe");

      // The receipt itself was untouched.
      await scope(w, w.companyId);
      const [after] = await w.q(`SELECT file_name FROM factory_dispatch_erp_po_receipts WHERE id = $1`, [receiptId]);
      expect(after.file_name).toBe("trip.xlsx");
    }));
});
