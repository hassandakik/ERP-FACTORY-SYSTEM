// Extracted from ./registerFactoryAnalyticsRoutesPart3.ts
import type { Request, Response } from "express";

export function handleGetFactoryAnalyticsCustomerOrderItemsStep1(req: Request, res: Response) {
  const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
  if (!companyId) return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };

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
