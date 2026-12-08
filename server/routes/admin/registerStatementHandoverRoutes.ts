import type { Express, Request, Response } from "express";
import { and, desc, eq } from "drizzle-orm";
import { accountStatementHandovers } from "@shared/schema";
import { db } from "../../db";
import { requireAuth, requireRole } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { withTradeScope } from "../../services/intercompany/tradeSync";
import { IntercompanyEditError } from "../../services/intercompany/tradeSyncLoadTradeTx";
import { previewStatementHandoverTx } from "../../services/accounting/accountMigration/statementHandoverPreview";
import { executeStatementHandoverTx } from "../../services/accounting/accountMigration/statementHandoverExecute";
import {
  executeStatementHandoverInput,
  listStatementHandoversInput,
  previewStatementHandoverInput,
} from "./accountMigrationWriteSchemas";
import {
  applyAccountMigrationDatabaseScope,
  lockCompanies,
  resolveAccountMigrationDatabaseScope,
  respondWithError,
  type AccountMigrationFailureStage,
} from "./registerAccountMigrationPendingRoutes";

type Body = { srcCompanyId: number; destCompanyId: number; accountId: number };

/**
 * Audited statement handover: the account keeps its protected history in the
 * source company and the destination receives a mirrored statement on a
 * successor account. Admin/Developer only; posting requires the digest of the
 * preview the operator reviewed, so a changed scope is never posted.
 */
/** Runs work in one transaction scoped to both companies of a handover. */
export async function runHandoverScoped<T>(req: Request, pair: { srcCompanyId: number; destCompanyId: number }, work: Parameters<typeof db.transaction<T>>[0]) {
  const scope = await resolveAccountMigrationDatabaseScope(req, pair.srcCompanyId, pair.destCompanyId);
  const identity = {
    initiatingCompanyId: scope.activeCompanyId,
    actorUserId: String(req.session.userId),
    actorRole: String(req.session.currentRole ?? ""),
  };
  return withTradeScope(identity, [pair.srcCompanyId, pair.destCompanyId], () =>
    db.transaction(async (tx) => {
      await applyAccountMigrationDatabaseScope(tx, scope);
      await lockCompanies(tx, pair.srcCompanyId, pair.destCompanyId);
      return work(tx);
    })
  );
}

export function failHandover(res: Response, error: unknown, stage: AccountMigrationFailureStage) {
  return error instanceof IntercompanyEditError
    ? res.status(error.status).json({ message: error.message, code: error.code })
    : respondWithError(res, error, stage);
}

export function registerStatementHandoverRoutes(app: Express) {
  const run = runHandoverScoped;
  const fail = failHandover;

  app.post(
    "/api/admin/account-migration/statement-handover/preview",
    requireAuth,
    requireRole("Admin", "Developer"),
    validateRequest(previewStatementHandoverInput),
    async (req: Request, res: Response) => {
      const body = req.body as Body;
      try {
        const preview = await run(req, body, (tx) =>
          previewStatementHandoverTx(tx, { sourceCompanyId: body.srcCompanyId, destinationCompanyId: body.destCompanyId, accountId: body.accountId })
        );
        return res.json({ digest: preview.digest, ...preview.data, lineCount: preview.lines.length });
      } catch (error) {
        return fail(res, error, "statement-handover-preview");
      }
    }
  );

  app.post(
    "/api/admin/account-migration/statement-handover/execute",
    requireAuth,
    requireRole("Admin", "Developer"),
    validateRequest(executeStatementHandoverInput),
    async (req: Request, res: Response) => {
      const body = req.body as Body & { expectedDigest: string };
      try {
        const receipt = await run(req, body, (tx) =>
          executeStatementHandoverTx(
            tx,
            { sourceCompanyId: body.srcCompanyId, destinationCompanyId: body.destCompanyId, accountId: body.accountId, expectedDigest: body.expectedDigest },
            { userId: String(req.session.userId), username: String(req.session.username ?? "") }
          )
        );
        return res.json(receipt);
      } catch (error) {
        return fail(res, error, "statement-handover-execute");
      }
    }
  );

  // Read back receipts (for example after a timed-out execute) before retrying.
  app.get(
    "/api/admin/account-migration/statement-handover/receipts",
    requireAuth,
    requireRole("Admin", "Developer"),
    validateRequest(listStatementHandoversInput),
    async (req: Request, res: Response) => {
      const query = req.query as unknown as { srcCompanyId: number; destCompanyId: number };
      const body = { srcCompanyId: Number(query.srcCompanyId), destCompanyId: Number(query.destCompanyId), accountId: 0 };
      try {
        const rows = await run(req, body, (tx) =>
          tx
            .select({
              id: accountStatementHandovers.id,
              originalAccountId: accountStatementHandovers.originalAccountId,
              successorAccountId: accountStatementHandovers.successorAccountId,
              originalCustomerId: accountStatementHandovers.originalCustomerId,
              successorCustomerId: accountStatementHandovers.successorCustomerId,
              reviewDigest: accountStatementHandovers.reviewDigest,
              handoverDate: accountStatementHandovers.handoverDate,
              createdAt: accountStatementHandovers.createdAt,
            })
            .from(accountStatementHandovers)
            .where(and(eq(accountStatementHandovers.sourceCompanyId, body.srcCompanyId), eq(accountStatementHandovers.destinationCompanyId, body.destCompanyId)))
            .orderBy(desc(accountStatementHandovers.id))
        );
        return res.json(rows);
      } catch (error) {
        return fail(res, error, "statement-handover-preview");
      }
    }
  );
}
