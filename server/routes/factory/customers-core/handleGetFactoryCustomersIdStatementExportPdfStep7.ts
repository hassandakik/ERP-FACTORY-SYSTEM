// Extracted from ./statement-pdf.ts
import type { Request, Response } from "express";
import { handleGetFactoryCustomersIdStatementExportPdfStep1 } from "./handleGetFactoryCustomersIdStatementExportPdfStep1";
import { handleGetFactoryCustomersIdStatementExportPdfStep2 } from "./handleGetFactoryCustomersIdStatementExportPdfStep2";
import { handleGetFactoryCustomersIdStatementExportPdfStep3 } from "./handleGetFactoryCustomersIdStatementExportPdfStep3";

export async function handleGetFactoryCustomersIdStatementExportPdfStep7(req: Request, res: Response) {
  const step1Result = await handleGetFactoryCustomersIdStatementExportPdfStep1(req, res);
  if (step1Result.done) return { done: true as const, value: step1Result.value };
  const {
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
  } = step1Result;

  const step2Result = handleGetFactoryCustomersIdStatementExportPdfStep2({ doc });
  const { PAGE_W, MARGIN, CONTENT_W, SAFE_BOT, colX } = step2Result;
  const step3Result = handleGetFactoryCustomersIdStatementExportPdfStep3();
  const { colW, colHdr, colAlignArr, CP, ROW_PAD } = step3Result;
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
    PAGE_W,
    MARGIN,
    CONTENT_W,
    SAFE_BOT,
    colX,
    colW,
    colHdr,
    colAlignArr,
    CP,
    ROW_PAD,
  };
}
