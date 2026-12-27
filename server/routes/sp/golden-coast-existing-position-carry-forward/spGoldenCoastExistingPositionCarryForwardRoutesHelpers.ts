// Extracted from ./spGoldenCoastExistingPositionCarryForwardRoutes.ts
import type { Request } from "express";
import { sql } from "drizzle-orm";
import type { DatabaseTransaction } from "../../../services/sp/golden-coast-existing-position-carry-forward/spGoldenCoastExistingPositionCarryForwardHelpers";

export async function recordCarryForwardAudit(
  tx: DatabaseTransaction,
  req: Request,
  companyId: number,
  voucherId: number,
  replayed: boolean
): Promise<void> {
  await tx.execute(sql`
    INSERT INTO sp_audit_events(
      company_id, user_id, username, role, permission, action, method, path,
      entity_id, reason, confirmation, idempotency_key, status_code, request_body
    ) VALUES (
      ${companyId},
      ${req.user?.id ?? req.session.userId ?? null},
      ${req.session.username ?? null},
      ${req.user?.role ?? req.session.currentRole ?? null},
      'sp_migration',
      'EXISTING_POSITION_CARRY_FORWARD',
      'POST',
      ${req.originalUrl},
      ${String(voucherId)},
      ${String(req.body?.reason ?? "").trim() || null},
      ${String(req.body?.confirmation ?? "").trim() || null},
      ${String(req.header("Idempotency-Key") ?? req.body?.idempotencyKey ?? "").trim() || null},
      200,
      ${JSON.stringify({ replayed })}::jsonb
    )
  `);
}
