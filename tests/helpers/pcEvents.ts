/** Entries made on an offline PC, as the cloud's Phase 9 apply handlers receive them. */
import { randomUUID } from "node:crypto";
import { expect } from "vitest";

import type { FactoryWorld } from "./rolledBackFactoryApp";

export const PC_SITE = "11111111-2222-4333-8444-555555555555";
/** The first id a PC gives the records it creates. */
export const PC_ID = 1_000_000_000;

/** The person and day every entry carries. */
export function pcActor(w: FactoryWorld, businessDate = "2026-05-04") {
  return {
    requestId: randomUUID(),
    companyId: w.companyId,
    actorUserId: w.userId,
    actorUsername: w.username,
    businessDate,
  };
}

/** One staged entry around its evidence; `actorUserId` may name somebody else. */
export function pcEvent<P extends { kind: string }>(w: FactoryWorld, payload: P, actorUserId = w.userId) {
  return {
    sequence: "1",
    operationId: randomUUID(),
    companyId: w.companyId,
    actorUserId,
    kind: payload.kind,
    localRef: 1,
    payload,
    payloadSha256: "a".repeat(64),
  };
}

/** The entry must be held or refused with this code; `detail` is what the reviewer is shown. */
export async function expectHeld(work: Promise<unknown>, code: string, detail?: Record<string, unknown>) {
  const error: unknown = await work.then(
    (value) => new Error(`not held: ${JSON.stringify(value)}`),
    (reason: unknown) => reason
  );
  expect(error).toMatchObject({ message: code, ...(detail ? { detail } : {}) });
}

/** File the cloud row one of the PC's own entries became, as an earlier apply run of that stream did. */
export function recordAppliedEntry(
  w: FactoryWorld,
  entry: { stream: "payments" | "stock"; kind: string; localRef: number; cloudRef: number }
) {
  return w.q(
    `INSERT INTO factory_edge_applied_events
       (site_id, stream, sequence, operation_id, operation_kind, payload_sha256, local_ref, cloud_ref, company_id,
        actor_user_id, business_date, outcome)
     VALUES ($1, $10, $2, $3, $4, $5, $6, $7, $8, $9, '2026-05-04', 'cloud-applied')`,
    [
      PC_SITE,
      entry.localRef,
      randomUUID(),
      entry.kind,
      "b".repeat(64),
      entry.localRef,
      entry.cloudRef,
      w.companyId,
      w.userId,
      entry.stream,
    ]
  );
}
