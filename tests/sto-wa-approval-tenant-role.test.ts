/**
 * Freezing a Stock Transfer Order approval request as an ordinary tenant
 * database role (no superuser, no BYPASSRLS): it succeeds with row-level
 * security enforced for the order's company, and the same request in another
 * company's scope cannot see the order at all. Runs inside one rolled-back
 * transaction; the probe role is created and dropped with it.
 */
import { describe, expect, it } from "vitest";

import { PgDialect } from "drizzle-orm/pg-core";
import { createStockTransferOrderApprovalDraft } from "../server/services/stock-transfer-order-whats-app-approval-batch/stockTransferOrderWhatsAppApprovalBatch";
import { stockTransferOrderIntegerIdArray } from "../server/services/stock-transfer-order-whats-app-approval-batch/stockTransferOrderWhatsAppApprovalBatchHelpers";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { createStoWaFixture } from "./helpers/stockTransferOrderWaFixture";

const ROLE = "sto_wa_tenant_probe_role";

describe("STO WhatsApp approval draft under a tenant role", () => {
  it("freezes the request only within the active company's row-level security scope", () =>
    withRolledBackPool(async (client) => {
      const fx = await createStoWaFixture("stotr");
      await fx.configure();
      const order = await fx.addOrder();

      await client.query(`CREATE ROLE ${ROLE} NOLOGIN NOSUPERUSER NOINHERIT NOBYPASSRLS`);
      await client.query(`GRANT USAGE ON SCHEMA public TO ${ROLE}`);
      await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${ROLE}`);
      await client.query(`GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO ${ROLE}`);
      await client.query(`GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO ${ROLE}`);
      await client.query(`SET LOCAL ROLE ${ROLE}`);
      const scope = (companyId: number) =>
        client.query(
          `SELECT set_config('app.company_scope_maintenance', 'off', true),
                  set_config('app.current_company_id', $1, true),
                  set_config('app.authorized_company_ids', $1, true)`,
          [String(companyId)]
        );
      const request = () =>
        createStockTransferOrderApprovalDraft({
          companyId: fx.companyId,
          destinationLocationId: fx.destinationId,
          transferIds: [order.transferId],
          actorUserId: "tester",
        });

      // In another company's scope the settings and the order are invisible.
      await scope(fx.companyId + 1_000_000);
      await expect(request()).rejects.toBeTruthy();

      await scope(fx.companyId);
      const draft = await request();
      expect(draft.batchId).toBeGreaterThan(0);
      const { rows } = await client.query(
        `SELECT status, (SELECT count(*)::int FROM stock_transfer_order_approval_batch_items i WHERE i.batch_id = b.id) AS orders
           FROM stock_transfer_order_approval_batches b WHERE b.id = $1`,
        [draft.batchId]
      );
      expect(rows).toEqual([{ status: "draft", orders: 1 }]);
    }));

  it("binds every selected order id as its own integer parameter", () => {
    const query = new PgDialect().sqlToQuery(stockTransferOrderIntegerIdArray([3, 7, 11]));
    expect(query).toMatchObject({ sql: "ARRAY[$1, $2, $3]::integer[]", params: [3, 7, 11] });
    expect(() => stockTransferOrderIntegerIdArray([])).toThrow("At least one transfer order is required.");
  });
});
