// Extracted from ./gitAgentRoutes.ts
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { db } from "../../db";
import { requireAuth, requireRole } from "../../auth";
import { z } from "zod";
import { emptyBody, emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { sql } from "drizzle-orm";
import { resultRows } from "../../lib/queryResult";
import { parseMoneyInput, toMoney } from "../../lib/money";
import type { GitAgentAdjustmentRow, GitAgentAdjustment } from "./gitAgentRoutesTypes";
import { requestedSessionCompanyId } from "../helpers/requestedSessionCompanyId";

/**
 * The session company named by the `:companyId` path parameter, or null after
 * answering 404: another company's id, or a non-canonical alias of the session
 * company's id ("120e-1"), is answered like a missing company.
 */
export function pathCompanyId(req: Request, res: Response): number | null {
  const companyId = requestedSessionCompanyId(req, req.params.companyId, { required: true });
  if (companyId === null) res.status(404).json({ message: "Company not found" });
  return companyId;
}

// The handlers resolve companyId through pathCompanyId and parse id themselves.
export const agentParams = z.strictObject({ companyId: stringParam, agentName: stringParam });

export const idOrText = z.union([z.number(), z.string()]);

const agentNoteInput = {
  params: agentParams,
  query: emptyQuery,
  body: z.strictObject({ note: z.string().nullable().optional() }),
} satisfies RequestSchemas;

const createAdjustmentInput = {
  params: agentParams,
  query: emptyQuery,
  // The handler keeps its description / amount / type checks and messages.
  body: z.strictObject({
    description: z.string().nullable().optional(),
    amount: idOrText.nullable().optional(),
    type: z.string().optional(),
  }),
} satisfies RequestSchemas;

const deleteAdjustmentInput = {
  params: z.strictObject({ companyId: stringParam, agentName: stringParam, id: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

export function registerGitAgentNoteAdjustmentRoutes(app: Express) {
  // ── Agent notes (per-company, per-agent, shared across all users) ─────────
  app.get("/api/git/agent-note/:companyId/:agentName", requireAuth, async (req, res) => {
    try {
      const companyId = pathCompanyId(req, res);
      if (companyId === null) return;
      const agentName = req.params.agentName;
      const row = await db.execute(
        sql`SELECT note FROM git_agent_notes WHERE company_id = ${companyId} AND agent_name = ${agentName} LIMIT 1`
      );
      const note = (row.rows[0] as { note: unknown })?.note ?? "";
      res.json({ note });
    } catch (err: unknown) {
      res.status(500).json({ message: getErrorMessage(err) });
    }
  });

  app.put(
    "/api/git/agent-note/:companyId/:agentName",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(agentNoteInput),
    async (req, res) => {
      try {
        const companyId = pathCompanyId(req, res);
        if (companyId === null) return;
        const agentName = req.params.agentName;
        const note: string = (req.body.note ?? "").trim();
        await db.execute(
          sql`INSERT INTO git_agent_notes (company_id, agent_name, note, updated_at)
            VALUES (${companyId}, ${agentName}, ${note}, now())
            ON CONFLICT (company_id, agent_name) DO UPDATE SET note = ${note}, updated_at = now()`
        );
        res.json({ ok: true, note });
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );

  // ── Bulk fetch: all notes for a company (one round-trip) ─────────────────
  app.get("/api/git/agent-notes-bulk/:companyId", requireAuth, async (req, res) => {
    try {
      const companyId = pathCompanyId(req, res);
      if (companyId === null) return;
      const rows = await db.execute(sql`SELECT agent_name, note FROM git_agent_notes WHERE company_id = ${companyId}`);
      res.json({ notes: rows.rows.map((r) => ({ agentName: r.agent_name, note: r.note ?? "" })) });
    } catch (err: unknown) {
      res.status(500).json({ message: getErrorMessage(err) });
    }
  });

  // ── Bulk fetch: all adjustments for a company (one round-trip) ────────────
  app.get("/api/git/agent-adjustments-bulk/:companyId", requireAuth, async (req, res) => {
    try {
      const companyId = pathCompanyId(req, res);
      if (companyId === null) return;
      const result = await db.execute(
        sql`SELECT agent_name, id, description, amount, type, created_at
            FROM git_agent_adjustments
            WHERE company_id = ${companyId}
            ORDER BY created_at ASC`
      );
      const byAgent: Record<string, GitAgentAdjustment[]> = {};
      for (const r of resultRows<GitAgentAdjustmentRow>(result)) {
        const agentName = r.agent_name ?? "";
        if (!byAgent[agentName]) byAgent[agentName] = [];
        byAgent[agentName].push({
          id: r.id,
          description: r.description,
          amount: toMoney(r.amount).toNumber(),
          type: r.type,
          createdAt: r.created_at,
        });
      }
      res.json({ byAgent });
    } catch (err: unknown) {
      res.status(500).json({ message: getErrorMessage(err) });
    }
  });

  // ── Agent manual adjustment entries (per-company, per-agent) ──────────────
  app.get("/api/git/agent-adjustments/:companyId/:agentName", requireAuth, async (req, res) => {
    try {
      const companyId = pathCompanyId(req, res);
      if (companyId === null) return;
      const agentName = req.params.agentName;
      const result = await db.execute(
        sql`SELECT id, description, amount, type, created_at
            FROM git_agent_adjustments
            WHERE company_id = ${companyId} AND agent_name = ${agentName}
            ORDER BY created_at ASC`
      );
      const rows = resultRows<GitAgentAdjustmentRow>(result);
      res.json(
        rows.map((r) => ({
          id: r.id,
          description: r.description,
          amount: toMoney(r.amount).toNumber(),
          type: r.type,
          createdAt: r.created_at,
        }))
      );
    } catch (err: unknown) {
      res.status(500).json({ message: getErrorMessage(err) });
    }
  });

  app.post(
    "/api/git/agent-adjustments/:companyId/:agentName",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(createAdjustmentInput),
    async (req, res) => {
      try {
        const companyId = pathCompanyId(req, res);
        if (companyId === null) return;
        const agentName = req.params.agentName;
        const description: string = (req.body.description ?? "").trim();
        const amount = parseMoneyInput(req.body.amount)?.toNumber() ?? NaN;
        const type: string = req.body.type;
        if (!description) return res.status(400).json({ message: "Description is required." });
        if (isNaN(amount) || amount <= 0) return res.status(400).json({ message: "Amount must be a positive number." });
        if (!["debit", "credit"].includes(type))
          return res.status(400).json({ message: "Type must be 'debit' or 'credit'." });
        const result = await db.execute<{
          id: unknown;
          description: unknown;
          amount: string;
          type: unknown;
          created_at: unknown;
        }>(
          sql`INSERT INTO git_agent_adjustments (company_id, agent_name, description, amount, type)
            VALUES (${companyId}, ${agentName}, ${description}, ${amount}, ${type})
            RETURNING id, description, amount, type, created_at`
        );
        const r = result.rows[0];
        res.json({
          id: r.id,
          description: r.description,
          amount: toMoney(r.amount).toNumber(),
          type: r.type,
          createdAt: r.created_at,
        });
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );

  app.delete(
    "/api/git/agent-adjustments/:companyId/:agentName/:id",
    requireAuth,
    requireRole("Admin", "Owner"),
    validateRequest(deleteAdjustmentInput),
    async (req, res) => {
      try {
        const companyId = pathCompanyId(req, res);
        if (companyId === null) return;
        const agentName = req.params.agentName;
        const id = parseInt(req.params.id, 10);
        await db.execute(
          sql`DELETE FROM git_agent_adjustments
            WHERE id = ${id} AND company_id = ${companyId} AND agent_name = ${agentName}`
        );
        res.json({ ok: true });
      } catch (err: unknown) {
        res.status(500).json({ message: getErrorMessage(err) });
      }
    }
  );
}
