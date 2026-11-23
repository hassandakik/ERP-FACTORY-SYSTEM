// Extracted from ./container-planner-reconciliation.ts
import type { Request } from "express";
import {
  buildContainerPlanReconciliation,
  type ContainerPlannerReconciliation,
  type SavedPlannerContainer,
  type SavedPlannerLine,
} from "@shared/containerPlanner";
import { loadContainerPlannerSource, type PlannerQueryable } from "./container-planner-source";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, type RequestSchemas } from "../../../lib/validateRequest";

export const reconcilePlanInput = {
  params: z.strictObject({ planId: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

type PlannerHeaderRow = {
  id: number;
  name: string;
  status: string;
  capacity_bales: number;
  include_garbage_wipers: boolean;
  revision: number;
};

type PlannerContainerRow = {
  id: number | string;
  position: number | string;
  name: string;
  capacity_bales: number | string;
  is_locked: boolean;
};

type PlannerLineRow = {
  plan_container_id: number | string;
  article_code: string;
  product_name: string | null;
  planned_qty: number | string;
};

export function companyIdFor(req: Request): number | null {
  const value = req.session.factoryCompanyId || req.session.currentCompanyId;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export function positiveInt(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function loadPlanHeader(
  client: PlannerQueryable,
  companyId: number,
  planId: number,
  forUpdate: boolean
): Promise<PlannerHeaderRow | null> {
  const result = await client.query<PlannerHeaderRow>(
    `SELECT id, name, status, capacity_bales, include_garbage_wipers, revision
     FROM factory_container_plans
     WHERE id = $1 AND company_id = $2
     ${forUpdate ? "FOR UPDATE" : ""}`,
    [planId, companyId]
  );
  return result.rows[0] ?? null;
}

export async function loadSavedContainers(
  client: PlannerQueryable,
  companyId: number,
  planId: number,
  forUpdate: boolean
): Promise<Array<SavedPlannerContainer & { name: string; capacityBales: number }>> {
  const containerResult = await client.query<PlannerContainerRow>(
    `SELECT id, position, name, capacity_bales, is_locked
     FROM factory_container_plan_containers
     WHERE company_id = $1 AND plan_id = $2
     ORDER BY position, id
     ${forUpdate ? "FOR UPDATE" : ""}`,
    [companyId, planId]
  );

  const containerIds = containerResult.rows.map((row) => Number(row.id));
  const lineResult =
    containerIds.length === 0
      ? { rows: [] as PlannerLineRow[] }
      : await client.query<PlannerLineRow>(
          `SELECT plan_container_id, article_code, product_name, planned_qty
           FROM factory_container_plan_lines
           WHERE company_id = $1
             AND plan_id = $2
             AND plan_container_id = ANY($3::int[])
           ${forUpdate ? "FOR UPDATE" : ""}`,
          [companyId, planId, containerIds]
        );

  const linesByContainer = new Map<number, SavedPlannerLine[]>();
  for (const row of lineResult.rows) {
    const containerId = Number(row.plan_container_id);
    const lines = linesByContainer.get(containerId) ?? [];
    lines.push({
      articleCode: String(row.article_code),
      productName: String(row.product_name || row.article_code),
      plannedQty: Number(row.planned_qty || 0),
    });
    linesByContainer.set(containerId, lines);
  }

  return containerResult.rows.map((row) => ({
    id: Number(row.id),
    position: Number(row.position),
    name: String(row.name),
    capacityBales: Number(row.capacity_bales),
    isLocked: Boolean(row.is_locked),
    lines: linesByContainer.get(Number(row.id)) ?? [],
  }));
}

export async function buildLiveReconciliation(
  client: PlannerQueryable,
  companyId: number,
  header: PlannerHeaderRow,
  containers: SavedPlannerContainer[]
): Promise<ContainerPlannerReconciliation> {
  const sourceRows = await loadContainerPlannerSource(client, companyId);
  return buildContainerPlanReconciliation(sourceRows, containers, {
    includeGarbageWipers: Boolean(header.include_garbage_wipers),
  });
}

export async function writePlannerAudit(
  client: PlannerQueryable,
  req: Request,
  companyId: number,
  planId: number,
  planName: string,
  changes: Record<string, unknown>
): Promise<void> {
  await client.query(
    `INSERT INTO audit_log
       (user_id, username, company_id, action, table_name, record_id, record_identifier, changes, created_at)
     VALUES ($1, $2, $3, 'update', 'factory_container_plans', $4, $5, $6::jsonb, NOW())`,
    [
      req.session.userId || "system",
      req.session.username || "unknown",
      companyId,
      planId,
      planName,
      JSON.stringify(changes),
    ]
  );
}

export function desiredUnlockedProducts(reconciliation: ContainerPlannerReconciliation) {
  return reconciliation.products
    .map((product) => ({
      articleCode: product.articleCode,
      productName: product.productName,
      qty: Math.max(product.currentPlannableQty - product.lockedQty, 0),
    }))
    .filter((product) => product.qty > 0)
    .sort((a, b) => a.productName.localeCompare(b.productName) || a.articleCode.localeCompare(b.articleCode));
}
