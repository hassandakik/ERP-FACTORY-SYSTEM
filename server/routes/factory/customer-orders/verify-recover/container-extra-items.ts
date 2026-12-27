/**
 * Container-specific additions to expected items, separate from the reusable
 * customer proforma. Only Admin, Developer and Owner may write/read these edits.
 */
import { readEveryRow } from "../../../../lib/rowErrors";
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "../../../../db";
import { requireAuth } from "../../../../auth";
import { resultRows } from "../../../../lib/queryResult";
import { parseId } from "../../../../lib/parseId";
import { HttpError, sendHttpError } from "../../../../lib/httpHandlers";
import { recalculateOrderTotalsForScannedArticle } from "../../../../services/factory/customer-orders/bale-scanning/incrementalTotals";
import { z } from "zod";
import {
  emptyBody,
  emptyQuery,
  idParams,
  positiveIntParam,
  stringParam,
  validateRequest,
  type RequestSchemas,
} from "../../../../lib/validateRequest";
import {
  findOrder,
  saveExtraItems,
  type PriceRow,
  type ExtraLineRow,
  type ExtraInput,
} from "../../../../services/factory/customer-orders/verify-recover/container-extra-items-helpers";

// One article row, from the dialog (PUT) or the Excel panel (import).
// validateExtraItems keeps its per-row code, quantity and price checks.
const extraItemRow = z.strictObject({
  articleCode: z.union([z.string(), z.number()]).nullable().optional(),
  quantity: z.union([z.number(), z.string()]).nullable().optional(),
  pricePerBale: z.union([z.string(), z.number()]).nullable().optional(),
});
const saveExtraItemInput = { params: idParams, query: emptyQuery, body: extraItemRow } satisfies RequestSchemas;
const importExtraItemsInput = {
  params: idParams,
  query: emptyQuery,
  body: z.strictObject({ items: z.array(extraItemRow).optional() }),
} satisfies RequestSchemas;
const deleteExtraItemInput = {
  params: z.strictObject({ id: positiveIntParam, articleCode: stringParam }),
  query: emptyQuery,
  body: emptyBody,
} satisfies RequestSchemas;

function allowed(req: Request): boolean {
  return ["admin", "developer", "owner"].includes(
    String(req.session.currentRole || req.session.role || "").toLowerCase()
  );
}

function validateExtraItems(raw: unknown): ExtraInput[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 500)
    throw new HttpError(400, "Import must contain between 1 and 500 article rows");
  const seen = new Set<string>();
  const read = (value: unknown, index: number): ExtraInput => {
    const item = value as Partial<ExtraInput> | null;
    const code = String(item?.articleCode ?? "")
      .trim()
      .toUpperCase();
    const qty = Number(item?.quantity);
    if (!code || code.length > 100 || !Number.isSafeInteger(qty) || qty < 1 || qty > 100000)
      throw new HttpError(400, `Row ${index + 1}: valid article code and whole-number quantity (1–100000) required`);
    if (seen.has(code))
      throw new HttpError(400, `Row ${index + 1}: duplicate article ${code}; combine quantities before importing`);
    seen.add(code);
    if (item?.pricePerBale !== undefined && item.pricePerBale !== null && item.pricePerBale !== "") {
      const price = Number(item.pricePerBale);
      if (
        !Number.isFinite(price) ||
        price < 0 ||
        price > 99999999 ||
        !/^\d+(?:\.\d{1,4})?$/.test(String(item.pricePerBale))
      )
        throw new HttpError(400, `Row ${index + 1}: price must be a non-negative amount with at most four decimals`);
      return { articleCode: code, quantity: qty, pricePerBale: price };
    }
    return { articleCode: code, quantity: qty };
  };
  return readEveryRow(
    raw,
    read,
    HttpError,
    (message) => new HttpError(400, message),
    (index) => index + 1
  );
}

export function registerContainerExtraExpectedLineRoutes(app: Express) {
  // Preview exactly the destination-scoped agreed prices used during saving.
  app.get(
    "/api/factory/customer-orders/:id/container-extra-items/prices",
    requireAuth,
    async (req: Request, res: Response) => {
      try {
        if (!allowed(req)) return res.status(403).json({ message: "Access denied" });
        const companyId = resolveActiveCompanyId(req);
        const orderId = parseId(req.params.id);
        if (!companyId || orderId === null) return res.status(400).json({ message: "Company and order required" });
        const order = await findOrder(db, companyId, orderId, false);
        const prices = resultRows<PriceRow>(
          await db.execute(sql`
        SELECT article_code, price_per_bale::text AS price_per_bale
        FROM customer_destination_price_lists
        WHERE company_id = ${companyId} AND customer_id = ${order.customer_id}
          AND destination = UPPER(TRIM(COALESCE(${order.destination}, '')))
      `)
        );
        return res.json(prices);
      } catch (error: unknown) {
        return sendHttpError(res, error);
      }
    }
  );

  app.get(
    "/api/factory/customer-orders/:id/container-extra-items",
    requireAuth,
    async (req: Request, res: Response) => {
      try {
        if (!allowed(req)) return res.status(403).json({ message: "Access denied" });
        const companyId = resolveActiveCompanyId(req);
        const orderId = parseId(req.params.id);
        if (!companyId || orderId === null) return res.status(400).json({ message: "Company and order required" });
        await findOrder(db, companyId, orderId, false);
        const result = await db.execute(sql`
        SELECT article_code AS "articleCode", product_name AS "productName",
               expected_qty AS "expectedQty", price_per_bale::text AS "pricePerBale"
        FROM customer_order_extra_expected_lines
        WHERE company_id = ${companyId} AND order_id = ${orderId}
        ORDER BY article_code
      `);
        return res.json(resultRows<ExtraLineRow>(result));
      } catch (error: unknown) {
        return sendHttpError(res, error);
      }
    }
  );

  app.put(
    "/api/factory/customer-orders/:id/container-extra-items",
    requireAuth,
    validateRequest(saveExtraItemInput),
    async (req: Request, res: Response) => {
      try {
        if (!allowed(req)) return res.status(403).json({ message: "Access denied" });
        const companyId = resolveActiveCompanyId(req);
        const orderId = parseId(req.params.id);
        if (!companyId || orderId === null) return res.status(400).json({ message: "Company and order required" });
        const result = await saveExtraItems(companyId, orderId, validateExtraItems([req.body]));
        return res.json(result.items[0]);
      } catch (error: unknown) {
        return sendHttpError(res, error);
      }
    }
  );

  app.post(
    "/api/factory/customer-orders/:id/container-extra-items/import",
    requireAuth,
    validateRequest(importExtraItemsInput),
    async (req: Request, res: Response) => {
      try {
        if (!allowed(req)) return res.status(403).json({ message: "Access denied" });
        const companyId = resolveActiveCompanyId(req);
        const orderId = parseId(req.params.id);
        if (!companyId || orderId === null) return res.status(400).json({ message: "Company and order required" });
        const result = await saveExtraItems(companyId, orderId, validateExtraItems(req.body?.items));
        return res.json({ imported: result.items.length, unpricedCount: result.unpricedCount, items: result.items });
      } catch (error: unknown) {
        return sendHttpError(res, error);
      }
    }
  );

  app.delete(
    "/api/factory/customer-orders/:id/container-extra-items/:articleCode",
    requireAuth,
    validateRequest(deleteExtraItemInput),
    async (req: Request, res: Response) => {
      try {
        if (!allowed(req)) return res.status(403).json({ message: "Access denied" });
        const companyId = resolveActiveCompanyId(req);
        const orderId = parseId(req.params.id);
        const articleCode = String(req.params.articleCode ?? "")
          .trim()
          .toUpperCase();
        if (!companyId || orderId === null || !articleCode)
          return res.status(400).json({ message: "Company, order and article required" });
        const deleted = await db.transaction(async (tx) => {
          const order = await findOrder(tx, companyId, orderId, true);
          if (!["DRAFT", "LOADING", "PENDING_VERIFICATION", "VERIFIED"].includes(order.status))
            throw new HttpError(409, "Container items cannot be changed after finalization");
          const removed = resultRows<{ id: number }>(
            await tx.execute(sql`
          DELETE FROM customer_order_extra_expected_lines
          WHERE company_id = ${companyId} AND order_id = ${orderId}
            AND UPPER(TRIM(article_code)) = ${articleCode}
          RETURNING id
        `)
          );
          if (!removed.length) return removed;

          // Restore the original proforma price for this article if it belongs
          // to the master. Removing a supplement must remove its price override.
          if (order.proforma_id_used) {
            const restoredBales = resultRows<{ article_code: string }>(
              await tx.execute(sql`
            UPDATE customer_order_bales cob
            SET price_used = CASE
              WHEN COALESCE(master.pricing_mode, 'per_bale') = 'per_kg'
                AND COALESCE(master.price_per_kg, 0) > 0
              THEN ROUND(COALESCE(cob.weight, 0)::numeric * master.price_per_kg::numeric, 2)
              ELSE COALESCE(master.price_per_bale, 0)::numeric
            END
            FROM LATERAL (
              SELECT cpl.pricing_mode, cpl.price_per_kg, cpl.price_per_bale
              FROM customer_proforma_lines cpl
              WHERE cpl.proforma_id = ${order.proforma_id_used}
                AND UPPER(TRIM(cpl.article_code)) = ${articleCode}
              ORDER BY cpl.id DESC LIMIT 1
            ) master
            WHERE cob.order_id = ${orderId}
              AND UPPER(TRIM(cob.article_code)) = ${articleCode}
            RETURNING cob.article_code
          `)
            );
            for (const code of new Set(restoredBales.map((row) => row.article_code))) {
              await recalculateOrderTotalsForScannedArticle(tx, orderId, code);
            }
          }
          return removed;
        });
        if (!deleted.length) return res.status(404).json({ message: "Extra item not found" });
        return res.json({ deleted: true });
      } catch (error: unknown) {
        return sendHttpError(res, error);
      }
    }
  );
}
