// Extracted from ./statement-pdf.ts
import type { Request, Response } from "express";
import { statementPdfStep } from "./statementPdfStep";

export async function prepareCustomerStatementPdf(req: Request, res: Response) {
  const statementPdfSetup = await statementPdfStep({ req, res });
  if (statementPdfSetup.done) return { done: true as const, value: statementPdfSetup.value };
  const {
    doc,
    custHasArabicFont,
    logoBuffer,
    company,
    customer,
    dateFromParam,
    dateToParam,
    destFilterParam,
    fmtDate,
    bfRunning,
    fmtAmt,
    rows,
    txLabel,
    totalDr,
    totalCr,
    fmtBalance,
    closingBalance,
    closingBalanceSide,
  } = statementPdfSetup;
  return {
    done: false as const,
    doc,
    custHasArabicFont,
    logoBuffer,
    company,
    customer,
    dateFromParam,
    dateToParam,
    destFilterParam,
    fmtDate,
    bfRunning,
    fmtAmt,
    rows,
    txLabel,
    totalDr,
    totalCr,
    fmtBalance,
    closingBalance,
    closingBalanceSide,
  };
}
