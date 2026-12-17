import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import express from "express";
import request from "supertest";

const url = new URL(process.env.DATABASE_URL ?? "");
assert.match(url.hostname, /^(127\.0\.0\.1|localhost)$/);
assert.equal(url.pathname, "/erp_depot1_test", "This fixture requires a dedicated disposable test database.");
const pool = new pg.Pool({ connectionString: url.toString(), ssl: false });
const actor = { userId: "depot-owner-fixture", username: "depot-owner-fixture" };
const companyId = 9;

type Conversion = typeof import("../../server/services/rental/depotHistoricalRentConversion");
type Batch = import("../../server/services/rental/depotHistoricalRentReview").DepotBatchInput;
let conversion: Conversion;
let application: typeof import("../../server/db");
let batch: Batch;
let expenseAccountId: number;
let depotUnitId: number;
const oldRows = new Map<number, unknown>();
const holder = async (work: (client: pg.PoolClient) => Promise<void>) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.current_company_id', '9', true)");
    await work(client);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
};

before(async () => {
  conversion = await import("../../server/services/rental/depotHistoricalRentConversion");
  application = await import("../../server/db");
  await holder(async (client) => {
    const existing = await client.query("SELECT id FROM companies WHERE id=9");
    assert.equal(existing.rowCount, 0, "Refusing to touch an existing Mali company, even on the test database.");
    await client.query("INSERT INTO companies(id,code,name) VALUES (9,'MALI-FIXTURE','Synthetic company')");
    await client.query(
      "INSERT INTO users(id,username,password) VALUES ($1::varchar,$1::text,'synthetic-not-a-login')",
      [actor.userId]
    );
    await client.query("INSERT INTO user_company_roles(user_id,company_id,role) VALUES ($1,9,'Owner')", [actor.userId]);
    const account = async (code: string, name: string, kind: string, id: number | null = null): Promise<number> =>
      (
        await client.query(
          "INSERT INTO ledger_accounts(id,company_id,code,name,account_type) VALUES (coalesce($4::int,nextval(pg_get_serial_sequence('ledger_accounts','id'))::int),9,$1,$2,$3) RETURNING id",
          [code, name, kind, id]
        )
      ).rows[0].id;
    const rent = await account("DEPOT-EXP", "Rent Depot", "Indirect Expense");
    expenseAccountId = await account("MALI-REC-EXP", "Rental Expenses - Mali", "Indirect Expense", 4921);
    const shop = await account("SHOP-EXP", "Fixture shop expense", "Indirect Expense");
    const prepaid = await account("PREP-RENT", "Prepaid Rent – Mali", "Asset", 4920);
    const cash = await account("MALI-CASH", "Mali Cash", "Cash");
    const unit = (
      await client.query(
        "INSERT INTO property_units(id,company_id,module,unit_type,location_group,unit_number) VALUES (84,9,'ERP','SHOP','Synthetic','MALI DEPOT 1') RETURNING id"
      )
    ).rows[0].id;
    depotUnitId = unit;
    batch = {
      contractId: 0,
      originalRentAccountId: rent,
      prepaidAccountId: prepaid,
      cashAccountId: cash,
      reason: "Synthetic Depot 1 approved historical voucher test",
      payments: [],
    };
    for (const [i, amount] of [3947, 4018, 3763, 3676].entries()) {
      const unrelatedPairs = [13, 1, 1, 4][i];
      const counter = amount + unrelatedPairs + (i === 0 ? 5263 : 0);
      const date = ["2026-01-28", "2026-04-28", "2026-07-28", "2026-10-31"][i];
      const number = ["PAYMENT-1769767729303", "PAYMENT-1777394181466", "PAYMENT-1785254609035", "PV-9-2026-000013"][i];
      // Test against the known later corroborating date, never a fictitious same-day rate.
      const rate = [570, 560, 598, 612][i];
      await client.query(
        "INSERT INTO exchange_rates(company_id,from_currency,to_currency,effective_date,rate) VALUES(9,'USD','CFA',$1,$2)",
        [i === 0 ? "2026-01-30" : date, rate]
      );
      const v = (
        await client.query(
          "INSERT INTO vouchers(company_id,voucher_number,voucher_type,voucher_date,total_amount,currency) VALUES(9,$1,'Payment',$2,$3,'USD') RETURNING id",
          [number, date, counter]
        )
      ).rows[0].id;
      const entry = async (acct: number, debit: number, credit: number): Promise<number> =>
        (
          await client.query(
            `INSERT INTO voucher_entries(voucher_id,company_id,ledger_account_id,debit_amount,credit_amount,
           transaction_currency,transaction_debit_amount,transaction_credit_amount,base_debit_amount,base_credit_amount,
           historical_exchange_rate,rate_convention,narration)
         VALUES($1,9,$2,$3,$4,'USD',$3,$4,$3,$4,1,'IDENTITY',$5) RETURNING id`,
            [
              v,
              acct,
              debit,
              credit,
              acct === rent
                ? i === 0
                  ? "Payment - Rent Depot"
                  : "Loyer Depot (3 mois) 2,250,000 CFA"
                : "Preserve this original fixture entry",
            ]
          )
        ).rows[0].id;
      const target = await entry(rent, amount, 0);
      await entry(cash, 0, amount);
      if (i === 0) {
        await entry(shop, 5263, 0);
        await entry(cash, 0, 5263);
      }
      for (let j = 0; j < unrelatedPairs; j++) {
        await entry(shop, 1, 0);
        await entry(cash, 0, 1);
      }
      // Fixtures emulate the existing historical markers in a new, disposable DB.
      if (i !== 3) {
        await client.query("ALTER TABLE vouchers DISABLE TRIGGER vouchers_balance_guard_history_marker");
        await client.query("UPDATE vouchers SET balance_guard_exempt_history=true, source_module=$2 WHERE id=$1", [
          v,
          i === 2 ? null : "ERP",
        ]);
        await client.query("ALTER TABLE vouchers ENABLE TRIGGER vouchers_balance_guard_history_marker");
      } else {
        await client.query("UPDATE vouchers SET posted_by_engine=true, source_module=NULL WHERE id=$1", [v]);
      }
      if (i >= 2) {
        await client.query(
          `INSERT INTO audit_log (user_id,username,company_id,action,table_name,record_id,record_identifier,changes)
          VALUES ($1::varchar,$1::text,9,'create','vouchers',$2,$3,$4::jsonb)`,
          [
            actor.userId,
            v,
            number,
            JSON.stringify({
              voucherType: { new: "Payment" },
              date: { new: date },
              amount: { new: counter.toFixed(2) },
            }),
          ]
        );
      }
      oldRows.set(v, (await client.query("SELECT * FROM voucher_entries WHERE voucher_id=$1 ORDER BY id", [v])).rows);
      const periods = [0, 1, 2].map((j) => {
        const month = 2 + i * 3 + j;
        return month === 13 ? "2027-01" : `2026-${String(month).padStart(2, "0")}`;
      });
      batch.payments.push({
        voucherId: v,
        entryId: target,
        rentUsd: amount.toFixed(2),
        cashCreditUsd: counter.toFixed(2),
        historicalCfaPerUsd: String(rate),
        settlementCfa: "2250000",
        ...(i === 0 ? { fxEvidenceType: "OWNER_ATTESTATION" as const } : {}),
        fxEvidence:
          i === 0
            ? "Fixture owner attests to the settlement of CFA 2,250,000 at 570 CFA/USD."
            : "Synthetic contemporaneous settlement document",
        provenanceType: "LEGACY_VOUCHER_ADOPTION",
        periods,
      });
    }
  });
});

after(async () => {
  await pool.end();
  if (application) await application.pool.end();
});

async function rentalApi() {
  const { registerErpRentalRoutes } = await import("../../server/routes/erpRentalRoutes");
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, {
      session: {
        userId: req.get("x-test-user") ?? actor.userId,
        username: actor.username,
        currentRole: "Owner",
        currentCompanyId: req.get("x-test-company") ? Number(req.get("x-test-company")) : 9,
        destroy: (done: () => void) => done(),
      },
    });
    next();
  });
  registerErpRentalRoutes(app);
  const api = request(app);
  return api;
}

test("Depot 1 draft stays separate from contract and scheduled posting state", async () => {
  const api = await rentalApi();
  const url = "/api/erp/rental/admin/mali-depot-1-contract-draft";
  const draft = {
    unitId: depotUnitId,
    tenantName: process.env.DEPOT_TEST_TENANT ?? "Fixture lease party",
    prepaidAccountId: batch.prepaidAccountId,
    expenseAccountId,
  };
  assert.equal((await api.get(url).set("x-test-company", "10")).status, 403);
  await holder(async (client) => {
    await client.query("UPDATE user_company_roles SET role='Admin' WHERE user_id=$1 AND company_id=9", [actor.userId]);
  });
  assert.equal((await api.post(url).send({})).status, 403, "Reject Admin before parsing draft fields.");
  assert.equal((await api.get(url)).status, 403);
  await holder(async (client) => {
    await client.query("UPDATE user_company_roles SET role='Owner' WHERE user_id=$1 AND company_id=9", [actor.userId]);
  });
  assert.equal((await api.post(url).send({ ...draft, activate: true })).status, 400);
  assert.equal((await api.post(url).send({ ...draft, unitId: 999999 })).status, 409);
  const created = await api.post(url).send(draft);
  assert.equal(created.status, 200);
  assert.equal(created.body.draft.status, "DRAFT");
  assert.equal(created.body.draft.tenantName, draft.tenantName);
  assert.equal(created.body.draft.rentalAmount, "750000.00");
  assert.equal(created.body.draft.openingAmount, "0.00");
  assert.equal(created.body.draft.startDate, "2026-01-28");
  assert.equal((await api.post(url).send(draft)).status, 200);
  assert.equal((await api.post(url).send({ ...draft, tenantName: "Changed fixture party" })).status, 409);
  const readback = await api.get(url);
  assert.equal(readback.status, 200);
  const expectedDraft = {
    unitId: 84,
    tenantName: draft.tenantName,
    prepaidAccountId: 4920,
    expenseAccountId: 4921,
    startDate: "2026-01-28",
    rentalAmount: "750000.00",
    openingAmount: "0.00",
    currency: "CFA",
    billingPolicy: "CALENDAR_MONTH",
    status: "DRAFT",
  };
  assert.deepEqual(readback.body.draft, expectedDraft);
  assert.equal((await api.post(`${url}/activate`).send(draft)).status, 404);

  await holder(async (client) => {
    assert.equal(
      (
        await client.query(
          "SELECT has_table_privilege('erp_app','public.mali_depot_contract_drafts','UPDATE,DELETE') AS permitted"
        )
      ).rows[0].permitted,
      false
    );
    await client.query("SET LOCAL ROLE erp_app");
    assert.equal((await client.query("SELECT status FROM mali_depot_contract_drafts")).rows[0].status, "DRAFT");
    await client.query("SELECT set_config('app.current_company_id','10',true)");
    assert.equal((await client.query("SELECT status FROM mali_depot_contract_drafts")).rowCount, 0);
  });

  const { postDueRentalForCompany } = await import("../../server/services/rental/dueRentalPosting");
  const result = await postDueRentalForCompany(9, "ERP", { trigger: "scheduler" });
  assert.equal(result.scheduledPaymentsPosted, 0);
  assert.equal(result.scheduledPaymentsFailed, 0);
  assert.equal(result.accrued, 0);
  await holder(async (client) => {
    const {
      rows: [counts],
    } = await client.query(
      `SELECT
         (SELECT count(*)::int FROM property_contracts WHERE company_id=$1) AS contracts,
         (SELECT count(*)::int FROM property_monthly_ledger WHERE company_id=$1) AS periods,
         (SELECT count(*)::int FROM property_payments WHERE company_id=$1) AS payments,
         (SELECT count(*)::int FROM vouchers WHERE company_id=$1) AS vouchers,
         (SELECT count(*)::int FROM voucher_entries WHERE company_id=$1) AS entries,
         (SELECT count(*)::int FROM accounting_posting_requests WHERE company_id=$1) AS posting_requests`,
      [companyId]
    );
    assert.deepEqual(counts, { contracts: 0, periods: 0, payments: 0, vouchers: 4, entries: 48, posting_requests: 0 });
    const events = await client.query(
      `SELECT a.record_id, a.user_id, a.username, a.created_at, a.reason, a.changes->'draft'->'new' AS draft,
         d.company_id AS draft_id
       FROM audit_log a JOIN mali_depot_contract_drafts d ON d.company_id=a.company_id
       WHERE a.company_id=9 AND a.table_name='mali_depot_contract_drafts' AND a.action='create'`
    );
    assert.equal(events.rowCount, 1);
    const event = events.rows[0];
    assert.equal(event.record_id, event.draft_id, "Audit record ID must be the saved draft primary key");
    assert.equal(event.record_id, 9);
    assert.equal(event.user_id, actor.userId);
    assert.equal(event.username, actor.username);
    assert.ok(event.created_at instanceof Date && Number.isFinite(event.created_at.getTime()));
    assert.equal(event.reason, "Prepare Depot 1 for review without starting a rental contract");
    assert.deepEqual(event.draft, expectedDraft);
    batch.contractId = (
      await client.query(
        "INSERT INTO property_contracts(company_id,module,unit_id,tenant_name,rental_amount,start_date,currency,billing_policy,opening_amount) VALUES (9,'ERP',$1,'Synthetic',750000,'2026-01-28','CFA','CALENDAR_MONTH',0) RETURNING id",
        [depotUnitId]
      )
    ).rows[0].id;
  });
});

test("four original posted payments stay intact; denied, stale and failed batches never partially commit", async () => {
  await assert.rejects(conversion.previewDepotHistoricalRent(10, actor, batch), /MALI_DEPOT_COMPANY_REQUIRED/);
  await assert.rejects(
    conversion.previewDepotHistoricalRent(9, { userId: "foreign", username: "foreign" }, batch),
    /MALI_DEPOT_OWNER_REQUIRED/
  );
  const api = await rentalApi();
  const endpoint = "/api/erp/rental/admin/mali-depot-1-source-payment";
  assert.equal(
    (await api.post(`${endpoint}/preview`).set("x-test-company", "10").send({})).status,
    403,
    "Reject the foreign company before parsing the preview body."
  );
  const untyped = structuredClone(batch);
  delete untyped.payments[0].fxEvidenceType;
  const januaryBlocked = await api.post(`${endpoint}/preview`).send(untyped);
  assert.equal(januaryBlocked.status, 409);
  assert.match(januaryBlocked.body.code, /HISTORICAL_CFA_NARRATION_UNVERIFIED.*PAYMENT-1769767729303/);
  const wrongVoucher = structuredClone(batch);
  wrongVoucher.payments[1].fxEvidenceType = "OWNER_ATTESTATION";
  const notJanuary = await api.post(`${endpoint}/preview`).send(wrongVoucher);
  assert.equal(notJanuary.status, 409);
  assert.equal(notJanuary.body.code, "MALI_DEPOT_OWNER_ATTESTATION_OUT_OF_SCOPE");
  const wrongSettlement = structuredClone(batch);
  wrongSettlement.payments[0].settlementCfa = "2249999";
  assert.equal((await api.post(`${endpoint}/preview`).send(wrongSettlement)).status, 409);
  const noAdoption = structuredClone(batch);
  delete noAdoption.payments[2].provenanceType;
  const refused = await api.post(`${endpoint}/preview`).send(noAdoption);
  assert.equal(refused.status, 409);
  assert.match(refused.body.code, /LEGACY_VOUCHER_ADOPTION_REQUIRED/);
  await holder(async (client) => {
    await client.query(
      `INSERT INTO accounting_posting_requests(company_id,idempotency_key,request_fingerprint,source_id,source_type,voucher_id)
       VALUES(9,'fixture-conflict',repeat('a',64),'fixture-conflict','payment-receipt',$1)`,
      [batch.payments[0].voucherId]
    );
  });
  const conflicting = await api.post(`${endpoint}/preview`).send(batch);
  assert.equal(conflicting.status, 409);
  assert.equal(conflicting.body.code, "LEGACY_VOUCHER_ADOPTION_CANONICAL_SOURCE_EXISTS");
  await holder(async (client) => {
    await client.query(
      "DELETE FROM accounting_posting_requests WHERE company_id=9 AND idempotency_key='fixture-conflict'"
    );
  });
  const response = await api.post(`${endpoint}/preview`).send(batch);
  assert.equal(response.status, 200);
  const stamped = await api.post(`${endpoint}/preview`).send({ ...batch, clientRequestId: "depot-preview-test" });
  assert.equal(stamped.status, 200);
  assert.equal(stamped.body.planHash, response.body.planHash, "Transport identity is not part of the reviewed plan.");
  assert.equal(response.body.payments.length, 4);
  assert.deepEqual(
    response.body.payments.map((p: { snapshot: { entries: unknown[] } }) => p.snapshot.entries.length),
    [30, 4, 4, 10]
  );
  assert.equal(response.body.payments[0].provenance.type, "LEGACY_VOUCHER_ADOPTION");
  assert.equal(response.body.payments[0].provenance.originalSourceModule, "ERP");
  assert.equal(response.body.payments[0].provenance.history, true);
  assert.equal(response.body.payments[2].provenance.matchedCreateAuditIds.length, 1);
  assert.equal(response.body.payments[3].provenance.type, "LEGACY_VOUCHER_ADOPTION");
  assert.equal(response.body.payments[3].provenance.originalSourceModule, null);
  assert.equal(response.body.payments[3].provenance.postedByEngine, true);
  const [january, april] = response.body.payments;
  assert.equal(january.fx.type, "OWNER_ATTESTATION");
  assert.equal(january.fx.attestingOwnerId, actor.userId);
  assert.equal(january.fx.sourceVoucherEntryId, batch.payments[0].entryId);
  assert.equal(january.fx.effectiveDate, "2026-01-28");
  assert.equal(january.fx.corroboration.effectiveDate, "2026-01-30");
  assert.equal(january.fx.rateId, undefined);
  assert.equal(january.pricing.roundingResidualCfa, "-210.000000000000");
  assert.equal(april.fx.type, "VOUCHER_NARRATION_AND_SAME_DAY_ERP_RATE");
  const plan = await conversion.previewDepotHistoricalRent(companyId, actor, batch);
  assert.equal(response.body.planHash, plan.planHash);
  delete process.env.ERP_MALI_DEPOT_SOURCE_CONVERSION;
  const denied = await api.post(`${endpoint}/apply`).send({ batch, confirm: true, approvedHash: plan.planHash });
  assert.equal(denied.status, 409);
  assert.equal(denied.body.code, "MALI_DEPOT_CONVERSION_DISABLED");
  assert.equal(plan.payments.length, 4);
  await assert.rejects(
    conversion.applyDepotHistoricalRent(companyId, actor, batch, "stale"),
    /MALI_DEPOT_PLAN_CHANGED/
  );

  const changed = {
    ...batch,
    payments: batch.payments.map((payment, i) => (i === 0 ? { ...payment, historicalCfaPerUsd: "600.00" } : payment)),
  };
  await assert.rejects(
    conversion.previewDepotHistoricalRent(companyId, actor, changed),
    /MALI_DEPOT_OWNER_ATTESTATION_OUT_OF_SCOPE/
  );
  const inactive = {
    ...batch,
    payments: batch.payments.map((payment, i) =>
      i === 0
        ? { ...payment, rentUsd: batch.payments[1].rentUsd }
        : i === 1
          ? { ...payment, rentUsd: batch.payments[0].rentUsd }
          : payment
    ),
  };
  await assert.rejects(
    conversion.previewDepotHistoricalRent(companyId, actor, inactive),
    /HISTORICAL_PAYMENT_SOURCE_ENTRY_CHANGED/
  );
  await holder(async (client) => {
    await client.query(
      `INSERT INTO fiscal_period_closures
      (company_id,closed_by_user_id,closing_voucher_id,period_start_date,period_end_date,retained_earnings_account_id,
       net_income,total_expense,total_income)
      VALUES(9,$1,$2,'2026-01-01','2026-02-28',$3,0,0,0)`,
      [actor.userId, batch.payments[0].voucherId, batch.prepaidAccountId]
    );
  });
  const closed = await api.post(`${endpoint}/preview`).send(batch);
  assert.equal(closed.status, 409);
  assert.equal(closed.body.code, "ACCOUNTING_PERIOD_CLOSED");
  await holder(async (client) => {
    await client.query("UPDATE fiscal_period_closures SET status='REOPENED' WHERE company_id=9");
  });

  // A real PostgreSQL exception after earlier vouchers and rental links were
  // written must roll the entire batch back, including audit events.
  await pool.query(`CREATE FUNCTION test_depot_late_refusal() RETURNS trigger LANGUAGE plpgsql AS
    $$ BEGIN IF NEW.for_month = 11 THEN RAISE EXCEPTION 'fixture late failure'; END IF; RETURN NEW; END; $$;
    CREATE TRIGGER test_depot_late_refusal BEFORE INSERT ON property_payments
    FOR EACH ROW EXECUTE FUNCTION test_depot_late_refusal();`);
  await assert.rejects(conversion.applyDepotHistoricalRent(companyId, actor, batch, plan.planHash));
  await holder(async (client) => {
    assert.equal(
      (await client.query("SELECT count(*)::int AS n FROM property_payments WHERE company_id=9")).rows[0].n,
      0
    );
    assert.equal(
      (await client.query("SELECT count(*)::int AS n FROM property_monthly_ledger WHERE company_id=9")).rows[0].n,
      0
    );
    for (const [v, original] of oldRows) {
      assert.deepEqual(
        (await client.query("SELECT * FROM voucher_entries WHERE voucher_id=$1 ORDER BY id", [v])).rows,
        original
      );
    }
  });
  await pool.query(
    "DROP TRIGGER test_depot_late_refusal ON property_payments; DROP FUNCTION test_depot_late_refusal();"
  );

  const concurrent = await Promise.allSettled([
    conversion.applyDepotHistoricalRent(companyId, actor, batch, plan.planHash),
    conversion.applyDepotHistoricalRent(companyId, actor, batch, plan.planHash),
  ]);
  assert.equal(concurrent.filter((r) => r.status === "fulfilled").length, 1);
  await holder(async (client) => {
    assert.equal((await client.query("SELECT count(*)::int AS n FROM vouchers WHERE company_id=9")).rows[0].n, 4);
    const group = (
      await client.query(`SELECT count(*)::int AS allocations,
      count(source_voucher_entry_id)::int AS anchors, count(DISTINCT payment_group_id)::int AS payments,
      sum(source_book_usd)::text AS usd, sum(amount)::text AS cfa FROM property_payments WHERE company_id=9`)
    ).rows[0];
    assert.deepEqual(group, { allocations: 12, anchors: 4, payments: 4, usd: "15404.00", cfa: "9000000.00" });
    const discrepancies = (
      await client.query(`SELECT source_rounding_residual_cfa::text residual
      FROM property_payments WHERE company_id=9 AND source_voucher_entry_id IS NOT NULL
      ORDER BY payment_date`)
    ).rows.map((row) => row.residual);
    assert.deepEqual(discrepancies, ["-210.000000000000", "80.000000000000", "274.000000000000", "-288.000000000000"]);
    const ledger = (
      await client.query(`SELECT count(*)::int AS n FROM property_monthly_ledger
      WHERE company_id=9 AND paid_amount=expected_amount AND used_prepaid_account AND accrual_voucher_id IS NULL`)
    ).rows[0];
    assert.equal(ledger.n, 12);
    for (const payment of batch.payments) {
      const original = oldRows.get(payment.voucherId);
      assert.ok(Array.isArray(original));
      const expected = original.map((row) =>
        row.id === payment.entryId ? { ...row, ledger_account_id: batch.prepaidAccountId } : row
      );
      assert.deepEqual(
        (await client.query("SELECT * FROM voucher_entries WHERE voucher_id=$1 ORDER BY id", [payment.voucherId])).rows,
        expected
      );
    }
    const headers = (
      await client.query(
        "SELECT voucher_number, voucher_date::text, total_amount::text FROM vouchers WHERE company_id=9 ORDER BY id"
      )
    ).rows;
    assert.deepEqual(
      headers.map((row) => row.voucher_number),
      plan.payments.map((row) => row.snapshot.voucher.voucherNumber)
    );
    assert.deepEqual(
      headers.map((row) => row.voucher_date),
      plan.payments.map((row) => row.snapshot.voucher.voucherDate)
    );
  });
  await holder(async (client) => {
    const event = (
      await client.query(
        "SELECT count(*)::int AS n FROM audit_log WHERE company_id=9 AND action='migrate' AND table_name='property_payments'"
      )
    ).rows[0];
    assert.equal(event.n, 4);
    const adopted = (
      await client.query(
        "SELECT changes->'voucherProvenance'->'new' AS evidence FROM audit_log WHERE company_id=9 AND action='migrate' AND record_identifier='PV-9-2026-000013'"
      )
    ).rows[0].evidence;
    assert.equal(adopted.type, "LEGACY_VOUCHER_ADOPTION");
    assert.equal(adopted.ownerId, actor.userId);
    assert.equal(adopted.originalSourceModule, null);
    assert.equal(
      (await client.query("SELECT count(*)::int AS n FROM accounting_posting_requests WHERE company_id=9")).rows[0].n,
      0
    );
    assert.equal(
      (await client.query("SELECT source_module FROM vouchers WHERE id=$1", [batch.payments[3].voucherId])).rows[0]
        .source_module,
      null
    );
    const proof = (
      await client.query(
        `SELECT changes->'historicalFxEvidence'->'new' AS evidence FROM audit_log
      WHERE company_id=9 AND action='migrate' AND table_name='property_payments'
      AND record_identifier='PAYMENT-1769767729303'`
      )
    ).rows[0].evidence;
    assert.equal(proof.type, "OWNER_ATTESTATION");
    assert.equal(proof.attestingOwnerId, actor.userId);
    assert.equal(proof.sourceVoucherId, batch.payments[0].voucherId);
    assert.equal(proof.sourceVoucherEntryId, batch.payments[0].entryId);
    assert.equal(proof.statement, batch.payments[0].fxEvidence);
    assert.equal(proof.reason, batch.reason);
    assert.match(proof.recordedAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.equal(proof.rateId, undefined);
    assert.equal(
      (await client.query("SELECT id FROM exchange_rates WHERE company_id=9 AND effective_date='2026-01-28'")).rowCount,
      0
    );
  });
  await assert.rejects(
    holder(async (client) => {
      await client.query("UPDATE vouchers SET deleted_at=NOW() WHERE id=$1", [batch.payments[0].voucherId]);
    }),
    /HISTORICAL_RENT_SOURCE_VOUCHER_REQUIRES_REVIEWED_CORRECTION/
  );
  await assert.rejects(
    holder(async (client) => {
      await client.query("DELETE FROM property_payments WHERE source_voucher_entry_id=$1", [batch.payments[0].entryId]);
    }),
    /HISTORICAL_RENT_SOURCE_PAYMENT_REQUIRES_REVIEWED_CORRECTION/
  );
  await assert.rejects(conversion.applyDepotHistoricalRent(companyId, actor, batch, plan.planHash));
});

test("recognizes original USD book cost; successful undo reverses recognition and restores source entries atomically", async () => {
  const lifecycle = await import("../../server/services/rental/depotHistoricalRentLifecycle");
  const input = {
    contractId: batch.contractId,
    expenseAccountId,
    through: "2026-12-17",
    reason: "Fixture month-end USD book cost and successful reversal",
  };
  const { planHash } = await lifecycle.previewDepotHistoricalLifecycle(9, actor, input, "recognize");
  const first = await lifecycle.applyDepotHistoricalLifecycle(9, actor, input, "recognize", planHash);
  assert.equal(first.recognized?.length, 10);
  const repeated = await lifecycle.previewDepotHistoricalLifecycle(9, actor, input, "recognize");
  const second = await lifecycle.applyDepotHistoricalLifecycle(9, actor, input, "recognize", repeated.planHash);
  assert.equal(second.recognized?.length, 0);
  const balance = async () => {
    const result: Record<string, string> = {};
    await holder(async (client) => {
      const [row] = (
        await client.query(
          `SELECT
        coalesce(sum(debit_amount-credit_amount) FILTER (WHERE ledger_account_id=$1),0)::text AS prepaid,
        coalesce(sum(debit_amount-credit_amount) FILTER (WHERE ledger_account_id=$2),0)::text AS expense,
        coalesce(sum(credit_amount) FILTER (WHERE ledger_account_id=$3),0)::text AS cash
        FROM voucher_entries WHERE company_id=9`,
          [batch.prepaidAccountId, expenseAccountId, batch.cashAccountId]
        )
      ).rows;
      Object.assign(result, row);
    });
    return result;
  };
  assert.deepEqual(await balance(), { prepaid: "2450.67", expense: "12953.33", cash: "20686.00" });

  const reverse = await lifecycle.previewDepotHistoricalLifecycle(9, actor, input, "reverse");
  await pool.query(`CREATE FUNCTION test_depot_void_late() RETURNS trigger LANGUAGE plpgsql AS
    $$ BEGIN IF NEW.for_month=11 AND NEW.posting_status='VOID' THEN RAISE EXCEPTION 'fixture late undo failure'; END IF; RETURN NEW; END; $$;
    CREATE TRIGGER test_depot_void_late BEFORE UPDATE ON property_payments FOR EACH ROW EXECUTE FUNCTION test_depot_void_late();`);
  await assert.rejects(lifecycle.applyDepotHistoricalLifecycle(9, actor, input, "reverse", reverse.planHash));
  assert.deepEqual(await balance(), { prepaid: "2450.67", expense: "12953.33", cash: "20686.00" });
  await holder(async (client) => {
    const result = await client.query(
      `SELECT count(*)::int n FROM property_payments WHERE company_id=9 AND posting_status='VOID'`
    );
    assert.equal(result.rows[0].n, 0);
    assert.equal(
      (
        await client.query(
          "SELECT count(*)::int n FROM vouchers WHERE company_id=9 AND reversal_of_voucher_id IS NOT NULL"
        )
      ).rows[0].n,
      0
    );
  });
  await pool.query("DROP TRIGGER test_depot_void_late ON property_payments; DROP FUNCTION test_depot_void_late()");
  const undone = await lifecycle.applyDepotHistoricalLifecycle(9, actor, input, "reverse", reverse.planHash);
  assert.equal(undone.reversed?.length, 4);
  assert.deepEqual(await balance(), { prepaid: "0.00", expense: "0.00", cash: "20686.00" });
  await holder(async (client) => {
    assert.equal(
      (await client.query("SELECT count(*)::int n FROM property_payments WHERE company_id=9 AND posting_status='VOID'"))
        .rows[0].n,
      12
    );
    assert.equal(
      (
        await client.query(
          "SELECT count(*)::int n FROM vouchers WHERE company_id=9 AND reversal_of_voucher_id IS NOT NULL"
        )
      ).rows[0].n,
      10
    );
    for (const [v, original] of oldRows) {
      assert.deepEqual(
        (await client.query("SELECT * FROM voucher_entries WHERE voucher_id=$1 ORDER BY id", [v])).rows,
        original
      );
    }
  });
  await assert.rejects(
    lifecycle.applyDepotHistoricalLifecycle(9, actor, input, "reverse", reverse.planHash),
    /DEPOT_HISTORICAL_GROUP_CHANGED_OR_VOIDED/
  );
});
