import { expect } from "vitest";
import { db, pool } from "../../server/db";
import { companyBusinessDate } from "../../server/services/accounting/companyBusinessDate";
import { saveSackIntakeDraft } from "../../server/services/retail/retailSackIntakeDraft";
import { changeSackContents } from "../../server/services/retail/change-sack-contents/changeSackContents";
import { confirmSackIntake } from "../../server/services/retail/confirm-sack-intake/confirmSackIntake";
import { previewSackSubmission } from "../../server/services/retail/planSackSubmission";
import { submitPendingSack } from "../../server/services/retail/submitPendingSack";
import { readOffloadSource, offloadSubmittedSacks } from "../../server/services/retail/offloadSubmittedSack";
import { createRetailSaleInTx } from "../../server/services/retail/retail-sale/createRetailSaleInTx";
import { readSackLocationInventory } from "../../server/services/retail/readSackLocationInventory";
import { defined } from "@shared/defined";

export async function exerciseSackContention() {
  const companyId = (
    await pool.query<{ id: number }>(
      "INSERT INTO companies(code,name,company_type,base_currency) VALUES('RACE','Test retail','retail','USD') RETURNING id"
    )
  ).rows[0].id;
  const userId = (
    await pool.query<{ id: string }>(
      "INSERT INTO users(username,password) VALUES('race-cashier','unused') RETURNING id"
    )
  ).rows[0].id;
  const supplierId = (
    await pool.query<{ id: number }>(
      "INSERT INTO suppliers(company_id,code,legal_name,email) VALUES($1,'SUP','Supplier','') RETURNING id",
      [companyId]
    )
  ).rows[0].id;
  const locations = await pool.query<{ id: number; code: string }>(
    "INSERT INTO locations(company_id,code,name) VALUES($1,'REC','Receiving'),($1,'MAIN','Main') RETURNING id,code",
    [companyId]
  );
  const receiving = defined(
    locations.rows.find((row) => row.code === "REC"),
    "locations.rows entry with code === REC"
  ).id;
  const main = defined(
    locations.rows.find((row) => row.code === "MAIN"),
    "locations.rows entry with code === MAIN"
  ).id;
  const actor = { userId };
  const date = await db.transaction((tx) => companyBusinessDate(companyId, tx));
  const draft = await saveSackIntakeDraft(companyId, userId, {
    sourceType: "external",
    idempotencyKey: "concurrent-sack-intake",
    supplierId,
    locationId: receiving,
    sackReference: "Sack-01",
    invoiceReference: "Invoice-01",
    invoiceDate: date,
    currency: "ZMW",
    totalCost: "100",
    exchangeRate: "24",
  });
  const sackId = draft.operationId;
  await changeSackContents(companyId, sackId, userId, {
    kind: "append",
    source: "manual",
    expectedVersion: 0,
    requestId: "concurrent-sack-contents",
    lines: [{ name: "Shirt", category: "Clothing", quantity: 1, sellingPrice: 10 }],
  });
  const receipt = await confirmSackIntake(companyId, sackId, actor, { expectedVersion: 1, confirmNewPayable: true });
  expect(receipt).toMatchObject({ baseTotal: "4.166667", exchangeRate: "24.000000" });
  const review = await previewSackSubmission(companyId, sackId);
  const submit = () => submitPendingSack(companyId, sackId, review.version, actor, review.fingerprint);
  const submissions = await Promise.all([submit(), submit(), submit()]);
  expect(submissions.map((result) => result.replayed).sort()).toEqual([false, true, true]);
  const source = readOffloadSource(sackId, submissions[0]);
  const variantId = source.batches[0].variantId;
  const offload = (idempotencyKey: string) =>
    offloadSubmittedSacks(
      companyId,
      {
        companyId,
        idempotencyKey,
        toLocationId: main,
        sacks: [{ sackId, expectedVersion: source.version, mode: "all" }],
      },
      actor
    );
  const keys = ["offload-on-till-one", "offload-on-till-two"];
  const offloads = await Promise.allSettled(keys.map(offload));
  const offloadWinner = offloads.findIndex((result) => result.status === "fulfilled");
  expect(offloadWinner).toBeGreaterThanOrEqual(0);
  const first = offloads[offloadWinner];
  if (first.status !== "fulfilled") throw new Error("Offload did not commit");
  expect(offloads[1 - offloadWinner]).toMatchObject({
    status: "rejected",
    reason: expect.objectContaining({ message: expect.stringMatching(/changed|already offloaded/i) }),
  });
  const repeats = await Promise.all([offload(keys[offloadWinner]), offload(keys[offloadWinner])]);
  for (const repeat of repeats) expect(repeat).toMatchObject({ replayed: true, operationId: first.value.operationId });

  const sell = (idempotencyKey: string, locationId = main) =>
    db.transaction((tx) =>
      createRetailSaleInTx(tx, {
        companyId,
        locationId,
        userId,
        idempotencyKey,
        canSellNegativeStock: false,
        items: [{ variantId, quantity: 1 }],
        payments: [{ method: "cash", amount: 10 }],
      })
    );
  const tills = ["sale-from-register-one", "sale-from-register-two"];
  const sales = await Promise.allSettled(tills.map((key) => sell(key)));
  const winnerIndex = sales.findIndex((result) => result.status === "fulfilled");
  expect(winnerIndex).toBeGreaterThanOrEqual(0);
  const winner = sales[winnerIndex];
  if (winner.status !== "fulfilled") throw new Error("Sale did not commit");
  expect(sales[1 - winnerIndex]).toMatchObject({
    status: "rejected",
    reason: expect.objectContaining({ message: expect.stringMatching(/insufficient/i) }),
  });
  const retries = await Promise.all([sell(tills[winnerIndex]), sell(tills[winnerIndex])]);
  for (const retry of retries) expect(retry).toEqual({ replayed: true, saleId: winner.value.saleId });
  await expect(sell(tills[winnerIndex], receiving)).rejects.toThrow(/original sale location/);
  expect((await readSackLocationInventory(companyId, { sackId, status: "all" })).summary).toMatchObject({
    remainingQuantity: 0,
    soldQuantity: 1,
  });
  expect(
    (
      await pool.query(
        "SELECT count(*)::int AS n, sum(COALESCE(quantity,0))::float8 AS on_hand FROM retail_variant_inventory WHERE company_id=$1",
        [companyId]
      )
    ).rows
  ).toEqual([{ n: 2, on_hand: 0 }]);
  const journals = await pool.query(
    `SELECT a.code, SUM(e.debit_amount-e.credit_amount)::text AS balance FROM voucher_entries e
       JOIN ledger_accounts a ON a.id=e.ledger_account_id
       WHERE e.company_id=$1 GROUP BY a.code`,
    [companyId]
  );
  expect(Object.fromEntries(journals.rows.map((row) => [row.code, Number(row.balance)]))).toMatchObject({
    "RETAIL-PENDING-SACK": 0,
    "RETAIL-INVENTORY": 0,
    "RETAIL-COGS": 4.17,
    "RETAIL-SALES": -10,
  });
  const payable = await pool.query(
    "SELECT count(*)::int n,SUM(credit_amount)::text booked,SUM(transaction_credit_amount)::text native FROM voucher_entries WHERE company_id=$1 AND supplier_id=$2",
    [companyId, supplierId]
  );
  expect(payable.rows[0]).toEqual({ n: 1, booked: "4.17", native: "100.000000" });
}
