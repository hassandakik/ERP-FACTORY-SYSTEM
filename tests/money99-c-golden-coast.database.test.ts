/** Golden Coast containers: repeated and conflicting requests, evidence that no longer fits, and failures while the database is down. Everything is rolled back. */
import { describe, expect, it, vi } from "vitest";
import {
  GOLDEN_COAST_PHASE5_SALE_DATE as DAY,
  clearLots,
  setupGoldenCoastPhase5Fixture,
  type GoldenCoastPhase5Fixture,
} from "./helpers/goldenCoastFixture";
import { rowInserter } from "./helpers/insertRow";
import { withRolledBackPool } from "./helpers/routedPoolClient";

const FUND = "/api/sp/golden-coast/phase8/containers";
const OFFLOAD = "/api/sp/golden-coast/phase8/offload";

type World = {
  fixture: GoldenCoastPhase5Fixture;
  funding: Record<string, unknown>;
  containerId: number;
  offload: (over?: Record<string, unknown>) => ReturnType<GoldenCoastPhase5Fixture["agent"]["post"]>;
  q: <T>(sql: string, params?: unknown[]) => Promise<T[]>;
  /** Runs `work` while every statement that names `table` is refused. */
  failing: <T>(table: string, work: () => PromiseLike<T>) => Promise<T>;
};

/** A container of ten bales at 50, funded with a reserve of 80 and not yet received. */
function withFundedContainer(work: (world: World) => Promise<void>) {
  return withRolledBackPool(async (client) => {
    const fixture = await setupGoldenCoastPhase5Fixture("m99cgc");
    const { companyId, locationId, stockGroupId } = fixture.ctx;
    const q = async <T>(sql: string, params: unknown[] = []) => (await client.query(sql, params)).rows as T[];
    const insert = rowInserter(async (sql, params) => Number((await q<{ id: number }>(sql, params))[0]?.id));
    const setup = await fixture.agent.post(`/api/sp/setup/golden-coast?targetCompanyId=${fixture.hadiCompanyId}`).send({
      confirmation: "CHANGE SP SETUP",
      reason: "Provision Golden Coast",
      idempotencyKey: "m99cgc-setup",
    });
    expect(setup.status, setup.text).toBe(200);
    const bank = await insert("bank_accounts", {
      company_id: companyId,
      code: "M99CBANK",
      name: "GC bank",
      bank_name: "Bank",
      account_number: "1",
      opening_balance: 0,
      opening_balance_side: "Dr",
    });
    const supplier = await insert("suppliers", {
      company_id: companyId,
      code: "M99CSUP",
      legal_name: "GC supplier",
      email: "m99cgc@example.test",
      stock_group_id: stockGroupId,
    });
    await clearLots(companyId);
    const funding = {
      clientRequestId: "m99cgc-fund",
      supplierId: supplier,
      supplierName: "GC supplier",
      containerNumber: "M99C0000001",
      invoiceNumber: "M99C-1",
      invoiceDate: DAY,
      reserveUsd: "80",
      fundingAccount: { kind: "bank", id: bank },
      lines: [
        {
          articleCode: "M99C-ART",
          description: "Bales",
          qty: "10",
          unitRateUsd: "50",
          stockItemId: fixture.goldenCoastStockItemId,
        },
      ],
    };
    const funded = await fixture.agent.post(FUND).send(funding);
    expect(funded.status, funded.text).toBe(200);
    const containerId = Number(funded.body.container.id);
    const offload = (over: Record<string, unknown> = {}) =>
      fixture.agent.post(OFFLOAD).send({
        clientRequestId: "m99cgc-offload",
        containerId,
        locationId,
        offloadDate: DAY,
        charges: [{ chargeType: "duty", amountUsd: "20" }],
        ...over,
      });
    const failing = async <T>(table: string, run: () => PromiseLike<T>) => {
      const answer = client.query.bind(client);
      const outage = vi
        .spyOn(client, "query")
        .mockImplementation((...args: unknown[]) =>
          JSON.stringify(args[0]).includes(table)
            ? Promise.reject(new Error("The table is not answering"))
            : Reflect.apply(answer, client, args)
        );
      try {
        return await run();
      } finally {
        outage.mockRestore();
      }
    };
    await work({ fixture, funding, containerId, offload, q, failing });
  });
}

describe("a Golden Coast container", () => {
  it("is funded and received once, also when the saved answer to the request was lost", () =>
    withFundedContainer(async (w) => {
      const { companyId } = w.fixture.ctx;
      const forget = () => w.q("DELETE FROM sp_idempotency_keys WHERE company_id=$1", [companyId]);
      await forget();
      const again = await w.fixture.agent.post(FUND).send(w.funding);
      expect(again.status, again.text).toBe(200);
      expect(again.body).toMatchObject({ replayed: true, container: { id: w.containerId } });
      expect(again.body.lines).toHaveLength(1);
      const first = await w.offload();
      expect(first.status, first.text).toBe(200);
      expect(first.body.replayed).toBe(false);
      await forget();
      const repeated = await w.offload();
      expect(repeated.status, repeated.text).toBe(200);
      expect(repeated.body).toMatchObject({ replayed: true, offload: { id: first.body.offload.id } });
      expect(repeated.body.movements).toHaveLength(1);
      const other = await w.offload({ clientRequestId: "m99cgc-offload-2" });
      expect(other.status, other.text).toBe(409);
      expect(other.body.code).toBe("GC_PHASE8_IDEMPOTENCY_CONFLICT");
      expect(await w.q("SELECT count(*)::int AS n FROM sp_offloads WHERE company_id=$1", [companyId])).toEqual([
        { n: 1 },
      ]);
    }));

  it("cannot be received when it is no longer open, nor again when its receipt lost its journal", () =>
    withFundedContainer(async (w) => {
      await w.q("UPDATE sp_containers SET status='offloaded' WHERE id=$1", [w.containerId]);
      const closed = await w.offload();
      expect(closed.status, closed.text).toBe(409);
      expect(await w.q("SELECT id FROM sp_offloads WHERE container_id=$1", [w.containerId])).toEqual([]);
      await w.q("UPDATE sp_containers SET status='open' WHERE id=$1", [w.containerId]);
      const received = await w.offload({ clientRequestId: "m99cgc-offload-2" });
      expect(received.status, received.text).toBe(200);
      await w.q("UPDATE sp_offloads SET voucher_id_stock=NULL WHERE id=$1", [received.body.offload.id]);
      const broken = await w.offload({ clientRequestId: "m99cgc-offload-3" });
      expect(broken.status, broken.text).toBe(409);
      expect(broken.body.code).toBe("GC_PHASE8_IDEMPOTENCY_CORRUPT");
    }));

  it("is reported as failed, not as empty or done, while the database does not answer", () =>
    withFundedContainer(async (w) => {
      const { agent } = w.fixture;
      const container = `/api/sp/containers/${w.containerId}`;
      const second = { ...w.funding, clientRequestId: "m99cgc-fund-2", containerNumber: "M99C0000002" };
      const replies = [
        await w.failing("sp_containers", () => agent.post(FUND).send(second)),
        await w.failing("sp_offloads", () => w.offload()),
        await w.failing("sp_containers", () => agent.get(container)),
        await w.failing("sp_container_lines", () => agent.get(`${container}/line-preview`)),
        await w.failing("sp_prepaid_charges", () => agent.get("/api/sp/prepaid")),
      ];
      expect(replies.map((reply) => reply.status >= 500)).toEqual(replies.map(() => true));
      expect(await w.q("SELECT id FROM sp_offloads WHERE container_id=$1", [w.containerId])).toEqual([]);
      expect(await w.q("SELECT status FROM sp_containers WHERE id=$1", [w.containerId])).toEqual([{ status: "open" }]);
    }));
});
