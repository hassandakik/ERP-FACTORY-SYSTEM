/**
 * Money HADI collected for Golden Coast goes back only between the configured
 * pair of companies, with both sides' accounts in order; otherwise the request
 * is refused and nothing is posted.
 */
import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool } from "../server/db";
import {
  assertHadiCompanyAuthorized,
  resolveCompanyPair,
} from "../server/routes/sp/golden-coast-hadi-transfer/spGoldenCoastHadiTransferRoutesResolveCompanyPair";
import { closeTestServer } from "./setup";
import {
  GOLDEN_COAST_PHASE5_SALE_DATE,
  setupGoldenCoastPhase5Fixture,
  teardownGoldenCoastPhase5Fixture,
  type GoldenCoastPhase5Fixture,
} from "./helpers/goldenCoastFixture";
import { failStatements } from "./helpers/money99bStock";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { withRolledBackPool } from "./helpers/routedPoolClient";

const URL = "/api/sp/golden-coast/phase7/sales-cash-transfer";
let fixture: GoldenCoastPhase5Fixture;

beforeAll(async () => {
  fixture = await setupGoldenCoastPhase5Fixture("money99bhadi");
}, 90_000);

afterAll(async () => {
  await teardownGoldenCoastPhase5Fixture(fixture);
  closeTestServer();
}, 60_000);

let requests = 0;
const body = (change: Record<string, unknown> = {}) => ({
  operation: "remit_from_hadi",
  transferDate: GOLDEN_COAST_PHASE5_SALE_DATE,
  amountUsd: "50.00",
  clientRequestId: `money99b-hadi-${++requests}`,
  hadiCashAccount: { kind: "ledger", id: fixture.hadiCashAccountId },
  goldenCoastCashAccount: { kind: "ledger", id: fixture.ctx.cashAccountId },
  ...change,
});
const remit = () => fixture.agent.post(`${URL}?targetCompanyId=${fixture.hadiCompanyId}`).send(body());

const vouchers = async () => {
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM vouchers WHERE company_id = ANY($1::int[])", [
    [fixture.ctx.companyId, fixture.hadiCompanyId],
  ]);
  return rows[0].n;
};

describe("returning HADI-held sales money", () => {
  it("is refused for a Supplier Partner company that is not Golden Coast", () =>
    withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type='supplier_partner' WHERE id=$1", [w.companyId]);
      const reply = await w.agent.post(URL).send(body());
      expect(reply.status).toBe(409);
      expect(reply.body.code).toBe("GC_PHASE16_NOT_CONFIGURED");
    }));

  it("posts nothing when Golden Coast has no parent company", () =>
    withRolledBackPool(async (client) => {
      const before = await vouchers();
      await client.query("UPDATE companies SET parent_company_id=NULL WHERE id=$1", [fixture.ctx.companyId]);
      const reply = await remit();
      expect(reply.status).toBe(409);
      expect(reply.body.code).toBe("GC_PHASE16_PARENT_INVALID");
      expect(await vouchers()).toBe(before);
    }));

  it("posts nothing when the database fails half-way", () =>
    withRolledBackPool(async (client) => {
      const before = await vouchers();
      const recover = failStatements({ client }, /LOCK TABLE voucher_entries/);
      const reply = await remit();
      recover();
      expect(reply.status).toBe(500);
      expect(await vouchers()).toBe(before);
    }));
});

describe("the Golden Coast and HADI pair", () => {
  const pairOf = (companyId: number) => resolveCompanyPair(db, companyId);

  it("exists only for an active company with another company as its parent", () =>
    withRolledBackPool(async (client) => {
      const companyId = fixture.ctx.companyId;
      expect(await pairOf(companyId)).toMatchObject({ hadiCompanyId: fixture.hadiCompanyId });
      await expect(pairOf(2_000_000_000)).rejects.toThrow(/missing or inactive/);
      await client.query("UPDATE companies SET parent_company_id=NULL WHERE id=$1", [companyId]);
      await expect(pairOf(companyId)).rejects.toThrow(/distinct active parent company/);
    }));

  it("cannot be used outside a request that opened HADI", async () => {
    const pair = await pairOf(fixture.ctx.companyId);
    expect(() => assertHadiCompanyAuthorized(pair)).toThrow(/not authorized|unavailable/);
  });

  const blockers = (change: (client: PoolClient) => Promise<unknown>) =>
    withRolledBackPool(async (client) => {
      await change(client);
      const reply = await fixture.agent.get(`${URL}/readiness?targetCompanyId=${fixture.hadiCompanyId}`);
      expect(reply.status, reply.text).toBe(200);
      expect(reply.body.canTransfer).toBe(false);
      return reply.body.blockers.join(" ");
    });

  it("is not ready while an account is missing or of the wrong type", async () => {
    const untyped = (id: number) => (client: PoolClient) =>
      client.query("UPDATE ledger_accounts SET sub_type=NULL WHERE id=$1", [id]);
    const typed = (type: string, id: number) => (client: PoolClient) =>
      client.query("UPDATE ledger_accounts SET account_type=$1 WHERE id=$2", [type, id]);
    expect(await blockers(untyped(fixture.saleSideAccountId))).toMatch(/gc_sales_cash is missing/);
    expect(await blockers(typed("Expense", fixture.saleSideAccountId))).toMatch(
      /gc_sales_cash has invalid account type Expense/
    );
    expect(await blockers(typed("Asset", fixture.goldenCoastHadiIntercompanyAccountId))).toMatch(
      /must have account type Intercompany, not Asset/
    );
  });
});
