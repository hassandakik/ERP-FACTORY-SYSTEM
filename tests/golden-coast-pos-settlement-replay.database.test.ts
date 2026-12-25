/**
 * The three journals a Golden Coast POS sale adds (payable, cash to HADI, cash
 * received by HADI) and what a repeated request does: the same sale replays,
 * also when it was first posted under the older identity that contained the
 * account names, and a sale whose figures changed is refused.
 */
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { getGoldenCoastAccountDefinition } from "../server/services/accounting/golden-coast-accounts/goldenCoastAccounts";
import { buildPostingRequestFingerprint } from "../server/services/accounting/centralPostingEngineHelpers";
import { postGoldenCoastPosAccountingTx } from "../server/services/pos/goldenCoastPosAccounting";
import { buildPosting } from "../server/services/pos/goldenCoastPosAccountingHelpers";
import { digest } from "../server/services/pos/goldenCoastPosAccountingResolveCashTarget";
import { rowInserter } from "./helpers/insertRow";
import { withReportWorld, type ReportWorld } from "./helpers/reportCaseWorld";

const SALE = "gc-replay-sale";

async function goldenCoast(w: ReportWorld) {
  const salesCash = getGoldenCoastAccountDefinition("gc_sales_cash");
  const hadi = await w.otherCompany();
  await w.q("UPDATE companies SET parent_company_id = $1 WHERE id = $2", [hadi, w.companyId]);
  const insert = rowInserter(w.one);
  const hadiLocation = await insert("locations", { company_id: hadi, code: `${w.tag}H`, name: "HADI yard" });
  const till = await w.ledger("Kitwe till", "Cash");
  const ids = {
    hadi,
    hadiLocation,
    till,
    salesCash: await w.ledger("GC Sales Cash", salesCash.acceptedAccountTypes[0], { subType: salesCash.subType }),
    intercompany: await w.ledger("HADI", "Intercompany", { subType: "sp_hadi_intercompany" }),
    payable: await w.ledger("Supplier payable", "Liability"),
    hadiTill: await w.ledger("Kitwe till", "Cash", { companyId: hadi }),
    hadiIntercompany: await w.ledger("Golden Coast", "Intercompany", {
      companyId: hadi,
      subType: "hadi_sp_intercompany",
    }),
  };
  const post = (amountUsd = 100) =>
    db.transaction((tx) =>
      postGoldenCoastPosAccountingTx({
        tx,
        companyId: w.companyId,
        locationId: w.locationId,
        clientSaleId: SALE,
        revision: "create",
        saleDate: "2026-10-01",
        amountUsd,
        paymentAccountType: "cash",
        paymentAccountId: till,
        supplierPayableAccountId: ids.payable,
        payableAmountUsd: 40,
      })
    );
  return { ...ids, post };
}

const journals = (w: ReportWorld, hadi: number) =>
  w.q(
    `SELECT v.company_id, v.voucher_number, v.total_amount::float AS total, e.ledger_account_id,
       e.debit_amount::float AS dr, e.credit_amount::float AS cr
     FROM vouchers v JOIN voucher_entries e ON e.voucher_id = v.id
     WHERE v.company_id IN ($1, $2) AND v.voucher_number LIKE 'GC-POS-%' ORDER BY v.id, e.id`,
    [w.companyId, hadi]
  );

describe("the settlement journals of a Golden Coast POS sale", () => {
  it("post once, replay unchanged and refuse the same sale with another amount", () =>
    withReportWorld(async (w) => {
      const gc = await goldenCoast(w);
      await gc.post();
      const posted = await journals(w, gc.hadi);
      const line = (company: number, suffix: string, total: number, account: number, dr: number, cr: number) => ({
        company_id: company,
        voucher_number: `GC-POS-${SALE}-create-${suffix}`,
        total,
        ledger_account_id: account,
        dr,
        cr,
      });
      expect(posted).toEqual([
        line(w.companyId, "PAYABLE", 40, gc.payable, 40, 0),
        line(w.companyId, "PAYABLE", 40, gc.salesCash, 0, 40),
        line(w.companyId, "CASH", 100, gc.intercompany, 100, 0),
        line(w.companyId, "CASH", 100, gc.till, 0, 100),
        line(gc.hadi, "CASH-HADI", 100, gc.hadiTill, 100, 0),
        line(gc.hadi, "CASH-HADI", 100, gc.hadiIntercompany, 0, 100),
      ]);
      await gc.post();
      expect(await journals(w, gc.hadi)).toEqual(posted);
      await expect(gc.post(101)).rejects.toThrow(
        "Golden Coast POS settlement identity changed; refusing a conflicting replay"
      );
      expect(await journals(w, gc.hadi)).toEqual(posted);
    }));

  it("replay a sale first posted under the identity that contained an account's earlier name", () =>
    withReportWorld(async (w) => {
      const gc = await goldenCoast(w);
      await gc.post();
      const posted = await journals(w, gc.hadi);
      const named = digest({
        companyId: w.companyId,
        parentCompanyId: gc.hadi,
        locationId: w.locationId,
        saleDate: "2026-10-01",
        amount: "100.00",
        payable: "40.00",
        sourceCash: { kind: "ledger", id: gc.till, name: "Old till" },
        hadiCash: { kind: "ledger", id: gc.hadiTill, name: "Kitwe till" },
        gcSalesCash: gc.salesCash,
        supplierPayable: gc.payable,
      });
      const storeUnderNamedIdentity = async (
        role: string,
        suffix: string,
        description: string,
        amount: string,
        [companyId, locationId, debit, credit]: number[]
      ) => {
        const sourceId = `${SALE}:${named}:create:${role}`;
        const request = await buildPosting({
          companyId,
          locationId,
          voucherDate: "2026-10-01",
          voucherNumber: `GC-POS-${SALE}-create-${suffix}`,
          description,
          amount,
          clientRequestId: "stored-earlier",
          sourceId,
          idempotencyKey: "stored-earlier",
          entries: [
            { ledgerAccountId: debit, debitAmount: amount, creditAmount: "0" },
            { ledgerAccountId: credit, debitAmount: "0", creditAmount: amount },
          ],
        });
        await w.q(
          `UPDATE accounting_posting_requests SET source_id = $1, request_fingerprint = $2
           WHERE company_id = $3 AND source_id LIKE '%:' || $4::text`,
          [sourceId, buildPostingRequestFingerprint(request), companyId, role]
        );
      };
      const own = [w.companyId, w.locationId];
      await storeUnderNamedIdentity(
        "payable_reclass",
        "PAYABLE",
        "Golden Coast POS payable reclassification",
        "40.00",
        [...own, gc.payable, gc.salesCash]
      );
      await storeUnderNamedIdentity("gc_cash_transfer", "CASH", "Golden Coast POS cash transferred to HADI", "100.00", [
        ...own,
        gc.intercompany,
        gc.till,
      ]);
      await storeUnderNamedIdentity(
        "hadi_cash_receipt",
        "CASH-HADI",
        "Golden Coast POS cash received by HADI",
        "100.00",
        [gc.hadi, gc.hadiLocation, gc.hadiTill, gc.hadiIntercompany]
      );

      // Nothing on record proves the till was ever called "Old till", so the identity is not accepted.
      await expect(gc.post()).rejects.toThrow("refusing a conflicting replay");
      await rowInserter(w.one)("audit_log", {
        company_id: w.companyId,
        user_id: w.userId,
        username: w.username,
        table_name: "ledger_accounts",
        record_id: gc.till,
        action: "update",
        changes: JSON.stringify({ name: { old: "Old till", new: "Kitwe till" } }),
      });
      await gc.post();
      expect(await journals(w, gc.hadi)).toEqual(posted);
    }));
});
