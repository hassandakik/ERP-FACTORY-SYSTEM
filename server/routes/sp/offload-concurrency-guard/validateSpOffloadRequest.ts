// Extracted from ./spOffloadConcurrencyGuard.ts
import type { Request, Response } from "express";
import {
  buildSpOffloadChargeSignature,
  classifySpOffloadState,
  isCompatibleSpOffloadReplay,
  normalizeSpOffloadDate,
} from "../../../services/sp/spOffloadConcurrencyPolicy";
import type { PoolClient } from "pg";

export async function validateSpOffloadRequest(
  res: Response,
  release: (commit: boolean) => Promise<void>,
  client: PoolClient,
  containerId: number,
  companyId: number,
  locationId: number,
  req: Request
) {
  res.once("finish", () => void release(true));
  res.once("close", () => void release(false));

  const containerResult = await client.query<{ status: string }>(
    `SELECT status
       FROM sp_containers
       WHERE id = $1 AND company_id = $2
       LIMIT 1
       FOR KEY SHARE`,
    [containerId, companyId]
  );
  const container = containerResult.rows[0];
  if (!container) {
    res.status(404).json({ message: "Container not found" });
    return { done: true as const, value: undefined };
  }

  const locationResult = await client.query(
    `SELECT id
       FROM locations
       WHERE id = $1 AND company_id = $2 AND deleted_at IS NULL
       LIMIT 1
       FOR SHARE`,
    [locationId, companyId]
  );
  if (!locationResult.rows[0]) {
    res.status(400).json({ message: "Invalid location for this company" });
    return { done: true as const, value: undefined };
  }

  const existingResult = await client.query(
    `SELECT o.id,
              o.company_id AS "companyId",
              o.container_id AS "containerId",
              o.offload_date AS "offloadDate",
              to_char(o.offload_date, 'YYYY-MM-DD') AS "replayDay",
              o.total_qty AS "totalQty",
              o.total_base_cost_usd AS "totalBaseCostUsd",
              o.total_landed_cost_usd AS "totalLandedCostUsd",
              o.total_final_cost_usd AS "totalFinalCostUsd",
              o.voucher_id_reversal AS "voucherIdReversal",
              o.voucher_id_stock AS "voucherIdStock",
              o.created_at AS "createdAt",
              (SELECT sm.location_id
               FROM sp_stock_movements sm
               WHERE sm.offload_id = o.id
               ORDER BY sm.id
               LIMIT 1) AS "locationId"
       FROM sp_offloads o
       WHERE o.container_id = $1 AND o.company_id = $2
       ORDER BY o.id DESC
       LIMIT 1`,
    [containerId, companyId]
  );
  const existingOffload = existingResult.rows[0] ?? null;

  let existingChargeSignature = buildSpOffloadChargeSignature([]);
  if (existingOffload) {
    const existingCharges = await client.query(
      `SELECT charge_type AS "chargeType",
                description,
                amount_usd AS "amountUsd",
                prepaid_charge_id AS "prepaidChargeId",
                credit_ledger_account_id AS "creditLedgerAccountId",
                credit_bank_account_id AS "creditBankAccountId"
         FROM sp_offload_charges
         WHERE offload_id = $1 AND company_id = $2`,
      [existingOffload.id, companyId]
    );
    existingChargeSignature = buildSpOffloadChargeSignature(existingCharges.rows);
  }

  const requestedCharges = Array.isArray(req.body?.chargeLines) ? req.body.chargeLines : [];
  const requestedLandedTotal = sumRequestedCharges(requestedCharges);
  const replayCompatible = existingOffload
    ? isCompatibleSpOffloadReplay(
        {
          offloadDate: normalizeSpOffloadDate(existingOffload.replayDay),
          locationId: Number(existingOffload.locationId),
          totalLandedCostUsd: Number(existingOffload.totalLandedCostUsd ?? 0),
          chargeSignature: existingChargeSignature,
        },
        {
          offloadDate: normalizeSpOffloadDate(req.body?.offloadDate),
          locationId,
          totalLandedCostUsd: requestedLandedTotal,
          chargeSignature: buildSpOffloadChargeSignature(requestedCharges),
        }
      )
    : false;
  const decision = classifySpOffloadState(container.status, Boolean(existingOffload), replayCompatible);

  if (decision === "replay") {
    const { locationId: _locationId, replayDay: _replayDay, ...responseOffload } = existingOffload;
    res.setHeader("X-Idempotent-Replay", "true");
    res.json(responseOffload);
    return { done: true as const, value: undefined };
  }
  if (decision === "conflict") {
    res.status(409).json({
      code: "SP_OFFLOAD_REPLAY_MISMATCH",
      message: "This container is already offloaded with different date, location, or charge allocation.",
    });
    return { done: true as const, value: undefined };
  }
  if (decision === "reject") {
    res.status(409).json({
      code: "SP_CONTAINER_NOT_OPEN",
      message: "Container is not open and has no completed offload to replay.",
    });
    return { done: true as const, value: undefined };
  }

  const requiredSubTypes = ["sp_goods_otw", "sp_otw_clearing", "sp_stock", "sp_cost_clearing"];
  if (requestedCharges.some((charge: Record<string, unknown>) => charge?.chargeType === "prepaid_used")) {
    requiredSubTypes.push("sp_prepaid");
  }
  if (requestedCharges.some((charge: Record<string, unknown>) => charge?.chargeType === "parent_agent")) {
    requiredSubTypes.push("sp_prepaid_expenses");
  }

  const controlAccounts = await client.query<{ sub_type: string }>(
    `SELECT sub_type
       FROM ledger_accounts
       WHERE company_id = $1
         AND sub_type = ANY($2::text[])
         AND deleted_at IS NULL
       ORDER BY sub_type
       FOR SHARE`,
    [companyId, requiredSubTypes]
  );
  const foundSubTypes = new Set(controlAccounts.rows.map((row) => row.sub_type));
  const missingSubTypes = requiredSubTypes.filter((subType) => !foundSubTypes.has(subType));
  if (missingSubTypes.length > 0) {
    res.status(400).json({
      message: `SP accounts not configured: ${missingSubTypes.join(", ")}. Run setup first.`,
    });
    return { done: true as const, value: undefined };
  }
  return { done: false as const, requestedCharges };
}

function sumRequestedCharges(requestedCharges: Record<string, unknown>[]) {
  return requestedCharges.reduce(
    (sum: number, charge: Record<string, unknown>) =>
      sum + (Number.isFinite(Number(charge?.amountUsd)) ? Number(charge.amountUsd) : 0),
    0
  );
}
