// Extracted from ./analyticsRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { requireAuth } from "../../../auth";
import { resultRows } from "../../../lib/queryResult";
import { parseCustomerOrderItemsAnalyticsQuery } from "./parseCustomerOrderItemsAnalyticsQuery";
import { buildCustomerOrderItemsAnalyticsFilters } from "./buildCustomerOrderItemsAnalyticsFilters";
import { queryCustomerOrderItemsAnalytics } from "./queryCustomerOrderItemsAnalytics";

export function registerCustomerOrderItemsAnalyticsRoute(app: Express) {
  // ── Factory Analytics: Customer order item profitability ────────────────
  app.get("/api/factory/analytics/customer-order-items", requireAuth, async (req: Request, res: Response) => {
    try {
      const customerOrderItemsAnalyticsQuery = parseCustomerOrderItemsAnalyticsQuery(req, res);
      if (customerOrderItemsAnalyticsQuery.done) return customerOrderItemsAnalyticsQuery.value;
      const { companyId, startDate, endDate, item, customer, destination, location, status, profit, page, pageSize } =
        customerOrderItemsAnalyticsQuery;

      const customerOrderItemsAnalyticsFilters = buildCustomerOrderItemsAnalyticsFilters({
        page,
        pageSize,
        companyId,
        status,
        startDate,
        endDate,
        customer,
        destination,
        location,
        item,
      });
      const { safePage, safePageSize, offset, orderFilters, lineFilter } = customerOrderItemsAnalyticsFilters;

      const customerOrderItemsAnalytics = await queryCustomerOrderItemsAnalytics({
        profit,
        companyId,
        orderFilters,
        lineFilter,
        safePageSize,
        offset,
      });
      const { queryResult } = customerOrderItemsAnalytics;

      type AggregateSummary = {
        totalOrders?: number | string;
        uniqueCustomers?: number | string;
        totalBales?: number | string;
        totalWeightKg?: number | string;
        totalSales?: number | string;
        totalCost?: number | string;
        grossProfit?: number | string;
      };
      type CustomerBreakdown = {
        customerId: number | null;
        customerName: string | null;
        qty: number | string;
        salesAmount: number | string;
        orders: number | string;
      };
      type AggregateRow = {
        articleCode: string;
        itemName: string;
        category: string | null;
        grade: string | null;
        orderDate: string;
        qty: number | string;
        totalWeightKg: number | string;
        salesAmount: number | string;
        costAmount: number | string;
        profitAmount: number | string;
        customerCount: number | string;
        customerBreakdown: CustomerBreakdown[] | null;
      };
      type AggregateResult = {
        summary: AggregateSummary | null;
        rows: AggregateRow[] | null;
        total_rows: number | string;
      };

      const [aggregate] = resultRows<AggregateResult>(queryResult);
      const rawSummary = aggregate?.summary ?? {};
      const totalRows = Number(aggregate?.total_rows ?? 0);
      const rows = (aggregate?.rows ?? []).map((row) => {
        const qty = Number(row.qty || 0);
        const totalWeightKg = Number(row.totalWeightKg || 0);
        const salesAmount = Number(row.salesAmount || 0);
        const costAmount = Number(row.costAmount || 0);
        const profitAmount = Number(row.profitAmount || 0);
        const customerBreakdown = (row.customerBreakdown ?? []).map((customerRow) => ({
          customerId: customerRow.customerId,
          customerName: customerRow.customerName,
          qty: Number(customerRow.qty || 0),
          salesAmount: Number(customerRow.salesAmount || 0),
          orders: Number(customerRow.orders || 0),
        }));
        return {
          ...row,
          qty,
          totalWeightKg,
          salesAmount,
          costAmount,
          profitAmount,
          customerCount: Number(row.customerCount || customerBreakdown.length),
          customerBreakdown,
          profitPct: salesAmount !== 0 ? (profitAmount / salesAmount) * 100 : 0,
          profitPerBale: qty !== 0 ? profitAmount / qty : 0,
          avgSellingPrice: qty !== 0 ? salesAmount / qty : 0,
          avgCostPerBale: qty !== 0 ? costAmount / qty : 0,
        };
      });

      const totalBales = Number(rawSummary.totalBales ?? 0);
      const totalSales = Number(rawSummary.totalSales ?? 0);
      const totalCost = Number(rawSummary.totalCost ?? 0);
      const grossProfit = Number(rawSummary.grossProfit ?? 0);
      const totalPages = Math.max(1, Math.ceil(totalRows / safePageSize));

      res.json({
        summary: {
          totalOrders: Number(rawSummary.totalOrders ?? 0),
          uniqueCustomers: Number(rawSummary.uniqueCustomers ?? 0),
          totalBales,
          totalWeightKg: Number(rawSummary.totalWeightKg ?? 0),
          totalSales,
          totalCost,
          grossProfit,
          marginPct: totalSales !== 0 ? (grossProfit / totalSales) * 100 : 0,
          avgProfitPerBale: totalBales !== 0 ? grossProfit / totalBales : 0,
        },
        rows,
        pagination: {
          page: safePage,
          pageSize: safePageSize,
          totalRows,
          totalPages,
        },
      });
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });
}
