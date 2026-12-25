/** Golden Coast paying Fresh Start, from its own cash or from HADI's: which account pairs are safe and what a retry does. */
import { describe, expect, it, vi } from "vitest";

import { goldenCoastPhase3VoucherNumber } from "../server/services/accounting/golden-coast-cutover/goldenCoastCutover";
import { rowInserter } from "./helpers/insertRow";
import { asStoredEvidence, ledgerOf, postedAs, voucherOf, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const HADI_URL = "/api/sp/golden-coast/phase7/sales-cash-pay-fresh-start";
const OWN_URL = "/api/sp/golden-coast/phase10/sales-cash-settlement";
const DATE = "2026-10-05";

/** Golden Coast owes 600.00 of sales cash, all of it collected and still held by its parent HADI. */
async function goldenCoast(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const hadi = await insert("companies", { code: `${w.tag}H`, name: `${w.tag}H`, company_type: "erp" });
  await insert("user_company_roles", { user_id: w.userId, company_id: hadi, role: "Admin" });
  await w.q("UPDATE companies SET parent_company_id = $1 WHERE id = $2", [hadi, w.companyId]);
  await ledgerOf(w, "GCP", "Equity", { sub_type: "gc_partner_capital" });
  await ledgerOf(w, "GCO", "Equity", { sub_type: "gc_owner_capital" });
  const payable = await ledgerOf(w, "GCSC", "Liability", { name: "GC Sales Cash", sub_type: "sp_payable" });
  const atHadi = await ledgerOf(w, "GCH", "Intercompany", { sub_type: "sp_hadi_intercompany" });
  const cash = await ledgerOf(w, "CASH", "Cash");
  const hadiGc = await ledgerOf(w, "HGC", "Intercompany", { company_id: hadi, sub_type: "hadi_sp_intercompany" });
  const bank = (company: number, code: string) =>
    insert("bank_accounts", { company_id: company, code, name: code, bank_name: "Bank", account_number: code });
  const collected = await voucherOf(
    w,
    [
      [atHadi, "600.00", "0"],
      [payable, "0", "600.00"],
    ],
    { voucher_date: "2026-10-01" }
  );
  await postedAs(w, collected, "golden-coast-phase7-hadi-transfer", "collect_via_hadi:d1:golden_coast");
  await voucherOf(w, [], { voucher_number: goldenCoastPhase3VoucherNumber(w.companyId), voucher_date: "2026-09-01" });
  const hadiBank = await bank(hadi, "HBANK");
  const ownBank = await bank(w.companyId, "GBANK");
  const net = async (column: "ledger_account_id" | "bank_account_id", id: number) => {
    const rows = await w.q<{ net: number }>(
      column === "bank_account_id"
        ? "SELECT COALESCE(SUM(debit_amount - credit_amount), 0)::float AS net FROM voucher_entries WHERE bank_account_id = $1"
        : "SELECT COALESCE(SUM(debit_amount - credit_amount), 0)::float AS net FROM voucher_entries WHERE ledger_account_id = $1",
      [id]
    );
    return rows[0].net;
  };
  const payFromHadi = (over: Row = {}, scoped = true) =>
    w.agent.post(scoped ? `${HADI_URL}?targetCompanyId=${hadi}` : HADI_URL).send({
      paymentDate: DATE,
      amountUsd: "250.00",
      clientRequestId: "hadi-pay-1",
      hadiCashAccount: { kind: "bank", id: hadiBank },
      ...over,
    });
  const payOwn = (over: Row = {}) =>
    w.agent.post(OWN_URL).send({
      settlementDate: DATE,
      amountUsd: "100.00",
      clientRequestId: "own-pay-1",
      paymentAccount: { kind: "bank", id: ownBank },
      ...over,
    });
  const readiness = () => w.agent.get(`${HADI_URL}/readiness?targetCompanyId=${hadi}`);
  /** The HTTP retry boundary forgets the request, so the retry reaches the route itself. */
  const forgetHttpReplay = () => w.q("DELETE FROM voucher_path_request_guards WHERE company_id = $1", [w.companyId]);
  return {
    hadi,
    payable,
    atHadi,
    cash,
    hadiGc,
    hadiBank,
    ownBank,
    net,
    payFromHadi,
    payOwn,
    readiness,
    forgetHttpReplay,
  };
}
const inGoldenCoast = (work: (w: FactoryWorld, gc: Awaited<ReturnType<typeof goldenCoast>>) => Promise<void>) =>
  withFactoryWorld(async (w) => work(w, await goldenCoast(w)), { companyType: "supplier_partner" });

describe("HADI pays Fresh Start for Golden Coast", () => {
  it("pays from HADI's bank once, whatever part of the retry evidence survives", async () => {
    await inGoldenCoast(async (w, gc) => {
      const ready = await gc.readiness();
      expect(ready.body.maximumPaymentUsd).toBe("600.00");
      expect(ready.body.hadiCashAccounts).toEqual([
        { kind: "bank", id: gc.hadiBank, name: "HBANK", type: "Bank Account" },
      ]);
      const paid = await gc.payFromHadi();
      expect([paid.status, paid.body.replayed]).toEqual([201, false]);
      await gc.forgetHttpReplay();
      const again = await gc.payFromHadi();
      expect([again.status, again.body.replayed]).toEqual([200, true]);
      expect(again.body.postings.map((item: { voucher: { id: number } }) => item.voucher.id)).toEqual(
        paid.body.postings.map((item: { voucher: { id: number } }) => item.voucher.id)
      );
      await gc.forgetHttpReplay();
      const changed = await gc.payFromHadi({ amountUsd: "251.00" });
      expect([changed.status, changed.body.code]).toEqual([409, "GC_FS_HADI_IDEMPOTENCY_CONFLICT"]);
      const [own, parent] = paid.body.postings.map((item: { voucher: { id: number } }) => item.voucher.id);
      await asStoredEvidence(w, () => w.q("UPDATE vouchers SET deleted_at = NOW() WHERE id = $1", [own]));
      await gc.forgetHttpReplay();
      expect((await gc.payFromHadi()).body.code).toBe("GC_FS_HADI_IDEMPOTENCY_INCONSISTENT");
      await asStoredEvidence(w, async () => {
        await w.q("UPDATE vouchers SET deleted_at = NULL WHERE id = $1", [own]);
        await w.q("DELETE FROM accounting_posting_requests WHERE voucher_id = $1", [parent]);
      });
      await gc.forgetHttpReplay();
      expect((await gc.payFromHadi()).body.code).toBe("GC_FS_HADI_IDEMPOTENCY_INCONSISTENT");
      expect(await gc.net("bank_account_id", gc.hadiBank)).toBe(-250);
      expect(await gc.net("ledger_account_id", gc.payable)).toBe(-350);
      expect(await gc.net("ledger_account_id", gc.atHadi)).toBe(350);
    });
  });

  it("refuses an unauthorized, unlinked or mis-set-up company pair, a foreign cash account and an overpayment", async () => {
    await inGoldenCoast(async (w, gc) => {
      const refused = async (status: number, code: string, over: Row = {}, scoped = true) => {
        const res = await gc.payFromHadi(
          { clientRequestId: `r-${code}-${JSON.stringify(over).length}`, ...over },
          scoped
        );
        expect([res.status, res.body.code]).toEqual([status, code]);
      };
      await refused(403, "GC_FS_HADI_SCOPE_UNAUTHORIZED", {}, false);
      await refused(400, "GC_FS_HADI_CASH_INVALID", { hadiCashAccount: { kind: "bank", id: gc.ownBank } });
      await refused(400, "GC_FS_HADI_CASH_INVALID", { hadiCashAccount: { kind: "ledger", id: gc.cash } });
      await refused(409, "GC_FRESH_START_HADI_PAYMENT_EXCEEDS_AVAILABLE", { amountUsd: "600.01" });
      await refused(400, "GC_FRESH_START_HADI_PAYMENT_INVALID", { amountUsd: "0" });
      await w.q("UPDATE ledger_accounts SET account_type = 'Asset' WHERE id = $1", [gc.hadiGc]);
      await refused(409, "GC_FS_HADI_ACCOUNT_INVALID");
      const notReady = await gc.readiness();
      expect([notReady.status, notReady.body.code]).toEqual([409, "GC_FS_HADI_ACCOUNT_INVALID"]);
      await w.q("UPDATE companies SET active = false WHERE id = $1", [gc.hadi]);
      await refused(409, "GC_FS_HADI_PARENT_INVALID", { reference: "inactive parent" }, false);
      await w.q("UPDATE companies SET parent_company_id = NULL WHERE id = $1", [w.companyId]);
      await refused(409, "GC_FS_HADI_PARENT_INVALID", { reference: "no parent company" }, false);
      expect(await gc.net("ledger_account_id", gc.payable)).toBe(-600);
    });
  });

  it("answers an unexpected failure as a server error and moves no money", async () => {
    await inGoldenCoast(async (w, gc) => {
      const send = w.client.query.bind(w.client);
      const down = vi.spyOn(w.client, "query").mockImplementation((...args: unknown[]) => {
        const text = typeof args[0] === "string" ? args[0] : Reflect.get(Object(args[0]), "text");
        return /"parent_company_id"|"parentCompanyId"/.test(String(text)) && /from "companies"/.test(String(text))
          ? Promise.reject(new Error("connection lost"))
          : Reflect.apply(send, w.client, args);
      });
      const statuses = [(await gc.readiness()).status, (await gc.payFromHadi()).status];
      down.mockRestore();
      expect(statuses).toEqual([500, 500]);
      expect(await gc.net("ledger_account_id", gc.payable)).toBe(-600);
    });
  });
});

describe("Golden Coast pays Fresh Start from its own account", () => {
  it("pays from a bank with the transfer fee as an expense, and a retry returns the same voucher", async () => {
    await inGoldenCoast(async (w, gc) => {
      const missing = await gc.payOwn({ transferFeeUsd: "5.00", clientRequestId: "fee-0" });
      expect([missing.status, missing.body.code]).toEqual([409, "GC_PHASE10_ACCOUNT_INVALID"]);
      const charges = await ledgerOf(w, "SHC", "Asset", { sub_type: "sp_shared_charges" });
      const mistyped = await gc.payOwn({ transferFeeUsd: "5.00", clientRequestId: "fee-1" });
      expect([mistyped.status, mistyped.body.code]).toEqual([409, "GC_PHASE10_ACCOUNT_INVALID"]);
      expect((await w.agent.get(`${OWN_URL}/readiness`)).body.sharedChargesAccount).toBeNull();
      await w.q("UPDATE ledger_accounts SET account_type = 'Direct Expense' WHERE id = $1", [charges]);
      expect((await w.agent.get(`${OWN_URL}/readiness`)).body.sharedChargesAccount).toEqual({
        id: charges,
        name: "SHC",
      });
      const paid = await gc.payOwn({ transferFeeUsd: "5.00" });
      expect([paid.status, paid.body.cashOutflowUsd]).toEqual([201, "105.00"]);
      await gc.forgetHttpReplay();
      const again = await gc.payOwn({ transferFeeUsd: "5.00" });
      expect(again.body).toMatchObject({
        replayed: true,
        gcSalesCashPayableAfterUsd: "500.00",
        voucher: { id: paid.body.voucher.id },
      });
      expect(await gc.net("bank_account_id", gc.ownBank)).toBe(-105);
      expect(await gc.net("ledger_account_id", charges)).toBe(5);
      expect(await gc.net("ledger_account_id", gc.payable)).toBe(-500);
    });
  });

  it("refuses a bank of another company, a mistyped or duplicated GC Sales Cash and an unconfigured company", async () => {
    await inGoldenCoast(async (w, gc) => {
      const refused = async (status: number, code: string, key: string, over: Row = {}) => {
        const res = await gc.payOwn({ clientRequestId: key, ...over });
        expect([res.status, res.body.code]).toEqual([status, code]);
      };
      await refused(400, "GC_PHASE10_PAYMENT_ACCOUNT_INVALID", "b", {
        paymentAccount: { kind: "bank", id: gc.hadiBank },
      });
      await w.q("UPDATE ledger_accounts SET account_type = 'Income' WHERE id = $1", [gc.payable]);
      await refused(409, "GC_PHASE10_ACCOUNT_INVALID", "t");
      await ledgerOf(w, "GCS2", "Liability", { sub_type: "sp_payable" });
      await refused(409, "GC_PHASE10_ACCOUNT_INVALID", "d");
      await w.q("UPDATE ledger_accounts SET active = false WHERE sub_type = 'gc_owner_capital' AND company_id = $1", [
        w.companyId,
      ]);
      await refused(409, "GC_PHASE10_NOT_CONFIGURED", "n");
      expect(await gc.net("ledger_account_id", gc.payable)).toBe(-600);
    });
  });

  it("answers a failed read or posting as an error and keeps the books unchanged", async () => {
    await inGoldenCoast(async (w, gc) => {
      const send = w.client.query.bind(w.client);
      const down = vi.spyOn(w.client, "query").mockImplementation((...args: unknown[]) => {
        const text = typeof args[0] === "string" ? args[0] : Reflect.get(Object(args[0]), "text");
        return /la\.opening_balance_side|insert into "vouchers"/i.test(String(text))
          ? Promise.reject(new Error("connection lost"))
          : Reflect.apply(send, w.client, args);
      });
      const statuses = [(await w.agent.get(`${OWN_URL}/readiness`)).status, (await gc.payOwn()).status];
      down.mockRestore();
      expect(statuses).toEqual([500, 500]);
      expect(await gc.net("ledger_account_id", gc.payable)).toBe(-600);
    });
  });
});

describe("retired and repair-only Supplier Partner postings", () => {
  it("retires the Phase 1 posting, but never before the caller is known", async () => {
    await inGoldenCoast(async (w) => {
      const url = "/api/golden-coast/accounting/phase1/post";
      const retired = await w.agent.post(url).send({});
      expect([retired.status, retired.body.code]).toEqual([410, "GC_PHASE1_POSTING_RETIRED"]);
      const send = w.client.query.bind(w.client);
      const later = Date.now() + 120_000;
      const clock = vi.spyOn(Date, "now").mockReturnValue(later);
      const down = vi.spyOn(w.client, "query").mockImplementation((...args: unknown[]) => {
        const text = typeof args[0] === "string" ? args[0] : Reflect.get(Object(args[0]), "text");
        return /credential_version/.test(String(text))
          ? Promise.reject(new Error("connection lost"))
          : Reflect.apply(send, w.client, args);
      });
      const unknown = await w.agent.post(url).send({});
      down.mockRestore();
      clock.mockRestore();
      expect(unknown.status).toBe(500);
    });
  });

  it("applies a supplier link repair only for a reviewed plan, and reports a closed period or a failure", async () => {
    await inGoldenCoast(async (w) => {
      const owner = await w.agentFor("Owner");
      const base = "/api/sp/admin/supplier-voucher-links";
      const apply = (planHash: string) => owner.post(`${base}/apply`).send({ confirm: true, planHash });
      const unreviewed = await apply("nope");
      expect([unreviewed.status, unreviewed.body.message]).toEqual([400, "The reviewed plan hash is required"]);
      const send = w.client.query.bind(w.client);
      const failing = (message: string) =>
        vi.spyOn(w.client, "query").mockImplementation((...args: unknown[]) => {
          const text = typeof args[0] === "string" ? args[0] : Reflect.get(Object(args[0]), "text");
          return /voucher_entries/.test(String(text))
            ? Promise.reject(new Error(message))
            : Reflect.apply(send, w.client, args);
        });
      const broken = failing("connection lost");
      const statuses = [(await owner.get(`${base}/plan`)).status, (await apply("a".repeat(64))).status];
      broken.mockRestore();
      expect(statuses).toEqual([500, 500]);
      const closed = failing("ACCOUNTING_PERIOD_CLOSED");
      const refused = await apply("a".repeat(64));
      closed.mockRestore();
      expect(refused.status).toBe(409);
    });
  });
});
