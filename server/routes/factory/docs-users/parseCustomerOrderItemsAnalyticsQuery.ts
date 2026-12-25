// Extracted from ./registerCustomerOrderItemsAnalyticsRoute.ts
import type { Request, Response } from "express";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

export function parseCustomerOrderItemsAnalyticsQuery(req: Request, res: Response) {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };

  const {
    startDate,
    endDate,
    item,
    customer,
    destination,
    location,
    status = "FINALIZED",
    profit = "all",
    page = "1",
    pageSize = "100",
  } = req.query as Record<string, string>;

  if (!["FINALIZED", "VERIFIED", "all"].includes(status)) {
    return { done: true as const, value: res.status(400).json({ message: "Invalid status filter" }) };
  }
  if (!["all", "profitable", "loss", "break-even"].includes(profit)) {
    return { done: true as const, value: res.status(400).json({ message: "Invalid profit filter" }) };
  }
  return {
    done: false as const,
    companyId,
    startDate,
    endDate,
    item,
    customer,
    destination,
    location,
    status,
    profit,
    page,
    pageSize,
  };
}
