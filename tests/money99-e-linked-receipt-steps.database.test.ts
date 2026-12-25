/** Receiving a linked container and undoing it: only a complete, unchanged receipt is corrected. */
import { afterEach, describe, expect, it, vi } from "vitest";

import { db, type DbTransaction } from "../server/db";
import { compensateLinkedReceiptStockTx } from "../server/services/intercompany/compensateLinkedReceiptStockTx";
import { loadLinkedReceiptHoldStateTx } from "../server/services/intercompany/holdLinkedReceiptTx";
import { loadLinkedReceiptCorrectionStockTx } from "../server/services/intercompany/loadLinkedReceiptCorrectionStockTx";
import { loadLinkedReceiptSuspensionTx } from "../server/services/intercompany/loadLinkedReceiptSuspensionTx";
import { postLinkedReceiptCorrectionJournalsTx } from "../server/services/intercompany/postLinkedReceiptCorrectionJournalsTx";
import { rehearseHistoricalLinkedReceiptTx } from "../server/services/intercompany/receipt";
import { postLinkedReceiptSettlementTx } from "../server/services/intercompany/receipt/linkedReceiptSettlement";
import { redateGitLinkedReceiptTx } from "../server/services/intercompany/redateGitLinkedReceiptTx";
import { redatePeriodicLinkedReceiptTx } from "../server/services/intercompany/redatePeriodicLinkedReceiptTx";
import { reversePristineExcelReceiptTx } from "../server/services/intercompany/reversePristineExcelReceiptTx";
import { intercompanyTrades } from "@shared/schema";
import { eq } from "drizzle-orm";
import { awaitingReceipt, receivedFromExcel, refusal, stockOf } from "./helpers/money99aReceipt";
import { withRolledBackPool } from "./helpers/routedPoolClient";

afterEach(() => vi.unstubAllEnvs());

const inTx = <T>(work: (tx: DbTransaction) => Promise<T>) => db.transaction(work);
const DAY = { expectedPostingDate: "2026-06-20", expectedVersion: 1 };

describe("a receipt of an Excel import", () => {
  it("is corrected only with its own proven stock and a complete request", async () => {
    await withRolledBackPool(async (client) => {
      const { w, companyId, receiptId, suspend, restore } = await receivedFromExcel(client);
      const full = await stockOf(w, companyId);
      const actor = { userId: w.userId, reason: "Wrong container" };
      const evidence = (id: number) =>
        inTx((tx) => loadLinkedReceiptCorrectionStockTx(tx, { companyId, receiptId: id }));
      await expect(evidence(0)).rejects.toThrow("A valid linked receipt is required");
      await expect(evidence(2147483000)).rejects.toThrow("Linked receipt has no verified original stock evidence");
      const shortage: [string, unknown[]] = [
        `UPDATE intercompany_audit_events SET payload = payload || '{"stockEvidenceVersion":"linked-receipt-stock-v2"}'
          WHERE event_key = $1`,
        [`ic-destination-stock-received:${receiptId}`],
      ];
      expect(await refusal(w, shortage, () => evidence(receiptId))).toContain(
        "This receipt settled an inventory shortage"
      );
      const compensate = (operationVersion: number) =>
        inTx((tx) =>
          compensateLinkedReceiptStockTx(
            tx,
            { companyId, receiptId, operationVersion, occurredAt: "2026-06-22", actor } as object as Parameters<
              typeof compensateLinkedReceiptStockTx
            >[1],
            {} as Parameters<typeof compensateLinkedReceiptStockTx>[2]
          )
        );
      await expect(compensate(1)).rejects.toThrow("A valid linked receipt operation version is required");
      const journals = (operationVersion: number, replayed = true) =>
        inTx((tx) =>
          postLinkedReceiptCorrectionJournalsTx(
            tx,
            {
              companyId,
              receiptId,
              operationVersion,
              expectedPostingDate: "2026-06-20",
              correctionDate: "2026-06-22",
              actor,
            },
            (async () => ({ replayed, voucher: { id: 5 } })) as object as Parameters<
              typeof postLinkedReceiptCorrectionJournalsTx
            >[2]
          )
        );
      await expect(journals(3)).rejects.toThrow("Invalid initial linked receipt journal correction");
      await expect(journals(2)).rejects.toThrow("did not create an exact new posting");
      expect(await stockOf(w, companyId)).toEqual(full);

      const suspended = (id: number) => inTx((tx) => loadLinkedReceiptSuspensionTx(tx, { companyId, receiptId: id }));
      await expect(suspended(receiptId)).rejects.toThrow("No verified suspended linked receipt was found");
      await suspend();
      const item = "INSERT INTO inventory(company_id,location_id,stock_item_id,quantity,average_rate,total_value)";
      const moved: [string, unknown[]] = [
        `${item} SELECT destination_company_id, location_id, $2, 1, 1, 1 FROM intercompany_destination_receipts WHERE id = $1`,
        [receiptId, w.stockItemId],
      ];
      expect(await refusal(w, moved, () => restore())).toBe("Stock changed while the linked receipt was suspended");
      await restore();
      expect(await stockOf(w, companyId)).toEqual(full);
    });
  });

  it("is not re-dated or reversed when it does not qualify", async () => {
    await withRolledBackPool(async (client) => {
      const { w, companyId, receiptId } = await receivedFromExcel(client);
      const actor = { userId: w.userId, reason: "Wrong date" };
      const current = await inTx((tx) => loadLinkedReceiptHoldStateTx(tx, { companyId, receiptId }));
      const request = (postingDate: string) => ({
        ...{ companyId, receiptId, postingDate, businessDay: "2026-06-25", actor },
        ...DAY,
      });
      await expect(inTx((tx) => redateGitLinkedReceiptTx(tx, request("2026-06-21"), current))).rejects.toThrow(
        "This receipt does not have verified zero-COGS settlement"
      );
      const periodic = (day: string) =>
        inTx((tx) => redatePeriodicLinkedReceiptTx(tx, request(day), { ...current, basis: "historical-periodic" }));
      await expect(periodic("2026-06-26")).rejects.toThrow("Select a different valid offload date");
      await expect(periodic("2026-06-21")).rejects.toThrow("not eligible for a date-only change");
      const [trade] = await inTx((tx) =>
        tx.select().from(intercompanyTrades).where(eq(intercompanyTrades.id, current.tradeId))
      );
      const reverse = (from: number, id: number) =>
        inTx((tx) =>
          reversePristineExcelReceiptTx(tx, trade, w.identity(from), {
            ...{ receiptId: id, businessDay: "2026-06-25", confirmedErroneousCharges: true, reason: "Wrong" },
            ...DAY,
          })
        );
      await expect(reverse(w.sourceCompanyId, receiptId)).rejects.toThrow("Confirm the original receiving company");
      await expect(reverse(companyId, receiptId + 1)).rejects.toThrow(
        "Only an active uncharged Excel Inventory/GIT receipt"
      );
      expect(await stockOf(w, companyId)).toEqual([{ quantity: 1, value: 100 }]);
    });
  });
});

it("a rehearsed receipt is for a developer of the trade, and its settlement balances once", async () => {
  await withRolledBackPool(async (client) => {
    const { w, trade, companyId, locationId, inventoryAccountId } = await awaitingReceipt(client);
    type Rehearsal = Parameters<typeof rehearseHistoricalLinkedReceiptTx>;
    const receipt = {
      ...{ tradeId: trade.tradeId, expectedVersion: 1, requestKey: `${w.tag}-receipt`, postingDate: "2026-06-20" },
      ...{ locationId, inventoryAccountId, arrivalEvidence: "Gate pass 4411 signed", reason: "Container arrived" },
      ...{ confirmPhysicalArrival: true, confirmNoAdditionalUnpostedCharges: true },
    };
    const owned = {
      id: trade.tradeId + 1,
      sourceCompanyId: 1,
      destinationCompanyId: companyId,
    } as object as Rehearsal[3];
    const rehearse = (role: string) =>
      inTx((tx) => rehearseHistoricalLinkedReceiptTx(tx, receipt, w.identity(companyId, role), owned));
    await expect(rehearse("Owner")).rejects.toThrow("restricted to disposable Developer rehearsals");
    await expect(rehearse("Developer")).rejects.toThrow("Historical receipt trade/actor mismatch");

    const line = {
      stockItemId: w.stockItemId,
      quantity: "1",
      grossValue: "100.00",
      valueDelta: "90.00",
      cogsVariance: "10.00",
    };
    const settle = (over: object = {}, row: object = {}) =>
      inTx((tx) =>
        postLinkedReceiptSettlementTx(tx, {
          ...{
            companyId,
            receiptId: 5,
            tradeId: trade.tradeId,
            inventoryAccountId,
            locationId,
            postingDate: "2026-06-20",
          },
          ...{ containerNumber: "C", accountingBasis: "git", actorUserId: w.userId, reason: "Shortage" },
          rows: [{ ...line, ...row }],
          ...over,
        })
      );
    await expect(settle({}, { cogsVariance: "9.00" })).rejects.toThrow("Stock settlement does not reconcile");
    const cogs = await w.one(
      "INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,'COGS','COGS','Expense') RETURNING id",
      [companyId]
    );
    await expect(settle({ inventoryAccountId: cogs })).rejects.toThrow("A distinct COGS system account is required");
    await settle();
    await expect(settle()).rejects.toThrow("Stock settlement journal already exists without matching receipt");
    expect(
      await w.q("SELECT id FROM voucher_entries WHERE ledger_account_id = $1 AND debit_amount = 10", [cogs])
    ).toHaveLength(1);
  });
});
