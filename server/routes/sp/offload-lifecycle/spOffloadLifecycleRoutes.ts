import type { Express, Request, Response } from "express";
import { and, eq, sql } from "drizzle-orm";
import { spContainers, spOffloadCharges, spStockMovements } from "@shared/schema";
import { requireAuth, requireRole } from "../../../auth";
import { db, type RawQueryRow, type DbTransaction } from "../../../db";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { adjustSpInventoryAtomic, respondToSpInventoryIntegrityError } from "../../../services/sp/spInventoryIntegrity";
import {
  appendSpLifecycleNote,
  normalizeSpLifecycleReason,
  respondToSpLifecycleError,
  SpLifecycleError,
} from "../../../services/sp/spLifecyclePolicy";
import {
  loadGoldenCoastReversalJournal,
  reverseGoldenCoastJournal,
  reverseGoldenCoastStock,
} from "../../../services/sp/golden-coast-offload/reverseGoldenCoastOffload";
import { actorFromRequest, respondKnownError } from "../spGoldenCoastRouteSupport";
import { requireSpCompany } from "../spHelpers";
import { validateRequest, validatedInput } from "../../../lib/validateRequest";
import { reverseSpOffloadInput } from "../request-schemas/spOffloadRequestSchemas";
import {
  createExactVoucherReversal,
  lifecycleDate,
  loadSpOffloadMovementsForReversal,
  loadSpLifecycleIntegrityReport,
} from "./spOffloadLifecycleRoutesHelpers";

/**
 * Raw rows read by the Supplier Partner offload lifecycle.
 *
 * These queries use `SELECT *`, so each interface names only the columns this
 * module actually reads. `numeric` columns arrive as decimal strings and are
 * declared as such rather than assumed to be numbers.
 */
interface SpOffloadRow {
  id: number;
  container_id: number;
  created_at: Date;
  voucher_id_stock: number | null;
  voucher_id_reversal: number | null;
}

interface SpContainerRow {
  id: number;
  status: string;
  notes: string | null;
}

interface SpPrepaidChargeRow {
  id: number;
  amount_used_usd: string | null;
}

interface VoucherIdRow {
  id: number;
  company_id: number;
}

/** Gives back what the offload used of each prepaid charge, and returns the offload's charges. */
async function restorePrepaidChargesTx(tx: DbTransaction, companyId: number, offloadId: number) {
  const charges = await tx
    .select()
    .from(spOffloadCharges)
    .where(and(eq(spOffloadCharges.companyId, companyId), eq(spOffloadCharges.offloadId, offloadId)));
  for (const charge of charges) {
    const matchesChargePrepaidUsedCharge = () => charge.chargeType !== "prepaid_used" || !charge.prepaidChargeId;
    if (matchesChargePrepaidUsedCharge()) continue;
    const [prepaid] = (
      await tx.execute<RawQueryRow<SpPrepaidChargeRow>>(sql`
              SELECT * FROM sp_prepaid_charges
              WHERE id = ${charge.prepaidChargeId} AND company_id = ${companyId}
              FOR UPDATE
            `)
    ).rows;
    const hasPrepaidChargePrepaidCharge = () =>
      !prepaid || Number(prepaid.amount_used_usd ?? 0) + 0.0001 < Number(charge.amountUsd ?? 0);
    if (hasPrepaidChargePrepaidCharge()) {
      throw new SpLifecycleError(
        `Prepaid charge #${charge.prepaidChargeId} cannot be restored exactly.`,
        "SP_LIFECYCLE_CONFLICT",
        409
      );
    }
    await tx.execute(sql`
              UPDATE sp_prepaid_charges
              SET amount_used_usd = amount_used_usd - ${Number(charge.amountUsd ?? 0)}
              WHERE id = ${charge.prepaidChargeId} AND company_id = ${companyId}
            `);
  }
  return charges;
}

export function registerSpOffloadLifecycleRoutes(app: Express): void {
  app.post(
    "/api/sp/offloads/:id/reverse",
    requireAuth,
    requireRole("Admin"),
    validateRequest(reverseSpOffloadInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = await requireSpCompany(req, res);
        if (!companyId) return;

        const offloadId = validatedInput(req, reverseSpOffloadInput).params.id;

        const reason = normalizeSpLifecycleReason(req.body?.reason, "reverse this Supplier Partner offload");
        const reversalDate = lifecycleDate(req.body?.reversalDate);

        const result = await db.transaction(async (tx) => {
          // Serialize with Phase 8 offload/reoffload before acquiring document locks.
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`golden-coast-phase8:${companyId}`}))`);
          const [offload] = (
            await tx.execute<RawQueryRow<SpOffloadRow>>(sql`
            SELECT * FROM sp_offloads
            WHERE id = ${offloadId} AND company_id = ${companyId}
            FOR UPDATE
          `)
          ).rows;
          if (!offload) {
            throw new SpLifecycleError("Supplier Partner offload not found.", "SP_LIFECYCLE_CONFLICT", 404);
          }

          const [duplicate] = (
            await tx.execute<RawQueryRow<{ id: number }>>(sql`
            SELECT id FROM sp_offload_reversals WHERE company_id = ${companyId} AND offload_id = ${offloadId} FOR UPDATE
          `)
          ).rows;
          if (duplicate) {
            throw new SpLifecycleError("This offload has already been reversed.", "SP_LIFECYCLE_ALREADY_DONE", 409);
          }

          const [container] = (
            await tx.execute<RawQueryRow<SpContainerRow>>(sql`
            SELECT * FROM sp_containers
            WHERE id = ${offload.container_id} AND company_id = ${companyId}
            FOR UPDATE
          `)
          ).rows;
          validateOffloadedContainer(container);

          const movements = await loadSpOffloadMovementsForReversal(tx, { companyId, offloadId, offload });
          for (const movement of movements) {
            const resolveMovementQty = () => movement.qtyIn ?? 0;
            const qtyIn = Number(resolveMovementQty());
            const qtyRemaining = Number(movement.qtyRemaining ?? 0);
            if (Math.abs(qtyIn - qtyRemaining) > 0.0001) {
              throw new SpLifecycleError(
                `Stock lot #${movement.id} has been consumed. Reverse its Supplier Partner sales before reversing the offload.`,
                "SP_LIFECYCLE_CONFLICT",
                409
              );
            }
          }

          const gcJournal = await loadGoldenCoastReversalJournal(tx, companyId, offload, movements);
          const charges = await restorePrepaidChargesTx(tx, companyId, offloadId);

          const originalVoucherIds: number[] = [
            Number(offload.voucher_id_reversal),
            Number(offload.voucher_id_stock),
          ].filter((id) => Number.isInteger(id) && id > 0);

          // Phase 8 charges are entirely in its own journal; do not match unrelated legacy agent vouchers.
          const parentVouchers = gcJournal
            ? []
            : (
                await tx.execute<RawQueryRow<VoucherIdRow>>(sql`
            SELECT id, company_id
            FROM vouchers
            WHERE source_module = 'SP'
              AND voucher_number LIKE ${`SP-AGENT-${offload.container_id}-%`}
              AND deleted_at IS NULL
              AND created_at >= ${offload.created_at}
            ORDER BY id
            FOR UPDATE
          `)
              ).rows;

          const reversalVoucherIds: number[] = [];
          if (gcJournal) {
            reversalVoucherIds.push(
              await reverseGoldenCoastJournal(tx, {
                companyId,
                offloadId,
                voucher: gcJournal,
                reversalDate,
                reason,
                actor: actorFromRequest(req),
              })
            );
            await reverseGoldenCoastStock(tx, {
              companyId,
              offloadId,
              voucherId: gcJournal.id,
              reason,
              lots: movements,
            });
          }
          for (const originalVoucherId of gcJournal ? [] : originalVoucherIds) {
            reversalVoucherIds.push(
              await createExactVoucherReversal(tx, {
                companyId,
                originalVoucherId,
                reversalDate,
                numberPrefix: "SP-OFFLOAD-REV",
                description: `Supplier Partner offload #${offloadId} reversal — ${reason}`,
              })
            );
          }
          for (const parentVoucher of parentVouchers) {
            originalVoucherIds.push(Number(parentVoucher.id));
            reversalVoucherIds.push(
              await createExactVoucherReversal(tx, {
                companyId: Number(parentVoucher.company_id),
                originalVoucherId: Number(parentVoucher.id),
                reversalDate,
                numberPrefix: "SP-AGENT-REV",
                description: `Supplier Partner parent-agent offload #${offloadId} reversal — ${reason}`,
              })
            );
          }

          for (const movement of movements) {
            if (!gcJournal)
              await adjustSpInventoryAtomic(tx, {
                companyId,
                locationId: Number(movement.locationId),
                stockItemId: movement.stockItemId,
                deltaQty: -Number(movement.qtyIn),
                incomingRate: Number(movement.finalUnitCostUsd),
                context: `SP offload reversal #${offloadId} lot #${movement.id}`,
                sourceVoucherType: "SP_OFFLOAD_REVERSAL",
                sourceVoucherId: offloadId,
              });
            await tx
              .update(spStockMovements)
              .set({ qtyRemaining: "0", sourceType: "offload_reversed" })
              .where(and(eq(spStockMovements.id, movement.id), eq(spStockMovements.companyId, companyId)));
          }

          const notes = getNotes(container, reason, req, reversalDate);
          await tx
            .update(spContainers)
            .set({ status: "open", notes })
            .where(and(eq(spContainers.id, offload.container_id), eq(spContainers.companyId, companyId)));

          const snapshot = {
            offload,
            movements,
            charges,
            parentVoucherIds: parentVouchers.map((voucher) => Number(voucher.id)),
          };
          const resolveUserUsernameSession = () => req.user?.username ?? req.session?.username ?? null;
          const [reversalRow] = (
            await tx.execute<RawQueryRow<Record<string, unknown>>>(sql`
            INSERT INTO sp_offload_reversals (
              company_id, container_id, offload_id, reversal_date, reason, reversed_by,
              voucher_ids_original, voucher_ids_reversal, snapshot
            ) VALUES (
              ${companyId}, ${offload.container_id}, ${offloadId}, ${reversalDate}, ${reason},
              ${resolveUserUsernameSession()},
              ${JSON.stringify(originalVoucherIds)}::jsonb,
              ${JSON.stringify(reversalVoucherIds)}::jsonb,
              ${JSON.stringify(snapshot)}::jsonb
            )
            RETURNING *
          `)
          ).rows;
          return {
            reversal: reversalRow,
            containerId: Number(offload.container_id),
            restoredPrepaidChargeCount: charges.filter((charge) => charge.chargeType === "prepaid_used").length,
            reversedMovementCount: movements.length,
            originalVoucherIds,
            reversalVoucherIds,
          };
        });

        res.json(result);
      } catch (error: unknown) {
        if (respondToSpLifecycleError(res, error)) return;
        if (respondKnownError(res, error)) return;
        if (respondToSpInventoryIntegrityError(res, error)) return;
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.get("/api/sp/reconciliation/offloads", requireAuth, requireRole("Admin"), async (req: Request, res: Response) => {
    try {
      const companyId = await requireSpCompany(req, res);
      if (!companyId) return;

      const report = await loadSpLifecycleIntegrityReport(companyId);

      const mismatches =
        Number(report?.unbalanced_voucher_count ?? 0) +
        Number(report?.stock_cost_mismatch_count ?? 0) +
        Number(report?.prepaid_mismatch_count ?? 0) +
        Number(report?.reversal_voucher_mismatch_count ?? 0) +
        Number(report?.container_state_mismatch_count ?? 0);

      res.json({
        status: mismatches === 0 ? "PASS" : "FAIL",
        mismatchCount: mismatches,
        checks: {
          unbalancedVouchers: Number(report?.unbalanced_voucher_count ?? 0),
          stockCost: Number(report?.stock_cost_mismatch_count ?? 0),
          prepaidBalances: Number(report?.prepaid_mismatch_count ?? 0),
          reversalVoucherPairs: Number(report?.reversal_voucher_mismatch_count ?? 0),
          containerState: Number(report?.container_state_mismatch_count ?? 0),
        },
      });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}

function validateOffloadedContainer(container: RawQueryRow<SpContainerRow>) {
  if (!container || container.status !== "offloaded") {
    throw new SpLifecycleError("Only the currently offloaded container can be reversed.", "SP_LIFECYCLE_CONFLICT", 409);
  }
}

function getNotes(container: RawQueryRow<SpContainerRow>, reason: string, req: Request, reversalDate: string) {
  return appendSpLifecycleNote({
    existingNotes: container.notes,
    action: "OFFLOAD REVERSED",
    reason,
    username: req.user?.username ?? req.session?.username,
    date: reversalDate,
  });
}
