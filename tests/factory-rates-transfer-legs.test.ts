/**
 * Phase 19 (C), split from tests/factory-imports-rates.test.ts — factory rates and
 * intercompany transfer legs.
 *
 *   M2  containers and charges post at the recorded dated factory rate or are
 *       refused (409 FACTORY_FX_RATE_REQUIRED).
 *   M3  one shared daybook writer stores a missing rate as unresolved (0);
 *       deduct-received refuses with no recorded rate and is dated by the
 *       company's business date.
 *   MC-2 transfer legs refuse generic financial edits; the Payment/Receipt
 *        editor allows only audited, amount-neutral ledger-account corrections.
 */
import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";

import { db, pool } from "../server/db";
import { companyBusinessDate } from "../server/services/accounting/companyBusinessDate";
import { writeDaybookEntry as sharedDaybookWriter } from "../server/services/factory/factoryDaybookWriter";
import { writeDaybookEntry as payrollDaybookWriter } from "../server/services/factory/factoryDaybookWriter";
import { writeDaybookEntry as factoryDaybookWriter } from "../server/services/factory/factoryDaybookWriter";
import { runWithDatabaseMaintenanceScope } from "../server/services/security/databaseScopeRuntimeContext";
import { withFixtureTransaction } from "./helpers/voucherFixtureTransaction";
import { type TestContext } from "./setup";
import { insertId, setupFactoryImportsRatesFixture } from "./helpers/factoryImportsRatesFixture";

const PREFIX = "p19r";
const asMaintenance = <T>(work: () => Promise<T>) => runWithDatabaseMaintenanceScope("phase19c-test", work);
const fixture = setupFactoryImportsRatesFixture(PREFIX);
const { ids } = fixture;
let ctx: TestContext;
let agent: ReturnType<typeof request.agent>;
let companyB: number;
beforeAll(() => {
  ({ ctx, agent, companyB } = fixture);
});

describe("M2: recorded dated factory rates", () => {
  it("container create refuses EUR with no recorded rate and posts at the recorded one", async () => {
    const body = {
      containerNumber: "P19C-C1",
      supplierId: ids.SUPPLIER,
      currencyCode: "EUR",
      totalKg: "100",
      arrivalDate: "2026-06-10",
    };
    const refused = await agent.post("/api/factory/containers").send(body);
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({
      code: "FACTORY_FX_RATE_REQUIRED",
      currency: "EUR",
      documentDate: "2026-06-10",
    });
    expect((await pool.query(`SELECT 1 FROM factory_containers WHERE container_number = 'P19C-C1'`)).rows).toEqual([]);

    // A rate dated after the document does not count.
    await pool.query(
      `INSERT INTO factory_fx_rates (company_id, currency_code, rate_to_usd, effective_date, source)
       VALUES ($1, 'EUR', '1.30000000', '2026-07-01', 'manual')`,
      [ctx.companyId]
    );
    expect((await agent.post("/api/factory/containers").send(body)).status).toBe(409);

    await pool.query(
      `INSERT INTO factory_fx_rates (company_id, currency_code, rate_to_usd, effective_date, source)
       VALUES ($1, 'EUR', '1.10000000', '2026-06-01', 'manual')`,
      [ctx.companyId]
    );
    const ok = await agent.post("/api/factory/containers").send(body);
    expect(ok.status).toBe(200);
    expect(Number(ok.body.fxRateToUsd)).toBe(1.1);
    // Since #3157 the source reports how THIS container was rated: a rate taken from the
    // recorded dated table is "auto"; "manual" is reserved for a rate entered on the container.
    expect(ok.body.fxRateSource).toBe("auto");
    ids.CONTAINER = ok.body.id;
  }, 60_000);

  it("uses an explicit manual container FX rate without a global dated rate and resyncs the import voucher", async () => {
    const date = "2026-06-10";
    const currency = "GBP";
    const recordedRates = await pool.query(
      `SELECT id FROM factory_fx_rates WHERE company_id = $1 AND currency_code = $2 AND effective_date <= $3`,
      [ctx.companyId, currency, date]
    );
    expect(recordedRates.rows).toHaveLength(0);

    const created = await agent.post("/api/factory/containers").send({
      containerNumber: "P19C-MANUAL-GBP",
      supplierId: ids.SUPPLIER,
      currencyCode: currency,
      fxRateSource: "manual",
      fxRateToUsd: "1.12",
      totalKg: "100",
      ratePerKg: "0.36",
      arrivalDate: date,
    });
    expect(created.status).toBe(200);
    expect(created.body).toMatchObject({
      currencyCode: currency,
      fxRateSource: "manual",
      fxRateConfirmed: true,
    });
    expect(Number(created.body.fxRateToUsd)).toBe(1.12);
    expect(Number(created.body.ratePerKgUsd)).toBe(0.4032);

    const entries = await pool.query(
      `SELECT ve.transaction_currency, ve.transaction_debit_amount::numeric AS transaction_debit,
              ve.base_debit_amount::numeric AS base_debit, ve.historical_exchange_rate::numeric AS fx_rate
         FROM vouchers v JOIN voucher_entries ve ON ve.voucher_id = v.id
        WHERE v.company_id = $1 AND v.voucher_number LIKE $2 AND ve.debit_amount > 0`,
      [ctx.companyId, `FACTORY-IMPORT-${created.body.id}-%`]
    );
    expect(entries.rows).toHaveLength(1);
    expect(entries.rows[0].transaction_currency).toBe(currency);
    expect(Number(entries.rows[0].transaction_debit)).toBe(36);
    expect(Number(entries.rows[0].base_debit)).toBe(40.32);
    expect(Number(entries.rows[0].fx_rate)).toBe(1.12);

    const edited = await agent.patch(`/api/factory/containers/${created.body.id}`).send({
      fxRateSource: "manual",
      fxRateToUsd: "1.20",
    });
    expect(edited.status).toBe(200);
    expect(edited.body.fxRateConfirmed).toBe(true);
    expect(Number(edited.body.fxRateToUsd)).toBe(1.2);
    expect(Number(edited.body.ratePerKgUsd)).toBe(0.432);

    const reposted = await pool.query(
      `SELECT ve.transaction_currency, ve.transaction_debit_amount::numeric AS transaction_debit,
              ve.base_debit_amount::numeric AS base_debit, ve.historical_exchange_rate::numeric AS fx_rate
         FROM vouchers v JOIN voucher_entries ve ON ve.voucher_id = v.id
        WHERE v.company_id = $1 AND v.voucher_number LIKE $2 AND ve.debit_amount > 0`,
      [ctx.companyId, `FACTORY-IMPORT-${created.body.id}-%`]
    );
    expect(reposted.rows).toHaveLength(1);
    expect(reposted.rows[0].transaction_currency).toBe(currency);
    expect(Number(reposted.rows[0].transaction_debit)).toBe(36);
    expect(Number(reposted.rows[0].base_debit)).toBe(43.2);
    expect(Number(reposted.rows[0].fx_rate)).toBe(1.2);

    expect(
      (
        await pool.query(
          `SELECT id FROM factory_fx_rates WHERE company_id = $1 AND currency_code = $2 AND effective_date <= $3`,
          [ctx.companyId, currency, date]
        )
      ).rows
    ).toHaveLength(0);

    const invalid = await agent.patch(`/api/factory/containers/${created.body.id}`).send({
      fxRateSource: "manual",
      fxRateToUsd: "0",
    });
    expect(invalid.status).toBe(400);
    const unchanged = await pool.query(
      "SELECT fx_rate_to_usd::numeric AS fx_rate FROM factory_containers WHERE id = $1",
      [created.body.id]
    );
    expect(Number(unchanged.rows[0].fx_rate)).toBe(1.2);

    const offloaded = await agent.post("/api/factory/raw-stock/offload").send({
      containerId: String(created.body.id),
      receivedKg: "100",
      costPerKg: "0.36",
      currencyCode: currency,
      fxRateToUsd: "1.20",
      offloadDate: date,
    });
    expect(offloaded.status, JSON.stringify(offloaded.body)).toBe(200);
    const fxAtOffload = await pool.query(
      `SELECT fx_rate_to_usd_offload::numeric AS offload_fx, fx_rate_confirmed
         FROM factory_containers WHERE id = $1`,
      [created.body.id]
    );
    expect(Number(fxAtOffload.rows[0].offload_fx)).toBe(1.2);
    expect(fxAtOffload.rows[0].fx_rate_confirmed).toBe(true);
    expect(
      (
        await pool.query(
          `SELECT id FROM factory_fx_rates WHERE company_id = $1 AND currency_code = $2 AND effective_date <= $3`,
          [ctx.companyId, currency, date]
        )
      ).rows
    ).toHaveLength(0);
  }, 60_000);

  it("container Excel import reports a row with no recorded rate and creates nothing", async () => {
    const response = await agent.post("/api/factory/containers/import-excel").send({
      rows: [{ containerNumber: "P19C-X1", currencyCode: "EUR", arrivalDate: "2026-05-01", totalKg: "10" }],
    });
    expect(response.status).toBe(200);
    expect(response.body.imported).toBe(0);
    expect(response.body.errors[0]).toContain("no confirmed exchange rate");
    expect((await pool.query(`SELECT 1 FROM factory_containers WHERE container_number = 'P19C-X1'`)).rows).toEqual([]);
  });

  it("other charges in a third currency need a recorded rate", async () => {
    const usdContainer = await insertId(
      `INSERT INTO factory_containers (company_id, container_number, supplier_id, currency_code, arrival_date)
       VALUES ($1, 'P19C-USD', $2, 'USD', '2026-06-10') RETURNING id`,
      [ctx.companyId, ids.SUPPLIER]
    );
    const response = await agent.post(`/api/factory/containers/${usdContainer}/other-charges/sync`).send({
      charges: [{ description: "Handling", amount: "10", currencyCode: "AUD", ledgerAccountId: ids.CHARGE_ACCOUNT }],
    });
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({ code: "FACTORY_FX_RATE_REQUIRED", currency: "AUD" });
    const charges = await pool.query(`SELECT 1 FROM factory_container_other_charges WHERE container_id = $1`, [
      usdContainer,
    ]);
    expect(charges.rows).toEqual([]);
  });
});

describe("M3: no rate-1 fallback", () => {
  it("every daybook copy is the shared writer, which stores a missing rate as unresolved", async () => {
    expect(payrollDaybookWriter).toBe(sharedDaybookWriter);
    expect(factoryDaybookWriter).toBe(sharedDaybookWriter);
    const row = await asMaintenance(() =>
      sharedDaybookWriter(db, {
        companyId: companyB,
        txDate: "2026-06-10",
        txType: "P19C_TEST",
        description: "unresolved",
        currencyCode: "EUR",
        amountCurrency: 50,
      })
    );
    const { rows } = await pool.query(
      `SELECT fx_rate_to_usd::numeric AS rate, amount_usd::numeric AS usd FROM factory_daybook_entries WHERE id = $1`,
      [row.id]
    );
    expect(Number(rows[0].rate)).toBe(0);
    expect(Number(rows[0].usd)).toBe(0);
  });

  it("deduct-received refuses EUR with no recorded rate and is dated by the business date", async () => {
    const body = { supplierId: ids.SUPPLIER, kg: "1", costPerKg: "2", currencyCode: "AUD" };
    const refused = await agent.post("/api/factory/raw-stock/deduct-received").send(body);
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe("FACTORY_FX_RATE_REQUIRED");

    const ok = await agent.post("/api/factory/raw-stock/deduct-received").send({ ...body, currencyCode: "EUR" });
    expect(ok.status).toBe(200);
    const businessDate = await asMaintenance(() => companyBusinessDate(ctx.companyId));
    const { rows } = await pool.query(
      `SELECT tx_date::text AS date, fx_rate_to_usd::numeric AS rate FROM factory_daybook_entries
        WHERE company_id = $1 AND tx_type = 'RAW_DEDUCT_RECEIVED'`,
      [ctx.companyId]
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].date).toBe(businessDate);
    // The latest manual rate on or before the business date (2026-10 or later).
    expect(Number(rows[0].rate)).toBe(1.3);
  });
});

describe("MC-2: intercompany transfer legs", () => {
  it("every generic editor refuses a leg (409) and nothing changes", async () => {
    const legs = await withFixtureTransaction(async (client) => {
      const leg = async (companyId: number, type: string, number: string, debitLedger: boolean) => {
        const { rows } = await client.query<{ id: number }>(
          `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, currency, optional)
           VALUES ($1, $2, $3, '2026-06-10', 100, 'USD', false) RETURNING id`,
          [companyId, number, type]
        );
        const ledger = companyId === ctx.companyId ? ctx.cashAccountId : ids.B_CASH;
        await client.query(
          `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount)
           VALUES ($1, $2, $3, $4), ($1, $5, $4, $3)`,
          [
            rows[0].id,
            ledger,
            debitLedger ? "100" : "0",
            debitLedger ? "0" : "100",
            companyId === ctx.companyId ? ctx.salesAccountId : ids.B_OTHER,
          ]
        );
        return rows[0].id;
      };
      ids.B_CASH = (
        await client.query<{ id: number }>(
          `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side)
           VALUES ($1, $2, 'B cash', 'Cash', 0, 'Dr') RETURNING id`,
          [companyB, `${PREFIX}-BCASH`]
        )
      ).rows[0].id;
      ids.B_OTHER = (
        await client.query<{ id: number }>(
          `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side)
           VALUES ($1, $2, 'B intercompany', 'Liability', 0, 'Cr') RETURNING id`,
          [companyB, `${PREFIX}-BIC`]
        )
      ).rows[0].id;
      const from = await leg(ctx.companyId, "Payment", "P19C-ICT-A", false);
      const to = await leg(companyB, "Receipt", "P19C-ICT-B", true);
      await client.query(
        `INSERT INTO inter_company_transfers (transfer_type, from_company_id, to_company_id, transfer_date, amount,
                                              from_ledger_account_id, to_ledger_account_id, from_voucher_id, to_voucher_id)
         VALUES ('Cash', $1, $2, '2026-06-10', 100, $3, $4, $5, $6)`,
        [ctx.companyId, companyB, ctx.cashAccountId, ids.B_CASH, from, to]
      );
      return { from, to };
    });
    const entry = await pool.query<{ id: number }>(`SELECT id FROM voucher_entries WHERE voucher_id = $1 LIMIT 1`, [
      legs.from,
    ]);
    const lines = [
      { ledgerAccountId: ctx.cashAccountId, debitAmount: "0", creditAmount: "150" },
      { ledgerAccountId: ctx.salesAccountId, debitAmount: "150", creditAmount: "0" },
    ];
    const attempts: Array<() => request.Test> = [
      () =>
        agent.put(`/api/vouchers/${legs.from}/with-entries`).send({
          voucher: { voucherType: "Payment", voucherDate: "2026-06-10" },
          entries: lines,
        }),
      () => agent.patch(`/api/vouchers/${legs.from}/payment-receipt`).send({ voucherType: "Payment" }),
      () =>
        agent.patch(`/api/vouchers/${legs.from}/journal`).send({
          voucherDate: "2026-06-11",
          entries: [{ accountType: "ledger", accountId: ctx.cashAccountId, type: "CR", amount: "150" }],
        }),
      () => agent.patch(`/api/vouchers/${legs.from}`).send({ voucherDate: "2026-06-11" }),
      () => agent.patch(`/api/vouchers/${legs.from}/optional`).send({ optional: true }),
      () => agent.patch(`/api/voucher-entries/${entry.rows[0].id}`).send({ debitAmount: "150" }),
    ];
    for (const attempt of attempts) {
      const response = await attempt();
      expect(response.status).toBe(409);
      expect(response.body.code).toBe("INTERCOMPANY_TRANSFER_LEG_EDIT_REFUSED");
    }
    const state = await pool.query(
      `SELECT id, voucher_date::text AS date, total_amount::numeric AS total, optional FROM vouchers
        WHERE id = ANY($1::int[]) ORDER BY id`,
      [[legs.from, legs.to]]
    );
    expect(state.rows.map((row) => [row.date, Number(row.total), row.optional])).toEqual([
      ["2026-06-10", 100, false],
      ["2026-06-10", 100, false],
    ]);
    const amounts = await pool.query(
      `SELECT SUM(debit_amount)::numeric AS d FROM voucher_entries WHERE voucher_id = ANY($1::int[])`,
      [[legs.from, legs.to]]
    );
    expect(Number(amounts.rows[0].d)).toBe(200);

    // Account-only correction is safe: the debit and credit totals stay intact,
    // the original transfer keeps both linked vouchers, and the cash account
    // on the transfer record follows a changed payment-side ledger account.
    const replacementAccount = await insertId(
      `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side)
       VALUES ($1, $2, 'Intercompany corrected cash', 'Cash', 0, 'Dr') RETURNING id`,
      [ctx.companyId, `${PREFIX}-ICT-NEW-${ctx.companyId}`]
    );
    const correctionPayload = {
      voucherType: "Payment",
      voucherDate: "2026-06-10",
      paymentAccountType: "ledger",
      paymentAccountId: replacementAccount,
      entries: [{ accountType: "ledger", accountId: ctx.salesAccountId, amount: "100" }],
      notes: "",
      optional: false,
      currency: "USD",
      effectiveDate: null,
    };
    const corrected = await agent.patch(`/api/vouchers/${legs.from}/payment-receipt`).send(correctionPayload);
    expect(corrected.status).toBe(200);
    const correctedLines = await pool.query(
      `SELECT ledger_account_id, debit_amount::numeric AS debit, credit_amount::numeric AS credit
         FROM voucher_entries WHERE voucher_id = $1 ORDER BY id`,
      [legs.from]
    );
    expect(
      correctedLines.rows.map((line) => [line.ledger_account_id, Number(line.debit), Number(line.credit)])
    ).toEqual([
      [replacementAccount, 0, 100],
      [ctx.salesAccountId, 100, 0],
    ]);
    const linkAfter = await pool.query(
      `SELECT from_ledger_account_id, amount::numeric AS amount
         FROM inter_company_transfers WHERE from_voucher_id = $1`,
      [legs.from]
    );
    expect(Number(linkAfter.rows[0].amount)).toBe(100);
    expect(linkAfter.rows[0].from_ledger_account_id).toBe(replacementAccount);
    const opposite = await pool.query(
      `SELECT SUM(debit_amount)::numeric AS debit, SUM(credit_amount)::numeric AS credit
         FROM voucher_entries WHERE voucher_id = $1`,
      [legs.to]
    );
    expect(Number(opposite.rows[0].debit)).toBe(100);
    expect(Number(opposite.rows[0].credit)).toBe(100);

    // Changing the selected opposite-side ledger account (the account row
    // highlighted in the voucher editor) must work as well.
    const replacementContra = await insertId(
      `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side)
       VALUES ($1, $2, 'Intercompany corrected contra', 'Liability', 0, 'Cr') RETURNING id`,
      [ctx.companyId, `${PREFIX}-ICT-CONTRA-${ctx.companyId}`]
    );
    const correctedContra = await agent.patch(`/api/vouchers/${legs.from}/payment-receipt`).send({
      ...correctionPayload,
      entries: [{ accountType: "ledger", accountId: replacementContra, amount: "100" }],
    });
    expect(correctedContra.status).toBe(200);
    const reclassifiedContra = await pool.query(
      `SELECT ledger_account_id, debit_amount::numeric AS debit, credit_amount::numeric AS credit
         FROM voucher_entries WHERE voucher_id = $1 ORDER BY id`,
      [legs.from]
    );
    expect(
      reclassifiedContra.rows.map((line) => [line.ledger_account_id, Number(line.debit), Number(line.credit)])
    ).toEqual([
      [replacementAccount, 0, 100],
      [replacementContra, 100, 0],
    ]);

    // The same editor must still refuse a transfer amount change or a
    // replacement account owned by another company.
    const amountChanged = await agent.patch(`/api/vouchers/${legs.from}/payment-receipt`).send({
      ...correctionPayload,
      entries: [{ accountType: "ledger", accountId: replacementContra, amount: "101" }],
    });
    expect(amountChanged.status).toBe(409);
    expect(amountChanged.body.code).toBe("INTERCOMPANY_TRANSFER_LEG_EDIT_REFUSED");
    const foreignAccount = await agent.patch(`/api/vouchers/${legs.from}/payment-receipt`).send({
      ...correctionPayload,
      paymentAccountId: ids.B_CASH,
      entries: [{ accountType: "ledger", accountId: replacementContra, amount: "100" }],
    });
    expect(foreignAccount.status).toBe(400);
    expect(foreignAccount.body.code).toBe("POSTING_TARGET_INVALID");

    // A description-only edit is not a financial change.
    const described = await agent.patch(`/api/vouchers/${legs.from}`).send({ description: "P19C note" });
    expect(described.status).toBe(200);
  }, 60_000);
});
