import { describe, expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { retailSackPosFixture } from "./helpers/retailSackPosFixture";

const ledger = "/api/retail/financial/inventory-reconciliation";
const opening = "/api/retail/financial/inventory-opening";

describe("Company-wide Retail inventory ledger access", () => {
  it("separates summary readers, privileged sack detail and opening voucher actions", () =>
    withFactoryWorld(async (w) => {
      const f = await retailSackPosFixture(w);
      await f.make("ledger", "200", 200);
      const regular = await w.agentFor("View Only");
      const summary = await regular.get(ledger);
      expect(summary.status, summary.text).toBe(200);
      expect(summary.body).toMatchObject({ ledger: "200.00", subLedger: "200.00", difference: "0.00" });
      for (const key of ["locationControl", "sackValuation", "pendingSackControl"]) {
        expect(summary.body).not.toHaveProperty(key);
      }
      expect((await regular.get(opening + "/preview")).status).toBe(403);
      const detail = await w.agent.get(ledger);
      expect(detail.body.sackValuation).toMatchObject({ trackedBookedValue: "200.00" });
      expect(detail.body).toHaveProperty("locationControl");
      expect(detail.body).toHaveProperty("pendingSackControl");

      await w.setRole("Owner");
      expect((await w.agent.post("/api/auth/set-company").send({ companyId: w.companyId })).status).toBe(200);
      const date = new Date().toISOString().slice(0, 10);
      const preview = () => w.agent.get(opening + "/preview").query({ openingDate: date });
      const change = (key: string, enabled: boolean) =>
        w.q(
          `INSERT INTO role_feature_permissions(company_id,role,feature_key,enabled) VALUES ($1,'Owner',$2,$3)
         ON CONFLICT(company_id,role,feature_key) DO UPDATE SET enabled=EXCLUDED.enabled`,
          [w.companyId, key, enabled]
        );
      for (const key of ["mod_accounting", "fld_cost_price"]) {
        await change(key, false);
        expect((await w.agent.get(ledger)).status, key).toBe(403);
        expect((await preview()).status, key).toBe(403);
        expect((await w.agent.post(opening + "/apply").send({ confirm: true })).status, key).toBe(403);
        await change(key, true);
      }
      await change("act_create_voucher", false);
      expect((await w.agent.get(ledger)).status).toBe(200);
      const plan = await preview();
      expect(plan.status, plan.text).toBe(200);
      expect(
        (
          await w.agent.post(opening + "/apply").send({
            confirm: true,
            openingDate: date,
            planHash: plan.body.planHash,
          })
        ).status
      ).toBe(403);
      await change("act_create_voucher", true);
      await w.q("UPDATE user_company_roles SET assigned_location_id=$3 WHERE company_id=$1 AND user_id=$2", [
        w.companyId,
        w.userId,
        f.mainId,
      ]);
      for (const includeLocation of [false, true]) {
        const request = w.agent.get(ledger);
        if (includeLocation) request.query({ locationId: f.mainId });
        const res = await request;
        expect(res.status).toBe(403);
        expect(res.body).not.toHaveProperty("subLedger");
      }
      expect((await preview()).status).toBe(403);
      expect(
        (
          await w.agent
            .post(opening + "/apply")
            .send({ confirm: true, openingDate: date, planHash: plan.body.planHash })
        ).status
      ).toBe(403);
    }));
});
