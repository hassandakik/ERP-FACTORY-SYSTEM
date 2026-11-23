// Extracted from ./statement-pdf.ts
import type { Request, Response } from "express";
import { statementPdfStep } from "./statementPdfStep";

export async function handleGetFactoryCustomersIdStatementExportPdfStep1(req: Request, res: Response) {
  const spdf1 = await statementPdfStep({ req, res });
  if (spdf1.done) return { done: true as const, value: spdf1.value };
  const {
    custConvAr,
    custBidi,
    doc,
    custHasArabicFont,
    custHasAr,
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
  } = spdf1;
  const custShape = (t: string): string => {
    if (!t || !custConvAr) return t;
    try {
      const r = custConvAr(t);
      if (custBidi) {
        const lv = custBidi.getEmbeddingLevels(r, "rtl");
        return custBidi.getReorderedString(r, lv);
      }
      return r;
    } catch {
      return t;
    }
  };
  return {
    done: false as const,
    doc,
    custHasArabicFont,
    custHasAr,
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
    custShape,
  };
}
