// Extracted from ./statement-pdf.ts
import type { Request, Response } from "express";
import { prepareCustomerStatementPdf } from "./prepareCustomerStatementPdf";
import { customerStatementPdfPageGeometry } from "./customerStatementPdfPageGeometry";
import { customerStatementPdfColumns } from "./customerStatementPdfColumns";

export async function startCustomerStatementPdf(req: Request, res: Response) {
  const customerStatementPdf = await prepareCustomerStatementPdf(req, res);
  if (customerStatementPdf.done) return { done: true as const, value: customerStatementPdf.value };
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
  } = customerStatementPdf;

  const statementPdfPageGeometry = customerStatementPdfPageGeometry({ doc });
  const { PAGE_W, MARGIN, CONTENT_W, SAFE_BOT, colX } = statementPdfPageGeometry;
  const statementPdfColumns = customerStatementPdfColumns();
  const { colW, colHdr, colAlignArr, CP, ROW_PAD } = statementPdfColumns;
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
