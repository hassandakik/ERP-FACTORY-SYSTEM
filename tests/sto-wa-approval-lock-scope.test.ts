/**
 * Freezing a Stock Transfer Order approval request serializes on the transfer
 * order row only. Observed from a second database connection against committed
 * rows: while another transaction holds the order's stock_transfer_vouchers
 * row, the request waits for it; while another transaction holds an update
 * lock on the linked posted voucher, the request still completes, because it
 * never takes an update lock on the financial voucher row.
 */
import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { pool } from "../server/db";
import { createStockTransferOrderApprovalDraft } from "../server/services/stock-transfer-order-whats-app-approval-batch/stockTransferOrderWhatsAppApprovalBatch";
import { createStoWaFixture, type StoWaFixture } from "./helpers/stockTransferOrderWaFixture";

let fx: StoWaFixture;

beforeAll(async () => {
  fx = await createStoWaFixture("stolock");
  await fx.configure();
}, 60_000);

afterAll(async () => {
  await fx?.cleanup();
}, 60_000);

/** Opens a transaction on its own connection and runs `lock` inside it. */
async function holdLock(lock: (client: PoolClient) => Promise<unknown>) {
  const client = await pool.connect();
  await client.query("BEGIN");
  await lock(client);
  return async () => {
    await client.query("ROLLBACK");
    client.release();
  };
}

/** Resolves to "done" or "waiting" depending on whether `work` settles within `ms`. */
async function settlesWithin(work: Promise<unknown>, ms: number) {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<"waiting">((resolve) => {
    timer = setTimeout(() => resolve("waiting"), ms);
  });
  try {
    return await Promise.race([work.then(() => "done" as const), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

const freeze = (transferId: number) =>
  createStockTransferOrderApprovalDraft({
    companyId: fx.companyId,
    destinationLocationId: fx.destinationId,
    transferIds: [transferId],
    actorUserId: "lock-probe",
  });

describe("STO WhatsApp approval lock scope", () => {
  it("does not wait for an update lock held on the linked posted voucher", async () => {
    const order = await fx.addOrder();
    // FOR NO KEY UPDATE conflicts with any update-strength row lock (FOR UPDATE or
    // FOR NO KEY UPDATE) but not with the key-share locks foreign-key checks take.
    const release = await holdLock((client) =>
      client.query("SELECT id FROM vouchers WHERE id = $1 FOR NO KEY UPDATE", [order.voucherId])
    );
    try {
      const draft = freeze(order.transferId);
      expect(await settlesWithin(draft, 5_000)).toBe("done");
      expect((await draft).batchId).toBeGreaterThan(0);
    } finally {
      await release();
    }
  }, 30_000);

  it("waits for the transfer order row, and completes once it is released", async () => {
    const order = await fx.addOrder();
    const release = await holdLock((client) =>
      client.query("SELECT id FROM stock_transfer_vouchers WHERE id = $1 FOR NO KEY UPDATE", [order.transferId])
    );
    const draft = freeze(order.transferId);
    try {
      expect(await settlesWithin(draft, 1_500)).toBe("waiting");
    } finally {
      await release();
    }
    expect(await settlesWithin(draft, 10_000)).toBe("done");
    expect((await draft).batchId).toBeGreaterThan(0);
  }, 30_000);
});
