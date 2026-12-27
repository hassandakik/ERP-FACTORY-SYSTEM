// Extracted from ./statement-excel.ts
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import type { Request, Response } from "express";
import { db } from "../../../db";
import { customerOrders, customers } from "@shared/schema";
import { eq, and, inArray } from "drizzle-orm";
import { buildFactoryCustomerStatement } from "../../../services/factory/customers-core/statementRows";

export async function loadCustomerStatementExcelRows(req: Request, res: Response) {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };
  const customerId = parseInt(req.params.id);
  if (isNaN(customerId))
    return { done: true as const, value: res.status(400).json({ message: "Invalid customer ID" }) };

  const [customer] = await db
    .select()
    .from(customers)
    .where(and(eq(customers.id, customerId), eq(customers.companyId, companyId)));
  if (!customer) return { done: true as const, value: res.status(404).json({ message: "Customer not found" }) };

  // Ledger rows from the balance engine plus the amounts not yet in the
  // ledger, flagged (statementRows.ts). Debit/credit are each row's effect
  // on the combined figure the statement has always closed on; the closing
  // is then split into its ledger and not-yet-in-the-ledger parts.
  const dateFromXlsx = ((req.query.dateFrom as string) || "").trim();
  const dateToXlsx = ((req.query.dateTo as string) || "").trim();
  const { destFilterXlsx, statement } = await loadExportStatement(req, companyId, customerId, dateFromXlsx, dateToXlsx);
  const allRowsXlsx = statement.rows.map((row) => ({
    transactionDate: row.transactionDate,
    transactionType: row.transactionType,
    referenceType: row.referenceType,
    referenceId: row.referenceId,
    description: row.notInLedger
      ? `${row.description || row.referenceNumber || ""} — not yet in the ledger`
      : row.description,
    rowNote: row.rowNote,
    notInLedger: row.notInLedger,
    combinedEffect: row.combinedEffect,
    ledgerEffect: row.ledgerEffect,
  }));

  // Build destination map for Excel
  const xlsxInvoiceRefIds = [
    ...new Set(
      allRowsXlsx.filter((r) => r.referenceType === "INVOICE" && r.referenceId).map((r) => r.referenceId as number)
    ),
  ];
  const destinationMapXlsx = new Map<number, string>();
  await indexInvoiceDestinations(xlsxInvoiceRefIds, destinationMapXlsx);

  const openingExact = statement.opening;
  const openingBalance = openingExact.abs().toNumber();
  const openingSide = openingExact.lessThan(0) ? "Cr" : "Dr";

  // Filters read ahead of grouping to preserve period totals.

  // First pass: enrich ALL rows (needed before filtering)
  const allEnrichedXlsx = allRowsXlsx.map((row) => {
    const debit = row.combinedEffect.greaterThan(0) ? row.combinedEffect.toNumber() : 0;
    const credit = row.combinedEffect.lessThan(0) ? row.combinedEffect.negated().toNumber() : 0;
    const destination =
      row.referenceType === "INVOICE" && row.referenceId ? destinationMapXlsx.get(row.referenceId) || "" : "";
    return { ...row, debit, credit, destination };
  });

  // Brought-forward balances (before dateFromXlsx): combined and ledger
  let bfCombined = openingExact;
  let bfLedger = openingExact;
  if (dateFromXlsx) {
    for (const r of allEnrichedXlsx) {
      const rDate = (r.transactionDate || "").toString().slice(0, 10);
      if (rDate >= dateFromXlsx) break;
      bfCombined = bfCombined.plus(r.combinedEffect);
      bfLedger = bfLedger.plus(r.ledgerEffect);
    }
  }
  const bfRunningXlsx = bfCombined.toNumber();

  // Apply filters (mirrors frontend filteredHistory logic)
  const rows = allEnrichedXlsx.filter((row) => {
    if (destFilterXlsx) {
      if (!(row.destination || "").toLowerCase().includes(destFilterXlsx)) return false;
    }
    if (dateFromXlsx && row.transactionDate) {
      if ((row.transactionDate || "").toString().slice(0, 10) < dateFromXlsx) return false;
    }
    if (dateToXlsx && row.transactionDate) {
      if ((row.transactionDate || "").toString().slice(0, 10) > dateToXlsx) return false;
    }
    return true;
  });
  return {
    done: false as const,
    customerId,
    customer,
    dateFromXlsx,
    dateToXlsx,
    destFilterXlsx,
    openingBalance,
    openingSide,
    bfCombined,
    bfLedger,
    bfRunningXlsx,
    rows,
  };
}

async function loadExportStatement(
  req: Request,
  companyId: number,
  customerId: number,
  dateFromXlsx: string,
  dateToXlsx: string
) {
  const destFilterXlsx = ((req.query.destination as string) || "").trim().toLowerCase();
  const statement = await buildFactoryCustomerStatement(companyId, customerId, {
    from: dateFromXlsx || undefined,
    to: dateToXlsx || undefined,
  });
  return { destFilterXlsx, statement };
}

async function indexInvoiceDestinations(xlsxInvoiceRefIds: number[], destinationMapXlsx: Map<number, string>) {
  if (xlsxInvoiceRefIds.length > 0) {
    const xlsxOrderRows = await db
      .select({ id: customerOrders.id, destination: customerOrders.destination })
      .from(customerOrders)
      .where(inArray(customerOrders.id, xlsxInvoiceRefIds));
    for (const o of xlsxOrderRows) {
      if (o.destination) destinationMapXlsx.set(o.id, o.destination);
    }
  }
}
