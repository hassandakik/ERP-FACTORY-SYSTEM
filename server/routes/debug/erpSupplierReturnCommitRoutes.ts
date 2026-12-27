// Extracted from ./erpSupplierReturnRoutes.ts to keep that module under the source-size cap.
/** Atomic ERP supplier-return posting: transaction and voucher rules unchanged. */
import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import type { Express } from "express";
import { requireAuth, requireRole } from "../../auth";
import { db } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { validateReturnCommitRows } from "./erpSupplierReturnCommitValidation";
import { byId, quantity, ReturnError, type Candidate } from "../../services/debug/erpSupplierReturnCandidates";
import { z } from "zod";
import { emptyQuery, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import { readSupplierReturnCommitRequest } from "./readSupplierReturnCommitRequest";
import { lockSupplierReturnInventoryDemand } from "./lockSupplierReturnInventoryDemand";
import { postSupplierReturnCommit } from "./postSupplierReturnCommit";
import { defined } from "@shared/defined";

// Sent by client/src/pages/factory/supplier-returns/useFactorySupplierReturns.ts. Shape only: the
// handler and validateReturnCommitRows keep the request-key, date, quantity,
// supplier and allocation checks with their RETURN_* codes.
const commitReturnInput = {
  query: emptyQuery,
  body: z.strictObject({
    requestKey: z.string().optional(),
    supplierId: z.number().nullable().optional(),
    returnDate: z.string().optional(),
    reason: z.string().nullable().optional(),
    fileName: z.string().nullable().optional(),
    lines: z
      .array(
        z.strictObject({
          offloadItemId: z.union([z.number(), z.string()]).optional(),
          quantity: z.union([z.string(), z.number()]).optional(),
        })
      )
      .optional(),
    requestedRows: z
      .array(
        z.strictObject({
          code: z.string(),
          quantity: z.string(),
          allocations: z.array(z.strictObject({ offloadItemId: z.number(), quantity: z.string() })),
        })
      )
      .optional(),
  }),
} satisfies RequestSchemas;

/** Requested lines by offload item id; an invalid or repeated offload item is refused. */
function sortedReturnLines(lines: { offloadItemId?: unknown; quantity?: unknown }[]) {
  const input = lines
    .map((line) => ({ id: Number(line.offloadItemId), qty: quantity(line.quantity) }))
    .sort((a, b) => a.id - b.id);
  if (input.some((x) => !Number.isInteger(x.id) || x.id < 1) || input.some((x, i) => i > 0 && x.id === input[i - 1].id))
    throw new ReturnError(
      400,
      "RETURN_LINES_DUPLICATE",
      "Each offload item may appear only once per return; combine duplicate quantities"
    );
  return input;
}

export function registerErpSupplierReturnCommitRoute(app: Express) {
  const guards = [requireAuth, requireRole("Admin", "Developer")] as const;
  app.post("/api/erp/supplier-returns/commit", ...guards, validateRequest(commitReturnInput), async (req, res) => {
    try {
      const supplierReturnCommitRequestResult = await readSupplierReturnCommitRequest(req);
      const { companyId, body } = supplierReturnCommitRequestResult;
      if (body?.supplierId != null && (!Number.isSafeInteger(body.supplierId) || body.supplierId <= 0))
        throw new ReturnError(400, "RETURN_SUPPLIER_INVALID", "Choose a valid supplier");
      if (!/^[a-zA-Z0-9._:-]{8,128}$/.test(body?.requestKey ?? ""))
        throw new ReturnError(400, "RETURN_IDEMPOTENCY_KEY_REQUIRED", "A valid unique request key is required");
      const returnDay = String(body?.returnDate ?? "");
      const parsedReturnDay = new Date(returnDay + "T00:00:00Z");
      const validateReturnDate = () => {
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(returnDay) ||
          Number.isNaN(parsedReturnDay.getTime()) ||
          parsedReturnDay.toISOString().slice(0, 10) !== returnDay
        )
          throw new ReturnError(400, "RETURN_DATE_INVALID", "Return date must be a valid YYYY-MM-DD");
        if (!Array.isArray(body.lines) || body.lines.length === 0 || body.lines.length > 1000)
          throw new ReturnError(400, "RETURN_LINES_INVALID", "Select at least one matched line (max 1000)");
        return body.lines;
      };
      const returnLines = validateReturnDate();
      const input = sortedReturnLines(returnLines);
      let requestedTotal: string | null = null;
      if (body.requestedRows !== undefined) {
        try {
          requestedTotal = validateReturnCommitRows(
            body.requestedRows,
            input.map(({ id, qty }) => ({ offloadItemId: id, quantity: qty.toFixed(3) }))
          ).totalQty;
        } catch (error) {
          throw new ReturnError(400, "RETURN_ALLOCATION_INVALID", (error as Error).message);
        }
      }
      const result = await db.transaction(async (tx) => {
        // Serialize the same idempotency key BEFORE reading or changing stock.
        // Concurrent retries cannot both see a missing batch and double-post.
        const requestKey = defined(body.requestKey, "validated request key");
        await tx.execute(sql`SELECT pg_advisory_xact_lock(${companyId}, hashtext(${requestKey}))`);
        const [existing] = resultRows<{ id: number }>(
          await tx.execute(sql`
          SELECT id FROM erp_supplier_return_batches
           WHERE company_id=${companyId} AND request_key=${requestKey} FOR UPDATE
        `)
        );
        if (existing) return { id: existing.id, replayed: true };
        // Lock original items in stable order so another return cannot consume the same units.
        const matched: Array<{ source: Candidate; qty: Decimal }> = [];
        for (const line of input) {
          const [lock] = resultRows<{ id: number }>(
            await tx.execute(sql`
            SELECT coi.id FROM container_offload_items coi
              JOIN container_offloads co ON co.id=coi.offload_id
              JOIN containers c ON c.id=co.container_id
             WHERE coi.id=${line.id} AND c.company_id=${companyId} FOR UPDATE OF coi
          `)
          );
          if (!lock) throw new ReturnError(404, "RETURN_SOURCE_MISSING", "An offloaded item no longer exists");
          const source = await byId(tx, companyId, line.id);
          const validateReturnSource = () => {
            if (
              source.supplierCount !== 1 ||
              !source.supplierId ||
              source.currencyCount !== 1 ||
              source.currency !== "USD"
            )
              throw new ReturnError(
                409,
                "RETURN_SUPPLIER_OR_CURRENCY_AMBIGUOUS",
                `Container ${source.containerNumber} has an ambiguous supplier or non-USD PO; manual review required`
              );
            if (body.supplierId != null && source.supplierId !== body.supplierId)
              throw new ReturnError(
                409,
                "RETURN_SUPPLIER_MISMATCH",
                `Source container ${source.containerNumber} does not belong to the selected supplier`
              );
            if (new Decimal(source.remainingQty).lt(line.qty))
              throw new ReturnError(
                409,
                "RETURN_EXCEEDS_OFFLOAD",
                `Returned qty exceeds remaining offload for ${source.code} on ${source.containerNumber}`
              );
          };
          validateReturnSource();
          matched.push({ source, qty: line.qty });
        }
        const { orderedDemand } = await lockSupplierReturnInventoryDemand({ body, companyId }, matched, tx);
        for (const [key] of orderedDemand) {
          const [locationId, stockItemId] = key.split(":").map(Number);
          const [stock] = resultRows<{ quantity: string; total_value: string }>(
            await tx.execute(sql`
            SELECT quantity::text AS quantity,total_value::text AS total_value FROM inventory
             WHERE company_id=${companyId} AND location_id=${locationId}
               AND stock_item_id=${stockItemId} FOR UPDATE
          `)
          );
          // ERP supplier returns may create a negative-stock layer when the physical
          // return exceeds the currently recorded on-hand quantity.
          // Keep a row lock so the shortage and its accounting are atomic.
          if (!stock)
            throw new ReturnError(
              409,
              "RETURN_STOCK_ROW_MISSING",
              `Inventory row missing at location ${locationId} for item ${stockItemId}`
            );
        }
        return await postSupplierReturnCommit({ companyId, body, tx, req, matched, parsedReturnDay, requestedTotal });
      });
      res.json({ success: true, ...result });
    } catch (error) {
      const err = error as ReturnError;
      const status = err.status || (String((error as { code?: string }).code) === "23505" ? 409 : 500);
      res.status(status).json({
        code: err.code || "RETURN_COMMIT_FAILED",
        message: err.message || "Supplier return could not be posted",
      });
    }
  });
}
