/**
 * A voucher that is one leg of a paired intercompany posting
 * (source_module INTERCOMPANY_CONTAINER) can only be undone by the coordinated
 * intercompany reversal. Over HTTP in a rolled-back world, every generic edit
 * and reversal path refuses it and leaves it untouched, while an ordinary
 * journal still reverses.
 */
import { afterAll, describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";
import { INTERCOMPANY_PAIRED_VOUCHER_LOCK_MESSAGE } from "../server/lib/migratedVoucherGuard";

afterAll(() => closeTestServer());

const today = () => new Date().toISOString().slice(0, 10);
let seq = 0;

async function journal(w: FactoryWorld, sourceModule: string | null) {
  const n = ++seq;
  const debit = await w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2::varchar, $2::text, 'Expense') RETURNING id`,
    [w.companyId, `${w.tag}ICD${n}`]
  );
  const credit = await w.one(
    `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, $2::varchar, $2::text, 'Asset') RETURNING id`,
    [w.companyId, `${w.tag}ICC${n}`]
  );
  const id = await w.one(
    `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, optional, currency, description, source_module)
     VALUES ($1, $2, 'Journal', $3, 10, false, 'USD', 'original', $4) RETURNING id`,
    [w.companyId, `${w.tag}-IC${n}`, today(), sourceModule]
  );
  await w.q(
    `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount)
     VALUES ($1, $2, 10, 0), ($1, $3, 0, 10)`,
    [id, debit, credit]
  );
  return { id, debit, credit };
}

async function snapshot(w: FactoryWorld, voucherId: number) {
  const [voucher] = await w.q(`SELECT total_amount::text, description, deleted_at FROM vouchers WHERE id = $1`, [
    voucherId,
  ]);
  const entries = await w.q(
    `SELECT ledger_account_id, debit_amount::text, credit_amount::text FROM voucher_entries WHERE voucher_id = $1 ORDER BY id`,
    [voucherId]
  );
  const reversals = await w.q(`SELECT id FROM vouchers WHERE reversal_of_voucher_id = $1`, [voucherId]);
  return { voucher, entries, reversals: reversals.length };
}

function expectLocked(res: { status: number; body: { code?: string; message?: string } }) {
  expect(res.status, JSON.stringify(res.body)).toBeGreaterThanOrEqual(400);
  expect(
    res.body.code === "IC_VOUCHER_IMMUTABLE" || res.body.message === INTERCOMPANY_PAIRED_VOUCHER_LOCK_MESSAGE,
    JSON.stringify(res.body)
  ).toBe(true);
}

describe("paired intercompany voucher lock over HTTP", () => {
  it("refuses generic reversal, exact reversal and edits of a paired leg, changing nothing", () =>
    withFactoryWorld(async (w) => {
      const paired = await journal(w, "INTERCOMPANY_CONTAINER");
      const before = await snapshot(w, paired.id);

      const reverse = await w.agent.post(`/api/vouchers/${paired.id}/reverse`).send({ reason: "Undo it" });
      expect(reverse.status).toBe(409);
      expect(reverse.body.code).toBe("IC_VOUCHER_IMMUTABLE");

      expectLocked(await w.agent.post(`/api/vouchers/${paired.id}/exact-reversal`).send({}));

      const entries = [
        { ledgerAccountId: paired.debit, debitAmount: "25.00", creditAmount: "0" },
        { ledgerAccountId: paired.credit, debitAmount: "0", creditAmount: "25.00" },
      ];
      expectLocked(await w.agent.put(`/api/vouchers/${paired.id}/with-entries`).send({ voucher: {}, entries }));

      expect(await snapshot(w, paired.id)).toEqual(before);
    }));

  it("still reverses an ordinary journal", () =>
    withFactoryWorld(async (w) => {
      const manual = await journal(w, "MANUAL");
      const reverse = await w.agent.post(`/api/vouchers/${manual.id}/reverse`).send({ reason: "Entered twice" });
      expect(reverse.status, reverse.text).toBeLessThan(300);
      expect((await snapshot(w, manual.id)).reversals).toBe(1);
    }));
});
