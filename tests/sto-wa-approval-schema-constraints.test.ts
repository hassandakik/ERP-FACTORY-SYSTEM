/**
 * The Stock Transfer Order WhatsApp approval tables, exercised against the
 * migrated database inside one rolled-back transaction per test: every table
 * forces row-level security under the company-scope policy, approval evidence
 * (events, frozen revisions, frozen order items, the approved workbook) cannot
 * be rewritten or deleted, a batch takes one decision only, an order sits in
 * one live request only, a provider message identifies one batch, delivery
 * status and manual retries are bounded, and ordinary stock transfers default
 * to the plain workflow origin.
 */
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";

import { withRolledBackPool } from "./helpers/routedPoolClient";
import { createStoWaFixture, STO_DEST_CHAT, STO_GROUP_CHAT, STO_PHONE } from "./helpers/stockTransferOrderWaFixture";

const TABLES = [
  "stock_transfer_order_approval_settings",
  "stock_transfer_order_destination_recipients",
  "stock_transfer_order_approval_batches",
  "stock_transfer_order_approval_batch_items",
  "stock_transfer_order_approval_batch_revisions",
  "stock_transfer_order_approval_events",
  "stock_transfer_order_approval_deliveries",
  "stock_transfer_order_approval_workbooks",
];

/** Runs one statement in a savepoint and returns PostgreSQL's refusal, or null. */
async function refused(client: PoolClient, statement: () => Promise<unknown>) {
  await client.query("SAVEPOINT refusal");
  try {
    await statement();
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT refusal");
    const { code, message } = error as { code?: string; message: string };
    return { code, message };
  }
  await client.query("RELEASE SAVEPOINT refusal");
  return null;
}

type Seeded = { companyId: number; batchId: number; transferId: number; itemId: number; revisionRowId: number };

async function seed(client: PoolClient): Promise<Seeded> {
  const fx = await createStoWaFixture("stosc");
  await fx.configure();
  const order = await fx.addOrder();
  const batch = await client.query(
    `INSERT INTO stock_transfer_order_approval_batches
       (company_id,destination_location_id,approval_group_chat_id,authorized_phone_e164,created_by,status,
        whatsapp_instance_id,request_message_id,requested_at)
     VALUES($1,$2,$3,$4,'tester','requested','inst-1',$5,now()) RETURNING id`,
    [fx.companyId, fx.destinationId, STO_GROUP_CHAT, STO_PHONE, `REQ-${randomUUID()}`]
  );
  const batchId = Number(batch.rows[0].id);
  const item = await client.query(
    `INSERT INTO stock_transfer_order_approval_batch_items
       (company_id,batch_id,transfer_id,voucher_number_snapshot,item_hash_snapshot)
     VALUES($1,$2,$3,'STO-1',$4) RETURNING id`,
    [fx.companyId, batchId, order.transferId, "b".repeat(64)]
  );
  const revision = await client.query(
    `INSERT INTO stock_transfer_order_approval_batch_revisions
       (company_id,batch_id,transfer_id,revision_id,revision_number_snapshot,payload_hash_snapshot)
     VALUES($1,$2,$3,$4,1,$5) RETURNING id`,
    [fx.companyId, batchId, order.transferId, order.revisionId, "a".repeat(64)]
  );
  return {
    companyId: fx.companyId,
    batchId,
    transferId: order.transferId,
    itemId: Number(item.rows[0].id),
    revisionRowId: Number(revision.rows[0].id),
  };
}

const recordEvent = (client: PoolClient, s: Seeded, type: string) =>
  client.query(
    `INSERT INTO stock_transfer_order_approval_events(company_id,batch_id,event_type,provider_message_id)
     VALUES($1,$2,$3,$4) RETURNING id`,
    [s.companyId, s.batchId, type, `MSG-${randomUUID()}`]
  );

describe("STO WhatsApp approval schema", () => {
  it("forces row-level security under the company-scope policy on every approval table", () =>
    withRolledBackPool(async (client) => {
      const { rows } = await client.query(
        `SELECT c.relname AS table, c.relrowsecurity AS rls, c.relforcerowsecurity AS force,
                EXISTS (SELECT 1 FROM pg_policies p WHERE p.tablename = c.relname AND p.policyname = 'sto_wa_company_scope') AS policy
           FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relname = ANY($1::text[]) ORDER BY c.relname`,
        [TABLES]
      );
      expect(rows).toEqual([...TABLES].sort().map((table) => ({ table, rls: true, force: true, policy: true })));
    }));

  it("keeps decisions, frozen revisions and frozen order items immutable, and allows one decision per batch", () =>
    withRolledBackPool(async (client) => {
      const s = await seed(client);
      const doneId = Number((await recordEvent(client, s, "done_received")).rows[0].id);
      expect(await refused(client, () => recordEvent(client, s, "decline_received"))).toMatchObject({ code: "23505" });

      const immutable = "Stock Transfer Order WhatsApp approval evidence is immutable";
      const forgeEvent = () =>
        client.query(`UPDATE stock_transfer_order_approval_events SET details='{"forged":true}' WHERE id=$1`, [doneId]);
      const dropEvent = () => client.query(`DELETE FROM stock_transfer_order_approval_events WHERE id=$1`, [doneId]);
      const renumber = () =>
        client.query(
          `UPDATE stock_transfer_order_approval_batch_revisions SET revision_number_snapshot=2 WHERE id=$1`,
          [s.revisionRowId]
        );
      const dropRevision = () =>
        client.query(`DELETE FROM stock_transfer_order_approval_batch_revisions WHERE id=$1`, [s.revisionRowId]);
      for (const statement of [forgeEvent, dropEvent, renumber, dropRevision]) {
        expect((await refused(client, statement))?.message).toBe(immutable);
      }

      const rehash = () =>
        client.query(`UPDATE stock_transfer_order_approval_batch_items SET item_hash_snapshot=$2 WHERE id=$1`, [
          s.itemId,
          "c".repeat(64),
        ]);
      expect((await refused(client, rehash))?.message).toBe("Frozen approval batch item evidence cannot be changed");
      const dropItem = () =>
        client.query(`DELETE FROM stock_transfer_order_approval_batch_items WHERE id=$1`, [s.itemId]);
      expect((await refused(client, dropItem))?.message).toBe("Frozen approval batch items cannot be deleted");
      // Releasing the reservation is the one permitted change.
      const release = () =>
        client.query(`UPDATE stock_transfer_order_approval_batch_items SET reservation_active=false WHERE id=$1`, [
          s.itemId,
        ]);
      expect(await refused(client, release)).toBeNull();
    }));

  it("reserves an order in one live request and binds a provider message to one batch", () =>
    withRolledBackPool(async (client) => {
      const s = await seed(client);
      const { rows } = await client.query(
        `INSERT INTO stock_transfer_order_approval_batches
           (company_id,destination_location_id,approval_group_chat_id,authorized_phone_e164,created_by,status)
         SELECT company_id,destination_location_id,approval_group_chat_id,authorized_phone_e164,'tester','draft'
           FROM stock_transfer_order_approval_batches WHERE id=$1 RETURNING id`,
        [s.batchId]
      );
      const secondBatch = Number(rows[0].id);
      const reserve = () =>
        client.query(
          `INSERT INTO stock_transfer_order_approval_batch_items
             (company_id,batch_id,transfer_id,voucher_number_snapshot,item_hash_snapshot) VALUES($1,$2,$3,'STO-1',$4)`,
          [s.companyId, secondBatch, s.transferId, "d".repeat(64)]
        );
      expect(await refused(client, reserve)).toMatchObject({ code: "23505" });
      await client.query(`UPDATE stock_transfer_order_approval_batch_items SET reservation_active=false WHERE id=$1`, [
        s.itemId,
      ]);
      expect(await refused(client, reserve)).toBeNull();

      const reuseMessage = () =>
        client.query(
          `UPDATE stock_transfer_order_approval_batches b SET whatsapp_instance_id=o.whatsapp_instance_id,
              request_message_id=o.request_message_id, status='requested', requested_at=now()
             FROM stock_transfer_order_approval_batches o WHERE b.id=$1 AND o.id=$2`,
          [secondBatch, s.batchId]
        );
      expect(await refused(client, reuseMessage)).toMatchObject({ code: "23505" });
    }));

  it("bounds delivery status and manual retries and records the reconciliation event types", () =>
    withRolledBackPool(async (client) => {
      const s = await seed(client);
      const delivery = (status: string, retries: number) => () =>
        client.query(
          `INSERT INTO stock_transfer_order_approval_deliveries
             (company_id,batch_id,recipient_kind,recipient_chat_id,status,manual_retry_count) VALUES($1,$2,$3,$4,$5,$6)`,
          [s.companyId, s.batchId, "destination", STO_DEST_CHAT, status, retries]
        );
      expect(await refused(client, delivery("bogus", 0))).toMatchObject({ code: "23514" });
      expect(await refused(client, delivery("failed", 4))).toMatchObject({ code: "23514" });
      expect(await refused(client, delivery("verified", 3))).toBeNull();
      const { rows } = await client.query(
        `SELECT manual_retry_count FROM stock_transfer_order_approval_deliveries WHERE batch_id=$1`,
        [s.batchId]
      );
      expect(rows).toEqual([{ manual_retry_count: 3 }]);
      for (const type of ["delivery_manually_verified", "delivery_manual_retry"]) {
        expect(await refused(client, () => recordEvent(client, s, type)), type).toBeNull();
      }
      expect(await refused(client, () => recordEvent(client, s, "invented_event"))).toMatchObject({ code: "23514" });
    }));

  it("stores the approved workbook once: bytes may be added, never changed or deleted", () =>
    withRolledBackPool(async (client) => {
      const s = await seed(client);
      await client.query(
        `INSERT INTO stock_transfer_order_approval_workbooks(company_id,batch_id,snapshot_json,snapshot_sha256)
         VALUES($1,$2,'{"orders":[]}'::jsonb,$3)`,
        [s.companyId, s.batchId, "e".repeat(64)]
      );
      const render = (bytes: string, sha: string) => () =>
        client.query(
          `UPDATE stock_transfer_order_approval_workbooks
              SET workbook_bytes=$2, workbook_sha256=$3, filename='a.xlsx', rendered_at=now() WHERE batch_id=$1`,
          [s.batchId, Buffer.from(bytes), sha]
        );
      expect(await refused(client, render("xlsx", "f".repeat(64)))).toBeNull();
      expect((await refused(client, render("other", "1".repeat(64))))?.message).toBe(
        "Approved workbook snapshot is immutable"
      );
      const drop = () =>
        client.query(`DELETE FROM stock_transfer_order_approval_workbooks WHERE batch_id=$1`, [s.batchId]);
      expect((await refused(client, drop))?.message).toBe("Approved workbook evidence cannot be deleted");
      const { rows } = await client.query(
        `SELECT workbook_bytes FROM stock_transfer_order_approval_workbooks WHERE batch_id=$1`,
        [s.batchId]
      );
      expect(Buffer.from(rows[0].workbook_bytes).toString()).toBe("xlsx");
    }));

  it("defaults an ordinary stock transfer to the plain workflow origin", () =>
    withRolledBackPool(async (client) => {
      const fx = await createStoWaFixture("stoorg");
      const voucher = await client.query(
        `INSERT INTO vouchers(company_id,voucher_type,voucher_number,voucher_date,total_amount)
         VALUES($1,'Stock Transfer',$2,'2026-03-01',0) RETURNING id`,
        [fx.companyId, `${fx.tag}-ST`]
      );
      const { rows } = await client.query(
        `INSERT INTO stock_transfer_vouchers(voucher_id,source_location_id,destination_location_id)
         VALUES($1,$2,$3) RETURNING workflow_origin`,
        [voucher.rows[0].id, fx.sourceId, fx.destinationId]
      );
      expect(rows[0].workflow_origin).toBe("stock_transfer");
    }));
});
