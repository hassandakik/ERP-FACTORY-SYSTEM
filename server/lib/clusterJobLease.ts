/**
 * One instance at a time for a background job (audit item 4.8,
 * docs/engineering/multi-instance.md).
 *
 * Every app instance registers the same cron schedules and interval workers.
 * During a rolling deploy two instances overlap, and with a second instance
 * every job would run twice. A job tick now takes a lease row in
 * scheduler_job_leases (migration 0066) before it runs:
 *
 *   - no other instance holds an unexpired lease (no overlap across instances;
 *     the per-process guard in schedulerTickGuard still covers one process);
 *   - for a clock-driven tick, its slot (the scheduled minute) has not run
 *     yet, so instances that all fire 09:00 run it once between them.
 *
 * Time is the database's clock, so instance clocks do not matter for the lease.
 * A running holder renews the lease; a crashed holder's lease simply expires.
 * If the lease cannot be read (database unreachable) the tick does not run:
 * running unguarded is what this replaces.
 */
import { randomUUID } from "node:crypto";
import { hostname } from "node:os";
import type { Pool } from "pg";

import { logger } from "./logger";

export type LeasePool = Pick<Pool, "query">;

/** This process's identity in lease rows. */
export const CLUSTER_INSTANCE_ID = `${process.env.RENDER_INSTANCE_ID || hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;

export const DEFAULT_LEASE_MS = 2 * 60 * 1000;

export interface ClusterLeaseOptions {
  /** Pool to coordinate through; defaults to the application pool. */
  pool?: LeasePool;
  /** Who holds the lease; defaults to this process. Tests run two holders in one process. */
  holder?: string;
  /** Lease length; renewed every third of it while the job runs. */
  leaseMs?: number;
  /** The scheduled time of a clock-driven tick; each slot (minute) runs once. */
  slot?: Date | null;
}

async function defaultPool(): Promise<LeasePool> {
  const { pool } = await import("../db");
  return pool;
}

/** The scheduled minute of a tick, or null for an unscheduled (manual, interval) run. */
export function slotOf(date: Date | null | undefined): Date | null {
  if (!(date instanceof Date) || Number.isNaN(date.valueOf())) return null;
  const slot = new Date(date.valueOf());
  slot.setUTCSeconds(0, 0);
  return slot;
}

export async function tryAcquireJobLease(
  pool: LeasePool,
  jobName: string,
  holder: string,
  leaseMs: number,
  slot: Date | null
): Promise<boolean> {
  const result = await pool.query(
    `INSERT INTO scheduler_job_leases AS l (job_name, holder, lease_until, last_slot, acquired_at, released_at)
     VALUES ($1, $2, now() + make_interval(secs => $3::double precision / 1000), $4::timestamptz, now(), NULL)
     ON CONFLICT (job_name) DO UPDATE
        SET holder = EXCLUDED.holder,
            lease_until = EXCLUDED.lease_until,
            last_slot = COALESCE(EXCLUDED.last_slot, l.last_slot),
            acquired_at = now(),
            released_at = NULL
      WHERE l.lease_until <= now()
        AND (EXCLUDED.last_slot IS NULL OR l.last_slot IS NULL OR l.last_slot < EXCLUDED.last_slot)
     RETURNING job_name`,
    [jobName, holder, leaseMs, slot ? slot.toISOString() : null]
  );
  return (result.rowCount ?? 0) > 0;
}

export async function renewJobLease(pool: LeasePool, jobName: string, holder: string, leaseMs: number): Promise<void> {
  await pool.query(
    `UPDATE scheduler_job_leases SET lease_until = now() + make_interval(secs => $3::double precision / 1000)
      WHERE job_name = $1 AND holder = $2`,
    [jobName, holder, leaseMs]
  );
}

export async function releaseJobLease(pool: LeasePool, jobName: string, holder: string): Promise<void> {
  await pool.query(
    `UPDATE scheduler_job_leases SET lease_until = now(), released_at = now() WHERE job_name = $1 AND holder = $2`,
    [jobName, holder]
  );
}

export type ClusterLeaseOutcome = { ran: true } | { ran: false; reason: "held_elsewhere" | "lease_unavailable" };

/**
 * Runs `work` only if this holder takes the job's lease; renews it while the
 * work runs and releases it afterwards (on every path). Errors from `work`
 * propagate after the release.
 */
export async function runWithClusterLease(
  jobName: string,
  work: () => Promise<void>,
  options: ClusterLeaseOptions = {}
): Promise<ClusterLeaseOutcome> {
  const holder = options.holder ?? CLUSTER_INSTANCE_ID;
  const leaseMs = options.leaseMs ?? DEFAULT_LEASE_MS;
  let pool: LeasePool;
  let acquired: boolean;
  try {
    pool = options.pool ?? (await defaultPool());
    acquired = await tryAcquireJobLease(pool, jobName, holder, leaseMs, options.slot ?? null);
  } catch (error) {
    logger.warn("background job skipped: lease unavailable", { module: "scheduler", action: jobName, error });
    return { ran: false, reason: "lease_unavailable" };
  }
  if (!acquired) return { ran: false, reason: "held_elsewhere" };

  const renewal = setInterval(
    () => {
      renewJobLease(pool, jobName, holder, leaseMs).catch((error: unknown) =>
        logger.warn("background job lease renewal failed", { module: "scheduler", action: jobName, error })
      );
    },
    Math.max(1_000, Math.floor(leaseMs / 3))
  );
  renewal.unref?.();
  try {
    await work();
    return { ran: true };
  } finally {
    clearInterval(renewal);
    await releaseJobLease(pool, jobName, holder).catch((error: unknown) =>
      logger.warn("background job lease release failed; it expires on its own", {
        module: "scheduler",
        action: jobName,
        error,
      })
    );
  }
}

/**
 * An interval worker's tick that runs on one instance at a time: the sweep
 * runs only on the instance that takes the lease; the others skip that tick.
 * Errors are logged, never thrown into the timer.
 */
export function clusterSingletonTick(
  jobName: string,
  work: () => Promise<unknown>,
  options: Omit<ClusterLeaseOptions, "slot"> = {}
): () => Promise<void> {
  return async () => {
    try {
      await runWithClusterLease(
        jobName,
        async () => {
          await work();
        },
        options
      );
    } catch (error) {
      logger.warn("background job failed", { module: "scheduler", action: jobName, error });
    }
  };
}
