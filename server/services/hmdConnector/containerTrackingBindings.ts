import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";

import type { DbTransaction } from "../../db";
import {
  containerTrackingRevision,
  loadContainerTrackingTx,
  updateContainerTrackingMetadataTx,
  type ContainerTrackingPatch,
} from "../containers/containerTrackingMetadataTx";

const SYSTEM_WRITE_ROLES = new Set(["Admin", "Developer"]);
type ConnectorActor = { employeeId: string };
type TrackingRequest = { containerId: number };
type TrackingUpdateRequest = TrackingRequest & {
  expectedRevision: string;
  patch: ContainerTrackingPatch;
};

function asClient(context: unknown): PoolClient {
  if (!context || typeof (context as PoolClient).query !== "function") throw new Error("HMD transaction required");
  return context as PoolClient;
}

function asTransaction(context: unknown): DbTransaction {
  return drizzle(asClient(context)) as unknown as DbTransaction;
}

async function authorizeTracking(context: unknown, actor: ConnectorActor, companyId: number): Promise<boolean> {
  if (!actor?.employeeId || !Number.isSafeInteger(companyId) || companyId <= 0) return false;
  const result = await asClient(context).query<{ active: boolean; role: string; pos_view_only: boolean | null }>(
    `SELECT u.active,r.role,r.pos_view_only
       FROM users u JOIN user_company_roles r ON r.user_id=u.id AND r.company_id=$2
      WHERE u.id=$1 ORDER BY r.id LIMIT 1`,
    [actor.employeeId, companyId]
  );
  const row = result.rows[0];
  return row?.active === true && row.pos_view_only !== true && SYSTEM_WRITE_ROLES.has(row.role);
}

async function trackingOutput(context: unknown, companyId: number, containerId: number) {
  const row = await loadContainerTrackingTx(asTransaction(context), { companyId, containerId });
  const output: Record<string, unknown> = {
    companyId,
    containerId,
    revision: containerTrackingRevision(row),
    status: row.status,
  };
  for (const field of [
    "eta",
    "transporter",
    "numberPlate",
    "trackingLocation",
    "borderDate",
    "docsSentDate",
  ] as const) {
    if (row[field]) output[field] = row[field];
  }
  return output;
}

export function createHmdContainerTrackingBindings(input: { erpCommit: string }) {
  if (!/^[a-f0-9]{40}$/.test(input.erpCommit)) throw new Error("Invalid HMD ERP revision");
  return [
    Object.freeze({
      key: "tracking_read",
      reviewId: `erp-container-tracking-read-${input.erpCommit.slice(0, 12)}`,
      authorize: (context: unknown, actor: ConnectorActor, companyId: number) =>
        authorizeTracking(context, actor, companyId),
      read: (context: unknown, _actor: ConnectorActor, companyId: number, request: TrackingRequest) =>
        trackingOutput(context, companyId, request.containerId),
    }),
    Object.freeze({
      key: "tracking_update",
      reviewId: `erp-container-tracking-update-${input.erpCommit.slice(0, 12)}`,
      authorize: (context: unknown, actor: ConnectorActor, companyId: number) =>
        authorizeTracking(context, actor, companyId),
      readTracking: (context: unknown, _actor: ConnectorActor, companyId: number, request: TrackingRequest) =>
        trackingOutput(context, companyId, request.containerId),
      async updateTrackingTx(
        context: unknown,
        actor: ConnectorActor,
        companyId: number,
        request: TrackingUpdateRequest,
        idempotencyKey: string
      ) {
        if (!(await authorizeTracking(context, actor, companyId))) throw new Error("HMD access revoked");
        const updated = await updateContainerTrackingMetadataTx(asTransaction(context), {
          actorUserId: actor.employeeId,
          companyId,
          containerId: request.containerId,
          expectedRevision: request.expectedRevision,
          idempotencyKey,
          patch: request.patch,
        });
        return {
          receiptId: `container-tracking-${updated.id}-${containerTrackingRevision(updated).slice(0, 12)}`,
          tracking: await trackingOutput(context, companyId, request.containerId),
        };
      },
    }),
  ];
}
