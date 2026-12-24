/** The nightly Factory mix check over every company that has mixes. */
import { describe, expect, it } from "vitest";
import { runScheduledFactoryMixIntegrityMonitoring } from "../server/services/factory/mix-integrity-monitor/mixIntegrityMonitor";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("nightly mix integrity check", () => {
  it("records a baseline, alerts on what appears later, and says when a check failed", async () => {
    await withFactoryWorld(async ({ companyId, one, q }) => {
      const insert = rowInserter(one);
      const mix = (code: string, over: Record<string, unknown> = {}) =>
        insert("factory_mix_batches", {
          company_id: companyId,
          batch_code: code,
          batch_number: code,
          name: code,
          batch_date: "2026-05-01",
          ...over,
        });
      // Companies other tests left behind are scanned too: take their baseline first.
      const others = await runScheduledFactoryMixIntegrityMonitoring();
      await mix("CLEAN");
      expect(await runScheduledFactoryMixIntegrityMonitoring()).toEqual({
        companies: others.companies + 1,
        succeeded: others.succeeded + 1,
        failed: others.failed,
        initialized: 1,
        newAlerts: 0,
        resolved: 0,
      });
      const alerts = () =>
        q("SELECT type, severity, title FROM factory_alerts WHERE company_id=$1 AND NOT is_read ORDER BY id", [
          companyId,
        ]);
      expect(await alerts()).toEqual([]);

      await mix("BROKEN", { total_weight_kg: 100, used_kg: 250, cost_per_kg: 2, total_cost: 900 });
      const second = await runScheduledFactoryMixIntegrityMonitoring();
      expect(second).toMatchObject({ succeeded: others.succeeded + 1, failed: others.failed, initialized: 0 });
      expect(second.newAlerts).toBeGreaterThan(0);
      const raised = await alerts();
      expect(raised).toHaveLength(second.newAlerts);
      expect(new Set(raised.map((alert) => alert.type))).toEqual(new Set(["MIX_INTEGRITY"]));

      await q("UPDATE factory_alerts SET message='not a baseline' WHERE company_id=$1 AND type='MIX_MONITOR_STATE'", [
        companyId,
      ]);
      const oneMoreFailed = { succeeded: others.succeeded, failed: others.failed + 1 };
      expect(await runScheduledFactoryMixIntegrityMonitoring()).toMatchObject(oneMoreFailed);
      expect(await runScheduledFactoryMixIntegrityMonitoring()).toMatchObject(oneMoreFailed);
      expect((await alerts()).filter((alert) => alert.type === "MIX_MONITOR_FAILURE")).toEqual([
        { type: "MIX_MONITOR_FAILURE", severity: "warning", title: "Factory mix integrity scan failed" },
      ]);
    });
  });
});
