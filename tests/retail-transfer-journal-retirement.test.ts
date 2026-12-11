/**
 * retireFullyOffsetTransferJournalsTx against PostgreSQL.
 *
 * Deleting a received Retail stock transfer writes a reversal journal and then
 * retires the original transfer journals together with it, but only when the
 * linked journals are exactly the engine-posted originals and their entries
 * net to zero on every account. Each refusal is a 409 that must leave every
 * journal live. Journals are posted through the real Retail posting path, and
 * every case runs in a transaction that is rolled back afterwards.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { sql } from "drizzle-orm";

import { db, type DbTransaction } from "../server/db";
import { MoneyDecimal } from "../server/lib/money";
import { postRetailJournalTx } from "../server/services/retail/retail-sack-custody/retailLedgerPosting";
import { retireFullyOffsetTransferJournalsTx } from "../server/services/retail/retail-transfer-documents/retailTransferJournalRetirement";
import { seedTestData, cleanupTestData, closeTestServer, type TestContext } from "./setup";

const TEST_PREFIX = "rtljretire";
const ROLLBACK = new Error("rollback");

let ctx: TestContext;
let shopAccountId: number;
let operationSeq = 880_000;

const actor = { userId: "", username: undefined as string | undefined };

/** Post RETAIL-STK-TRANSFER-{sourceId}: debit `to`, credit `from`. */
function post(tx: DbTransaction, sourceId: string, amount: string, from: number, to: number) {
  return postRetailJournalTx(tx, {
    companyId: ctx.companyId,
    voucherNumber: `RETAIL-STK-TRANSFER-${sourceId}`,
    sourceType: "retail-stock-transfer",
    sourceId,
    description: `transfer ${sourceId}`,
    lines: [
      { ledgerAccountId: to, amount: new MoneyDecimal(amount), narration: "in" },
      { ledgerAccountId: from, amount: new MoneyDecimal(amount).negated(), narration: "out" },
    ],
    actor: { userId: ctx.userId },
    reason: "test transfer",
    voucherDate: "2026-09-01",
  }) as Promise<number>;
}

async function liveIds(tx: DbTransaction, ids: number[]): Promise<number[]> {
  const result = await tx.execute<{ id: number }>(
    sql`SELECT id FROM vouchers WHERE company_id = ${ctx.companyId} AND deleted_at IS NULL
         AND id = ANY(${`{${ids.join(",")}}`}::int[]) ORDER BY id`
  );
  return (result as unknown as { rows: { id: number }[] }).rows.map((row) => row.id);
}

/** Runs `work` in a transaction and always rolls it back. */
async function rolledBack(work: (tx: DbTransaction, operationId: number) => Promise<void>) {
  operationSeq += 1;
  const operationId = operationSeq;
  await expect(
    db.transaction(async (tx) => {
      await work(tx, operationId);
      throw ROLLBACK;
    })
  ).rejects.toBe(ROLLBACK);
}

const retire = (tx: DbTransaction, operationId: number, revision: number, reversalVoucherId: number | null) =>
  retireFullyOffsetTransferJournalsTx(tx, {
    companyId: ctx.companyId,
    operationId,
    revision,
    reversalVoucherId,
    actor,
  });

beforeAll(async () => {
  ctx = await seedTestData(TEST_PREFIX);
  actor.userId = ctx.userId;
  const [shop] = (
    await db.execute<{ id: number }>(
      sql`INSERT INTO ledger_accounts (company_id, code, name, account_type)
          VALUES (${ctx.companyId}, ${`${TEST_PREFIX}_SHOP`}, 'Shop inventory', 'Asset') RETURNING id`
    )
  ).rows;
  shopAccountId = shop.id;
}, 120000);

afterAll(async () => {
  await cleanupTestData(TEST_PREFIX);
  closeTestServer();
}, 60000);

describe("retiring fully offset Retail transfer journals", () => {
  it("does nothing when the transfer never posted and no reversal was written", async () => {
    await rolledBack(async (tx, op) => {
      await expect(retire(tx, op, 1, null)).resolves.toBeUndefined();
    });
  });

  it("retires the dispatch, receipt and reversal journals together when they net to zero", async () => {
    await rolledBack(async (tx, op) => {
      const dispatch = await post(tx, `dispatch-${op}`, "100.00", ctx.cashAccountId, shopAccountId);
      const receive = await post(tx, `receive-${op}`, "40.00", ctx.cashAccountId, shopAccountId);
      const reversal = await post(tx, `${op}-revision-1`, "140.00", shopAccountId, ctx.cashAccountId);

      await retire(tx, op, 1, reversal);

      expect(await liveIds(tx, [dispatch, receive, reversal])).toEqual([]);
      const audit = await tx.execute<{ n: number }>(
        sql`SELECT count(*)::int AS n FROM vouchers WHERE id = ANY(${`{${[dispatch, receive, reversal].join(",")}}`}::int[])
             AND original_voucher_number LIKE 'RETAIL-STK-TRANSFER-%'`
      );
      expect((audit as unknown as { rows: { n: number }[] }).rows[0].n).toBe(3);
    });
  });

  it("refuses when the reversal it was given is not the posted reversal", async () => {
    await rolledBack(async (tx, op) => {
      const original = await post(tx, String(op), "25.00", ctx.cashAccountId, shopAccountId);
      const reversal = await post(tx, `${op}-revision-1`, "25.00", shopAccountId, ctx.cashAccountId);
      await expect(retire(tx, op, 1, original)).rejects.toMatchObject({
        statusCode: 409,
        message: "Transfer reversal posting identity could not be verified",
      });
      // A reversal that exists but was not reported is refused the same way.
      await expect(retire(tx, op, 1, null)).rejects.toMatchObject({ statusCode: 409 });
      expect(await liveIds(tx, [original, reversal])).toEqual([original, reversal].sort((a, b) => a - b));
    });
  });

  it("refuses when the reversal does not exactly offset the original value", async () => {
    await rolledBack(async (tx, op) => {
      const original = await post(tx, String(op), "100.00", ctx.cashAccountId, shopAccountId);
      const reversal = await post(tx, `${op}-revision-2`, "99.99", shopAccountId, ctx.cashAccountId);
      await expect(retire(tx, op, 2, reversal)).rejects.toMatchObject({
        statusCode: 409,
        message: expect.stringContaining("cannot be exactly reversed"),
      });
      expect(await liveIds(tx, [original, reversal])).toHaveLength(2);
    });
  });

  it("refuses a revision posting newer than the revision being deleted", async () => {
    await rolledBack(async (tx, op) => {
      const original = await post(tx, String(op), "10.00", ctx.cashAccountId, shopAccountId);
      const reversal = await post(tx, `${op}-revision-1`, "10.00", shopAccountId, ctx.cashAccountId);
      const future = await post(tx, `${op}-revision-3`, "5.00", ctx.cashAccountId, shopAccountId);
      await expect(retire(tx, op, 1, reversal)).rejects.toMatchObject({
        statusCode: 409,
        message: "Unexpected transfer revision posting",
      });
      expect(await liveIds(tx, [original, reversal, future])).toHaveLength(3);
    });
  });

  it("refuses a linked journal that is no longer in its original live state", async () => {
    await rolledBack(async (tx, op) => {
      const original = await post(tx, String(op), "30.00", ctx.cashAccountId, shopAccountId);
      const reversal = await post(tx, `${op}-revision-1`, "30.00", shopAccountId, ctx.cashAccountId);
      await tx.execute(sql`UPDATE vouchers SET optional = true WHERE id = ${original}`);
      await expect(retire(tx, op, 1, reversal)).rejects.toMatchObject({
        statusCode: 409,
        message: "A linked transfer journal is not in its original live state",
      });
      expect(await liveIds(tx, [original, reversal])).toHaveLength(2);
    });
  });

  it("refuses a linked journal whose voucher number no longer matches its posting", async () => {
    await rolledBack(async (tx, op) => {
      const original = await post(tx, String(op), "30.00", ctx.cashAccountId, shopAccountId);
      const reversal = await post(tx, `${op}-revision-1`, "30.00", shopAccountId, ctx.cashAccountId);
      await tx.execute(
        sql`UPDATE accounting_posting_requests SET idempotency_key = ${`manual:${op}`}
             WHERE company_id = ${ctx.companyId} AND voucher_id = ${original}`
      );
      await expect(retire(tx, op, 1, reversal)).rejects.toMatchObject({ statusCode: 409 });
      expect(await liveIds(tx, [original, reversal])).toHaveLength(2);
    });
  });
});
