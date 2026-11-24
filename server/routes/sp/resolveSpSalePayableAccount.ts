// Extracted from ./spSalesRoutes.ts
import type { Response } from "express";
import { getSpAccount } from "./spHelpers";
import type { validateSpSaleRequest } from "./validateSpSaleRequest";

export async function resolveSpSalePayableAccount(
  { companyId }: Pick<Extract<Awaited<ReturnType<typeof validateSpSaleRequest>>, { done: false }>, "companyId">,
  res: Response
) {
  // Supplier Partner sale voucher only ever posts against the payable account
  // (Dr Bank/Cash = totalSalePrice, Cr Supplier Cash Payable = totalSalePrice).
  // Sales/COGS/Stock/Cost-Clearing accounts are NOT touched by this voucher —
  // COGS/profit/remaining-stock-value are derived from sp_stock_movements and
  // spSaleLines.finalUnitCostUsd instead (see totalFinalCost/grossProfit below).
  const payableAcct = await getSpAccount(companyId, "sp_payable");

  if (!payableAcct) {
    return {
      done: true as const,
      value: res.status(400).json({ message: "SP accounts not configured. Run Setup first." }),
    };
  }
  return { done: false as const, payableAcct };
}
