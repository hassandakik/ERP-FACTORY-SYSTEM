/**
 * GIT routes - Per-agent notes, manual adjustments and prepaid balances.
 *
 * Registered by ./index.ts in the same order as the original single file;
 * Express resolves first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { requireAuth, requireRole } from "../../auth";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { sql } from "drizzle-orm";
import { resultRows } from "../../lib/queryResult";
import { parseMoneyInput } from "../../lib/money";
import { sqlArray } from "../../lib/sqlArray";
import {
  registerGitAgentNoteAdjustmentRoutes,
  pathCompanyId,
  agentParams,
  idOrText,
} from "./registerGitAgentNoteAdjustmentRoutes";

const setAllPrepaidInput = {
  params: agentParams,
  query: emptyQuery,
  body: z.strictObject({ containerIds: z.array(idOrText).nullable().optional() }),
} satisfies RequestSchemas;

const replacePrepaidInput = {
  params: agentParams,
  query: emptyQuery,
  // The handler keeps its "oldContainerId and newContainerId are required." check.
  body: z.strictObject({
    oldContainerId: idOrText.nullable().optional(),
    newContainerId: idOrText.nullable().optional(),
    confirmDifferentAmount: z.boolean().optional(),
  }),
} satisfies RequestSchemas;

export function registerGitAgentRoutes(app: Express) {
  registerGitAgentNoteAdjustmentRoutes(app);

  // ── Agent prepaid transit designations ─────────────────────────────────────
  // Containers in transit that have been paid in advance for this agent.
  // Stored in git_prepaid_designations (DB-backed, shared across all users).
  // A container must only appear in ONE status section at a time.

  app.get("/api/git/agent-prepaid/:companyId/:agentName", requireAuth, async (req, res) => {
    try {
      const companyId = pathCompanyId(req, res);
      if (companyId === null) return;
      const agentName = req.params.agentName;
      const result = await db.execute(
        sql`SELECT container_id FROM git_prepaid_designations
            WHERE company_id = ${companyId} AND agent_name = ${agentName}
            ORDER BY created_at ASC`
      );
      res.json({ designations: result.rows.map((r) => ({ containerId: r.container_id })) });
    } catch (err: unknown) {
      res.status(500).json({ message: getErrorMessage(err) });
    }
  });

  // Atomically replace the full designation list (used for add/remove operations).
  app.post(
    "/api/git/agent-prepaid/:companyId/:agentName/set-all",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(setAllPrepaidInput),
    async (req, res) => {
      try {
        const companyId = pathCompanyId(req, res);
        if (companyId === null) return;
        const agentName = req.params.agentName;
        const containerIds: number[] = (req.body.containerIds ?? []).map(Number).filter((n: number) => !isNaN(n));
        const userId = (req as { user: { id: unknown } }).user?.id ?? null;
        // Only this company's containers may be designated.
        if (containerIds.length > 0) {
          const owned = await db.execute(
            sql`SELECT id FROM containers WHERE company_id = ${companyId} AND id = ANY(${sqlArray(containerIds)})`
          );
          const ownedIds = new Set(resultRows<{ id: number }>(owned).map((r) => Number(r.id)));
          const missing = containerIds.filter((cid) => !ownedIds.has(cid));
          if (missing.length > 0) {
            return res.status(404).json({ message: `Container(s) not found: ${missing.join(", ")}.` });
          }
        }
        // Enforce uniqueness: no container can be prepaid for two agents at once for same company.
        // We simply replace the list for this agent atomically.
        await db.execute(
          sql`DELETE FROM git_prepaid_designations WHERE company_id = ${companyId} AND agent_name = ${agentName}`
        );
        for (const cid of containerIds) {
          await db.execute(
            sql`INSERT INTO git_prepaid_designations (company_id, agent_name, container_id, designated_by)
              VALUES (${companyId}, ${agentName}, ${cid}, ${userId})
              ON CONFLICT (company_id, agent_name, container_id) DO NOTHING`
          );
        }
        res.json({ ok: true, count: containerIds.length });
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );

  // Replace one PREPAID_IN_TRANSIT container with an IN_TRANSIT_UNPAID one.
  // The payment allocation moves to the new container; no payment is created.
  app.post(
    "/api/git/agent-prepaid/:companyId/:agentName/replace",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(replacePrepaidInput),
    async (req, res) => {
      try {
        const companyId = pathCompanyId(req, res);
        if (companyId === null) return;
        const agentName = req.params.agentName;
        const { oldContainerId, newContainerId, confirmDifferentAmount } = req.body;
        const userId = (req as { user: { id: unknown } }).user?.id ?? null;

        if (!oldContainerId || !newContainerId) {
          return res.status(400).json({ message: "oldContainerId and newContainerId are required." });
        }
        if (oldContainerId === newContainerId) {
          return res.status(400).json({ message: "Old and new containers must be different." });
        }

        // Look up container details (this company's containers only)
        const cResult = await db.execute(
          sql`SELECT id, container_number, duty_fee FROM containers
            WHERE company_id = ${companyId} AND id IN (${oldContainerId}, ${newContainerId})`
        );
        const rows = resultRows<{ id: number; container_number: string; duty_fee: string | null }>(cResult);
        const oldC = rows.find((r) => r.id === oldContainerId || r.id === Number(oldContainerId));
        const newC = rows.find((r) => r.id === newContainerId || r.id === Number(newContainerId));

        if (!oldC) return res.status(404).json({ message: `Old container (id ${oldContainerId}) not found.` });
        if (!newC) return res.status(404).json({ message: `New container (id ${newContainerId}) not found.` });

        // Verify old is currently designated
        const existing = await db.execute(
          sql`SELECT container_id FROM git_prepaid_designations
            WHERE company_id = ${companyId} AND agent_name = ${agentName} AND container_id = ${Number(oldContainerId)}`
        );
        if (existing.rows.length === 0) {
          return res.status(409).json({
            message: `Container ${oldC.container_number} is not currently designated as prepaid for this agent.`,
          });
        }
        // Both duty fees must be real amounts: a missing one would make the
        // mismatch check below compare NaN (never "different") and log NaN.
        const resolveOldAmount = () => parseMoneyInput(oldC.duty_fee ?? "")?.toNumber() ?? NaN;
        const oldAmount = resolveOldAmount();
        const newAmount = parseMoneyInput(newC.duty_fee ?? "")?.toNumber() ?? NaN;
        if (!Number.isFinite(oldAmount)) {
          return res.status(400).json({ message: `Container ${oldC.container_number} has no valid duty fee.` });
        }
        if (!Number.isFinite(newAmount)) {
          return res.status(400).json({ message: `Container ${newC.container_number} has no valid duty fee.` });
        }

        // Warn on mismatched duty amounts
        const amountsDiffer = Math.abs(oldAmount - newAmount) > 0.01;
        if (amountsDiffer && !confirmDifferentAmount) {
          return res.status(409).json({
            message: "Duty amounts differ between the two containers.",
            oldAmount,
            newAmount,
            requiresConfirmation: true,
          });
        }

        // Perform the swap
        await db.execute(
          sql`DELETE FROM git_prepaid_designations
            WHERE company_id = ${companyId} AND agent_name = ${agentName} AND container_id = ${Number(oldContainerId)}`
        );
        await db.execute(
          sql`INSERT INTO git_prepaid_designations (company_id, agent_name, container_id, designated_by)
            VALUES (${companyId}, ${agentName}, ${Number(newContainerId)}, ${userId})
            ON CONFLICT (company_id, agent_name, container_id) DO NOTHING`
        );

        // Log the activity
        await db.execute(
          sql`INSERT INTO git_prepaid_activity_log
              (company_id, agent_name, action, old_container_id, new_container_id,
               old_container_number, new_container_number, amount, performed_by)
            VALUES
              (${companyId}, ${agentName}, 'replace',
               ${Number(oldContainerId)}, ${Number(newContainerId)},
               ${oldC.container_number}, ${newC.container_number},
               ${newAmount}, ${userId})`
        );

        res.json({
          ok: true,
          replaced: { from: oldC.container_number, to: newC.container_number },
        });
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );
}
