import { RequestRefusal } from "../../lib/requestRefusal";
import { exportAccount } from "../../services/accounting/statementExportAccount";
import { exportRequest } from "./statementExportRequest";
// Extracted from ./accountStatementRoutes.ts: a stage of accountStatementRoutes.
import { statementDateKey } from "../../lib/accountStatementExportSafety";
import { db } from "../../db";
import { MoneyDecimal, toMoney } from "../../lib/money";
import { storage } from "../../storage";
import { getPartyBalance } from "../../services/accounting/balances/ledgerBalanceEngine";
import { loadCustomerLedgerEntryRows } from "../../services/accounting/balances/customerLedgerStatement";
import { projectCustomerStatementLines } from "../../services/factory/customers-core/heldUnfinalizedCustomerCharges";
import { projectExportCurrencyRow } from "../../services/accounting/exportCurrency";
import type { AccountStatementEntryRow } from "../../storage/accounting/vouchers";
import type { Request, Response } from "express";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

export async function accountStatementRoutesStep({ req, res }: { req: Request; res: Response }) {
  const companyId = req.session.currentCompanyId as number;
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };

  const resolved = await resolveStatementExport(req, res, companyId);
  if (resolved.done) return resolved;
  const { request, account } = resolved;
  const { accountId, accountType, startDate, endDate } = request;
  const { company, accountName, ownedCustomerId } = account;
  const party = await exportBalance(request, companyId, ownedCustomerId);
  // Dr positive (the worksheet's balance column).
  const masterOpening = toMoney(party?.masterOpening);
  const openingBalanceExact = masterOpening.abs();
  const openingBalanceSide: "Cr" | "Dr" = masterOpening.isNegative() ? "Cr" : "Dr";

  let txRows: AccountStatementEntryRow[] = [];
  let heldBeforeExport = new MoneyDecimal(0);
  if (ownedCustomerId !== null) {
    txRows = await loadCustomerLedgerEntryRows(db, {
      companyId,
      customerId: ownedCustomerId,
      from: startDate ?? null,
      to: endDate ?? null,
    });
    const projected = await projectCustomerStatementLines(
      companyId,
      ownedCustomerId,
      txRows,
      startDate ?? null,
      endDate ?? null
    );
    txRows = projected.rows;
    heldBeforeExport = projected.heldBefore;
  } else {
    const loadAccountActivity = async () => {
      switch (accountType) {
        case "ledger":
          txRows = await storage.getVoucherEntriesByLedger(accountId, startDate, endDate, companyId);
          break;
        case "bank":
          txRows = await storage.getVoucherEntriesByBankAccount(accountId, startDate, endDate, companyId, {
            ownedOnly: true,
          });
          break;
        case "fixed-asset":
          txRows = await storage.getVoucherEntriesByFixedAsset(accountId, startDate, endDate, companyId, {
            ownedOnly: true,
          });
          break;
        case "supplier":
          txRows = await storage.getVoucherEntriesBySupplier(accountId, companyId, startDate, endDate, {
            ownedOnly: true,
          });
          break;
        case "employee":
          txRows = await storage.getVoucherEntriesByEmployee(accountId, companyId, startDate, endDate, {
            ownedOnly: true,
          });
          break;
      }
    };
    await loadAccountActivity();
  }
  // The supplier and employee lists come newest first; the running balance needs them in date order.
  txRows = [...txRows].sort(
    (x, y) =>
      (statementDateKey(x.voucherDate) ?? "").localeCompare(statementDateKey(y.voucherDate) ?? "") ||
      Number(x.voucherId) - Number(y.voucherId)
  );

  // Balances are kept exact and become numbers only for the worksheet cells.
  const openingBalance = openingBalanceExact.toNumber();
  const signedOpening = masterOpening;
  // Brought forward: the engine's period opening (masterOpening without a start date).
  const bfExact = toMoney(party?.opening).minus(heldBeforeExport);
  const bfBalance = bfExact.toNumber();

  let runExact = startDate ? bfExact : signedOpening;
  let totalDrExact = new MoneyDecimal(0);
  let totalCrExact = new MoneyDecimal(0);
  const enrichedRows = txRows.map((r) => {
    const projected = projectExportCurrencyRow(r as Record<string, unknown>);
    // Employee Excel must foot to the on-screen employee ledger. The
    // balance engine and statement use posted debit/credit amounts, not
    // a separate FX projection that can restate the exported closing.
    const drExact = accountType === "employee" ? toMoney(r.debitAmount) : toMoney(projected.historicalBaseDebit);
    const crExact = accountType === "employee" ? toMoney(r.creditAmount) : toMoney(projected.historicalBaseCredit);
    runExact = runExact.plus(drExact).minus(crExact);
    totalDrExact = totalDrExact.plus(drExact);
    totalCrExact = totalCrExact.plus(crExact);
    return { ...r, dr: drExact.toNumber(), cr: crExact.toNumber(), runBal: runExact.toNumber(), projected };
  });

  const totalDr = totalDrExact.toNumber();
  const totalCr = totalCrExact.toNumber();
  const closingRaw = runExact.toNumber();
  const closingBalance2 = Math.abs(closingRaw);
  const closingBalanceSide2: "Dr" | "Cr" = closingRaw >= 0 ? "Dr" : "Cr";

  const numFmt = '"$"#,##0.00';
  const navyFill = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FF1F3864" } };
  const lightBlueFill = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FFEFF3FB" } };
  const greyFill = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FFF5F5F5" } };
  const allBorders = {
    top: { style: "thin" as const },
    bottom: { style: "thin" as const },
    left: { style: "thin" as const },
    right: { style: "thin" as const },
  };

  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Business OS";
  workbook.created = new Date();
  workbook.modified = new Date();
  const sheet = workbook.addWorksheet("Statement", {
    properties: { defaultRowHeight: 18 },
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });
  sheet.pageSetup.margins = {
    left: 0.25,
    right: 0.25,
    top: 0.5,
    bottom: 0.5,
    header: 0.2,
    footer: 0.2,
  };

  return {
    done: false as const,
    accountType,
    startDate,
    endDate,
    accountName,
    company,
    openingBalanceSide,
    txRows,
    openingBalance,
    bfExact,
    bfBalance,
    enrichedRows,
    totalDr,
    totalCr,
    closingBalance2,
    closingBalanceSide2,
    numFmt,
    navyFill,
    lightBlueFill,
    greyFill,
    allBorders,
    workbook,
    sheet,
  };
}

async function exportBalance(
  { accountId, accountType, startDate, endDate }: ReturnType<typeof exportRequest>,
  companyId: number,
  ownedCustomerId: number | null
) {
  const engineKind =
    ownedCustomerId !== null
      ? ("customer" as const)
      : (
          {
            ledger: "ledger",
            bank: "bank",
            "fixed-asset": "fixedAsset",
            supplier: "supplier",
            employee: "employee",
          } as const
        )[accountType as "ledger" | "bank" | "fixed-asset" | "supplier" | "employee"];
  return engineKind
    ? await getPartyBalance(db, {
        companyId,
        kind: engineKind,
        id: ownedCustomerId ?? accountId,
        from: startDate ?? null,
        asOf: endDate ?? null,
      })
    : null;
}

async function resolveStatementExport(req: Request, res: Response, companyId: number) {
  try {
    const request = exportRequest(req);
    const account = await exportAccount(companyId, request.accountType, request.accountId);
    return { done: false, request, account } as const;
  } catch (error) {
    if (error instanceof RequestRefusal)
      return { done: true as const, value: res.status(error.status).json(error.body) };
    throw error;
  }
}
