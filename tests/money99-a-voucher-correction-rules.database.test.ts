/** Which vouchers may be reversed or corrected in place, and the balances the correction rules protect. */
import { describe, expect, it, vi } from "vitest";
import type { Response } from "express";

import { db } from "../server/db";
import { correctClosedManagementLedgerTx } from "../server/services/accounting/closedManagementLedgerCorrection";
import { createDatabasePostingDependencies } from "../server/services/accounting/database-posting-dependencies/databasePostingDependencies";
import { assertVoucherEditableTx, reverseVoucherTx } from "../server/services/accounting/voucherCorrection";
import { CLOSED_POS_PRICE_SOURCE } from "@shared/closedPosPriceCorrection";
import { readVoucherEditVersion } from "../server/services/accounting/voucher/voucherEditVersion";
import { lockVoucherTx, sendPropertiesCutoverRefusal } from "../server/services/accounting/voucherCorrectionHelpers";
import { assertExactReversalAllowedTx, buildExactVoucherReversal } from "../server/services/accounting/voucherReversal";
import { closeBooks } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import {
  asStoredEvidence,
  ledgerOf,
  linesOf,
  postedAs,
  voucherOf,
  type Line,
  type Row,
} from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });

async function cashSale(w: FactoryWorld, over: Row = {}, amount = "100.00") {
  const cash = await ledgerOf(w, `C${w.tag}${Math.random().toString(36).slice(2, 7)}`, "Cash");
  const income = await ledgerOf(w, `I${w.tag}${Math.random().toString(36).slice(2, 7)}`, "Income");
  const lines: Line[] = [
    [cash, amount, "0"],
    [income, "0", amount],
  ];
  return { cash, income, voucherId: await voucherOf(w, lines, over) };
}

const reverse = (w: FactoryWorld, voucherId: number, reversalDate: string | null = "2026-07-01") =>
  db.transaction((tx) =>
    reverseVoucherTx(
      tx,
      {
        voucherId,
        companyId: w.companyId,
        reversalDate,
        reason: "Entered twice",
        actor: { userId: w.userId, username: w.username, reason: "Entered twice" },
      },
      createDatabasePostingDependencies()
    )
  );

describe("reversing a posted voucher", () => {
  it("refuses deleted, optional, rental, dispatch-trip and FX-agent vouchers and an unreadable date", async () => {
    await erp(async (w) => {
      const refusal = async (over: Row, code: string, evidence?: (id: number) => Promise<unknown>, date?: string) => {
        const { voucherId } = await cashSale(w, over);
        if (evidence) await asStoredEvidence(w, () => evidence(voucherId));
        await expect(reverse(w, voucherId, date)).rejects.toMatchObject({ code });
        expect(await w.q("SELECT id FROM vouchers WHERE reversal_of_voucher_id = $1", [voucherId])).toEqual([]);
      };
      const insert = rowInserter(w.one);
      await refusal({ deleted_at: "2026-06-20" }, "VOUCHER_DELETED");
      await refusal({ optional: true }, "VOUCHER_REVERSAL_OPTIONAL");
      await refusal({ voucher_number: "RENT-20260615-abc123" }, "RENTAL_VOUCHER_WORKFLOW_LOCKED");
      await refusal({}, "VOUCHER_REVERSAL_DATE_INVALID", undefined, "next week");
      await refusal({}, "DISPATCH_TRIP_VOUCHER_LOCKED", (id) =>
        insert("factory_dispatch_trip_postings", {
          company_id: w.companyId,
          dispatch_id: 1,
          financial_id: 1,
          order_id: 1,
          amount: "100",
          idempotency_key: `${w.tag}trip`,
          kind: "POST",
          posted_by_user_id: w.userId,
          posting_revision: 1,
          source_fingerprint: "f",
          voucher_ids: JSON.stringify([id]),
        })
      );
      await refusal({}, "FX_AGENT_VOUCHER_LOCKED", (id) =>
        insert("factory_fx_agent_wallet_operations", {
          company_id: w.companyId,
          wallet_id: 1,
          kind: "EUR_SETTLEMENT",
          effective_date: "2026-06-15",
          rate_usd_per_eur: "1.1",
          request_key: `${w.tag}fx`,
          source_amount: "10",
          source_book_usd: "11",
          source_currency: "EUR",
          target_amount: "11",
          target_currency: "USD",
          target_kind: "ledger",
          target_id: 1,
          voucher_id: id,
        })
      );
    });
  });

  it("refuses an exact reversal of vouchers another workflow owns", async () => {
    await erp(async (w) => {
      const allowed = (id: number) => db.transaction((tx) => assertExactReversalAllowedTx(tx, w.companyId, id));
      const plain = await cashSale(w);
      await expect(allowed(plain.voucherId)).resolves.toBeUndefined();
      const charge = await asStoredEvidence(w, () => cashSale(w, { source_module: "STOCK_TRANSFER_ORDER_CHARGES" }));
      await expect(allowed(charge.voucherId)).rejects.toMatchObject({ code: "STOCK_TRANSFER_CHARGES_LOCKED" });
      const sack = await cashSale(w, { source_module: "retail", voucher_number: "RETAIL-SACK-77" });
      await expect(allowed(sack.voucherId)).rejects.toMatchObject({ code: "RETAIL_SACK_VOUCHER_LOCKED" });
    });
  });

  it("builds a mirror only for a matching, balanced, ordinary original with a named reversal", () => {
    const entries = [
      { ledgerAccountId: 1, debitAmount: "50.00", creditAmount: "0" },
      { ledgerAccountId: 2, debitAmount: "0", creditAmount: "50.00" },
    ];
    const build = (over: Row = {}, lines = entries, reversalVoucherNumber = "JV-R1") =>
      buildExactVoucherReversal({
        companyId: 5,
        originalVoucherId: 9,
        original: {
          voucher: {
            id: 9,
            companyId: 5,
            voucherType: "Journal",
            voucherNumber: "JV-9",
            totalAmount: "50.00",
            ...over,
          },
          entries: lines,
        },
        reversalVoucherNumber,
        reversalDate: "2026-07-01",
      });
    const code = (run: () => unknown) => {
      try {
        run();
      } catch (error) {
        return (error as { code?: string }).code;
      }
      return "allowed";
    };
    expect(build().entries.map((entry) => [entry.debitAmount, entry.creditAmount].map(Number))).toEqual([
      [0, 50],
      [50, 0],
    ]);
    expect(code(() => build({ sourceModule: "STOCK_TRANSFER_ORDER_CHARGES" }))).toBe("STOCK_TRANSFER_CHARGES_LOCKED");
    expect(code(() => build({ sourceModule: "ERP_MANAGEMENT_SOURCE_CORRECTION" }))).toBe("MANAGEMENT_SOURCE_IMMUTABLE");
    expect(code(() => build({ sourceModule: "ERP_MANAGEMENT_REVERSAL" }))).toBe("MANAGEMENT_REVERSAL_IMMUTABLE");
    expect(code(() => build({ sourceModule: "ERP_POS_CORRECTION" }))).toBe("CLOSED_POS_CORRECTION_IMMUTABLE");
    expect(code(() => build({ id: 10 }))).toBe("VOUCHER_REVERSAL_ORIGINAL_MISMATCH");
    expect(code(() => build({}, entries.slice(0, 1)))).toBe("VOUCHER_REVERSAL_ENTRIES_MISSING");
    expect(code(() => build({}, entries, "  "))).toBe("VOUCHER_REVERSAL_INVALID");
  });
});

describe("locking and editing a voucher", () => {
  it("locks a voucher by its own company and reports a missing one as not found", async () => {
    await erp(async (w) => {
      const { voucherId } = await cashSale(w);
      const locked = await db.transaction((tx) => lockVoucherTx(tx, voucherId));
      expect(locked).toMatchObject({ id: voucherId, companyId: w.companyId });
      await expect(db.transaction((tx) => lockVoucherTx(tx, 2_147_483_000))).rejects.toMatchObject({
        code: "VOUCHER_NOT_FOUND",
        statusCode: 404,
      });
    });
  });

  it("refuses to edit a sale that already has closed-period price corrections", async () => {
    await erp(async (w) => {
      const { voucherId } = await cashSale(w, { voucher_type: "Sales" });
      const correction = await cashSale(w);
      await postedAs(w, correction.voucherId, CLOSED_POS_PRICE_SOURCE, `${voucherId}:1`);
      await expect(
        db.transaction((tx) => assertVoucherEditableTx(tx, voucherId, { companyId: w.companyId }))
      ).rejects.toMatchObject({ code: "CLOSED_POS_CORRECTION_IMMUTABLE" });
    });
  });

  it("answers 409 for a database refusal on a historical Properties voucher and leaves other errors alone", () => {
    const status = vi.fn();
    const json = vi.fn();
    const res = { status, json };
    status.mockReturnValue(res);
    const wrapped = new Error("query failed", { cause: new Error("Historical voucher entries are protected") });
    expect(sendPropertiesCutoverRefusal(res as Partial<Response> as Response, wrapped)).toBe(true);
    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ code: "PROPERTIES_CUTOVER_VOUCHER_LOCKED" }));
    expect(sendPropertiesCutoverRefusal(res as Partial<Response> as Response, new Error("disk full"))).toBe(false);
    expect(status).toHaveBeenCalledTimes(1);
  });
});

describe("correcting a manual voucher in a closed period", () => {
  it("keeps role, date, account, currency and source rules before posting anything", async () => {
    await erp(async (w) => {
      const { cash, income, voucherId } = await cashSale(w);
      await postedAs(w, voucherId, "manual-journal");
      const duty = await cashSale(w, { voucher_number: `DUTY-${w.tag}` });
      const unverified = await cashSale(w);
      const linked = await cashSale(w);
      await postedAs(w, linked.voucherId, "manual-journal");
      await asStoredEvidence(w, () =>
        w.q(
          "INSERT INTO properties_cutover_voucher_history (voucher_id, company_id, cutover_digest) VALUES ($1, $2, $3)",
          [linked.voucherId, w.companyId, "a".repeat(64)]
        )
      );
      const stock = await ledgerOf(w, `INVENTORY${w.tag}`, "Asset");
      await closeBooks(w, "2026-06-30");
      const before = await linesOf(w, voucherId);
      const correct = (id: number, over: { role?: string; voucher?: Row; entry?: Row } = {}) =>
        db.transaction(async (tx) =>
          correctClosedManagementLedgerTx(tx, {
            companyId: w.companyId,
            voucherId: id,
            role: over.role ?? "Admin",
            actor: { userId: w.userId, username: w.username },
            versionCheck: {
              expectedVersion: (await readVoucherEditVersion(tx, id, w.companyId)) ?? undefined,
              route: "test",
            },
            proposed: {
              voucher: {
                companyId: w.companyId,
                voucherType: "Journal",
                voucherDate: "2026-06-15",
                totalAmount: "80.00",
                ...over.voucher,
              },
              entries: [
                { ledgerAccountId: cash, debitAmount: "80.00", creditAmount: "0", ...over.entry },
                { ledgerAccountId: income, debitAmount: "0", creditAmount: "80.00" },
              ],
            },
          })
        );
      const review = { code: "MANAGEMENT_CORRECTION_REVIEW_REQUIRED" };
      await expect(correct(voucherId, { role: "Cashier" })).rejects.toMatchObject({
        code: "MANAGEMENT_CORRECTION_FORBIDDEN",
      });
      const refused = async (id: number, over: Parameters<typeof correct>[1], message: RegExp) => {
        await expect(correct(id, over)).rejects.toMatchObject(review);
        await expect(correct(id, over)).rejects.toThrow(message);
      };
      await refused(voucherId, { voucher: { voucherType: "Payment" } }, /Only posted standalone/);
      await refused(voucherId, { voucher: { voucherDate: "2026-06-16" } }, /dates cannot be rewritten/);
      await refused(duty.voucherId, {}, /offload detail/);
      await refused(unverified.voucherId, {}, /not a verified standalone/);
      await refused(linked.voucherId, {}, /linked stock, payroll/);
      await refused(voucherId, { entry: { transactionCurrency: "CFA" } }, /another transaction currency/);
      await refused(voucherId, { entry: { ledgerAccountId: stock } }, /restricted control/);
      await refused(voucherId, { entry: { fixedAssetId: 1 } }, /Fixed-asset/);
      expect(await linesOf(w, voucherId)).toEqual(before);
      expect(await w.q("SELECT id FROM vouchers WHERE reversal_of_voucher_id=$1", [voucherId])).toEqual([]);
    });
  });
});
