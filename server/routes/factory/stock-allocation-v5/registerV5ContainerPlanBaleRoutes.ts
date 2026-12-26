import { factoryOperationalLocationPolicy } from "../../../services/factory/operationalLocationPolicy";
import { operationalLocationAllowed, BEIRUT_PORT_ONLY_MESSAGE } from "@shared/factoryOperationalLocation";
// Extracted from ./container-plan-bales.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { companyIdFor, positiveInt } from "./container-plan-request";
import { pool } from "../../../db";
import { requireAuth } from "../../../auth";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import {
  type AssignableBale,
  buildPlanAssignmentSummary,
  MAX_BALE_ASSIGNMENT_BATCH,
  normalizeBaleToken,
  parseBaleAssignmentTokens,
  planBaleAssignment,
  selectAutoAssignmentBales,
} from "@shared/containerBaleAssignment";
import {
  buildTarget,
  loadAssignmentState,
  loadPlanHeader,
  lookupBales,
  toAssignableBale,
  writeAssignmentAudit,
  type BaleLookupRow,
} from "./container-plan-bales-data";
import { z } from "zod";
import { emptyQuery, validateRequest, validatedInput, type RequestSchemas } from "../../../lib/validateRequest";
import { registerV5ContainerPlanBaleReadRoutes } from "./registerV5ContainerPlanBaleReadRoutes";
import {
  registerV5ContainerBaleRemovalRoutes,
  containerParams,
  baleTokens,
} from "./registerV5ContainerBaleRemovalRoutes";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

const assignBalesInput = {
  params: containerParams,
  query: emptyQuery,
  body: z.strictObject({ auto: z.boolean().optional(), ...baleTokens }),
} satisfies RequestSchemas;

type RequestedBale = { token: string; bale: AssignableBale | null };
type OperationalLocationPolicy = Awaited<ReturnType<typeof factoryOperationalLocationPolicy>>;

/** Requested bales in token order: ids first, then scanned codes; unknown tokens carry a null bale. */
function requestedFromLookup(rows: BaleLookupRow[], baleIds: number[], baleCodes: string[]): RequestedBale[] {
  const byId = new Map(rows.map((row) => [Number(row.id), row]));
  const byCode = new Map<string, BaleLookupRow>();
  for (const row of rows) {
    byCode.set(normalizeBaleToken(row.bale_code), row);
    byCode.set(normalizeBaleToken(row.reference_number), row);
  }
  return [
    ...baleIds.map((id) => {
      const row = byId.get(id);
      return { token: String(id), bale: row ? toAssignableBale(row) : null };
    }),
    ...baleCodes.map((code) => {
      const row = byCode.get(code);
      return { token: code, bale: row ? toAssignableBale(row) : null };
    }),
  ];
}

/** Re-reads each requested bale's status from the locked rows; missing, LOST or out-of-location bales become null. */
function withLockedStatuses(
  requested: RequestedBale[],
  lockedRows: Array<{ id: number; status: string; erp_location_id: number | null }>,
  locationPolicy: OperationalLocationPolicy
): RequestedBale[] {
  const statusById = new Map(
    lockedRows
      .filter((row) => operationalLocationAllowed(locationPolicy, row.erp_location_id))
      .map((row) => [Number(row.id), row.status])
  );
  return requested.map((item) => {
    if (!item.bale) return item;
    const status = statusById.get(item.bale.id);
    return {
      ...item,
      bale:
        status === undefined || status === "LOST" ? null : { ...item.bale, status: status as typeof item.bale.status },
    };
  });
}

export function registerV5ContainerPlanBaleRoutes(app: Express): void {
  registerV5ContainerPlanBaleReadRoutes(app);

  // Assign scanned / selected bales to one container.
  app.post(
    "/api/factory/v5/container-plans/:planId/containers/:containerId/bales",
    requireAuth,
    validateRequest(assignBalesInput),
    async (req: Request, res: Response) => {
      const client = await pool.connect();
      try {
        const companyId = companyIdFor(req);
        const { params } = validatedInput(req, assignBalesInput);
        const planId = positiveInt(params.planId);
        const containerId = positiveInt(params.containerId);
        if (!companyId) return sendNoCompanySelected(res);
        if (!planId || !containerId) return res.status(400).json({ message: "Invalid plan or container id" });

        const auto = req.body?.auto === true;
        const { baleIds, baleCodes } = parseBaleAssignmentTokens({
          baleIds: req.body?.baleIds,
          baleCodes: req.body?.baleCodes,
        });
        const resolveBaleSelectionResult = resolveBaleSelection(auto, baleIds, baleCodes, res);
        if (resolveBaleSelectionResult !== undefined) return resolveBaleSelectionResult;

        const locationPolicy = await factoryOperationalLocationPolicy(req);
        if (locationPolicy.restricted && locationPolicy.allowedLocationId === null)
          return res.status(403).json({ message: BEIRUT_PORT_ONLY_MESSAGE });
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock($1, $2)", [731205, companyId]);

        const header = await loadPlanHeader(client, companyId, planId, true);
        if (!header) {
          await client.query("ROLLBACK");
          return res.status(404).json({ message: "Container plan not found" });
        }

        const containers = await loadAssignmentState(client, companyId, planId);
        const container = containers.find((entry) => entry.containerId === containerId);
        if (!container) {
          await client.query("ROLLBACK");
          return res.status(404).json({ message: "Container not found in this plan" });
        }
        if (container.isLocked) {
          await client.query("ROLLBACK");
          return res
            .status(409)
            .json({ message: "Locked containers cannot take new bales. Unlock the container first." });
        }

        const target = buildTarget(container);
        let requested: RequestedBale[];
        let assignedVia: "MANUAL" | "SCAN" | "AUTO";

        if (auto) {
          const needArticles = Array.from(target.plannedByArticle.keys());
          const candidateResult = await client.query<BaleLookupRow>(
            `SELECT fb.id, fb.bale_code, fb.reference_number, fb.article_code, fb.product_name,
                    fb.weight_kg, fb.status, NULL::int AS assigned_container_id,
                    NULL::text AS assigned_container_name
             FROM factory_bales fb
             LEFT JOIN factory_container_plan_bales cpb
               ON cpb.bale_id = fb.id AND cpb.company_id = fb.company_id
             WHERE fb.company_id = $1
               AND fb.deleted_at IS NULL
               AND fb.status = 'IN_STOCK'
               AND ($4::int IS NULL OR fb.erp_location_id = $4)
               AND cpb.id IS NULL
               AND fb.article_code = ANY($2::text[])
             ORDER BY fb.id
             LIMIT $3`,
            [companyId, needArticles, MAX_BALE_ASSIGNMENT_BATCH, locationPolicy.allowedLocationId]
          );
          const picked = selectAutoAssignmentBales(target, candidateResult.rows.map(toAssignableBale));
          requested = picked.map((bale) => ({ token: bale.baleCode, bale }));
          assignedVia = "AUTO";
        } else {
          const rows = await lookupBales(client, companyId, baleIds, baleCodes);
          requested = requestedFromLookup(rows, baleIds, baleCodes);
          const resolveBaleCodesIdsScan = () => (baleCodes.length > 0 && baleIds.length === 0 ? "SCAN" : "MANUAL");
          assignedVia = resolveBaleCodesIdsScan();
        }
        // Serialize assignment against missing-stock marking and recovery.
        const requestedIds = [...new Set(requested.flatMap((item) => (item.bale ? [item.bale.id] : [])))].sort(
          (a, b) => a - b
        );
        if (requestedIds.length) {
          const locked = await client.query<{ id: number; status: string; erp_location_id: number | null }>(
            "SELECT id, status, erp_location_id FROM factory_bales WHERE company_id = $1 AND id = ANY($2::int[]) AND deleted_at IS NULL ORDER BY id FOR UPDATE",
            [companyId, requestedIds]
          );
          requested = withLockedStatuses(requested, locked.rows, locationPolicy);
        }
        const decision = planBaleAssignment(target, requested);

        if (decision.accepted.length > 0) {
          // $1/$2 carry the actor for every row; each bale then contributes ten
          // positional parameters after them.
          const values: unknown[] = [req.session.userId || null, req.session.username || null];
          const tuples = decision.accepted.map((bale) => {
            const offset = values.length;
            values.push(
              companyId,
              planId,
              containerId,
              bale.id,
              bale.articleCode,
              bale.baleCode,
              bale.referenceNumber,
              bale.productName,
              bale.weightKg,
              assignedVia
            );
            const placeholders = Array.from({ length: 10 }, (_, index) => `$${offset + index + 1}`).join(", ");
            return `(${placeholders}, $1, $2, NOW(), NOW())`;
          });

          await client.query(
            `INSERT INTO factory_container_plan_bales
               (company_id, plan_id, plan_container_id, bale_id, article_code, bale_code,
                reference_number, product_name, weight_kg, assigned_via, assigned_by, assigned_by_name,
                created_at, updated_at)
             VALUES ${tuples.join(", ")}
             ON CONFLICT (company_id, bale_id) DO NOTHING`,
            values
          );

          await client.query(
            `UPDATE factory_container_plans SET revision = revision + 1, updated_at = NOW()
             WHERE id = $1 AND company_id = $2`,
            [planId, companyId]
          );
          await writeAssignmentAudit(client, req, companyId, planId, header.name, {
            assign: {
              containerId,
              assignedVia,
              accepted: decision.accepted.length,
              rejected: decision.rejected.length,
            },
          });
        }

        const after = await loadAssignmentState(client, companyId, planId);
        await client.query("COMMIT");

        return res.json({
          success: true,
          planId,
          containerId,
          assignedVia,
          assigned: decision.accepted.map((bale) => ({
            id: bale.id,
            baleCode: bale.baleCode,
            articleCode: bale.articleCode,
          })),
          rejected: decision.rejected,
          summary: buildPlanAssignmentSummary(after),
        });
      } catch (error: unknown) {
        await client.query("ROLLBACK").catch(() => undefined);
        logger.error("[V5] container plan bale assign error", { error });
        return sendHttpError(res, error);
      } finally {
        client.release();
      }
    }
  );

  return registerV5ContainerBaleRemovalRoutes(app);
}

function resolveBaleSelection(auto: boolean, baleIds: number[], baleCodes: string[], res: Response) {
  if (!auto && baleIds.length === 0 && baleCodes.length === 0) {
    return res.status(400).json({ message: "Scan or select at least one bale" });
  }
  if (baleIds.length + baleCodes.length > MAX_BALE_ASSIGNMENT_BATCH) {
    return res.status(400).json({ message: `Assign at most ${MAX_BALE_ASSIGNMENT_BATCH} bales in one request` });
  }
}
