// Extracted from ./spSalesRoutes.ts
import type { Request, Response } from "express";
import { requireSpCompany } from "./spHelpers";

export async function handlePostSpSalesStep1(req: Request, res: Response) {
  const companyId = await requireSpCompany(req, res);
  if (!companyId) return { done: true as const, value: undefined };

  const { saleDate, customerName, saleLines, bankAccountId, paymentAccountType, paymentAccountId, notes } = req.body;

  if (!saleDate || !customerName || !Array.isArray(saleLines) || saleLines.length === 0) {
    return {
      done: true as const,
      value: res.status(400).json({ message: "saleDate, customerName, saleLines required" }),
    };
  }

  // The sale voucher now posts exactly two lines — Dr selected Cash/Bank and
  // Cr Supplier Cash Payable, both = totalSalePrice — so a settlement account
  // is mandatory; without it the voucher would post an unbalanced single credit line.
  // paymentAccountType/paymentAccountId is the current (cash-or-bank) contract,
  // same as normal ERP POS; bankAccountId is kept as a legacy fallback for
  // any older callers that only ever posted to a bank account.
  const resolvedAccountId = paymentAccountId ?? bankAccountId;
  const resolvedAccountType: "cash" | "bank" = paymentAccountType === "cash" ? "cash" : "bank";
  if (!resolvedAccountId) {
    return {
      done: true as const,
      value: res
        .status(400)
        .json({ message: "A cash or bank account is required to record where the sale cash was collected" }),
    };
  }
  return {
    done: false as const,
    companyId,
    saleDate,
    customerName,
    saleLines,
    notes,
    resolvedAccountId,
    resolvedAccountType,
  };
}
