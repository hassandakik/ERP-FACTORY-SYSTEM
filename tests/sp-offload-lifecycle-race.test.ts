/**
 * Supplier Partner offload and container-edit races, and charge ownership,
 * over HTTP in a rolled-back world.
 *
 * A rolled-back world runs every statement on one connection, so a competing
 * request that commits between a handler's pre-check and its lifecycle lock is
 * simulated by applying that request's effect just before the handler's
 * `sp_containers ... FOR UPDATE` read. The handler must decide from the locked
 * row: an edit refuses a container that was offloaded meanwhile and keeps
 * values another edit committed; an offload refuses a container offloaded
 * meanwhile and posts lines added before it took the lock.
 *
 * Charge references must belong to the active company: over HTTP another
 * company's prepaid charge, bank or ledger and a deleted ledger are refused by
 * the guards mounted ahead of the handler, without vouchers, stock or prepaid
 * usage. The handler's own in-transaction ownership checks are driven directly
 * in tests/sp-offload-routes-coverage.test.ts.
 */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

interface SpWorld {
  stockItemId: number;
}

async function spCompany(w: FactoryWorld): Promise<SpWorld> {
  await w.q(`UPDATE companies SET company_type = 'supplier_partner' WHERE id = $1`, [w.companyId]);
  const setup = await w.agent.post("/api/sp/setup").send({
    confirmation: "CHANGE SP SETUP",
    reason: "SP offload race world",
    idempotencyKey: `setup-${w.tag}`,
  });
  expect(setup.status, JSON.stringify(setup.body)).toBe(200);
  const stockItemId = await w.one(
    `INSERT INTO stock_items (company_id, code, name, uom, active) VALUES ($1, $2, 'SP item', 'PCS', true) RETURNING id`,
    [w.companyId, `${w.tag}-ITEM`]
  );
  return { stockItemId };
}

async function container(w: FactoryWorld, sp: SpWorld) {
  const res = await w.agent.post("/api/sp/containers").send({
    supplierName: "Race Supplier",
    containerNumber: `${w.tag}-C${Math.floor(Math.random() * 1e6)}`,
    invoiceNumber: `${w.tag}-INV`,
    invoiceDate: "2026-06-01",
    invoiceTotalUsd: 1000,
    discountPct: 10,
    freightEstimateUsd: 0,
    lines: [
      { articleCode: `${w.tag}-ITEM`, description: "Item", qty: 50, unitRateUsd: 20, stockItemId: sp.stockItemId },
    ],
  });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return Number(res.body.id);
}

/**
 * Apply `effect` once, right before the `occurrence`-th locking read of
 * sp_containers (the offload request validation takes the first lock, the
 * handler the second).
 */
function beforeContainerLock(w: FactoryWorld, effect: () => Promise<unknown>, occurrence = 1) {
  const client = w.client as unknown as { query: (...args: unknown[]) => Promise<unknown> };
  const original = client.query;
  let fired = false;
  let seen = 0;
  client.query = async (...args: unknown[]) => {
    const first = args[0];
    const text = typeof first === "string" ? first : ((first as { text?: string } | null)?.text ?? "");
    if (!fired && /from "?sp_containers"?/i.test(text) && /for update/i.test(text) && ++seen === occurrence) {
      fired = true;
      client.query = original;
      await effect();
    }
    return original.apply(client, args);
  };
  return () => {
    client.query = original;
    return fired;
  };
}

const sideEffects = async (w: FactoryWorld, containerId: number) => {
  const [row] = await w.q(
    `SELECT (SELECT status FROM sp_containers WHERE id = $2) AS status,
            (SELECT COUNT(*)::int FROM sp_offloads WHERE company_id = $1) AS offloads,
            (SELECT COUNT(*)::int FROM sp_stock_movements WHERE company_id = $1) AS movements,
            (SELECT COUNT(*)::int FROM vouchers WHERE company_id = $1 AND voucher_number LIKE 'SP-STOCK-%') AS stock_vouchers`,
    [w.companyId, containerId]
  );
  return row;
};
const untouched = { status: "open", offloads: 0, movements: 0, stock_vouchers: 0 };

describe("SP container edits racing an offload", () => {
  it("refuses an edit when the container was offloaded after the pre-check", () =>
    withFactoryWorld(async (w) => {
      const sp = await spCompany(w);
      const id = await container(w, sp);
      const restore = beforeContainerLock(w, () =>
        w.q(`UPDATE sp_containers SET status = 'offloaded' WHERE id = $1`, [id])
      );
      const res = await w.agent.patch(`/api/sp/containers/${id}`).send({ invoiceNumber: `${w.tag}-LATE` });
      expect(restore()).toBe(true);
      expect([res.status, res.body.code]).toEqual([409, "SP_CONTAINER_STATE_CONFLICT"]);
      const [row] = await w.q(`SELECT invoice_number FROM sp_containers WHERE id = $1`, [id]);
      expect(row.invoice_number).toBe(`${w.tag}-INV`);
    }));

  it("keeps a value another edit committed before the lock instead of the stale pre-read", () =>
    withFactoryWorld(async (w) => {
      const sp = await spCompany(w);
      const id = await container(w, sp);
      const restore = beforeContainerLock(w, () =>
        w.q(`UPDATE sp_containers SET invoice_total_usd = '1500' WHERE id = $1`, [id])
      );
      const res = await w.agent.patch(`/api/sp/containers/${id}`).send({ notes: "late note" });
      expect(restore()).toBe(true);
      expect(res.status, res.text).toBe(200);
      const [row] = await w.q(`SELECT invoice_total_usd::float AS total, notes FROM sp_containers WHERE id = $1`, [id]);
      expect(row).toEqual({ total: 1500, notes: "late note" });
    }));
});

describe("SP offloads racing another request", () => {
  it("refuses a second offload that lost the race, with no postings", () =>
    withFactoryWorld(async (w) => {
      const sp = await spCompany(w);
      const id = await container(w, sp);
      // The request validation saw an open container; the offload committed
      // before the handler took its own lock.
      const restore = beforeContainerLock(
        w,
        () => w.q(`UPDATE sp_containers SET status = 'offloaded' WHERE id = $1`, [id]),
        2
      );
      const res = await w.agent
        .post("/api/sp/offload")
        .send({ containerId: id, offloadDate: "2026-06-02", locationId: w.locationId });
      expect(restore()).toBe(true);
      expect([res.status, res.body.code]).toEqual([409, "SP_OFFLOAD_ALREADY_DONE"]);
      // (The simulated competing offload ran inside the refused transaction, so
      // only the absence of a second posting is meaningful here.)
      const { status: _status, ...postings } = await sideEffects(w, id);
      expect(postings).toEqual({ offloads: 0, movements: 0, stock_vouchers: 0 });
    }));

  it("posts the lines an edit committed before the offload took its lock", () =>
    withFactoryWorld(async (w) => {
      const sp = await spCompany(w);
      const id = await container(w, sp);
      const restore = beforeContainerLock(w, () =>
        w.q(
          `INSERT INTO sp_container_lines (company_id, container_id, article_code, description, qty, unit_rate_usd, stock_item_id)
           VALUES ($1, $2, $3, 'Late item', 10, 20, $4)`,
          [w.companyId, id, `${w.tag}-ITEM`, sp.stockItemId]
        )
      );
      const res = await w.agent
        .post("/api/sp/offload")
        .send({ containerId: id, offloadDate: "2026-06-02", locationId: w.locationId });
      expect(restore()).toBe(true);
      expect(res.status, res.text).toBe(200);
      // (50 + 10) x 20 x 0.9: the late line is part of the posted base cost.
      expect(Number(res.body.totalBaseCostUsd)).toBe(1080);
    }));
});

describe("SP offload charge ownership", () => {
  it("refuses another company's prepaid, bank or ledger, and a deleted ledger, without side effects", () =>
    withFactoryWorld(async (w) => {
      const sp = await spCompany(w);
      const id = await container(w, sp);
      const other = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'supplier_partner', 'USD') RETURNING id`,
        [`${w.tag}OTHER`]
      );
      const foreignPrepaid = await w.one(
        `INSERT INTO sp_prepaid_charges (company_id, prepaid_date, charge_type, amount_paid_usd, amount_used_usd)
         VALUES ($1, '2026-06-01', 'freight', 100, 0) RETURNING id`,
        [other]
      );
      const foreignBank = await w.one(
        `INSERT INTO bank_accounts (company_id, code, name, bank_name, account_number, opening_balance, opening_balance_side)
         VALUES ($1, $2::varchar, 'Foreign bank', 'Foreign bank', $2::text, '0', 'Dr') RETURNING id`,
        [other, `${w.tag}-FB`]
      );
      const ledger = (companyId: number, code: string, deleted = false) =>
        w.one(
          `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, active, deleted_at)
           VALUES ($1, $2::varchar, $2::text, 'Liability', '0', TRUE, CASE WHEN $3::boolean THEN now() END) RETURNING id`,
          [companyId, `${w.tag}${code}`, deleted]
        );
      const foreignLedger = await ledger(other, "FL");
      const deletedLedger = await ledger(w.companyId, "DL", true);

      const cases: Array<[Record<string, unknown>, RegExp]> = [
        [
          { chargeType: "prepaid_used", amountUsd: 5, prepaidChargeId: String(foreignPrepaid) },
          /not found for this company/,
        ],
        [
          { chargeType: "paid_now", amountUsd: 5, creditBankAccountId: String(foreignBank) },
          /not found for this company/,
        ],
        [
          { chargeType: "unpaid_payable", amountUsd: 5, creditLedgerAccountId: String(foreignLedger) },
          /not found for this company/,
        ],
        [
          { chargeType: "unpaid_payable", amountUsd: 5, creditLedgerAccountId: String(deletedLedger) },
          /not found for this company/,
        ],
      ];
      for (const [line, message] of cases) {
        const res = await w.agent.post("/api/sp/offload").send({
          containerId: id,
          offloadDate: "2026-06-02",
          locationId: w.locationId,
          chargeLines: [line],
        });
        expect(res.status, `${line.chargeType}: ${res.text}`).toBeGreaterThanOrEqual(400);
        expect(res.body.message, String(line.chargeType)).toMatch(message);
      }
      expect(await sideEffects(w, id)).toEqual(untouched);
      const [prepaid] = await w.q(`SELECT amount_used_usd::float AS used FROM sp_prepaid_charges WHERE id = $1`, [
        foreignPrepaid,
      ]);
      expect(prepaid.used).toBe(0);
    }));
});
