/**
 * The ERP-side receipt that ties one manually imported Factory truck PO to
 * its origin, against PostgreSQL in a rolled-back world: a truck can be
 * reserved once across every ERP company, stays PENDING_REVIEW until the
 * import finishes and then IMPORTED, and is refused when its PO number or
 * container already exists in ERP; a receipt can be completed only once.
 */
import { describe, expect, it } from "vitest";

import {
  completeFactoryTripPoReceipt,
  inspectFactoryTripPoReceipt,
  reserveFactoryTripPoReceipt,
} from "../server/services/import/factoryDispatchPoImportReceipt";
import { parseFactoryTripPoIdentity } from "../server/services/import/factoryDispatchPoImportGuard";
import { loadingWithBales, postedTrip } from "./helpers/dispatchFlowFixture";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { defined } from "@shared/defined";

async function truck(w: FactoryWorld) {
  const { orderId, bales } = await loadingWithBales(w, ["10.00"]);
  const { dispatchId } = await postedTrip(w, orderId, [bales[0].reference]);
  const supplierId = await w.one(
    `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Factory', $3) RETURNING id`,
    [w.companyId, `${w.tag}S`, `${w.tag.toLowerCase()}@supplier.test`]
  );
  const origin = `${w.companyId}-${orderId}-${dispatchId}`;
  const parsed = parseFactoryTripPoIdentity(`FD-${origin}`, [`FDPO-${origin}`]);
  expect(parsed.errors).toEqual([]);
  const identity = defined(parsed.identity, "parsed.identity");
  const scope = (companyId = w.companyId) => ({
    companyId,
    supplierId,
    supplierCode: `${w.tag}S`,
    identity,
    fileHash: "a".repeat(64),
    amount: "10.00",
    fileName: "trip.xlsx",
    userId: w.userId,
  });
  return { identity, scope, supplierId };
}

const refusal = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: { code?: string; message: string }) => ({ code: error.code, message: error.message })
  );

describe("Factory truck ERP import receipts", () => {
  it("reserves a truck once across ERP companies and completes it once", () =>
    withFactoryWorld(async (w) => {
      const { identity, scope, supplierId } = await truck(w);
      const receiptId = await reserveFactoryTripPoReceipt(scope(), "f".repeat(64));
      expect(await inspectFactoryTripPoReceipt(w.companyId, identity)).toMatchObject({
        id: receiptId,
        status: "PENDING_REVIEW",
        containerId: null,
      });
      expect(await refusal(reserveFactoryTripPoReceipt(scope(), "f".repeat(64)))).toMatchObject({
        code: "FD_PO_DUPLICATE",
        message: expect.stringMatching(/pending reconciliation/),
      });
      const otherErp = await w.one(`INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`, [
        `${w.tag}E`,
      ]);
      expect(await refusal(reserveFactoryTripPoReceipt(scope(otherErp), "f".repeat(64)))).toMatchObject({
        code: "FD_PO_DUPLICATE",
      });

      const containerId = await w.one(
        `INSERT INTO containers (company_id, container_number, status, import_date, supplier_id)
         VALUES ($1, $2, 'ARRIVED', '2026-06-01', $3) RETURNING id`,
        [w.companyId, `${w.tag}-ERP`, supplierId]
      );
      const logId = await w.one(
        `INSERT INTO import_logs (file_name, file_hash, row_count, status)
         VALUES ('trip.xlsx', $1, 1, 'COMPLETED') RETURNING id`,
        ["a".repeat(64)]
      );
      await completeFactoryTripPoReceipt(w.companyId, receiptId, containerId, logId);
      expect(await inspectFactoryTripPoReceipt(w.companyId, identity)).toMatchObject({
        status: "IMPORTED",
        containerId,
        importLogId: logId,
      });
      expect(await refusal(reserveFactoryTripPoReceipt(scope(), "f".repeat(64)))).toMatchObject({
        code: "FD_PO_DUPLICATE",
        message: expect.stringMatching(/already imported into ERP/),
      });
      expect(await refusal(completeFactoryTripPoReceipt(w.companyId, receiptId, containerId, logId))).toMatchObject({
        code: "FD_PO_RECEIPT_FINISH_FAILED",
      });
    }));

  it("refuses a truck whose PO number or container already exists in ERP", () =>
    withFactoryWorld(async (w) => {
      const { identity, scope, supplierId } = await truck(w);
      await w.q("SAVEPOINT existing_po");
      const holder = await w.one(
        `INSERT INTO containers (company_id, container_number, status, import_date, supplier_id)
         VALUES ($1, $2, 'OTW', '2026-06-01', $3) RETURNING id`,
        [w.companyId, `${w.tag}-HOLD`, supplierId]
      );
      await w.q(
        `INSERT INTO purchase_orders (company_id, container_id, supplier_id, po_number, status)
         VALUES ($1, $2, $3, $4, 'DRAFT')`,
        [w.companyId, holder, supplierId, identity.poNumber]
      );
      expect(await refusal(reserveFactoryTripPoReceipt(scope(), "f".repeat(64)))).toMatchObject({
        code: "FD_PO_ALREADY_EXISTS",
      });
      await w.q("ROLLBACK TO SAVEPOINT existing_po");

      await w.q(
        `INSERT INTO containers (company_id, container_number, status, import_date, supplier_id)
         VALUES ($1, $2, 'OTW', '2026-06-01', $3)`,
        [w.companyId, identity.containerNumber, supplierId]
      );
      expect(await refusal(reserveFactoryTripPoReceipt(scope(), "f".repeat(64)))).toMatchObject({
        code: "FD_PO_CONTAINER_ALREADY_EXISTS",
      });
      expect(await inspectFactoryTripPoReceipt(w.companyId, identity)).toBeNull();
    }));
});
