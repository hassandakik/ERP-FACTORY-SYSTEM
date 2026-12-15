import { reversePeriodicLinkedReceiptTx } from "../../server/services/intercompany/reversePeriodicLinkedReceiptTx";
import { holdLinkedReceiptTx } from "../../server/services/intercompany/holdLinkedReceiptTx";
import { expect } from "vitest";
import { eq, sql } from "drizzle-orm";
import { intercompanyDestinationReceipts, inventory } from "@shared/schema";
import { collectCutoverCompanyControls } from "../../server/services/intercompany/payment-core/collectCutoverCompanyControls";
import { rehearseHistoricalLinkedReceiptTx } from "../../server/services/intercompany/receipt";
import { assertOriginalVoucherEvidence } from "../../server/services/intercompany/payment-core/assertOriginalVoucherEvidence";
import { assertTransactionCompanyScope } from "../../server/services/security/transactionCompanyScope";
import { defined } from "@shared/defined";
import type { DbTransaction } from "../../server/db";
import type {
  HistoricalOtwContext,
  HistoricalOtwState,
  HistoricalPostedReceipt,
  HistoricalInventoryRow,
  HistoricalReceiptInput,
  HistoricalReceiver,
} from "./historicalOtwRehearsalSetup";

export async function rehearseHistoricalReceiptReversal(
  tx: DbTransaction,
  c: HistoricalOtwContext,
  state: HistoricalOtwState,
  received: {
    posted: HistoricalPostedReceipt;
    receivedStock: HistoricalInventoryRow;
    receiptInput: HistoricalReceiptInput;
    receiver: HistoricalReceiver;
    localAccount: number | null;
  }
) {
  const { w, erp, properties, ids, baseline, trade } = c;
  const verifiedTrade = state.verifiedTrade;
  const expectedCost = state.expectedCost;
  const { posted, receivedStock, receiptInput, receiver, localAccount } = received;
  // Match the production committed historical lifecycle authority: both companies must be authorized.
  await tx.execute(
    sql`SELECT set_config('app.authorized_company_ids',${[properties, erp].sort((a, b) => a - b).join(",")},true)`
  );
  const actor = { userId: w.userId, reason: "Correct same-day omitted charges" };
  const day = receiptInput.postingDate;
  const hold = {
    companyId: erp,
    receiptId: posted.receiptId,
    expectedPostingDate: day,
    businessDate: day,
    actor,
  };
  await holdLinkedReceiptTx(tx, { ...hold, expectedVersion: 1, action: "suspend" });
  await holdLinkedReceiptTx(tx, { ...hold, expectedVersion: 2, action: "restore" });
  const reversal = {
    companyId: erp,
    receiptId: posted.receiptId,
    expectedVersion: 3,
    expectedPostingDate: day,
    businessDay: day,
    actor,
    confirmedErroneousCharges: true,
  };
  await expect(reversePeriodicLinkedReceiptTx(tx, { ...reversal, confirmedErroneousCharges: false })).rejects.toThrow();
  expect(await reversePeriodicLinkedReceiptTx(tx, reversal)).toMatchObject({
    state: "reversed",
    reversed: true,
  });
  await expect(holdLinkedReceiptTx(tx, { ...hold, expectedVersion: 4, action: "restore" })).rejects.toThrow();
  const afterReverse = await tx.select().from(inventory).where(eq(inventory.id, receivedStock.id));
  expect(afterReverse[0]).toMatchObject({ quantity: "0.000", totalValue: "0.00" });
  const reversedBooks = await collectCutoverCompanyControls(tx, erp, day);
  expect(
    reversedBooks.ledger.find((l) => l.kind === "ledger" && l.id === localAccount)?.historicalBaseClosing ?? "0.00"
  ).toBe("0.00");
  // The receipt-sum guards are DEFERRABLE INITIALLY DEFERRED and only balance once a
  // receipt and all its items are present; production satisfies them at commit. The
  // earlier SET CONSTRAINTS ... IMMEDIATE forces every later write to check per row, so
  // the corrected receipt (row first, items next) would trip the guard mid-insert. Defer
  // across the replacement as a commit would, then re-assert IMMEDIATE to prove the final
  // receipt+items still reconcile exactly.
  await w.q("SET CONSTRAINTS ic_destination_receipt_sum, ic_destination_receipt_item_sum DEFERRED");
  const replacement = await rehearseHistoricalLinkedReceiptTx(
    tx,
    {
      ...receiptInput,
      requestKey: w.tag + "-corrected-receipt",
      allowStockVariance: true,
      localCharges: [
        ...(receiptInput.localCharges ?? []),
        {
          kind: "additional",
          description: "Missed handling",
          amount: "5.00",
          creditAccountId: defined(localAccount, "localAccount"),
        },
      ],
    },
    receiver,
    verifiedTrade
  );
  await w.q("SET CONSTRAINTS ic_destination_receipt_sum, ic_destination_receipt_item_sum IMMEDIATE");
  expect(replacement.receiptId).not.toBe(posted.receiptId);
  expect(replacement).toMatchObject({
    localChargeTotal: "25.00",
    inventoryValue: (Number(expectedCost) + 25).toFixed(2),
  });
  await assertTransactionCompanyScope(tx, erp);
  const updated = await tx.select().from(inventory).where(eq(inventory.id, receivedStock.id));
  expect(updated[0]).toMatchObject({
    quantity: receivedStock.quantity,
    totalValue: (Number(expectedCost) + 25).toFixed(2),
  });
  const payments = await w.q<{ optional: boolean; generation: string }>(
    `SELECT v.optional,c.receipt_generation AS generation
            FROM intercompany_receipt_local_charge_vouchers c JOIN vouchers v ON v.id=c.voucher_id
            WHERE c.trade_id=$1 ORDER BY c.receipt_generation,c.position`,
    [trade.tradeId]
  );
  expect(payments).toEqual([
    { optional: true, generation: "" },
    { optional: true, generation: "" },
    ...Array(3).fill({ optional: false, generation: w.tag + "-corrected-receipt" }),
  ]);
  await assertOriginalVoucherEvidence(tx, baseline, ids);
}

export async function assertHistoricalLocalChargeSplit(
  tx: DbTransaction,
  receipt: typeof intercompanyDestinationReceipts.$inferSelect
) {
  // One Payment per local charge, worded like the ordinary offload.
  const payments = async () =>
    (
      await tx.execute<{
        id: number;
        type: string;
        number: string;
        description: string;
        total: string;
        narrations: string[];
      }>(sql`
            SELECT v.id,v.voucher_type AS type,v.voucher_number AS number,v.description,v.total_amount::text AS total,
              (SELECT array_agg(DISTINCT e.narration) FROM voucher_entries e WHERE e.voucher_id=v.id) AS narrations
            FROM intercompany_receipt_local_charge_vouchers c JOIN vouchers v ON v.id=c.voucher_id
            WHERE c.trade_id=${receipt.tradeId} ORDER BY c.position`)
    ).rows;
  const containerNumber = (
    await tx.execute<{ n: string }>(sql`SELECT c.container_number AS n FROM intercompany_trades t
            JOIN containers c ON c.id=t.physical_container_id WHERE t.id=${receipt.tradeId}`)
  ).rows[0].n;
  const expected = [
    {
      type: "Payment",
      total: "8.50",
      description: "Duties paid for " + containerNumber,
      narrations: ["Duties paid for " + containerNumber],
    },
    {
      type: "Payment",
      total: "11.50",
      description: "Transport charges paid for " + containerNumber,
      narrations: ["Transport charges paid for " + containerNumber],
    },
  ];
  const posted = await payments();
  expect(posted).toMatchObject(expected);
  expect(posted[0].id).toBe(receipt.localChargeVoucherId);
  // Rebuild the former single-journal shape, then convert it like migration 0061 does.
  const ids = posted.map((row) => Number(row.id));
  await tx.execute(sql`SET LOCAL session_replication_role=replica`);
  await tx.execute(sql`UPDATE voucher_entries SET voucher_id=${ids[0]} WHERE voucher_id=${ids[1]}`);
  await tx.execute(sql`UPDATE voucher_entries e SET narration=CASE WHEN e.id IN (SELECT id FROM voucher_entries WHERE voucher_id=${ids[0]} ORDER BY id LIMIT 2)
            THEN ${"Duties for " + containerNumber} ELSE ${"Transport for " + containerNumber} END WHERE e.voucher_id=${ids[0]}`);
  await tx.execute(sql`UPDATE vouchers SET voucher_type='Journal',total_amount=20,voucher_number=${"JV-legacy-" + ids[0]},
            description=${"Local offload charges for " + containerNumber} WHERE id=${ids[0]}`);
  await tx.execute(sql`DELETE FROM accounting_posting_requests WHERE voucher_id IN (${ids[0]},${ids[1]})
            AND source_type='ic-linked-local-offload-charge'`);
  await tx.execute(sql`DELETE FROM intercompany_receipt_local_charge_vouchers WHERE trade_id=${receipt.tradeId}`);
  await tx.execute(sql`DELETE FROM vouchers WHERE id=${ids[1]}`);
  await tx.execute(sql`SET LOCAL session_replication_role=origin`);
  // Run the conversion as a deploy migration does: a role bound by the tenant row
  // policies, with no company context of its own.
  const scope = (
    await tx.execute<{
      company: string;
      ids: string;
    }>(sql`SELECT current_setting('app.current_company_id',true) AS company,
            current_setting('app.authorized_company_ids',true) AS ids`)
  ).rows[0];
  await tx.execute(sql`CREATE ROLE ic_split_migrator NOSUPERUSER NOBYPASSRLS`);
  await tx.execute(sql`GRANT USAGE ON SCHEMA public TO ic_split_migrator`);
  await tx.execute(sql`GRANT ALL ON ALL TABLES IN SCHEMA public TO ic_split_migrator`);
  await tx.execute(sql`GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO ic_split_migrator`);
  await tx.execute(
    sql`SELECT set_config('app.current_company_id','',true), set_config('app.authorized_company_ids','',true)`
  );
  await tx.execute(sql`SET LOCAL ROLE ic_split_migrator`);
  // As migration 0061 does before it converts.
  await tx.execute(sql`SELECT set_config('app.company_scope_maintenance','on',true)`);
  const converted = await tx.execute<{ n: number }>(sql`SELECT public.ic_split_linked_local_charge_journals() AS n`);
  // The migration commits in this same context, so its deferred guards run here too.
  await tx.execute(sql`SET CONSTRAINTS ALL IMMEDIATE`);
  await tx.execute(sql`RESET ROLE`);
  await tx.execute(sql`SELECT set_config('app.company_scope_maintenance','',true)`);
  await tx.execute(
    sql`SELECT set_config('app.current_company_id',${scope.company ?? ""},true), set_config('app.authorized_company_ids',${scope.ids ?? ""},true)`
  );
  expect(Number(converted.rows[0].n)).toBe(1);
  const after = await payments();
  expect(after).toMatchObject(expected);
  expect(after[0].id).toBe(ids[0]);
  expect(after.every((row) => /^PV-/.test(row.number))).toBe(true);
  expect(
    Number((await tx.execute<{ n: number }>(sql`SELECT public.ic_split_linked_local_charge_journals() AS n`)).rows[0].n)
  ).toBe(0);
}
