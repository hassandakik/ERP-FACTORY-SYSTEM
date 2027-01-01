// Extracted from ./spLifecycleRoutes.ts
import { companyBusinessDate } from "../../../services/accounting/companyBusinessDate";
import { releaseDebtEnglish } from "../../../i18n/finalCloseoutEnglish";
import type { Express, Request, Response } from "express";
import { and, eq, sql } from "drizzle-orm";
import { spContainers, spPrepaidCharges, voucherEntries } from "@shared/schema";
import { requireAuth, requireRole } from "../../../auth";
import { db } from "../../../db";
import { sendHttpError } from "../../../lib/httpHandlers";
import {
  appendSpLifecycleNote,
  assertSpContainerCancellable,
  normalizeSpLifecycleReason,
  respondToSpLifecycleError,
  SpLifecycleError,
} from "../../../services/sp/spLifecyclePolicy";
import { SP_RELEASE_CURRENCY, SP_RELEASE_EXCHANGE_RATE } from "../../../services/sp/spReleasePolicy";
import {
  mirroredUsdLines,
  postFactoryPartyLineVoucherTx,
} from "../../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { requireSpCompany } from "../spHelpers";
import { firstRow } from "../../../lib/queryResult";
import { z } from "zod";
import { idParams, validateRequest, validatedInput, type RequestSchemas } from "../../../lib/validateRequest";
import { spWriteFields } from "../request-schemas/spRequestSchemas";

const cancelContainerInput = {
  params: idParams,
  body: z.strictObject({ ...spWriteFields, cancellationDate: z.string().nullable().optional() }),
} satisfies RequestSchemas;

/** The given date, or the company's business day when none is given. */
export async function lifecycleDate(value: unknown, companyId: number): Promise<string> {
  const date = String(value ?? "").trim();
  if (!date) return companyBusinessDate(companyId);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new SpLifecycleError("The lifecycle date must use YYYY-MM-DD format.", "SP_LIFECYCLE_CONFLICT", 400);
  }
  return date;
}

export function registerSpContainerCancelRoutes(app: Express) {
  app.post(
    "/api/sp/containers/:id/cancel",
    requireAuth,
    requireRole("Admin"),
    validateRequest(cancelContainerInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = await requireSpCompany(req, res);
        if (!companyId) return;

        const containerId = validatedInput(req, cancelContainerInput).params.id;

        const reason = normalizeSpLifecycleReason(req.body?.reason, "cancel this Supplier Partner container");
        const cancellationDate = await lifecycleDate(req.body?.cancellationDate, companyId);

        const result = await db.transaction(async (tx) => {
          const container = firstRow(
            await tx.execute(sql`
              SELECT *
              FROM sp_containers
              WHERE id = ${containerId}
                AND company_id = ${companyId}
              FOR UPDATE
            `)
          );
          if (!container) {
            throw new SpLifecycleError("Supplier Partner container not found.", "SP_LIFECYCLE_CONFLICT", 404);
          }

          const activity = firstRow(
            await tx.execute(sql`
              SELECT
                (SELECT COUNT(*)::int FROM sp_offloads WHERE company_id = ${companyId} AND container_id = ${containerId}) AS offload_count,
                (SELECT COUNT(*)::int FROM sp_stock_movements WHERE company_id = ${companyId} AND container_id = ${containerId}) AS movement_count,
                (SELECT COALESCE(SUM(amount_used_usd::numeric), 0)
                   FROM sp_prepaid_charges
                  WHERE company_id = ${companyId} AND container_id = ${containerId}) AS used_prepaid
            `)
          );

          assertSpContainerCancellable({
            status: container.status,
            offloadCount: Number(activity?.offload_count ?? 0),
            stockMovementCount: Number(activity?.movement_count ?? 0),
            usedPrepaidAmount: Number(activity?.used_prepaid ?? 0),
          });

          let cancellationVoucherId: number | null = null;
          if (container.goods_otw_voucher_id) {
            const originalVoucher = firstRow(
              await tx.execute(sql`
                SELECT *
                FROM vouchers
                WHERE id = ${container.goods_otw_voucher_id}
                  AND company_id = ${companyId}
                  AND deleted_at IS NULL
                FOR UPDATE
              `)
            );
            if (!originalVoucher) {
              throw new SpLifecycleError(
                "The Goods OTW voucher is unavailable and the container cannot be cancelled safely.",
                "SP_LIFECYCLE_CONFLICT",
                409
              );
            }

            const originalEntries = await tx
              .select()
              .from(voucherEntries)
              .where(eq(voucherEntries.voucherId, Number(container.goods_otw_voucher_id)));
            if (originalEntries.length === 0) {
              throw new SpLifecycleError(
                "The Goods OTW voucher has no entries and the container cannot be cancelled safely.",
                "SP_LIFECYCLE_CONFLICT",
                409
              );
            }

            const { voucherId: cancellationId } = await postFactoryPartyLineVoucherTx(tx, {
              companyId,
              voucherNumber: (generation) => `SP-OTW-CANCEL-${containerId}-${generation}`,
              voucherDate: cancellationDate,
              description: releaseDebtEnglish(`Supplier Partner container cancellation #${containerId} — ${reason}`),
              currency: SP_RELEASE_CURRENCY,
              fxRateToUsd: SP_RELEASE_EXCHANGE_RATE,
              sourceModule: "SP",
              source: {
                sourceType: "sp-container-cancellation",
                sourceId: `${companyId}:${containerId}`,
                phase: "mirror",
              },
              lines: mirroredUsdLines(originalEntries, `SP container #${containerId} cancellation`),
            });
            const cancellationVoucher = { id: cancellationId };
            cancellationVoucherId = cancellationVoucher.id;
          } else if (Number(container.invoice_total_usd ?? 0) > 0.0001) {
            throw new SpLifecycleError(
              "The container has a non-zero invoice but no Goods OTW voucher and cannot be cancelled safely.",
              "SP_LIFECYCLE_CONFLICT",
              409
            );
          }

          const detachedPrepaids = await tx
            .update(spPrepaidCharges)
            .set({ containerId: null })
            .where(and(eq(spPrepaidCharges.companyId, companyId), eq(spPrepaidCharges.containerId, containerId)))
            .returning({ id: spPrepaidCharges.id });

          const notes = appendSpLifecycleNote({
            existingNotes: container.notes,
            action: "CONTAINER CANCELLED",
            reason,
            username: req.user?.username ?? req.session?.username,
            date: cancellationDate,
          });

          const [updatedContainer] = await tx
            .update(spContainers)
            .set({ status: "cancelled", notes })
            .where(and(eq(spContainers.id, containerId), eq(spContainers.companyId, companyId)))
            .returning();

          return {
            container: updatedContainer,
            cancellationVoucherId,
            detachedPrepaidChargeCount: detachedPrepaids.length,
          };
        });

        res.json(result);
      } catch (error: unknown) {
        if (respondToSpLifecycleError(res, error)) return;
        sendHttpError(res, error);
      }
    }
  );
}
