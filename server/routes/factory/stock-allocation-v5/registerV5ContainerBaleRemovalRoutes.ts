// Extracted from ./registerV5ContainerPlanBaleRoutes.ts
import type { Express, Request, Response } from "express";
import { companyIdFor, positiveInt } from "./container-plan-request";
import { pool } from "../../../db";
import { requireAuth } from "../../../auth";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { buildPlanAssignmentSummary, parseBaleAssignmentTokens } from "@shared/containerBaleAssignment";
import { writeAssignmentAudit } from "./container-plan-bales-data";
import {
  loadAssignmentState,
  loadPlanHeader,
} from "../../../services/factory/stock-allocation-v5/container-plan-bales-data";
import { z } from "zod";
import {
  emptyQuery,
  stringParam,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../../lib/validateRequest";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { lockCompanyWithClient } from "../../../lib/companyLocks";

export const containerParams = z.strictObject({ planId: stringParam, containerId: stringParam });

// parseBaleAssignmentTokens drops ids and codes it cannot use.
export const baleTokens = {
  baleIds: z.array(z.union([z.number(), z.string()])).optional(),
  baleCodes: z.array(z.union([z.string(), z.number()])).optional(),
};

const releaseBalesInput = {
  params: containerParams,
  query: emptyQuery,
  body: z.union([z.undefined(), z.strictObject({ all: z.boolean().optional(), ...baleTokens })]),
} satisfies RequestSchemas;

export function registerV5ContainerBaleRemovalRoutes(app: Express) {
  // Release bales from a container back into unassigned stock.
  app.delete(
    "/api/factory/v5/container-plans/:planId/containers/:containerId/bales",
    requireAuth,
    validateRequest(releaseBalesInput),
    async (req: Request, res: Response) => {
      const client = await pool.connect();
      try {
        const companyId = companyIdFor(req);
        const { params } = validatedInput(req, releaseBalesInput);
        const planId = positiveInt(params.planId);
        const containerId = positiveInt(params.containerId);
        if (!companyId) return sendNoCompanySelected(res);
        if (!planId || !containerId) return res.status(400).json({ message: "Invalid plan or container id" });

        const releaseAll = req.body?.all === true;
        const { baleIds, baleCodes } = parseBaleAssignmentTokens({
          baleIds: req.body?.baleIds,
          baleCodes: req.body?.baleCodes,
        });
        if (!releaseAll && baleIds.length === 0 && baleCodes.length === 0) {
          return res.status(400).json({ message: "Select at least one bale to release" });
        }

        await client.query("BEGIN");
        await lockCompanyWithClient(client, "containerPlanBales", companyId);

        const header = await loadPlanHeader(client, companyId, planId, true);
        if (!header) {
          await client.query("ROLLBACK");
          return res.status(404).json({ message: "Container plan not found" });
        }

        const containerResult = await client.query<{ id: number; name: string; is_locked: boolean }>(
          `SELECT id, name, is_locked
           FROM factory_container_plan_containers
           WHERE id = $1 AND plan_id = $2 AND company_id = $3
           FOR UPDATE`,
          [containerId, planId, companyId]
        );
        const container = containerResult.rows[0];
        if (!container) {
          await client.query("ROLLBACK");
          return res.status(404).json({ message: "Container not found in this plan" });
        }
        if (container.is_locked) {
          await client.query("ROLLBACK");
          return res
            .status(409)
            .json({ message: "Locked containers cannot release bales. Unlock the container first." });
        }

        const deleted = await client.query<{ id: number }>(
          `DELETE FROM factory_container_plan_bales
           WHERE company_id = $1
             AND plan_id = $2
             AND plan_container_id = $3
             AND ($4::boolean
                  OR bale_id = ANY($5::int[])
                  OR UPPER(bale_code) = ANY($6::text[])
                  OR UPPER(reference_number) = ANY($6::text[]))
           RETURNING id`,
          [companyId, planId, containerId, releaseAll, baleIds, baleCodes]
        );

        if (deleted.rows.length > 0) {
          await client.query(
            `UPDATE factory_container_plans SET revision = revision + 1, updated_at = NOW()
             WHERE id = $1 AND company_id = $2`,
            [planId, companyId]
          );
          await writeAssignmentAudit(client, req, companyId, planId, header.name, {
            release: { containerId, released: deleted.rows.length, all: releaseAll },
          });
        }

        const after = await loadAssignmentState(client, companyId, planId);
        await client.query("COMMIT");

        return res.json({
          success: true,
          planId,
          containerId,
          released: deleted.rows.length,
          summary: buildPlanAssignmentSummary(after),
        });
      } catch (error: unknown) {
        await client.query("ROLLBACK").catch(() => undefined);
        logger.error("[V5] container plan bale release error", { error });
        return sendHttpError(res, error);
      } finally {
        client.release();
      }
    }
  );
}
