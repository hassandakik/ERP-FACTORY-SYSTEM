/**
 * Audit item 4.8: scheduled jobs run once across instances.
 *
 * Two scheduler loops ("instance A" and "instance B", each with its own
 * connection pool and lease holder) register the same job against the same
 * database, as two app instances do during a rolling deploy:
 *
 *   - both fire the same cron minute: the job runs once;
 *   - a later firing of that minute (a slow instance) does not run it again;
 *   - the next minute runs once;
 *   - while A is still running, B's tick is skipped (no overlap);
 *   - a lease left by a crashed instance expires and B takes over;
 *   - an interval worker tick (clusterSingletonTick) runs on one instance.
 */
import { Pool } from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { clusterSingletonTick } from "../server/lib/clusterJobLease";
import { createSchedulerTick } from "../server/services/scheduler/schedulerTickGuard";

const JOB = "multiInstanceProbeJob";
const poolA = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
const poolB = new Pool({ connectionString: process.env.DATABASE_URL, max: 2 });

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function twoInstances(run: () => Promise<void>) {
  return {
    a: createSchedulerTick(JOB, run, { quiet: true, lease: { pool: poolA, holder: "instance-A" } }),
    b: createSchedulerTick(JOB, run, { quiet: true, lease: { pool: poolB, holder: "instance-B" } }),
  };
}

describe("scheduled jobs across instances (audit 4.8)", () => {
  beforeEach(async () => {
    await poolA.query(`DELETE FROM scheduler_job_leases WHERE job_name LIKE 'multiInstance%'`);
  });
  afterAll(async () => {
    await poolA.query(`DELETE FROM scheduler_job_leases WHERE job_name LIKE 'multiInstance%'`);
    await poolA.end();
    await poolB.end();
  });

  it("runs a cron minute once when both instances fire it", async () => {
    let runs = 0;
    const { a, b } = twoInstances(async () => {
      runs++;
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    const nine = new Date("2026-12-09T09:00:00.120Z");

    await Promise.all([a({ date: nine }), b({ date: new Date("2026-12-09T09:00:00.480Z") })]);
    expect(runs).toBe(1);

    // A slow instance firing the same minute later does not run it again.
    await b({ date: nine });
    await a({ date: nine });
    expect(runs).toBe(1);

    // The next minute runs once.
    const nineOhOne = new Date("2026-12-09T09:01:00.000Z");
    await Promise.all([b({ date: nineOhOne }), a({ date: nineOhOne })]);
    expect(runs).toBe(2);
  });

  it("does not start on a second instance while the first is still running", async () => {
    const gate = deferred();
    let runs = 0;
    const { a, b } = twoInstances(async () => {
      runs++;
      await gate.promise;
    });

    const first = a({ date: new Date("2026-12-09T10:00:00Z") });
    await expect.poll(() => runs).toBe(1);
    // B's next minute arrives while A's run is still going: skipped, not run beside it.
    await b({ date: new Date("2026-12-09T10:01:00Z") });
    expect(runs).toBe(1);

    gate.resolve();
    await first;
    await b({ date: new Date("2026-12-09T10:02:00Z") });
    expect(runs).toBe(2);
  });

  it("takes over a lease left by a crashed instance once it expires", async () => {
    await poolA.query(
      `INSERT INTO scheduler_job_leases (job_name, holder, lease_until, last_slot)
       VALUES ($1, 'crashed-instance', now() + interval '1 hour', '2026-12-09T11:00:00Z')`,
      [JOB]
    );
    let runs = 0;
    const { b } = twoInstances(async () => {
      runs++;
    });
    await b({ date: new Date("2026-12-09T11:01:00Z") });
    expect(runs).toBe(0);

    await poolA.query(`UPDATE scheduler_job_leases SET lease_until = now() - interval '1 second' WHERE job_name = $1`, [
      JOB,
    ]);
    await b({ date: new Date("2026-12-09T11:02:00Z") });
    expect(runs).toBe(1);
  });

  it("runs an interval worker's sweep on one instance at a time", async () => {
    const gate = deferred();
    let sweeps = 0;
    const sweep = async () => {
      sweeps++;
      await gate.promise;
    };
    const a = clusterSingletonTick("multiInstanceSweep", sweep, { pool: poolA, holder: "instance-A" });
    const b = clusterSingletonTick("multiInstanceSweep", sweep, { pool: poolB, holder: "instance-B" });

    const first = a();
    await expect.poll(() => sweeps).toBe(1);
    await b();
    expect(sweeps).toBe(1);
    gate.resolve();
    await first;

    // Unscheduled sweeps have no slot: once released, the other instance sweeps again.
    await b();
    expect(sweeps).toBe(2);
  });
});
