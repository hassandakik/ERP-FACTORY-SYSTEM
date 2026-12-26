/** Linking finished bales to a mix, and the administrator's raw-material cost repairs, with exact kg and costs. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { signRepairToken } from "../server/services/factory/repairToken";

const MISSING = 2_147_481_900;
const container = async (
  w: FactoryWorld,
  supplierId: number,
  over: { rate?: string; received?: string; used?: string } = {}
) => {
  const { rate = "2", received = "100", used = "0" } = over;
  const id = await w.one(
    `INSERT INTO factory_containers (company_id, container_number, supplier_id, currency_code, fx_rate_to_usd, fx_rate_confirmed, fx_rate_source,
       rate_per_kg, rate_per_kg_usd, total_kg, actual_received_kg, status, arrival_date, duty_status, freight, other_charges, commission_amount,
       final_payable_amount, final_payable_amount_usd)
     VALUES ($1, $2, $3, 'USD', 1, true, 'manual', 2, 2, 100, $4, 'OFFLOADED', '2026-05-01', 'NONE', 20, 0, 0, 220, 220) RETURNING id`,
    [w.companyId, `${w.tag}C${supplierId}${received}`, supplierId, received]
  );
  await w.q(
    `INSERT INTO factory_raw_stock (company_id, container_id, received_kg, used_kg, cost_per_kg, cost_per_kg_usd) VALUES ($1, $2, $3, $4, $5, $5)`,
    [w.companyId, id, received, used, rate]
  );
  return id;
};
const supplier = (w: FactoryWorld, name: string, rate: string) =>
  w.one(
    `INSERT INTO factory_suppliers (company_id, name, current_raw_material_cost_per_kg_usd) VALUES ($1, $2, $3) RETURNING id`,
    [w.companyId, name, rate]
  );
const mix = (w: FactoryWorld, code: string, kg: string, cost: string) =>
  w.one(
    `INSERT INTO factory_mix_batches (company_id, batch_code, status, total_weight_kg, used_kg, cost_per_kg) VALUES ($1, $2, 'OPEN', $3, 0, $4) RETURNING id`,
    [w.companyId, `${w.tag}${code}`, kg, cost]
  );
const confirmed = async (w: FactoryWorld, url: string, body: object, key: string) => {
  expect((await w.agent.post("/api/auth/confirm-password").send({ password: "rolledback-pass-123" })).status).toBe(200);
  return w.agent.post(url).send({ reason: "cost repair", idempotencyKey: `${w.tag}-${key}`, ...body });
};

describe("linking bales to a mix", () => {
  it("costs unsold bales from the mix, leaves sold ones and takes the kg from the mix once", () =>
    withFactoryWorld(async (w) => {
      const batch = await mix(w, "M", "50", "1.5");
      const bale = (suffix: string, weight: string, status: string) =>
        w.one(
          `INSERT INTO factory_bales (company_id, reference_number, weight_kg, status, cost_per_kg, total_cost) VALUES ($1, $2, $3, $4, 9, 90) RETURNING id`,
          [w.companyId, `${w.tag}${suffix}`, weight, status]
        );
      const [stock, sold, heavy] = [
        await bale("A", "10", "IN_STOCK"),
        await bale("B", "12", "SOLD"),
        await bale("C", "30", "IN_STOCK"),
      ];
      const assign = (id: number | string, baleIds: number[]) =>
        w.agent.post(`/api/factory/mix-batches/${id}/assign-bales`).send({ baleIds });
      expect((await assign(batch, [])).body.message).toBe("baleIds must be a non-empty array");
      expect((await assign(MISSING, [stock])).status).toBe(404);
      expect((await assign(batch, [stock, MISSING])).body.message).toContain(
        `1 of the selected bales no longer exist in this company (id ${MISSING})`
      );
      expect((await assign(batch, [stock, sold, heavy])).body.message).toBe(
        "Not enough remaining kg in this batch (need 52.000, have 50.000)"
      );
      const done = await assign(batch, [stock, sold]);
      expect(done.body, done.text).toMatchObject({ success: true, balesUpdated: 2, totalKg: 22 });
      const rows = await w.q(
        `SELECT mix_batch_id, cost_per_kg::float AS cost, total_cost::float AS total FROM factory_bales WHERE company_id = $1 ORDER BY id`,
        [w.companyId]
      );
      expect(rows).toEqual([
        { mix_batch_id: batch, cost: 1.5, total: 15 },
        { mix_batch_id: batch, cost: 9, total: 90 },
        { mix_batch_id: null, cost: 9, total: 90 },
      ]);
      expect((await assign(batch, [stock])).body.message).toMatch(
        /^1 bale\(s\) are already linked to a mix batch: \S+ \(\S+\)$/
      );
      expect(await w.q(`SELECT used_kg::float AS used FROM factory_mix_batches WHERE id = $1`, [batch])).toEqual([
        { used: 22 },
      ]);
    }));
});

describe("raw-material cost repairs", () => {
  const SCAN = "/api/factory/raw-stock/recalc/partial-offload-scan";

  it("finds short deliveries costed without their charges, and applies only the previewed fix", () =>
    withFactoryWorld(async (w) => {
      const idle = await w.agent.post(`${SCAN}/apply`).send({});
      expect(idle.body).toEqual({ dryRun: true, count: 0, confirmationToken: null, affected: [] });
      const vendor = await supplier(w, "Vendor", "2");
      const short = await container(w, vendor, { received: "80" });
      const found = await w.agent.get(SCAN);
      expect(found.body.affected.map((row: { containerId: number }) => row.containerId)).toEqual([short]);
      const dry = await w.agent.post(`${SCAN}/apply`).send({});
      expect(dry.body).toMatchObject({ dryRun: true, count: 1 });
      const token: string = dry.body.confirmationToken;
      const apply = (confirmationToken: string | undefined, key: string) =>
        w.agent.post(`${SCAN}/apply`).send({ confirm: true, confirmationToken, clientRequestId: `${w.tag}${key}` });
      expect((await apply(undefined, "1")).body.code).toBe("MISSING_TOKEN");
      expect((await apply(`${token}x`, "2")).body.code).toBe("INVALID_TOKEN");
      const base = { companyId: w.companyId, containerIds: [short], userId: w.userId };
      const old = signRepairToken({ ...base, kind: "partial-offload-fix", expiresAt: Date.now() - 1000 });
      expect((await apply(old, "3")).body.code).toBe("TOKEN_EXPIRED");
      const foreign = signRepairToken({ ...base, kind: "something-else", expiresAt: Date.now() + 60_000 });
      expect((await apply(foreign, "4")).body.message).toBe("Token does not match this request.");
      const cost = async () =>
        (
          await w.q<{ cost: number }>(
            `SELECT cost_per_kg_usd::float AS cost FROM factory_raw_stock WHERE container_id = $1`,
            [short]
          )
        )[0].cost;
      expect(await cost()).toBe(2);
      const done = await apply(token, "5");
      expect(done.body, done.text).toMatchObject({ dryRun: false, applied: 1, skipped: 0 });
      expect(await cost()).toBe(2.75); // 220 paid for the 80 kg that arrived
      expect(
        await w.q(`SELECT container_count FROM factory_recalc_undo_log WHERE company_id = $1`, [w.companyId])
      ).toEqual([{ container_count: 1 }]);
    }));

  it("prices a source with no cost only at the rate that was previewed", () =>
    withFactoryWorld(async (w) => {
      const batch = await mix(w, "Z", "10", "0");
      const source = await w.one(
        `INSERT INTO factory_mix_batch_sources (mix_batch_id, inventory_supplier_id, weight_kg, cost_per_kg, total_cost) VALUES ($1, $2, 10, 0, 0) RETURNING id`,
        [batch, await supplier(w, "Owner", "4")]
      );
      const url = "/api/factory/raw-stock/recalc/zero-cost-sources";
      expect((await w.agent.get(url)).status).toBe(200);
      const send = (body: object, key: string) => confirmed(w, `${url}/apply`, body, key);
      const rates = { [String(source)]: 1.25 };
      const dry = await send({ sourceIds: [source], manualRates: rates }, "1");
      expect(dry.body.dryRun, dry.text).toBe(true);
      const { confirmationToken } = dry.body;
      const other = await send(
        { sourceIds: [source], manualRates: { [String(source)]: 9 }, confirm: true, confirmationToken },
        "2"
      );
      expect(other.body.code).toBe("INVALID_TOKEN");
      expect((await send({ sourceIds: [source], confirm: true, confirmationToken: "nonsense" }, "3")).body.code).toBe(
        "INVALID_TOKEN"
      );
      const done = await send({ sourceIds: [source], manualRates: rates, confirm: true, confirmationToken }, "4");
      expect(done.body.dryRun, done.text).toBe(false);
      expect(
        await w.q(
          `SELECT cost_per_kg::float AS cost, total_cost::float AS total FROM factory_mix_batch_sources WHERE id = $1`,
          [source]
        )
      ).toEqual([{ cost: 1.25, total: 12.5 }]);
      expect(
        await w.q(
          `SELECT record_id FROM audit_log WHERE company_id = $1 AND table_name = 'factory_mix_batch_sources'`,
          [w.companyId]
        )
      ).toEqual([{ record_id: source }]);
    }));
});
