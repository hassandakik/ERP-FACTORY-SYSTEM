import { describe, expect, it } from "vitest";
import { runtime, seedFixture, suffix } from "./helpers/hmdReversalFixture";
describe("HMD canonical permanent linked receipt reversal", () => {
  it("retires only confirmed erroneous periodic liability charges and replays once", async () => {
    const fixture = await seedFixture(`periodic-${suffix}`, true);
    const app = runtime(fixture);
    const input = {
      ...app.request(`periodic-reverse-${suffix}`),
      periodicVersion: 1,
      confirmedLocalChargeCorrection: true,
      localChargeEvidence: "Synthetic unpaid liability vouchers",
      confirmedErroneousCharges: true,
    };
    await expect(app.preview({ ...input, ...{ confirmedErroneousCharges: false } })).rejects.toThrow();
    const view = await app.preview(input);
    expect(view.plan.canonicalPlan).toMatchObject({
      accountingBasis: "historical-periodic",
      localChargeTotal: "20.00",
      reversalVouchers: [],
    });
    expect(view.plan.canonicalPlan.originalVouchers).toHaveLength(2);
    const pending = await app.prepare(view);
    await app.approve(pending);
    expect(await app.execute(view, pending)).toMatchObject({ replayed: false });
    expect(await app.execute(view, pending)).toMatchObject({ replayed: true });
  });
});
