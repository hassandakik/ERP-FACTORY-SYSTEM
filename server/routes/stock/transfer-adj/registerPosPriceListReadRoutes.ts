// Extracted from ./price-list.ts
import { isRoleIn, MANAGEMENT_ROLES } from "@shared/roleGroups";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express } from "express";
import { sendHttpError } from "../../../lib/httpHandlers";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import {
  inventory,
  stockItems,
  stockGroups,
  stockItemLocationPrices,
  locations,
  userLocations,
  locationPriceGroups,
} from "@shared/schema";
import { eq, and, sql, isNull } from "drizzle-orm";
import { apiError } from "@shared/i18n/serverMessages";
import { defined } from "@shared/defined";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

type PriceListRow = {
  stockItemId: number;
  code: string;
  name: string;
  stockGroupName: string;
  baseSellingPrice: string | null;
  hasCustomPrice: boolean;
  sellingPrice: string | null;
  quantity: string;
  costPrice?: string | null;
  offloadingCost?: string | null;
  highestPriceSold?: string | null;
  lowestPriceSold?: string | null;
  qtySold?: string;
};

/** An empty date or a real YYYY-MM-DD date. */
function validSalesDate(value: string): boolean {
  return !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)));
}

export function registerPosPriceListReadRoutes(app: Express) {
  // POS Price List: get all stock items with location-specific selling prices
  // Fallback rule: if no custom location price, falls back to stock item base selling price
  app.get("/api/pos/price-list", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);

      const locationIdParam = req.query.locationId as string;
      const showAll = locationIdParam === "all";
      const locationId = showAll ? null : parseInt(locationIdParam);

      if (!showAll && isNaN(locationId as number)) {
        return res.status(400).json({ message: "locationId query parameter is required" });
      }

      const isPOS = hasRolePermission(req.user?.role, "pos.terminal");
      const isPrivileged = isRoleIn(MANAGEMENT_ROLES, req.user?.role);
      const fromDate = typeof req.query.fromDate === "string" ? req.query.fromDate : "";
      const toDate = typeof req.query.toDate === "string" ? req.query.toDate : "";
      const resolveSalesRange = () => {
        if (!validSalesDate(fromDate) || !validSalesDate(toDate) || (fromDate && toDate && fromDate > toDate)) {
          return res.status(400).json({ message: "Invalid sales date range" });
        }

        if (showAll && isPOS) return res.status(403).json(apiError("ROLE_FORBIDDEN"));
      };
      const resolveSalesRangeResult = resolveSalesRange();
      const checkSalesRange = async () => {
        if (resolveSalesRangeResult !== undefined) return { value: resolveSalesRangeResult };

        if (!showAll) {
          if (isPOS) {
            const assigned = await db
              .select({ locationId: userLocations.locationId })
              .from(userLocations)
              .where(
                and(
                  eq(userLocations.userId, defined(req.user, "authenticated user").id),
                  eq(userLocations.companyId, companyId)
                )
              );
            const assignedIds = assigned.map((r) => r.locationId);
            if (!assignedIds.includes(locationId as number)) {
              return { value: res.status(403).json({ message: "Forbidden: location not assigned to this user" }) };
            }
          } else {
            const [loc] = await db
              .select({ id: locations.id })
              .from(locations)
              .where(and(eq(locations.id, locationId as number), eq(locations.companyId, companyId)));
            if (!loc) {
              return { value: res.status(403).json({ message: "Forbidden: location not found" }) };
            }
          }
        }
        return null;
      };
      const checkSalesRangeResult = await checkSalesRange();
      if (checkSalesRangeResult) return checkSalesRangeResult.value;

      let rows: PriceListRow[];

      if (showAll) {
        rows = await db
          .select({
            stockItemId: stockItems.id,
            code: stockItems.code,
            name: stockItems.name,
            stockGroupName: sql<string>`COALESCE(${stockGroups.name}, '')`,
            baseSellingPrice: stockItems.sellingPrice,
            hasCustomPrice: sql<boolean>`false`,
            sellingPrice: stockItems.sellingPrice,
            quantity: sql<string>`'0'`,
          })
          .from(stockItems)
          .leftJoin(stockGroups, eq(stockItems.stockGroupId, stockGroups.id))
          .where(and(eq(stockItems.companyId, companyId), isNull(stockItems.deletedAt)))
          .orderBy(stockItems.name);
      } else {
        // Followers inherit the master's price. Masters and ungrouped locations
        // continue to use their own location-specific price. Inventory quantity
        // always comes from the requested location itself.
        const [priceGroup] = await db
          .select({ masterLocationId: locationPriceGroups.masterLocationId })
          .from(locationPriceGroups)
          .where(
            and(
              eq(locationPriceGroups.companyId, companyId),
              eq(locationPriceGroups.followerLocationId, locationId as number)
            )
          )
          .limit(1);

        const effectivePriceLocationId = priceGroup?.masterLocationId ?? (locationId as number);

        rows = await db
          .select({
            stockItemId: stockItems.id,
            code: stockItems.code,
            name: stockItems.name,
            stockGroupName: sql<string>`COALESCE(${stockGroups.name}, '')`,
            baseSellingPrice: stockItems.sellingPrice,
            hasCustomPrice: sql<boolean>`(${stockItemLocationPrices.sellingPrice} IS NOT NULL)`,
            sellingPrice: sql<string>`COALESCE(${stockItemLocationPrices.sellingPrice}, ${stockItems.sellingPrice})`,
            quantity: sql<string>`COALESCE(${inventory.quantity}::text, '0')`,
          })
          .from(stockItems)
          .leftJoin(stockGroups, eq(stockItems.stockGroupId, stockGroups.id))
          .leftJoin(
            stockItemLocationPrices,
            and(
              eq(stockItemLocationPrices.stockItemId, stockItems.id),
              eq(stockItemLocationPrices.locationId, effectivePriceLocationId)
            )
          )
          .leftJoin(
            inventory,
            and(eq(inventory.stockItemId, stockItems.id), eq(inventory.locationId, locationId as number))
          )
          .where(and(eq(stockItems.companyId, companyId), isNull(stockItems.deletedAt)))
          .orderBy(stockItems.name);
      }

      // For privileged users, fetch Dubai cost (from latest PO line rate) and offloading cost
      if (isPrivileged && rows.length > 0) {
        const [dubaiCostRes, offloadCostRes] = await Promise.all([
          db.execute(sql`
            SELECT DISTINCT ON (pli.stock_item_id)
              pli.stock_item_id AS "stockItemId",
              pli.rate AS "costDubai"
            FROM po_line_items pli
            JOIN purchase_orders po ON pli.po_id = po.id
            JOIN containers c ON po.container_id = c.id
            WHERE po.company_id = ${companyId}
            ORDER BY pli.stock_item_id, pli.id DESC
          `),
          db.execute(sql`
            SELECT DISTINCT ON (pli.stock_item_id)
              pli.stock_item_id AS "stockItemId",
              co.additional_cost_per_bale AS "offloadingCost"
            FROM container_offloads co
            JOIN containers c ON co.container_id = c.id
            JOIN purchase_orders po ON po.container_id = c.id
            JOIN po_line_items pli ON pli.po_id = po.id
            WHERE c.company_id = ${companyId}
            ORDER BY pli.stock_item_id, co.offloaded_at DESC
          `),
        ]);

        const indexPriceSources = () => {
          const dubaiMap = new Map<number, string>();
          for (const r of dubaiCostRes.rows) {
            dubaiMap.set(Number(r.stockItemId), String(r.costDubai ?? "0"));
          }
          const offloadMap = new Map<number, string>();
          for (const r of offloadCostRes.rows) {
            offloadMap.set(Number(r.stockItemId), String(r.offloadingCost ?? "0"));
          }
          return { dubaiMap, offloadMap };
        };
        const { dubaiMap, offloadMap } = indexPriceSources();

        rows = rows.map((row) => ({
          ...row,
          costPrice: dubaiMap.get(row.stockItemId) ?? null,
          offloadingCost: offloadMap.get(row.stockItemId) ?? null,
        }));
      }

      // Actual posted POS sales (not list prices or inventory movements).
      // Reversed, deleted and optional vouchers must not affect sale history.
      // Aggregate once per request rather than issuing a query per item.
      if (!showAll && rows.length > 0) {
        const salesResult = await loadPriceRows(companyId, locationId, fromDate, toDate);
        const salesByItem = new Map(salesResult.rows.map((sale) => [Number(sale.stockItemId), sale]));
        rows = rows.map((row) => {
          const sold = salesByItem.get(row.stockItemId);
          return {
            ...row,
            highestPriceSold: sold?.highestPriceSold == null ? null : String(sold.highestPriceSold),
            lowestPriceSold: sold?.lowestPriceSold == null ? null : String(sold.lowestPriceSold),
            qtySold: String(sold?.qtySold ?? "0"),
          };
        });
      }

      res.json(rows);
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });
}

function loadPriceRows(companyId: number, locationId: number | null, fromDate: string, toDate: string) {
  return db.execute(sql`
          SELECT
            si.stock_item_id AS "stockItemId",
            MAX(si.selling_price::numeric)::text AS "highestPriceSold",
            MIN(si.selling_price::numeric)::text AS "lowestPriceSold",
            COALESCE(SUM(si.quantity::numeric), 0)::text AS "qtySold"
          FROM sales_items si
          JOIN vouchers v ON v.id = si.voucher_id
          WHERE v.company_id = ${companyId}
            AND v.location_id = ${locationId}
            AND v.voucher_type = 'Sales'
            AND v.optional = FALSE
            AND v.deleted_at IS NULL
            AND v.reversal_of_voucher_id IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM vouchers reversal
              WHERE reversal.reversal_of_voucher_id = v.id
                AND reversal.deleted_at IS NULL
            )
            ${fromDate ? sql`AND v.voucher_date >= ${fromDate}::date` : sql``}
            ${toDate ? sql`AND v.voucher_date <= ${toDate}::date` : sql``}
          GROUP BY si.stock_item_id
        `);
}
