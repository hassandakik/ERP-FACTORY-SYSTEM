/**
 * Supplier Partner container offload: what the request is checked against
 * before anything is written, one offload per container at a time, and the
 * agent charge that is owed by the parent company.
 */
import { Client } from "pg";
import { describe, expect, it } from "vitest";
import { failStatements } from "./helpers/money99bStock";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ok } from "./helpers/routeReplies";

const DAY = "2026-06-02";

/** A set-up Supplier Partner company with one open container of 50 pieces at 20.00. */
async function openContainer(w: FactoryWorld) {
  await w.q("UPDATE companies SET company_type='supplier_partner' WHERE id=$1", [w.companyId]);
  await ok(w, "post", "/api/sp/setup", {
    confirmation: "CHANGE SP SETUP",
    reason: "Offload guard tests",
    idempotencyKey: `setup-${w.tag}`,
  });
  const stockItemId = await w.one(
    "INSERT INTO stock_items(company_id,code,name,uom,active) VALUES($1,$2,'SP item','PCS',true) RETURNING id",
    [w.companyId, `${w.tag}-ITEM`]
  );
  const created = await ok(w, "post", "/api/sp/containers", {
    supplierName: "Guard supplier",
    containerNumber: `${w.tag}-C1`,
    invoiceNumber: `${w.tag}-INV`,
    invoiceDate: "2026-06-01",
    invoiceTotalUsd: 1000,
    discountPct: 0,
    freightEstimateUsd: 0,
    lines: [{ articleCode: `${w.tag}-ITEM`, description: "Item", qty: 50, unitRateUsd: 20, stockItemId }],
  });
  return Number(created.id);
}

const offload = (w: FactoryWorld, containerId: number, change: Record<string, unknown> = {}) =>
  w.agent.post("/api/sp/offload").send({ containerId, offloadDate: DAY, locationId: w.locationId, ...change });

const offloads = async (w: FactoryWorld) =>
  (await w.q("SELECT count(*)::int AS n FROM sp_offloads WHERE company_id=$1", [w.companyId]))[0].n;

const account = (w: FactoryWorld, companyId: number, code: string, type: string, subType: string | null = null) =>
  w.one(
    `INSERT INTO ledger_accounts(company_id,code,name,account_type,sub_type,opening_balance,active)
     VALUES($1,$2::varchar,$2::text,$3,$4,'0',true) RETURNING id`,
    [companyId, `${w.tag}${code}`, type, subType]
  );

describe("a container offload request", () => {
  it("is refused with the reason, and writes nothing, when it names something the company does not have", () =>
    withFactoryWorld(async (w) => {
      const id = await openContainer(w);
      const charge = (line: Record<string, unknown>) => ({ chargeLines: [{ amountUsd: 5, ...line }] });
      const refused: [number, Record<string, unknown>, number, string][] = [
        [id, { locationId: null }, 400, "locationId is required"],
        [id, { locationId: 2_000_000_000 }, 400, "Invalid location for this company"],
        [2_000_000_000, {}, 404, "Container not found"],
        [
          id,
          charge({ chargeType: "paid_now", creditBankAccountId: 2_000_000_001 }),
          400,
          "Bank account #2000000001 not found for this company",
        ],
        [
          id,
          charge({ chargeType: "other", creditLedgerAccountId: 2_000_000_002 }),
          400,
          "Ledger account #2000000002 not found for this company",
        ],
        [
          id,
          charge({ chargeType: "parent_agent", parentAgentAccountId: 2_000_000_003 }),
          400,
          "Parent agent ledger #2000000003 not found for the parent company",
        ],
      ];
      for (const [containerId, change, status, message] of refused) {
        const reply = await offload(w, containerId, change);
        expect({ status: reply.status, message: reply.body.message }).toEqual({ status, message });
      }
      expect(await offloads(w)).toBe(0);
    }));

  it("is refused while the company's stock accounts are missing or the container was closed without an offload", () =>
    withFactoryWorld(async (w) => {
      const id = await openContainer(w);
      await w.client.query("SAVEPOINT complete");
      await w.q("UPDATE ledger_accounts SET sub_type=NULL WHERE company_id=$1 AND sub_type='sp_cost_clearing'", [
        w.companyId,
      ]);
      const missing = await offload(w, id);
      expect(missing.status).toBe(400);
      expect(missing.body.message).toContain("sp_cost_clearing");
      await w.client.query("ROLLBACK TO SAVEPOINT complete");

      await w.q("UPDATE sp_containers SET status='offloaded' WHERE id=$1", [id]);
      const closed = await offload(w, id);
      expect(closed.status).toBe(409);
      expect(closed.body.code).toBe("SP_CONTAINER_NOT_OPEN");
      expect(await offloads(w)).toBe(0);
    }));

  it("answers a repeat with the first offload and refuses a different one", () =>
    withFactoryWorld(async (w) => {
      const id = await openContainer(w);
      const first = await offload(w, id);
      expect(first.status, first.text).toBe(200);
      const repeat = await offload(w, id);
      expect(repeat.status, repeat.text).toBe(200);
      expect(repeat.body.id).toBe(first.body.id);
      const other = await offload(w, id, { offloadDate: "2026-06-03" });
      expect(other.status).toBe(409);
      expect(other.body.code).toBe("SP_OFFLOAD_REPLAY_MISMATCH");
      expect(await offloads(w)).toBe(1);
    }));

  it("waits its turn while another request is offloading the same container", () =>
    withFactoryWorld(async (w) => {
      const id = await openContainer(w);
      const other = new Client({ connectionString: process.env.DATABASE_URL });
      await other.connect();
      try {
        await other.query("SELECT pg_advisory_lock($1,$2)", [w.companyId, id]);
        const busy = await offload(w, id);
        expect(busy.status).toBe(409);
        expect(busy.body.code).toBe("SP_OFFLOAD_IN_PROGRESS");
      } finally {
        await other.end();
      }
      const free = await offload(w, id);
      expect(free.status, free.text).toBe(200);
      expect(await offloads(w)).toBe(1);
    }));

  it("reports a database failure of the check without writing, and still answers when only the unlock fails", () =>
    withFactoryWorld(async (w) => {
      const id = await openContainer(w);
      const recover = failStatements(w, /FROM sp_offloads o/);
      const failed = await offload(w, id);
      recover();
      expect(failed.status).toBe(500);
      expect(await offloads(w)).toBe(0);

      const unlock = failStatements(w, /pg_advisory_unlock/);
      const saved = await offload(w, id);
      unlock();
      expect(saved.status, saved.text).toBe(200);
      expect(await offloads(w)).toBe(1);
    }));
});

describe("a charge paid by the parent company's agent", () => {
  it("adds to the landed cost and is owed to the agent in the parent company's books", () =>
    withFactoryWorld(async (w) => {
      await w.q("INSERT INTO companies(id,code,name) VALUES(1,$1,'Parent') ON CONFLICT (id) DO NOTHING", [
        `${w.tag}P`.slice(0, 20),
      ]);
      await w.q(
        "UPDATE ledger_accounts SET deleted_at=now() WHERE company_id=1 AND sub_type='hadi_sp_intercompany'",
        []
      );
      await w.q("UPDATE companies SET parent_company_id=1 WHERE id=$1", [w.companyId]);
      const id = await openContainer(w);
      const agent = await account(w, 1, "AGENT", "Liability");
      const line = { chargeType: "parent_agent", amountUsd: 40, parentAgentAccountId: agent, description: "Clearing" };

      const unset = await offload(w, id, { chargeLines: [line] });
      expect(unset.status).toBeGreaterThanOrEqual(400);
      expect(await offloads(w)).toBe(0);

      const intercompany = await account(w, 1, "SPIC", "Intercompany", "hadi_sp_intercompany");
      await w.q("INSERT INTO user_company_roles(user_id,company_id,role) VALUES($1,1,'Admin')", [w.userId]);
      const reply = await w.agent
        .post("/api/sp/offload?targetCompanyId=1")
        .send({ containerId: id, offloadDate: DAY, locationId: w.locationId, chargeLines: [line] });
      expect(reply.status, reply.text).toBe(200);
      expect(Number(reply.body.totalFinalCostUsd)).toBe(1040);
      const posted = await w.q(
        `SELECT e.ledger_account_id AS account, e.debit_amount::float AS debit, e.credit_amount::float AS credit
           FROM voucher_entries e JOIN vouchers v ON v.id=e.voucher_id
          WHERE v.company_id=1 AND v.voucher_number LIKE $1 ORDER BY e.debit_amount DESC`,
        [`SP-AGENT-${id}-%`]
      );
      expect(posted).toEqual([
        { account: agent, debit: 40, credit: 0 },
        { account: intercompany, debit: 0, credit: 40 },
      ]);
    }));
});
